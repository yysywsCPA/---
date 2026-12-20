import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 30 * 1024 * 1024) {
        reject(new Error('请求内容过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('请求 JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

/** 开发模式（npm run dev）下同样提供 /api/sync 本地同步代理，避免浏览器直连坚果云被跨域拦截 */
function localSyncApi(): Plugin {
  return {
    name: 'local-sync-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || '').split('?')[0];
        if (req.method !== 'POST' || (pathname !== '/api/sync/pull' && pathname !== '/api/sync/push')) {
          next();
          return;
        }
        void (async () => {
          try {
            const body = await readJsonBody(req);
            const sync = await import('./scripts/sync.mjs');
            const result = pathname === '/api/sync/pull' ? await sync.pullRemoteSync(body) : await sync.pushRemoteSync(body);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify(result));
          } catch (e) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: (e as Error).message || '请求失败' }));
          }
        })();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localSyncApi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': 'http://127.0.0.1:5178',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
