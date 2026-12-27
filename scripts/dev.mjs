import { spawn } from 'node:child_process';

const children = [];

function start(name, cmd, args) {
  const proc = spawn(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env },
  });
  proc.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  children.push(proc);
  return proc;
}

start('backend', 'npm', ['--workspace=@trustnet/backend', 'run', 'dev']);
start('frontend', 'npm', ['--workspace=@trustnet/frontend', 'run', 'dev']);

function shutdown() {
  for (const child of children) {
    child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
