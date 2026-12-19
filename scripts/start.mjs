import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, DIST, startServer } from './serve.mjs';

function newestMtime(dir) {
  let newest = 0;
  if (!fs.existsSync(dir)) return newest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    const st = fs.statSync(p);
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(p) : st.mtimeMs);
  }
  return newest;
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    console.log(`请手动在浏览器打开：${url}`);
  }
}

const distIndex = path.join(DIST, 'index.html');
const srcNewest = Math.max(
  newestMtime(path.join(ROOT, 'src')),
  fs.statSync(path.join(ROOT, 'index.html')).mtimeMs,
  fs.statSync(path.join(ROOT, 'package.json')).mtimeMs,
);
const distMtime = fs.existsSync(distIndex) ? fs.statSync(distIndex).mtimeMs : 0;

if (!fs.existsSync(distIndex) || srcNewest > distMtime) {
  console.log('正在构建应用...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCmd, ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error('构建失败，请查看上方错误信息。');
    process.exit(result.status || 1);
  }
}

const { server, port } = await startServer();
const url = `http://127.0.0.1:${port}`;
console.log(`工作生活 APP 已启动：${url}`);
console.log('按 Ctrl+C 关闭服务。');
if (!process.env.NO_OPEN) openBrowser(url);

const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
