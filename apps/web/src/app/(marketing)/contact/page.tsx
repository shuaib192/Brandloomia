import type { Metadata } from "next";
import { InfoPage, infoMetadata } from "@/components/info-page";

export const metadata: Metadata = infoMetadata("contact");

export default function Page() {
  return <InfoPage page="contact" />;
}
