import { defineConfig } from 'vite'

/**
 * Builds what the functions in `api/` share with the app into `api/_app.js`.
 * The result is committed: Vercel looks at `api/` before it runs the build. A
 * test fails when it no longer matches the source; `npm run build:api` renews it.
 */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'src/worked/server.ts',
    outDir: 'api',
    emptyOutDir: false,
    minify: false,
    target: 'node20',
    rollupOptions: { output: { entryFileNames: '_app.js', format: 'es' } },
  },
})
