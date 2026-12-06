import type {Metadata} from "next";
import {redirect} from "next/navigation";
import {authClient} from "../../lib/supabase";
import {accessRoute,guestPath,workspacePath} from "../../lib/access-route";
import AccessStatus from "../ui/access-status";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"رنّة · حالة طلبك",robots:{index:false,follow:false}};
export default async function AccessPage(){
  const {data:{user},error}=await(await authClient({readOnly:true})).auth.getUser();
  if(error||!user?.email)redirect('/auth');
  const route=await accessRoute(user,{request:true});
  if(route.to==='workspace')redirect(workspacePath);
  if(route.to==='guest')redirect(guestPath);
  return <AccessStatus status={route.status}/>;
}
