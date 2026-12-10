import type { Metadata } from "next";
import { InfoPage, infoMetadata } from "@/components/info-page";

export const metadata: Metadata = infoMetadata("about");

export default function Page() {
  return <InfoPage page="about" />;
}
