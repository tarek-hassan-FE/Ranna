import type {Metadata} from "next";
import {redirect} from "next/navigation";
import {authClient,admin} from "../../lib/supabase";
import {ownerAllowed} from "../../lib/server";
import {requestTrial} from "../../lib/trial-requests";
import AccessStatus from "../ui/access-status";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"رنّة · حالة طلبك",robots:{index:false,follow:false}};
export default async function AccessPage(){
  const {data:{user},error}=await(await authClient({readOnly:true})).auth.getUser();
  if(error||!user?.email)redirect('/auth');
  if(!user.email_confirmed_at)return <AccessStatus status="unverified"/>;
  const email=user.email.toLowerCase();
  const {data:member,error:memberError}=await admin().from('ranna_members').select('user_id,role').eq('email',email).is('revoked_at',null).maybeSingle();
  if(memberError)throw memberError;
  if(member&&(!member.user_id||member.user_id===user.id)&&member.role!=='display')redirect('/?view=overview');
  if(ownerAllowed(email))redirect('/?view=overview');
  await requestTrial(user);
  const {data:request,error:requestError}=await admin().from('ranna_trial_requests').select('status').eq('user_id',user.id).eq('email',email).maybeSingle();
  if(requestError)throw requestError;
  if(request?.status==='approved')redirect('/?view=overview');
  return <AccessStatus status={request?.status==='pending'?'pending':request?.status==='rejected'?'rejected':'unavailable'}/>;
}
