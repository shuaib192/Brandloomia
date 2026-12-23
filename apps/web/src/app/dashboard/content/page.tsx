"use client";

import { useState } from "react";
import { PageHeader } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";
import { collections } from "./collections";
import { ContentManager } from "./content-manager";

export default function ContentPage() {
  const [active, setActive] = useState(collections[0]);

  return (
    <div className="space-y-6">
      <PageHeader title="Content" description="Blog posts and the lists your site sections show. Publish your site to show changes to lists." />
      <div className="flex gap-1 overflow-x-auto" role="group" aria-label="Content type">
        {collections.map((collection) => (
          <button
            key={collection.key}
            type="button"
            aria-pressed={collection.key === active.key}
            onClick={() => setActive(collection)}
            className={cn(
              "shrink-0 rounded-full px-4 py-2 text-sm transition-colors",
              collection.key === active.key ? "bg-white/10 text-fg" : "text-muted hover:text-fg",
            )}
          >
            {collection.label}
          </button>
        ))}
      </div>
      <ContentManager key={active.key} collection={active} />
    </div>
  );
}
