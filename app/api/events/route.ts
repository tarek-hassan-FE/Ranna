import {context,publicContext,readCustomerSnapshot,failure} from '../../../lib/server';
import {branchId} from '../../../lib/branches';
import {z} from '../../../lib/validation';
import {businessWorkspace} from '../../../lib/workspace-access';
import {query,HttpError} from '../../../lib/http-security';
import {rateLimit} from '../../../lib/rate-limit';
import {invalidationStream} from '../../../lib/invalidation-stream';
export const dynamic='force-dynamic';
export const maxDuration=300;

export async function GET(request:Request){
 let workspaceId:string|undefined;
 try{
  if(request.headers.get('sec-fetch-site')==='cross-site')throw new HttpError(403,'Invalid request origin.');
  let lifetime=240000;
  let topic:string,accessId:string,db:Awaited<ReturnType<typeof context>>['db'];
  if(new URL(request.url).searchParams.has('access')){
   const ctx=await publicContext(request);workspaceId=ctx.claims.workspace;db=ctx.db;
   await readCustomerSnapshot(ctx.claims);
   lifetime=Math.min(lifetime,Math.max(1,ctx.claims.exp*1000-Date.now()));
   accessId=await businessWorkspace(workspaceId);
   topic=`ranna:${workspaceId}:${ctx.claims.kind}:${ctx.claims.id}`;
   await rateLimit(request,'ticket-events',workspaceId+':'+ctx.claims.id,20);
  }else{
   const {branch}=query(request,z.strictObject({branch:branchId.optional()}));
   const ctx=await context(request,branch);workspaceId=ctx.workspaceId;db=ctx.db;accessId=ctx.businessId;
   topic=`ranna:${workspaceId}`;
   await rateLimit(request,'workspace-events',ctx.user.id,30);
  }
  return invalidationStream({signal:request.signal,lifetime,subscribe:(emit,failed)=>{
   let ready=0,stopped=false;
   const channels=[
    db.channel(topic,{config:{private:true}}).on('broadcast',{event:'changed'},()=>emit('changed')),
    db.channel(`ranna:${accessId}:access`,{config:{private:true}}).on('broadcast',{event:'changed'},()=>emit('access')),
   ];
   for(const channel of channels)channel.subscribe(status=>{
    if(stopped)return;
    if(status==='SUBSCRIBED'){ready++;if(ready===channels.length)emit('ready');}
    else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED')failed();
   });
   return()=>{stopped=true;for(const channel of channels)void db.removeChannel(channel);db.realtime.disconnect();};
  }});
 }catch(error){return failure(error,{workspaceId,route:'/api/events'});}
}
