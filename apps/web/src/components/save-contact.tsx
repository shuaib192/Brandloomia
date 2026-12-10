"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";

export function SaveContact({
  name,
  role,
  company,
  email,
  phone,
  website,
}: {
  name: string;
  role: string;
  company: string;
  email: string;
  phone: string;
  website: string;
}) {
  function save() {
    const card = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${name}`,
      `ORG:${company}`,
      `TITLE:${role}`,
      `EMAIL:${email}`,
      `TEL:${phone}`,
      `URL:https://${website}`,
      "END:VCARD",
    ].join("\n");
    const blob = new Blob([card], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name.replace(/\s+/g, "-").toLowerCase()}.vcf`;
    link.click();
    URL.revokeObjectURL(url);
    toast("Contact added to your downloads", "success");
  }

  return (
    <Button onClick={save} className="w-full">
      <Download className="h-4 w-4" />
      Save contact
    </Button>
  );
}
