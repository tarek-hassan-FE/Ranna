import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

// TruffleHog is a separately installed, checksummed tool. Never verify discovered
// credentials against live providers or print its Raw/RawV2/Redacted fields.
const scanner=process.env.TRUFFLEHOG_BIN||'trufflehog';
const root=fileURLToPath(new URL('../',import.meta.url));
const child=spawn(scanner,['git',pathToFileURL(resolve(root)).href,'--no-verification','--no-update','--json','--fail'],{cwd:root,stdio:['ignore','pipe','pipe']});
const completion=new Promise(resolve=>child.on('close',resolve));
let count=0,invalid=false;
child.stderr.resume();
child.on('error',()=>{console.error('TruffleHog could not start. Install its official checksummed release or set TRUFFLEHOG_BIN.');process.exitCode=2;});
for await(const line of createInterface({input:child.stdout})){
  try{const item=JSON.parse(line);if(!item.DetectorName)continue;count++;const git=item.SourceMetadata?.Data?.Git||{};
    console.log(JSON.stringify({detector:item.DetectorName,file:git.file,commit:git.commit,line:git.line}));
  }catch{invalid=true;}
}
const code=await completion;
console.log(JSON.stringify({historyFindings:count,verification:'disabled',complete:!invalid&&(code===0||code===183)}));
if(invalid||![0,183].includes(code))process.exitCode=2;else if(count)process.exitCode=1;
