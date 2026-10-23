import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import pkg from './package.json';

// В разработке отдаём серверные функции из /api так же, как это делает Vercel.
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      // Ключи из .env — только серверным функциям; BON4IK_DEV разрешает вход без подписи Telegram в браузере.
      Object.assign(process.env, loadEnv('development', process.cwd(), ''), { BON4IK_DEV: '1' });
      server.middlewares.use(async (req, res, next) => {
        const url = (req as { url?: string }).url ?? '';
        if (!url.startsWith('/api/')) return next();
        const name = url.slice(5).split('?')[0];
        const method = req.method ?? 'GET';
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const mod = await server.ssrLoadModule(`/api/${name}.ts`);
          if (!mod[method]) {
            res.statusCode = 405;
            return res.end();
          }
          const body = method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks);
          const r: Response = await mod[method](new Request(`http://localhost${url}`, { method, headers, body }));
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await r.text());
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devApi()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { host: true, port: 5173 },
});
