import {redirect,notFound} from "next/navigation";
import type {Metadata} from "next";
import {creatorContext} from "../../../lib/creator";
import {HttpError} from "../../../lib/server";
import CreatorPricing from "../../ui/creator-pricing";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"رنّة · الباقات والأسعار والخصومات",robots:{index:false,follow:false}};
export default async function PricingPage(){
  try{await creatorContext(true);}catch(e){if(e instanceof HttpError&&e.status===401)redirect('/auth?next=creator');if(e instanceof HttpError&&e.status===403)notFound();throw e;}
  return <CreatorPricing/>;
}
