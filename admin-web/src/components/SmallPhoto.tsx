"use client";

import { useState } from "react";

// Must match PHOTO_WIDTH and OWN_PHOTO in the server's small-photo.ts and "images" in its vercel.json.
const WIDTH = { list: 480, full: 1080 } as const;
const OWN_PHOTO = /^https:\/\/pub-29ae2f4344894a4bb136efd5be978924\.r2\.dev\/(?:(?:product|avatar|cover|review)\/[^?#]+|seed-[^/?#]+)$/;
const SERVER = (process.env.NEXT_PUBLIC_API_URL || "https://ekiapp-backend.vercel.app/api").replace(/\/api\/?$/, "");

/** Downloads a small copy of an uploaded photo, or the original when the copy can't be loaded. */
export function SmallPhoto({ src, alt, size = "list", className }: { src: string; alt: string; size?: keyof typeof WIDTH; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const small = OWN_PHOTO.test(src) && failed !== src ? `${SERVER}/_vercel/image?url=${encodeURIComponent(src)}&w=${WIDTH[size]}&q=75` : null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={small ?? src} alt={alt} className={className} loading="lazy" decoding="async" onError={small ? () => setFailed(src) : undefined} />;
}
