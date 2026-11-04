// Explicit paths only: never allow an auth return to grant staff access or redirect off-site.
export function guestReturn(value:string|null|undefined):string|undefined {
  if(!value||value.length>200)return;
  try{const url=new URL(value,'https://ranna.invalid');if(url.origin!=='https://ranna.invalid'||url.pathname!=='/guest')return;
    const allowed=['center','action','tab','reset'];if([...url.searchParams.keys()].some(k=>!allowed.includes(k)))return;
    for(const key of allowed)if(url.searchParams.getAll(key).length>1)return;
    const center=url.searchParams.get('center'),action=url.searchParams.get('action');
    if(center&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(center))return;
    if(action&&!['book','review'].includes(action))return;
    if(action&&!center)return;
    if(url.searchParams.has('tab')&&!['visits','centers'].includes(url.searchParams.get('tab')!))return;
    if(url.searchParams.has('reset')&&url.searchParams.get('reset')!=='1')return;
    return url.pathname+url.search;
  }catch{return;}
}
