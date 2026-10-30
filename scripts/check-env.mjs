import nextEnv from '@next/env';
const {loadEnvConfig}=nextEnv;
loadEnvConfig(process.cwd());
const required=['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY','OWNER_EMAILS','TICKET_SIGNING_SECRET','CRON_SECRET','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'];
const issues=required.filter(k=>!process.env[k]||/YOUR_|example\.com/.test(process.env[k])).map(k=>k+' is missing or a placeholder');
if((process.env.TICKET_SIGNING_SECRET||'').length<32)issues.push('TICKET_SIGNING_SECRET must contain at least 32 characters');
for(const key of ['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL'])try{const u=new URL(process.env[key]);if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))issues.push(key+' must use HTTPS outside local development');}catch{issues.push(key+' must be a URL');}
if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}else console.log('Required environment settings are present. This does not verify project connectivity or phone delivery.');
