/**
 * Browser screen capture that keeps working when the HourPath tab is in the
 * background, and stays light on the machine.
 *
 * Why the old approach failed: it drew frames from a detached <video>
 * element. Chrome stops decoding hidden video in background tabs, so frames
 * came out black, and it slows page timers there, so captures drifted or
 * stopped. This engine:
 *  - schedules captures from a Web Worker, whose timers background tabs
 *    don't clamp the way they clamp page timers
 *  - reads a frame straight from the screen track (ImageCapture or
 *    MediaStreamTrackProcessor), which doesn't depend on the tab being visible
 *  - asks for 1 frame per second and never feeds a <video> element unless it
 *    has to, so the browser isn't decoding the screen continuously
 *  - rejects blank frames and retries, rather than saving a black image
 *  - scales and encodes off the main thread with OffscreenCanvas where it can
 */

export type CaptureResult =
  | { ok: true; blob: Blob; thumb: Blob | null; width: number; height: number }
  | { ok: false; reason: "blank" | "ended" | "unsupported" | "error" };

const MAX_WIDTH = 1600;
const GRAB_TIMEOUT_MS = 3000;

type Grabber = (track: MediaStreamTrack) => Promise<ImageBitmap | VideoFrame | null>;

/** Picks the most reliable way this browser offers to read one frame. */
function pickGrabber(): Grabber | null {
  const w = globalThis as unknown as {
    ImageCapture?: new (t: MediaStreamTrack) => { grabFrame(): Promise<ImageBitmap> };
    MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
  };
  if (w.ImageCapture) {
    const IC = w.ImageCapture;
    return async (track) => new IC(track).grabFrame();
  }
  if (w.MediaStreamTrackProcessor) {
    const P = w.MediaStreamTrackProcessor;
    return async (track) => {
      // Clone so cancelling the reader doesn't end the person's share.
      const clone = track.clone();
      const reader = new P({ track: clone }).readable.getReader();
      try {
        const { value } = await reader.read();
        return value ?? null;
      } finally {
        await reader.cancel().catch(() => {});
        clone.stop();
      }
    };
  }
  return null;
}

/** A video element fallback for browsers with neither API (it must be in the DOM to keep decoding). */
function videoGrabber(stream: MediaStream): Grabber {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.srcObject = stream;
  v.setAttribute("aria-hidden", "true");
  Object.assign(v.style, { position: "fixed", width: "2px", height: "2px", opacity: "0", pointerEvents: "none", left: "0", top: "0" });
  document.body.appendChild(v);
  void v.play().catch(() => {});
  return async () => {
    if (v.readyState < 2) await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
    return createImageBitmap(v);
  };
}

/** Resolves to the frame, or null after ms. A frame that arrives late is closed, not leaked. */
function withDeadline(p: Promise<ImageBitmap | VideoFrame | null>, ms: number): Promise<ImageBitmap | VideoFrame | null> {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => {
      done = true;
      resolve(null);
    }, ms);
    p.then(
      (f) => {
        if (done) f?.close();
        else {
          clearTimeout(t);
          done = true;
          resolve(f);
        }
      },
      () => {
        if (!done) {
          clearTimeout(t);
          done = true;
          resolve(null);
        }
      },
    );
  });
}

function frameSize(f: ImageBitmap | VideoFrame) {
  return "displayWidth" in f ? { w: f.displayWidth, h: f.displayHeight } : { w: f.width, h: f.height };
}

/**
 * True when a frame is (almost) a single flat colour: a black or blank
 * screen. Samples a 32x18 thumbnail, so it costs next to nothing.
 */
export function isBlankPixels(data: Uint8ClampedArray): boolean {
  let sum = 0;
  let sumSq = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += y;
    sumSq += y * y;
  }
  const mean = sum / n;
  const variance = sumSq / n - mean * mean;
  return variance < 4 && (mean < 10 || mean > 250);
}

function canvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

async function encode(c: OffscreenCanvas | HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in c) return c.convertToBlob({ type, quality }).catch(() => null);
  return new Promise((res) => (c as HTMLCanvasElement).toBlob(res, type, quality));
}

export class CaptureEngine {
  private stream: MediaStream;
  private track: MediaStreamTrack;
  private grab: Grabber | null;
  private fallback: Grabber | null = null;
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private busy = false;
  private ended = false;

  constructor(stream: MediaStream) {
    this.stream = stream;
    this.track = stream.getVideoTracks()[0];
    this.grab = pickGrabber();
    this.track.addEventListener("ended", () => (this.ended = true));
  }

  get isEnded() {
    return this.ended || this.track.readyState === "ended";
  }

