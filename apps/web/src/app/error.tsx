"use client";

import { BrandMark, Button } from "@/components/ui";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden bg-bg px-6 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/3 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(217,90,48,0.16),transparent)] blur-3xl" />
        <div className="absolute inset-0 bg-grid mask-radial opacity-30" />
      </div>
      <div className="max-w-md">
        <div className="mx-auto flex w-fit items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.05rem] font-semibold tracking-tight text-fg">
            Brandloomia
          </span>
        </div>
        <p className="mt-8 font-serif text-6xl italic text-gradient">Oops</p>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-fg">
          Something went wrong.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The page hit an unexpected error. Try again — if it keeps happening, contact
          support.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-[11px] text-faint">Reference: {error.digest}</p>
        ) : null}
        <div className="mt-8 flex justify-center gap-3">
          <Button onClick={reset}>Try again</Button>
          <Button variant="secondary" href="/">
            Back home
          </Button>
        </div>
      </div>
    </div>
  );
}
