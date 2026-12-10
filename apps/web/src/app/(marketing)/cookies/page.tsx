import type { Metadata } from "next";
import { InfoPage, infoMetadata } from "@/components/info-page";

export const metadata: Metadata = infoMetadata("cookies");

export default function Page() {
  return <InfoPage page="cookies" />;
}
