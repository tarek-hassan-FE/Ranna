import type { Metadata } from "next";
import Caller from "./ui/caller";
const one=(value:string|string[]|undefined)=>typeof value==="string"?value:undefined;
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
  const params=await searchParams;
  const view=one(params.view),id=one(params.id),access=one(params.access);
  // Server-render the ticket's own manifest: iPhone reads it when the guest adds the page to the Home Screen,
  // so the installed app reopens this ticket instead of the landing page.
  const manifest=(view==="ticket"||view==="guest")&&id&&/^[0-9a-f-]{36}$/i.test(id)&&access&&access.length<=1024?`/api/manifest?kind=${view}&id=${encodeURIComponent(id)}&access=${encodeURIComponent(access)}`:undefined;
  return params.view || params.access ? {robots:{index:false,follow:false},...manifest?{manifest}:{}} : {};
}
export default function Home(){return <Caller/>;}
