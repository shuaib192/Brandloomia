"use client";

import { useEffect, useState, type ReactNode } from "react";

const SECONDS = 6;

export function HeroSlider({ slides }: { slides: ReactNode[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const go = (next: number) => setActive((next + slides.length) % slides.length);
  // The preview can redraw with fewer slides than before.
  const shown = Math.min(active, slides.length - 1);

  useEffect(() => {
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % slides.length), SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [active, paused, slides.length]);

  const arrow = "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-xl text-white backdrop-blur transition hover:bg-black/60";

  return (
    <div
      className="relative overflow-hidden"
      aria-roledescription="carousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="flex transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${shown * 100}%)` }}>
        {slides.map((slide, index) => (
          <div key={index} className="flex w-full shrink-0" inert={index !== shown}>
            {slide}
          </div>
        ))}
      </div>
      <button type="button" aria-label="Previous slide" className={`${arrow} left-3`} onClick={() => go(shown - 1)}>
        ‹
      </button>
      <button type="button" aria-label="Next slide" className={`${arrow} right-3`} onClick={() => go(shown + 1)}>
        ›
      </button>
      <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-2">
        {slides.map((_, index) => (
          <button
            key={index}
            type="button"
            aria-label={`Show slide ${index + 1}`}
            aria-current={index === shown}
            onClick={() => go(index)}
            className={`h-2.5 rounded-full bg-white shadow ring-1 ring-black/20 transition-all ${index === shown ? "w-7" : "w-2.5 opacity-60"}`}
          />
        ))}
      </div>
    </div>
  );
}
