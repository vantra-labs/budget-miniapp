import { spawn } from 'node:child_process';
const server = spawn(process.execPath, ['--env-file-if-exists=.env', '--import', 'tsx', '--watch', 'server/index.ts'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'development', DEV_AUTH: '1', HOST: '127.0.0.1', APP_ORIGIN: 'http://127.0.0.1:5173' } });
const client = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' });
let stopping = false;
function stop(code = 0) { if (stopping) return; stopping = true; server.kill(); client.kill(); process.exitCode = code; }
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
server.on('exit', code => stop(code ?? 1)); client.on('exit', code => stop(code ?? 1));
