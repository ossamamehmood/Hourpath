"use client";
import { useRef, useState } from "react";
import { Play } from "lucide-react";

/**
 * The HourPath film: poster first (nothing downloads until someone presses
 * play), then the video with sound, native controls and captions.
 */
export function Film() {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const start = () => {
    const v = video.current;
    if (!v) return;
    setStarted(true);
    v.controls = true;
    void v.play().catch(() => {});
  };

  return (
    <figure className="relative overflow-hidden rounded-[28px] border border-line bg-[var(--ink-50)] shadow-[0_40px_90px_-50px_rgba(11,12,10,.45)]">
      <video
        ref={video}
        className="block aspect-video w-full"
        poster="/film/hourpath-film-poster.jpg"
        preload="none"
        playsInline
        aria-label="HourPath film, 54 seconds, with voiceover"
      >
        <source src="/film/hourpath-film.mp4" type="video/mp4" />
        <track kind="captions" src="/film/hourpath-film.vtt" srcLang="en" label="English" default={false} />
      </video>
      {!started && (
        <button
          type="button"
          onClick={start}
          className="group absolute inset-0 flex items-end justify-start p-3 focus-visible:outline-none sm:p-7"
          aria-label="Play the HourPath film, 54 seconds, with sound"
        >
          <span className="flex items-center gap-2.5 rounded-full bg-[var(--ink-950)] py-1.5 pl-1.5 pr-4 text-[13px] font-medium sm:gap-3 sm:py-2.5 sm:pl-2.5 sm:pr-6 sm:text-[15px] text-[var(--ink-50)] shadow-[0_18px_40px_-14px_rgba(11,12,10,.6)] transition duration-300 group-hover:scale-[1.04] group-focus-visible:ring-4 group-focus-visible:ring-[var(--signal-500)] group-active:scale-[0.98]">
            <span className="grid h-8 w-8 place-items-center rounded-full sm:h-11 sm:w-11 bg-[var(--signal-500)] text-[var(--ink-950)]">
              <Play className="ml-0.5 h-4 w-4 sm:h-5 sm:w-5" fill="currentColor" aria-hidden />
            </span>
            Watch the film
            <span className="font-mono text-[12px] tabular sm:text-[13px] text-[color-mix(in_oklab,var(--ink-50)_60%,transparent)]">0:54</span>
          </span>
        </button>
      )}
    </figure>
  );
}
