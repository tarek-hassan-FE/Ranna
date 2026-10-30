import type { Metadata } from "next";
import LegalPage from "../ui/legal-page";
export const metadata: Metadata = { title: "سياسة الخصوصية | Ranna", description: "بيانات الزيارات والحسابات والكوكيز والخصوصية في رنّة · Ranna privacy notice." };
export default async function Privacy({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <LegalPage kind="privacy" english={params.lang === "en"}/>;
}
