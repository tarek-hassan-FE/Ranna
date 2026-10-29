export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind");
  const id = params.get("id");
  const access = params.get("access");
  const start = (kind === "ticket" || kind === "guest") && id && id.length <= 100 && access && access.length <= 1024 ? `/?view=${kind}&id=${encodeURIComponent(id)}&access=${encodeURIComponent(access)}` : "/";
  return Response.json({
    id: start, name: "Ranna · Your ticket", short_name: "Ranna", description: "Your order, without the wait at the counter.",
    start_url: start, scope: "/", display: "standalone", background_color: "#f9fafb", theme_color: "#0c111d",
    icons: [{ src: "/icons/ranna-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icons/ranna-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
