import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

/** Serves /api/upload-image during `vite dev`, mirroring the Vercel function. */
function devApi(): Plugin {
  const mount = (
    middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void },
    load: () => Promise<typeof import('./server/upload-handler')>,
  ) => {
    middlewares.use('/api/upload-image', async (req, res) => {
      const { handleUpload } = await load();
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const request = new Request(`http://localhost${req.originalUrl ?? req.url}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      });
      const response = await handleUpload(request);
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  };
  return {
    name: 'mbl-dev-api',
    configureServer(server) {
      mount(server.middlewares, () => server.ssrLoadModule('/server/upload-handler.ts') as never);
    },
    // `vite preview` (used by the e2e suite) gets the same endpoint.
    configurePreviewServer(server) {
      let loader: Promise<typeof import('./server/upload-handler')> | null = null;
      mount(server.middlewares, () => {
        loader ??= import('vite').then(async ({ createServer }) => {
          const vs = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' });
          return vs.ssrLoadModule('/server/upload-handler.ts') as never;
        });
        return loader;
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
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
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
