import type { Metadata } from "next";
import { InfoPage, infoMetadata } from "@/components/info-page";

export const metadata: Metadata = infoMetadata("careers");

export default function Page() {
  return <InfoPage page="careers" />;
}
