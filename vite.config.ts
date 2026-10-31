import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

/** Serves /api/upload-image during `vite dev`, mirroring the Vercel function. */
type Handler = (req: Request) => Promise<Response>;
type Loader = (path: string) => Promise<Record<string, unknown>>;

const ROUTES: { prefix: string; module: string; exportName: string }[] = [
  { prefix: '/api/upload-image', module: '/server/upload-handler.ts', exportName: 'handleUpload' },
  { prefix: '/api/deck', module: '/server/deck/api.ts', exportName: 'handleDeck' },
];

/** Serves the /api functions during `vite dev` and `vite preview`, mirroring Vercel. */
function devApi(): Plugin {
  const mount = (middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void }, load: Loader) => {
    for (const route of ROUTES) {
      middlewares.use(route.prefix, async (req, res) => {
        try {
          const mod = await load(route.module);
          const handler = mod[route.exportName] as Handler;
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request(`http://localhost${req.originalUrl ?? req.url}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
          });
          const response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.end(String(e));
        }
      });
    }
  };
  return {
    name: 'mbl-dev-api',
    configureServer(server) {
      mount(server.middlewares, (path) => server.ssrLoadModule(path));
    },
    configurePreviewServer(server) {
      let vs: Promise<{ ssrLoadModule: Loader }> | null = null;
      mount(server.middlewares, async (path) => {
        vs ??= import('vite').then(({ createServer }) =>
          createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' }),
        );
        return (await vs).ssrLoadModule(path);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make server-only variables from .env visible to the dev API without
  // exposing them to the client bundle (only VITE_* reach the browser).
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [react(), tailwindcss(), devApi()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)), '@shared': fileURLToPath(new URL('./shared', import.meta.url)) } },
    build: {
      target: 'es2022',
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            supabase: ['@supabase/supabase-js'],
            motion: ['framer-motion'],
          },
        },
      },
    },
  };
});
