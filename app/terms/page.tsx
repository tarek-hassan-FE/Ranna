import type { Metadata } from "next";
import LegalPage from "../ui/legal-page";
export const metadata: Metadata = { title: "شروط الاستخدام | Ranna", description: "شروط تجربة رنّة واستخدام الحسابات والتذاكر والباقات · Ranna pilot terms of use." };
export default async function Terms({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <LegalPage kind="terms" english={params.lang === "en"}/>;
}
