import type { Metadata } from "next";
import Caller from "./ui/caller";
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
  const params=await searchParams;
  return params.view || params.access ? {robots:{index:false,follow:false}} : {title:"رنّة — اكتشف مراكز الغسيل وتابع عربيتك",description:"اكتشف مراكز الغسيل والخدمات والأسعار والتقييمات، وخطّط لزيارتك وتابع عربيتك. لأصحاب المراكز: انضم لرنّة ونظّم الزيارات والفريق والولاء."};
}
export default function Home(){return <Caller/>;}
