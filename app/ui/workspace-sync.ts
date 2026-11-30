// Browser synchronization. Events invalidate authorized snapshots; they never carry data.
export const liveViews = new Set(['overview','shift','stations','cashier','counter','waitlist','loyalty','ticket','guest']);

export function createRefreshQueue(read:(signal:AbortSignal)=>Promise<boolean>) {
  let current:Promise<boolean>|undefined,dirty=false,stopped=false;
  const controller=new AbortController();
  return {
    request():Promise<boolean>{
      if(stopped)return Promise.resolve(false);
      if(current){dirty=true;return current;}
      current=(async()=>{
        let ok=false;
        do{dirty=false;ok=await read(controller.signal);}while(dirty&&!stopped);
        return ok;
      })().finally(()=>{current=undefined;});
      return current;
    },
    stop(){stopped=true;dirty=false;controller.abort();},
  };
}

type Stream={addEventListener(type:string,listener:()=>void):void;close():void};
type Environment={
  visible:()=>boolean;online:()=>boolean;
  listen:(event:'visibilitychange'|'focus'|'online'|'offline'|'pagehide'|'pageshow'|'beforeunload',callback:()=>void)=>()=>void;
  stream:(url:string)=>Stream;
  later:(callback:()=>void,ms:number)=>ReturnType<typeof setTimeout>;
  cancel:(timer:ReturnType<typeof setTimeout>)=>void;
};
const browser:Environment={
  visible:()=>document.visibilityState==='visible',online:()=>navigator.onLine,
  listen:(event,callback)=>{const target=event==='visibilitychange'?document:window;target.addEventListener(event,callback);return()=>target.removeEventListener(event,callback);},
  stream:url=>new EventSource(url),later:(callback,ms)=>setTimeout(callback,ms),cancel:timer=>clearTimeout(timer),
};
export function startWorkspaceSync({live,url,refresh,clock=()=>{},environment:env=browser}:{live:boolean;url:string;refresh:()=>Promise<boolean>;clock?:()=>void;environment?:Environment}){
  let stopped=false,suspended=false,source:Stream|undefined,retry:ReturnType<typeof setTimeout>|undefined,debounce:ReturnType<typeof setTimeout>|undefined;
  let fallback:ReturnType<typeof setTimeout>|undefined,tick:ReturnType<typeof setTimeout>|undefined,backoff=1000,fallbackDelay=60000;
  const active=()=>!stopped&&!suspended&&env.visible()&&env.online();
  const clear=(timer:ReturnType<typeof setTimeout>|undefined)=>{if(timer!==undefined)env.cancel(timer);};
  const close=()=>{source?.close();source=undefined;clear(retry);retry=undefined;clear(debounce);debounce=undefined;};
  const invalidate=()=>{
    if(!active()||debounce!==undefined)return;
    debounce=env.later(()=>{debounce=undefined;if(active())void refresh();},150);
  };
  const connect=()=>{
    if(!live||!active()||source)return;
    const stream=env.stream(url);source=stream;
    stream.addEventListener('ready',()=>{if(source!==stream)return;backoff=1000;invalidate();});
    stream.addEventListener('changed',()=>{if(source===stream)invalidate();});
    const reconnect=()=>{
      if(source!==stream)return;
      close();if(!active())return;
      retry=env.later(()=>{retry=undefined;connect();},backoff);backoff=Math.min(30000,backoff*2);
    };
    stream.addEventListener('error',reconnect);
    stream.addEventListener('renew',reconnect);
    stream.addEventListener('access',()=>{if(source===stream){void refresh();reconnect();}});
  };
  const scheduleFallback=()=>{clear(fallback);if(!live||!active())return;
    fallback=env.later(()=>{fallback=undefined;if(!active())return;void refresh().then(ok=>{fallbackDelay=ok?60000:Math.min(300000,fallbackDelay*2);scheduleFallback();});},fallbackDelay);
  };
  const scheduleClock=()=>{clear(tick);if(!live||stopped||suspended||!env.visible())return;tick=env.later(()=>{clock();scheduleClock();},15000);};
  const resume=()=>{
    if(!active()){close();clear(fallback);clear(tick);return;}
    invalidate();connect();scheduleFallback();scheduleClock();
  };
  const remove=['visibilitychange','focus','online','offline'].map(event=>env.listen(event as Parameters<Environment['listen']>[0],resume));
  const suspend=()=>{suspended=true;close();clear(fallback);clear(tick);};
  remove.push(env.listen('beforeunload',suspend));
  remove.push(env.listen('pagehide',suspend));
  remove.push(env.listen('pageshow',()=>{if(suspended){suspended=false;resume();}}));
  connect();scheduleFallback();scheduleClock();
  return()=>{stopped=true;close();clear(fallback);clear(tick);remove.forEach(fn=>fn());};
}
