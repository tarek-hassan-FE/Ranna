import { Agentation } from "agentation";
import { readPlanPricing } from "../lib/plan-pricing-server";
import { PlanPricingProvider } from "./ui/plan-pricing-context";
import { DialogProvider } from "./ui/confirm-dialog";
import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
import "./responsive.css";
import "./design-tokens.css";
import "./ui/ranna-fonts.css";
import "./ranna-theme.css";
import "./ui/vehicle.css";
import "./ui/workspace-mobile.css";
import "./ui/settings-pages.css";
import "./ui/system.css";
import "./ui/doodles.css";
import "./ui/guest-ticket.css";

export const metadata: Metadata = {
  title: "رنّة — تنظيم الانتظار والاستلام",
  description: "نظّم انتظار عملائك وخدمة العربيات والاستلام مع رنّة.",
  manifest: "/api/manifest",
  appleWebApp: { capable: true, title: "Ranna", statusBarStyle: "default" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/icons/ranna-192.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  const pricing = await readPlanPricing();
  return (
    <html lang="ar" dir="rtl">
      <body className="antialiased">
        <PlanPricingProvider value={pricing}>
          <DialogProvider>{children}</DialogProvider>
        </PlanPricingProvider>
        {process.env.NODE_ENV === "development" && <Agentation />}
      </body>
    </html>
  );
}
