import type { ImageURISource } from "react-native";
import { API_BASE_URL } from "../services/api/config";

export type PhotoSize = "list" | "full";

// Must match PHOTO_WIDTH in the server's small-photo.ts and "images" in its vercel.json.
const WIDTH: Record<PhotoSize, number> = { list: 480, full: 1080 };

/** Public photos in Eki's upload store. Chat, identity and dispute files are left out. */
const OWN_PHOTO = /^https:\/\/pub-29ae2f4344894a4bb136efd5be978924\.r2\.dev\/(?:(?:product|avatar|cover|review)\/[^?#]+|seed-[^/?#]+)$/;

/** A small copy of an uploaded photo, or null when there isn't one and the photo is used as it is. */
export function smallPhoto(uri: string, size: PhotoSize): (ImageURISource & { uri: string }) | null {
  if (!OWN_PHOTO.test(uri)) return null;
  return {
    uri: `${API_BASE_URL.replace(/\/+$/, "")}/_vercel/image?url=${encodeURIComponent(uri)}&w=${WIDTH[size]}&q=75`,
    // Phones don't say they can show WebP. Without this they get a much larger PNG.
    headers: { Accept: "image/webp,image/*;q=0.8" },
    // A photo never changes at its address, so a phone that has it doesn't ask again.
    cache: "force-cache",
  };
}
