import {existsSync,readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {createECDH,randomBytes} from 'node:crypto';
const path='.env.local';
let text=readFileSync(existsSync(path)?path:'.env.example','utf8');
const pair=createECDH('prime256v1');pair.generateKeys();
const generated={TICKET_SIGNING_SECRET:randomBytes(32).toString('base64url'),CRON_SECRET:randomBytes(32).toString('base64url'),VAPID_PUBLIC_KEY:pair.getPublicKey().toString('base64url'),VAPID_PRIVATE_KEY:pair.getPrivateKey().toString('base64url')};
for(const [key,value] of Object.entries(generated)){
 const match=text.match(new RegExp('^'+key+'=(.*)$','m'));
 if(match?.[1]?.trim())continue;
 if(match)text=text.replace(new RegExp('^'+key+'=.*$','m'),key+'='+value);else text+='\n'+key+'='+value;
}
writeFileSync(path,text,{mode:0o600});chmodSync(path,0o600);
console.log('Saved local secrets to ignored .env.local; existing values were preserved. Fill in your project settings there.');
