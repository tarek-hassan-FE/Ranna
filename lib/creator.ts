import "server-only";
import {authClient,admin} from "./supabase";
import {isCreator} from "./creator-access";
import {HttpError} from "./server";
export async function creatorContext(readOnly=false){const {data:{user},error}=await(await authClient({readOnly})).auth.getUser();if(error||!user)throw new HttpError(401,"سجّل دخولك الأول.");if(!isCreator(user,process.env.CREATOR_EMAIL))throw new HttpError(403,"الدخول لصاحب المنتج فقط.");return {db:admin(),user};}
