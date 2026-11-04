import { z } from "./validation.ts";

// Stable identifiers, never arbitrary SVG/HTML or remote image URLs.
export const serviceIcons = ["wash", "interior", "vacuum", "polish", "ceramic", "wheels", "engine", "glass", "steam", "full"] as const;
export const servicePackageSchema = z.strictObject({
  id:z.string().uuid(), title:z.string().trim().min(1).max(80),
  icon:z.enum(serviceIcons), price:z.number().int().min(0).max(10000000), active:z.boolean(),
});
export const serviceCatalogSchema = z.array(servicePackageSchema).max(30).refine(items=>new Set(items.map(i=>i.id)).size===items.length,"Duplicate service IDs");
export type ServicePackage = z.infer<typeof servicePackageSchema>;
export type ServiceCatalog = { revision:number; items:ServicePackage[] };
export const serviceRequestSchema = z.strictObject({
  revision:z.number().int().nonnegative(), ids:z.array(z.string().uuid()).max(30).refine(ids=>new Set(ids).size===ids.length,"Duplicate services"),
  note:z.string().trim().max(500),
});
export type ServiceRequest = z.infer<typeof serviceRequestSchema>;
export type ServiceSelection = { items:Omit<ServicePackage,"active">[]; total:number; currency:"EGP"; note:string };
export function selectServices(business:{servicesEnabled?:boolean;services?:ServiceCatalog},request?:ServiceRequest):ServiceSelection|undefined {
  if(!request)return undefined;
  if(!business.servicesEnabled)throw new Error("Service packages are unavailable. Refresh and try again. باقات الخدمات متوقفة؛ حدّث الصفحة وحاول تاني.");
  if(request.revision!==(business.services?.revision??0))throw new Error("Services or prices changed. Refresh to review them before confirming. الخدمات أو الأسعار اتغيّرت؛ حدّث الصفحة وراجعها قبل التأكيد.");
  const items=request.ids.map(id=>{
    const item=business.services?.items.find(i=>i.id===id&&i.active);
    if(!item)throw new Error("A selected service is unavailable. إحدى الخدمات المختارة غير متاحة.");
    const {active,...saved}=item;void active;return saved;
  });
  return {items,total:items.reduce((sum,i)=>sum+i.price,0),currency:"EGP",note:request.note};
}
export function servicePrice(price:number){return (price/100).toLocaleString("en-GB",{minimumFractionDigits:0,maximumFractionDigits:2});}
