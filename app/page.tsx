import type { Metadata } from "next";
import Caller from "./ui/caller";
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}):Promise<Metadata>{
  const params=await searchParams;
  return params.view || params.access ? {robots:{index:false,follow:false}} : {};
}
export default function Home(){return <Caller/>;}
