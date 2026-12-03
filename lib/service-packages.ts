import { z } from "./validation.ts";
import { digits } from "./vehicle.ts";

export function parseServicePrice(value: string) {
  const raw = digits(value).trim().replace("٫", ".");
  return /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : NaN;
}

// Stable identifiers, never arbitrary SVG/HTML or remote image URLs.
export const serviceIcons = ["wash", "interior", "vacuum", "polish", "ceramic", "wheels", "engine", "glass", "steam", "full"] as const;
export const servicePackageSchema = z.strictObject({
  id:z.string().uuid(), title:z.string().trim().min(1).max(80),
  categoryId:z.string().uuid().optional(), icon:z.enum(serviceIcons), price:z.number().int().min(0).max(10000000), active:z.boolean(), passEligible:z.boolean().optional(),
  // What the service costs the center, in piastres. Owner only: never in a visit, guest page, staff view or station phone.
  cost:z.number().int().min(0).max(10000000).optional(),
});
export const serviceCatalogSchema = z.array(servicePackageSchema).max(30).refine(items=>new Set(items.map(i=>i.id)).size===items.length,"Duplicate service IDs");
export type ServicePackage = z.infer<typeof servicePackageSchema>;
export const serviceCategorySchema = z.strictObject({
  id: z.string().uuid(), ar: z.string().trim().min(1).max(60), en: z.string().trim().max(60),
});
export const serviceCategoriesSchema = z.array(serviceCategorySchema).max(20)
  .refine(categories => new Set(categories.map(category => category.id)).size === categories.length, "Duplicate categories");
export const hiddenServicesSchema = z.array(z.string().uuid()).max(30)
  .refine(ids => new Set(ids).size === ids.length, "Duplicate services");
export type ServiceCategory = z.infer<typeof serviceCategorySchema>;
export type ServiceCatalog = { revision:number; items:ServicePackage[]; categories?:ServiceCategory[]; hiddenIds?:string[] };

export function publicCatalog(catalog?: ServiceCatalog): ServiceCatalog {
  return { revision: catalog?.revision ?? 0, items: (catalog?.items ?? [])
    .filter(item => item.active && !catalog?.hiddenIds?.includes(item.id))
    .map(({id,title,icon,price,categoryId})=>({id,title,icon,price,categoryId,active:true})),
    categories: catalog?.categories?.map(({id,ar,en})=>({id,ar,en})) };
}

export function passSaleServices(catalog?: ServiceCatalog) {
  const eligible = new Set(catalog?.items.filter(item => item.passEligible && item.price > 0).map(item => item.id));
  return publicCatalog(catalog).items.filter(item => eligible.has(item.id));
}

export function groupServices(catalog?: ServiceCatalog) {
  const items=publicCatalog(catalog).items;
  const categories=catalog?.categories ?? [];
  const groups=categories.map(category => ({ category, items: items.filter(item => item.categoryId===category.id) }));
  const ungrouped=items.filter(item => !categories.some(category => category.id===item.categoryId));
  return [...groups.filter(group => group.items.length), ...(ungrouped.length ? [{ category:undefined,items:ungrouped }] : [])];
}
export const serviceRequestSchema = z.strictObject({
  revision:z.number().int().nonnegative(), ids:z.array(z.string().uuid()).max(30).refine(ids=>new Set(ids).size===ids.length,"Duplicate services"),
  note:z.string().trim().max(500),
});
export type ServiceRequest = z.infer<typeof serviceRequestSchema>;
export type ServiceSelection = { items:Omit<ServicePackage,"active"|"cost">[]; total:number; currency:"EGP"; note:string };
export function selectServices(business:{servicesEnabled?:boolean;services?:ServiceCatalog},request?:ServiceRequest):ServiceSelection|undefined {
  if(!request)return undefined;
  if(!business.servicesEnabled)throw new Error("Service packages are unavailable. Refresh and try again. باقات الخدمات متوقفة؛ حدّث الصفحة وحاول تاني.");
  if(request.revision!==(business.services?.revision??0))throw new Error("Services or prices changed. Refresh to review them before confirming. الخدمات أو الأسعار اتغيّرت؛ حدّث الصفحة وراجعها قبل التأكيد.");
  const items=request.ids.map(id=>{
    const item=publicCatalog(business.services).items.find(i=>i.id===id);
    if(!item)throw new Error("A selected service is unavailable. إحدى الخدمات المختارة غير متاحة.");
    const {active,...saved}=item;void active;return saved;
  });
  return {items,total:items.reduce((sum,i)=>sum+i.price,0),currency:"EGP",note:request.note};
}
export function servicePrice(price:number){return (price/100).toLocaleString("en-GB",{minimumFractionDigits:0,maximumFractionDigits:2});}
