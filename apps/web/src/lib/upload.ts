// Direct-to-storage upload (docs/architecture/MEDIA-STORAGE.md#upload-flow-direct-to-storage).
import type { MediaAssetResponse, UploadTicket } from "@brandloomia/shared";
import { apiFetch } from "@/lib/api";

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif";
const MAX_BYTES = 10 * 1024 * 1024;

export async function uploadImage(file: File, alt?: string): Promise<MediaAssetResponse> {
  if (!IMAGE_ACCEPT.split(",").includes(file.type)) throw new Error("Use a JPG, PNG, WebP, AVIF or GIF picture.");
  if (file.size > MAX_BYTES) throw new Error("Pictures can be up to 10 MB.");
  const ticket = await apiFetch<UploadTicket>("/media/uploads", {
    method: "POST",
    body: { filename: file.name, mime: file.type, bytes: file.size, ...(alt ? { alt: alt.slice(0, 200) } : {}) },
  });
  const put = await fetch(ticket.upload.url, { method: "PUT", headers: ticket.upload.headers, body: file });
  if (!put.ok) throw new Error("The upload didn't finish. Please try again.");
  let asset = await apiFetch<MediaAssetResponse>(`/media/uploads/${ticket.asset.id}/complete`, { method: "POST" });
  // The worker resizes images; publishing needs them ready.
  for (let tries = 0; asset.status === "pending" && tries < 30; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    asset = await apiFetch<MediaAssetResponse>(`/media/${ticket.asset.id}`);
  }
  if (asset.status !== "ready") throw new Error("We couldn't process that picture. Try another one.");
  return asset;
}
