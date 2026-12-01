import { z } from "../../../lib/validation";
import { context, failure, json, readBodyBytes } from "../../../lib/server";
import { HttpError, query, validateMutationOrigin } from "../../../lib/http-security";
import { photoScope, photoTypes, photoUploadLimit, photoResponse } from "../../../lib/center-photos";
import { optimizeCenterPhoto } from "../../../lib/photo-processing";
import { rateLimit } from "../../../lib/rate-limit";

const previewQuery=z.union([z.strictObject({}),z.strictObject({
  scope:photoScope,id:z.string().uuid(),branch:z.string().uuid().optional(),
})]);
const mutationQuery=z.strictObject({scope:photoScope,expected:z.union([z.string().uuid(),z.literal("none")])});

async function owner(request:Request,branch?:string) {
  const ctx=await context(request,branch);
  if(ctx.role!=="owner") throw new HttpError(403,"Owner access required. الخاصية دي لصاحب المركز.");
  return ctx;
}

export async function GET(request:Request) {
  try {
    const input=query(request,previewQuery);
    const ctx=await owner(request,"branch" in input ? input.branch : undefined);
    if("scope" in input) {
      const workspaceId=input.scope==="branch"?ctx.workspaceId:ctx.businessId;
      const {data,error}=await ctx.db.from("ranna_center_photos").select("image")
        .eq("workspace_id",workspaceId).eq("scope",input.scope).eq("id",input.id).maybeSingle();
      if(error) throw error;
      if(!data) throw new HttpError(404,"Photo not found.");
      return photoResponse(Buffer.from(data.image.slice(2),"hex"),"private, no-store");
    }
    const {data,error}=await ctx.db.from("ranna_center_photos").select("workspace_id,scope,id")
      .in("workspace_id",[ctx.businessId,ctx.workspaceId]);
    if(error) throw error;
    return json({
      photos:{
        center:data.find(row=>row.scope==="center"&&row.workspace_id===ctx.businessId)?.id??null,
        branch:data.find(row=>row.scope==="branch"&&row.workspace_id===ctx.workspaceId)?.id??null,
        logo:data.find(row=>row.scope==="logo"&&row.workspace_id===ctx.businessId)?.id??null,
      },
      branch:ctx.workspaceId,
    });
  } catch(error) { return failure(error,{route:"/api/location-photos"}); }
}

async function save(request:Request, remove:boolean) {
  try {
    validateMutationOrigin(request);
    const input=query(request,mutationQuery);
    const ctx=await owner(request);
    await rateLimit(request,"location-photo-write",ctx.user.id,24);
    let imageHex:string|null=null;
    if(!remove) {
      const contentType=request.headers.get("content-type")??"";
      if(!photoTypes.some(type=>type===contentType))
        throw new HttpError(415,"Choose a JPEG, PNG, or WebP photo. اختار صورة JPEG أو PNG أو WebP.");
      const photo=await optimizeCenterPhoto(await readBodyBytes(request,photoUploadLimit),contentType,input.scope);
      imageHex=photo.toString("hex");
    }
    const {data,error}=await ctx.db.rpc("ranna_save_center_photo",{
      wid:ctx.workspaceId, actor:ctx.user.id, target_scope:input.scope,
      expected:input.expected==="none"?null:input.expected, image_hex:imageHex,
    });
    if(error) {
      if(error.message.includes("Photo changed")) throw new HttpError(409,"This photo changed. Review the current photo and try again. الصورة اتغيّرت، راجع الصورة الحالية وحاول تاني.");
      if(/Owner access|Location is unavailable/.test(error.message)) throw new HttpError(403,"Photo settings are unavailable. إعدادات الصور مش متاحة.");
      throw error;
    }
    return json({id:data});
  } catch(error) { return failure(error,{route:"/api/location-photos"}); }
}

export const POST=(request:Request)=>save(request,false);
export const DELETE=(request:Request)=>save(request,true);
