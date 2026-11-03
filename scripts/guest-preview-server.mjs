// Local-only guest review. All API traffic is synthetic and stays in memory.
import http from 'node:http';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {emptyWorkspace,customerWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';

const previewPort=3000, appPort=3020;
const pickupId='00000000-0000-4000-8000-000000000099';
let workspace,version=1;
function reset(){
 workspace=emptyWorkspace('car_wash');
 Object.assign(workspace.business,{configured:true,name:'Ranna Studio',nameAr:'استوديو رنّة',branch:'Cairo',joinEnabled:true,returnEnabled:true,loyalty:false});
 workspace.tickets=[{id:pickupId,number:1,name:'',reference:'',note:'',status:'preparing',createdAt:Date.now()}];workspace.nextTicket=2;version++;
}
reset();
const ticketUrl=(id,kind='guest',setup=true)=>`/?view=${kind}&id=${id}&access=local-${kind}${setup?'&setup=notifications':''}`;
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1:'+previewPort);
 const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Ranna-Preview':'synthetic'});res.end(JSON.stringify(value));};
 const redirect=path=>{res.writeHead(302,{Location:path,'Cache-Control':'no-store'});res.end();};
 if(url.pathname==='/__preview/reset'){reset();return redirect('/join?access=local-preview');}
 if(url.pathname==='/__preview/pickup'){reset();return redirect(ticketUrl(pickupId,'ticket',false));}
 if(url.pathname==='/__preview/notifications'){
  reset();workspace.tickets[0].phone='+201012345678';workspace.tickets[0].carModel='MINI Cooper';workspace.tickets[0].detailsConfirmedAt=Date.now();return redirect(ticketUrl(pickupId,'ticket'));
 }
 if(url.pathname.startsWith('/api/')){
  let input;
  try{
   if(req.method==='POST'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>100000)return json({error:'Preview request too large'},413);}input=JSON.parse(raw||'{}');}
   if(url.pathname==='/api/join'){
    if(req.method==='GET')return json({business:workspace.business});
    const id=input.requestId||randomUUID();workspace=applyCommand(workspace,{action:'guest.join',id,...input.details,keysHandedOver:input.keysHandedOver},id);version++;return json({url:ticketUrl(id)});
   }
   if(url.pathname==='/api/ticket'){
    if(input){workspace=applyCommand(workspace,input.command,input.requestId);version++;}
    const guest=url.searchParams.get('access')==='local-guest';const entry=guest?workspace.guests.at(-1):workspace.tickets[0];
    if(!entry)return json({error:'Reset the local preview to start again.'},404);
    return json({version,workspace:customerWorkspace(workspace,{workspace:'local-preview',kind:guest?'guest':'ticket',id:entry.id,exp:Date.now()+3600000})});
   }
   if(url.pathname==='/api/customer/profile')return json({profile:null});
   if(url.pathname==='/api/alerts')return json({enabled:false,publicKey:null,event:null});
   if(url.pathname==='/api/alerts/pair')return json(input?.action==='offer'?{clipboard:'ranna-pair:v1:'+randomBytes(32).toString('base64url')}:{paired:false,enabled:false});
   if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});res.write('event: ready\ndata: {}\n\n');const timer=setInterval(()=>res.write(': local preview\n\n'),15000);req.on('close',()=>clearInterval(timer));return;}
   if(url.pathname==='/api/manifest')return json({id:'/',name:'Ranna Preview',short_name:'Ranna',start_url:'/',scope:'/',display:'standalone',icons:[{src:'/icons/ranna-192.png',sizes:'192x192',type:'image/png'},{src:'/icons/ranna-512.png',sizes:'512x512',type:'image/png'}]});
   return json({error:'This action is unavailable in the synthetic guest preview.'},404);
  }catch(error){return json({error:error.message||'Preview error'},409);}
 }
 if(url.pathname==='/'&&!url.searchParams.has('view'))return redirect('/join?access=local-preview');
 const allowed=['/','/join','/privacy','/terms','/favicon.svg','/sw.js'];
 if(!allowed.includes(url.pathname)&&!url.pathname.startsWith('/_next/')&&!url.pathname.startsWith('/icons/')){res.writeHead(404);res.end('Guest preview only. Open /__preview/reset to restart.');return;}
 const headers={...req.headers,host:'127.0.0.1:'+appPort};delete headers.cookie;delete headers.authorization;
 const upstream=http.request({hostname:'127.0.0.1',port:appPort,path:req.url,method:req.method,headers},reply=>{res.writeHead(reply.statusCode||502,reply.headers);reply.pipe(res);});
 upstream.on('error',()=>{res.writeHead(503,{'Content-Type':'text/plain'});res.end('Local preview is starting. Refresh in a moment.');});req.pipe(upstream);
});
server.on('upgrade',(req,socket,head)=>{
 if(!req.url?.startsWith('/_next/'))return socket.destroy();
 const upstream=net.connect(appPort,'127.0.0.1',()=>{upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`+Object.entries(req.headers).map(([key,value])=>`${key}: ${value}`).join('\r\n')+'\r\n\r\n');if(head.length)upstream.write(head);socket.pipe(upstream).pipe(socket);});upstream.on('error',()=>socket.destroy());socket.on('error',()=>upstream.destroy());
});
server.listen(previewPort,'127.0.0.1',()=>console.log('Synthetic guest preview: http://127.0.0.1:3000/__preview/reset'));
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','--hostname','127.0.0.1','--port',String(appPort)],{stdio:'inherit',env:{...process.env,NODE_ENV:'development'}});
let stopping=false;function stop(){if(stopping)return;stopping=true;child.kill('SIGTERM');server.close();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);process.on('exit',stop);child.on('exit',code=>{stop();process.exit(code||0);});
