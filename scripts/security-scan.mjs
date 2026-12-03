import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import nextEnv from '@next/env';
import {parseEnv} from 'node:util';
nextEnv.loadEnvConfig(process.cwd());
const provisioning=existsSync('.env.provisioning.local')?parseEnv(readFileSync('.env.provisioning.local','utf8')):{};
const privateNames=['SUPABASE_SECRET_KEY','TICKET_SIGNING_SECRET','CRON_SECRET','VAPID_PRIVATE_KEY','SUPABASE_DB_PASSWORD'];
const privateValues=privateNames.flatMap(name=>{const value=process.env[name]||provisioning[name];return value?.length>=16?[{name,value}]:[];});
const publicNames=new Set(['NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']);
let findings=0,files=0,blobs=0;
const report=(file,rule)=>{findings++;console.error(JSON.stringify({file,rule}));};
const patterns=[['private-key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],['supabase-secret',/sb_secret_[A-Za-z0-9_-]{20,}/],['aws-key',/\bAKIA[0-9A-Z]{16}\b/],['github-token',/\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})\b/],['database-password-url',/postgres(?:ql)?:\/\/[^:\s/]+:[^\s@]{8,}@/]];
function scan(file,buffer){
 const text=buffer.toString('utf8');
 for(const [rule,pattern] of patterns)if(pattern.test(text))report(file,rule);
 for(const {name,value} of privateValues)if(text.includes(value))report(file,'configured-private-value:'+name);
 for(const match of text.matchAll(/(?:NEXT_PUBLIC_|VITE_)[A-Z][A-Z0-9_]*/g))if(!publicNames.has(match[0])&&!match[0].endsWith('_'))report(file,'unapproved-public-env:'+match[0]);
}
const tracked=execFileSync('git',['ls-files','-z']).toString().split('\0').filter(Boolean);
for(const file of tracked){if(!existsSync(file)||!statSync(file).isFile())continue;files++;scan(file,readFileSync(file));}
// Scan new source files too, while respecting .gitignore (including all real env files).
for(const file of execFileSync('git',['ls-files','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean)){if(statSync(file).isFile()){files++;scan(file,readFileSync(file));}}
if(process.argv.includes('--history')){
 const objects=execFileSync('git',['rev-list','--objects','--all'],{maxBuffer:32*1024*1024}).toString().trim().split('\n').filter(Boolean);
 const names=new Map(objects.map(row=>{const [id,...path]=row.split(' ');return [id,path.join(' ')];}));
 const batch=execFileSync('git',['cat-file','--batch'],{input:[...names.keys()].join('\n')+'\n',maxBuffer:512*1024*1024});
 let offset=0;
 while(offset<batch.length){const end=batch.indexOf(10,offset);const [id,type,size]=batch.subarray(offset,end).toString().split(' ');const length=Number(size);if(end<0||!Number.isSafeInteger(length))throw new Error('Incomplete Git object scan');offset=end+1;if(type==='blob'){blobs++;scan('git:'+id+':'+names.get(id),batch.subarray(offset,offset+length));}offset+=length+1;}
}
let clientFiles=0;
function clientScan(dir){if(!existsSync(dir))return;for(const name of readdirSync(dir)){const path=join(dir,name);if(statSync(path).isDirectory())clientScan(path);else{clientFiles++;const value=readFileSync(path).toString();for(const secret of privateValues)if(value.includes(secret.value))report(path,'browser-private-value:'+secret.name);}}}
clientScan('.next/static');
console.log(JSON.stringify({files,historyBlobs:blobs,clientFiles,configuredSecretValuesChecked:privateValues.length,findings,scope:'heuristics and configured secrets; not a guarantee of no leaks'}));
process.exitCode=findings?1:0;
