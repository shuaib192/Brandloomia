import { BrandMark, Button } from "@/components/ui";

export default function NotFound() {
  return (
    <div id="main-content" className="relative grid min-h-svh place-items-center overflow-hidden bg-bg px-6 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/3 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(217,90,48,0.16),transparent)] blur-3xl" />
        <div className="absolute inset-0 bg-grid mask-radial opacity-30" />
      </div>
      <div className="max-w-md">
        <div className="mx-auto flex w-fit items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.05rem] font-semibold tracking-tight text-fg">Brandloomia</span>
        </div>
        <p className="mt-8 font-serif text-7xl italic text-gradient">404</p>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-fg">
          This page took a wrong turn.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The link may be broken, or the page may have moved. Let&apos;s get you back on track.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Button href="/">Back home</Button>
          <Button variant="secondary" href="/dashboard">
            Go to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
