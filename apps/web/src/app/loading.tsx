import { BrandMark } from "@/components/ui";

export default function Loading() {
  return (
    <div className="grid min-h-svh place-items-center bg-bg">
      <div className="flex flex-col items-center gap-3">
        <BrandMark className="h-10 w-10 animate-pulse" />
        <p className="text-xs text-faint">Loading…</p>
      </div>
    </div>
  );
}
