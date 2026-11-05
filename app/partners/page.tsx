import type { Metadata } from "next";
import PartnerLanding from "../ui/partner-landing";
export const metadata: Metadata = {
  title: "رنّة للشركاء — وصّل مركز غسيلك بعملاءك",
  description: "انضم لشبكة رنّة: عرّف العملاء بمركز غسيلك، ونظّم الزيارات والفريق، وقدّم خدمات وولاء وعروض تشجّعهم يرجعوا. تجربة 7 أيام بدعوة للمالك.",
};
export default function Partners(){return <PartnerLanding/>;}
