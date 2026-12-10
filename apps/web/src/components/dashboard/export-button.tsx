"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";
import { downloadCSV } from "@/lib/download";

export function ExportButton({
  filename,
  rows,
  label = "Export",
}: {
  filename: string;
  rows: Record<string, unknown>[];
  label?: string;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => {
        if (!rows.length) {
          toast("Nothing to export yet", "info");
          return;
        }
        downloadCSV(filename, rows);
        toast("Report exported", "success");
      }}
    >
      <Download className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}
