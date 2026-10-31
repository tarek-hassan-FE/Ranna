// Compatibility entry point. All maintained browser coverage lives in tests/e2e.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const result=spawnSync(process.execPath,[fileURLToPath(new URL('../node_modules/@playwright/test/cli.js',import.meta.url)),'test',...process.argv.slice(2)],{stdio:'inherit',env:process.env});
if(result.error)throw result.error;
process.exit(result.status??1);
