"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Camera, CameraOff, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { useClientValue } from "@/lib/use-client-value";

function captureSupported() {
  return Boolean(navigator.mediaDevices?.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
}

/**
 * Consent-based browser screen capture.
 * What a website can and cannot do is documented in
 * docs/SCREENSHOT_AND_MONITORING_LIMITATIONS.md. In short:
 *  - capture only starts after the person clicks "Share screen" and picks a
 *    screen, window or tab in the browser's own picker (getDisplayMedia)
 *  - the browser shows its own "sharing" indicator the whole time
 *  - a frame is taken every N minutes only while the timer runs (not paused)
 *  - closing the tab, clicking "Stop sharing", or stopping capture ends it
 *  - no keystrokes, clicks, typed text, audio or URLs are recorded
 */
export function CaptureControl({ slug, intervalMinutes, timerRunning }: { slug: string; intervalMinutes: number; timerRunning: boolean }) {
  const supported = useClientValue(captureSupported, true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [last, setLast] = useState<Date | null>(null);
  const [count, setCount] = useState(0);
  const video = useRef<HTMLVideoElement | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const running = useRef(timerRunning);
  useEffect(() => {
    running.current = timerRunning;
  }, [timerRunning]);
  const { toast } = useToast();

  const stop = useCallback(() => {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, [stream]);

  const capture = useCallback(async () => {
    const v = video.current;
    if (!v || !running.current || v.videoWidth === 0) return;
    const scale = Math.min(1, 1280 / v.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.6));
    if (!blob) return;
    const fd = new FormData();
    fd.append("image", blob, "capture.jpg");
    fd.append("width", String(canvas.width));
    fd.append("height", String(canvas.height));
    const r = await fetch(`/api/w/${slug}/captures`, { method: "POST", body: fd }).catch(() => null);
    if (r?.ok) {
      setLast(new Date());
      setCount((c) => c + 1);
    } else if (r && r.status !== 409) {
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      toast({ tone: "error", title: j.error ?? "A capture couldn't be saved." });
    }
  }, [slug, toast]);

  const begin = async () => {
    setConsentOpen(false);
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: false });
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.srcObject = s;
      await v.play();
      video.current = v;
      setStream(s);
      // The person can end sharing from the browser's own UI at any time.
      s.getVideoTracks()[0]?.addEventListener("ended", () => {
        setStream(null);
        if (timer.current) clearInterval(timer.current);
        toast({ tone: "info", title: "Screen sharing ended. No more captures will be taken." });
      });
      setTimeout(() => void capture(), 3000);
      timer.current = setInterval(() => void capture(), intervalMinutes * 60_000);
    } catch {
      toast({ tone: "info", title: "Screen sharing wasn't started." });
    }
  };

  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  const active = Boolean(stream);
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm",
        active ? "border-[color-mix(in_oklab,var(--coral-500)_40%,transparent)] bg-danger-soft" : "border-line bg-raised",
      )}
      role="status"
    >
      {active ? (
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-[var(--coral-500)] opacity-60" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-[var(--coral-500)]" />
        </span>
      ) : (
        <Camera className="h-4 w-4 text-subtle" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{active ? "Screen capture is on" : "Optional screen capture"}</p>
        <p className="text-xs text-muted">
          {!supported
            ? "Your browser doesn't support screen sharing here. This is optional."
            : active
              ? `${timerRunning ? `A frame every ${intervalMinutes} min while your timer runs.` : "Paused: nothing is captured while the timer is stopped or paused."} ${count} saved${last ? `, last at ${last.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}.`
              : `Your workspace allows captures every ${intervalMinutes} minutes while you track. Nothing is captured unless you share your screen.`}
        </p>
      </div>
      <Link href={`/app/${slug}/captures`} className="text-xs text-muted underline-offset-4 hover:text-fg hover:underline">
        Your captures
      </Link>
      {supported &&
        (active ? (
          <Button size="sm" variant="secondary" icon={<CameraOff className="h-4 w-4" />} onClick={stop}>
            Stop sharing
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setConsentOpen(true)}>
            Share screen
          </Button>
        ))}
      <Dialog open={consentOpen} onClose={() => setConsentOpen(false)} title="Before you share your screen" size="md">
        <div className="grid gap-4 text-sm">
          <ul className="grid gap-2.5 text-muted">
            {[
              `A still image is taken every ${intervalMinutes} minutes, only while your timer is running and not paused.`,
              "Your browser asks which screen, window or tab to share, and shows that it's sharing the whole time.",
              "No keystrokes, clicks, typed text, audio, or browsing history are recorded.",
              "Images are encrypted, kept for your workspace's retention period, and visible only to you and workspace admins.",
              "You can stop at any time, and you can delete your own captures.",
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setConsentOpen(false)}>Not now</Button>
            <Button onClick={() => void begin()}>I understand, choose what to share</Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
