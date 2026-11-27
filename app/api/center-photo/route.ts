import { z } from "../../../lib/validation";
import { HttpError, query } from "../../../lib/http-security";
import { admin } from "../../../lib/supabase";
import { failure } from "../../../lib/server";
import { photoResponse } from "../../../lib/center-photos";

export async function GET(request:Request) {
  try {
    const {id}=query(request,z.strictObject({id:z.string().uuid()}));
    const {data,error}=await admin().rpc("ranna_public_center_photo",{photo_id:id});
    if(error) throw error;
    if(!data) throw new HttpError(404,"Photo not found.");
    return photoResponse(Buffer.from(data,"base64"),"public, max-age=60, s-maxage=60");
  } catch(error) { return failure(error,{route:"/api/center-photo"}); }
}
