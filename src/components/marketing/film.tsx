"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";

type State = "idle" | "playing" | "paused" | "ended";

/**
 * The HourPath film. Poster first (nothing downloads until someone presses
 * play), then the video with sound and one control: play / pause. The control
 * fades out while the film plays and comes back on hover, focus or pause, so
 * nothing covers the picture. Clicking the picture also plays and pauses.
 */
export function Film() {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("idle");
  const [awake, setAwake] = useState(true);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  // While playing, hide the control after a moment without pointer movement.
  const wake = () => {
    setAwake(true);
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => setAwake(false), 1600);
  };
  useEffect(
    () => () => {
      if (idle.current) clearTimeout(idle.current);
    },
    [],
  );

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      void v.play().catch(() => setState("paused"));
      wake();
    } else {
      v.pause();
    }
  };

  const playing = state === "playing";
  const showControl = !playing || awake;
  const label =
    state === "idle" ? "Play the HourPath film, 54 seconds, with sound" : playing ? "Pause the film" : state === "ended" ? "Watch the film again" : "Play the film";

  return (
    <figure
      className="group/film relative overflow-hidden rounded-[28px] border border-line bg-[var(--ink-50)] shadow-[0_40px_90px_-50px_rgba(11,12,10,.45)]"
      onPointerMove={playing ? wake : undefined}
    >
      <video
        ref={video}
        className="block aspect-video w-full cursor-pointer"
        poster="/film/hourpath-film-poster.jpg"
        preload="none"
        playsInline
        disablePictureInPicture
        aria-label="HourPath film, 54 seconds, with voiceover"
        onClick={toggle}
        onPlay={() => {
          setState("playing");
          wake();
        }}
        onPause={(e) => {
          if (!e.currentTarget.ended) setState("paused");
        }}
        onEnded={() => setState("ended")}
      >
        <source src="/film/hourpath-film.mp4" type="video/mp4" />
        <track kind="captions" src="/film/hourpath-film.vtt" srcLang="en" label="English" />
      </video>

      <button
        type="button"
        onClick={toggle}
        onFocus={wake}
        aria-label={label}
        className={cn(
          "absolute bottom-3 left-3 flex items-center gap-2.5 rounded-full bg-[var(--ink-950)] text-[var(--ink-50)] shadow-[0_18px_40px_-14px_rgba(11,12,10,.6)] transition-[opacity,transform] duration-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--signal-500)] active:scale-[0.97] sm:bottom-7 sm:left-7",
          state === "idle" ? "py-1.5 pl-1.5 pr-4 text-[13px] font-medium sm:gap-3 sm:py-2.5 sm:pl-2.5 sm:pr-6 sm:text-[15px]" : "p-1.5 sm:p-2",
          showControl
            ? "opacity-100"
            : "pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100",
        )}
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--signal-500)] text-[var(--ink-950)] sm:h-11 sm:w-11">
          {playing ? (
            <Pause className="h-4 w-4 sm:h-5 sm:w-5" fill="currentColor" aria-hidden />
          ) : state === "ended" ? (
            <RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
          ) : (
            <Play className="ml-0.5 h-4 w-4 sm:h-5 sm:w-5" fill="currentColor" aria-hidden />
          )}
        </span>
        {state === "idle" && (
          <>
            Watch the film
            <span className="font-mono text-[12px] tabular text-[color-mix(in_oklab,var(--ink-50)_60%,transparent)] sm:text-[13px]">0:54</span>
          </>
        )}
      </button>
    </figure>
  );
}
