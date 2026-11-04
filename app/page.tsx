import type { Metadata } from "next";
import Caller from "./ui/caller";
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
  const params=await searchParams;
  return params.view || params.access ? {robots:{index:false,follow:false}} : {title:"رنّة — صلة وصل بينك وبين مركز غسيلك",description:"رنّة بتقرّب مراكز غسيل السيارات من عملائها: خدمات واضحة، زيارة أسهل، متابعة مباشرة وعروض تشجّع على الرجوع. جرّب مجانًا 7 أيام."};
}
export default function Home(){return <Caller/>;}
