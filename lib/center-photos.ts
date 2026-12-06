import { z } from "./validation.ts";

export const photoScope = z.enum(["center","branch","logo"]);
export type PhotoScope = z.infer<typeof photoScope>;
export type CenterPhotos = Record<"center"|"branch", string | null> & { logo?: string | null };
export const photoTypes = ["image/jpeg","image/png","image/webp"] as const;
export const photoUploadLimit = 3 * 1024 * 1024;
export const photoStorageLimit = 300 * 1024;
export const publicPhotoUrl = (id:string) => "/api/center-photo?" + new URLSearchParams({id});

export function photoResponse(bytes:Uint8Array, cacheControl:string) {
  return new Response(new Uint8Array(bytes),{headers:{
    "Content-Type":"image/webp",
    "Cache-Control":cacheControl,
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer",
  }});
}
