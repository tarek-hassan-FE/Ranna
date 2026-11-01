// Transport lifecycle is independent of authentication and testable without a provider.
type Stop=()=>void;
export function invalidationStream({signal,subscribe,lifetime=240000,heartbeat=20000}:{signal:AbortSignal;subscribe:(emit:(event:'ready'|'changed'|'renew'|'access')=>void,failed:()=>void)=>Stop;lifetime?:number;heartbeat?:number}){
  const encoder=new TextEncoder();let finish:((close?:boolean)=>void)=()=>{};
  const stream=new ReadableStream<Uint8Array>({
    start(controller){
      let closed=false,stop:Stop=()=>{},pulse:ReturnType<typeof setInterval>|undefined,expiry:ReturnType<typeof setTimeout>|undefined;
      const write=(text:string)=>{if(!closed)controller.enqueue(encoder.encode(text));};
      const onAbort=()=>finish();
      finish=(close=true)=>{if(closed)return;closed=true;clearInterval(pulse);clearTimeout(expiry);signal.removeEventListener('abort',onAbort);stop();if(close)controller.close();};
      const emit=(event:'ready'|'changed'|'renew'|'access')=>{if(closed)return;write(`event: ${event}\ndata: {}\n\n`);if(event==='renew'||event==='access')finish();};
      signal.addEventListener('abort',onAbort,{once:true});
      if(signal.aborted){finish();return;}
      write(': connected\n\n');
      pulse=setInterval(()=>write(': heartbeat\n\n'),heartbeat);
      expiry=setTimeout(()=>emit('renew'),lifetime);
      try{stop=subscribe(emit,()=>emit('renew'));if(closed)stop();}catch{finish();}
    },
    cancel(){finish(false);},
  });
  return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'private, no-store, no-transform','X-Accel-Buffering':'no','Referrer-Policy':'no-referrer',Vary:'Cookie'}});
}
