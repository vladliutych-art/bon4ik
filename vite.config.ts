import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import pkg from './package.json';

// В разработке отдаём серверные функции из /api так же, как это делает Vercel.
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req as { url?: string }).url ?? '';
        if (!url.startsWith('/api/')) return next();
        const name = url.slice(5).split('?')[0];
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.ts`);
          const r: Response = await mod.GET(new Request(`http://localhost${url}`));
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
