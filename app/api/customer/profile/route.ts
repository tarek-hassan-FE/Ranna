import {query,emptyQuery} from "../../../../lib/http-security";
import {customerAccount} from "../../../../lib/customer";
import {json,failure} from "../../../../lib/server";
export const dynamic="force-dynamic";
export async function GET(request:Request){try{query(request,emptyQuery);const account=await customerAccount();const p=account?.profile;return json({profile:p?{name:p.name,phone:p.phone,carModel:p.car_model,plate:p.plate}:null});}catch(e){return failure(e);}}
