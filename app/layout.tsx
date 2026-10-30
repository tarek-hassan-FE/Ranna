import type { Metadata } from "next";
import "./globals.css";
import "./responsive.css";
import "./design-tokens.css";
import "./ui/ranna-fonts.css";
import "./ranna-theme.css";
import "./ui/vehicle.css";

export const metadata: Metadata = {
  title: "Ranna — Your counter, calmer.",
  description: "Bilingual queue and pickup management for businesses. Connect check-in, your service team, customer tickets, and waiting lists.",
  manifest: "/api/manifest",
  appleWebApp: { capable: true, title: "Ranna", statusBarStyle: "default" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/icons/ranna-192.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
