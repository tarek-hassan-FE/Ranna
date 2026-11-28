import type { Metadata } from "next";
import PartnerLanding from "../ui/partner-landing";
export const metadata: Metadata = {
  title: "رنّة للشركاء — دير مغسلتك من الاستقبال للتسليم",
  description: "مع رنّة تقدر تسجّل العربيات، وتتابع الغسيل، وتعرف أنهي عربية جاهزة للتسليم. اعمل حساب لمغسلتك وجرّب ٧ أيام بعد الموافقة.",
};
export default function Partners(){return <PartnerLanding/>;}
