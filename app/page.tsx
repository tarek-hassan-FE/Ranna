import type { Metadata } from "next";
import Caller from "./ui/caller";
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
  const params=await searchParams;
  return params.view || params.access ? {robots:{index:false,follow:false}} : {title:"رنّة — إدارة مراكز غسيل السيارات",description:"نظّم استقبال العربيات والغسيل والتسليم، وتابع أداء مركزك وفريقك وشجّع عملاءك يرجعوا مع رنّة. جرّب مجانًا 7 أيام."};
}
export default function Home(){return <Caller/>;}
