import nextEnv from '@next/env';
const {loadEnvConfig}=nextEnv;
loadEnvConfig(process.cwd());
const required=['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY','OWNER_EMAILS','TICKET_SIGNING_SECRET','CRON_SECRET','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'];
const issues=required.filter(k=>!process.env[k]||/YOUR_|example\.com/.test(process.env[k])).map(k=>k+' is missing or a placeholder');
if((process.env.TICKET_SIGNING_SECRET||'').length<32)issues.push('TICKET_SIGNING_SECRET must contain at least 32 characters');
if((process.env.CRON_SECRET||'').length<32)issues.push('CRON_SECRET must contain at least 32 characters');
for(const [key,value] of Object.entries(process.env))if(/^(NEXT_PUBLIC_|VITE_)/.test(key)&&!['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].includes(key))issues.push(key+' is not an approved public setting');
if((process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'').startsWith('sb_secret_'))issues.push('A private Supabase key must never be used as the publishable key');
if(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.split('.').length===3){try{const claims=JSON.parse(Buffer.from(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.split('.')[1],'base64url').toString());if(claims.role!=='anon')issues.push('Only a legacy anon JWT may be used as the publishable key');}catch{issues.push('Publishable key is malformed');}}
for(const key of ['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL'])try{const u=new URL(process.env[key]);if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))issues.push(key+' must use HTTPS outside local development');}catch{issues.push(key+' must be a URL');}
if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}else console.log('Required environment settings are present. This does not verify project connectivity or phone delivery.');