  /**
   * Calls onTick a few seconds after sharing starts (so the current window is
   * covered, or just after the next one opens if this one is nearly over), then once in every following clock-aligned interval window
   * (9:10-9:20, 9:20-9:30, ...) at a random moment. Runs in a worker so
   * background tabs keep the pace. Matches the server's one-per-window rule.
   */
  schedule(intervalMs: number, onTick: () => void) {
    this.unschedule();
    const src = `const pick=(${pickInWindow.toString()});let t;onmessage=e=>{clearTimeout(t);if(e.data.stop)return;const w=e.data.window;const run=(at)=>{t=setTimeout(()=>{postMessage(0);run(pick(Math.floor(at/w)*w+w,w,Math.random()))},Math.max(0,at-Date.now()))};const now=Date.now(),end=Math.floor(now/w)*w+w;run(end-now>23000?now+3000:end+8000)}`;
    this.workerUrl = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    this.worker = new Worker(this.workerUrl);
    this.worker.onmessage = () => onTick();
    this.worker.postMessage({ window: intervalMs });
  }

  unschedule() {
    this.worker?.postMessage({ stop: true });
    this.worker?.terminate();
    this.worker = null;
    if (this.workerUrl) URL.revokeObjectURL(this.workerUrl);
    this.workerUrl = null;
  }

  /** Takes one capture. Retries a blank frame twice before giving up. */
  async capture(): Promise<CaptureResult> {
    if (this.isEnded) return { ok: false, reason: "ended" };
    if (this.busy) return { ok: false, reason: "error" };
    this.busy = true;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.isEnded) return { ok: false, reason: "ended" };
        const frame = await this.readFrame();
        if (!frame) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        try {
          const { w, h } = frameSize(frame);
          if (!w || !h) continue;
          // Blank check on a tiny thumbnail.
          const probe = canvas(32, 18);
          const pctx = probe.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
          pctx.drawImage(frame as CanvasImageSource, 0, 0, 32, 18);
          if (isBlankPixels(pctx.getImageData(0, 0, 32, 18).data)) {
            await new Promise((r) => setTimeout(r, 700));
            continue;
          }
          const scale = Math.min(1, MAX_WIDTH / w);
          const cw = Math.round(w * scale);
          const ch = Math.round(h * scale);
          const out = canvas(cw, ch);
          const octx = out.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
          octx.drawImage(frame as CanvasImageSource, 0, 0, cw, ch);
          const blob = (await encode(out, "image/webp", 0.72)) ?? (await encode(out, "image/jpeg", 0.72));
          if (!blob) return { ok: false, reason: "error" };
          // A 320 px preview for galleries (WebP only; skipped if unsupported).
          const tw = Math.min(320, cw);
          const tc = canvas(tw, Math.round((ch * tw) / cw));
          (tc.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).drawImage(out as CanvasImageSource, 0, 0, tc.width, tc.height);
          const thumb = await encode(tc, "image/webp", 0.6);
          return { ok: true, blob, thumb: thumb?.type === "image/webp" ? thumb : null, width: cw, height: ch };
        } finally {
          frame.close();
        }
      }
      return { ok: false, reason: "blank" };
    } finally {
      this.busy = false;
    }
  }

  /**
   * Chrome only sends screen frames when the picture changes, so on a still
   * screen a direct grab can wait indefinitely. Give it a deadline, then fall
   * back to a tiny in-page video, which always holds the last frame.
   */
  private async readFrame(): Promise<ImageBitmap | VideoFrame | null> {
    if (this.grab) {
      const frame = await withDeadline(this.grab(this.track), GRAB_TIMEOUT_MS);
      if (frame) return frame;
    }
    this.fallback ??= videoGrabber(this.stream);
    return withDeadline(this.fallback(this.track), GRAB_TIMEOUT_MS);
  }

  stop() {
    this.unschedule();
    this.stream.getTracks().forEach((t) => t.stop());
    document.querySelectorAll("video[aria-hidden='true']").forEach((v) => {
      if ((v as HTMLVideoElement).srcObject === this.stream) v.remove();
    });
    this.ended = true;
  }

  static supported() {
    return typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
  }
}

/**
 * A random moment inside the interval window that contains `from`, at least
 * 20 seconds clear of both edges (so clock differences with the server don't
 * push it into the next window). If there isn't room left in this window, the
 * next one. Self-contained: it also runs inside the capture worker.
 */
export const pickInWindow = (from: number, windowMs: number, r: number): number => {
  const margin = Math.min(20000, windowMs / 4);
  const start = Math.floor(from / windowMs) * windowMs;
  const lo = Math.max(start + margin, from + 2000);
  const hi = start + windowMs - margin;
  if (lo < hi) return lo + r * (hi - lo);
  const next = start + windowMs;
  return next + margin + r * (windowMs - 2 * margin);
};
