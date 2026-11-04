import {z} from "../../../lib/validation.ts";
import {query} from "../../../lib/http-security";
import {failure} from "../../../lib/server";
export function GET(request: Request) {try {
  query(request,z.strictObject({kind:z.enum(["ticket","guest"]).optional(),id:z.string().uuid().optional(),access:z.string().min(1).max(1024).optional()}).refine(p=>Object.keys(p).length===0||Boolean(p.kind&&p.id&&p.access)));
  return Response.json({
    id: "/", lang: "ar", dir: "rtl", name: "Ranna", short_name: "Ranna", description: "تابع طلبك ودورك من موبايلك.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#f9fafb", theme_color: "#0c111d",
    icons: [
      { src: "/icons/ranna-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/ranna-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/ranna-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}catch(error){return failure(error,{route:"/api/manifest"});}}
