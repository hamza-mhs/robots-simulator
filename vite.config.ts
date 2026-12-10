import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { networkInterfaces } from 'node:os'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath } from 'node:url'

// Learner sketches run in an isolated runtime (src/sandbox): an opaque-origin iframe that starts a
// blob Worker. That worker needs its code as a string, so it is bundled here to one IIFE and served
// as `virtual:sketch-runtime`. Works the same in dev, the normal build and the single-file build.
function sketchRuntime(): Plugin {
  const ID = 'virtual:sketch-runtime', RID = '\0' + ID;
  return {
    name: 'cl-sketch-runtime',
    resolveId(id) { return id === ID ? RID : undefined },
    async load(id) {
      if (id !== RID) return
      const { rolldown } = await import('rolldown')
      const bundle = await rolldown({ input: fileURLToPath(new URL('./src/sandbox/worker.ts', import.meta.url)), platform: 'browser', logLevel: 'silent' })
      const { output } = await bundle.generate({ format: 'iife', minify: true })
      await bundle.close()
      for (const m of output[0].moduleIds) if (!m.includes('\0')) this.addWatchFile(m)
      return `export default ${JSON.stringify(output[0].code)};`
    },
  }
}

// `npm run build`        → normal multi-file build in dist/ (deploy anywhere: Vercel, Netlify, GitHub Pages)
// `npm run build:single` → one self-contained HTML file in dist-single/ (open by double-click, share as a file)
// Phone remote relay (dev server only): the phone page and the simulation both talk over Vite's own websocket.
// `npm run remote` starts the dev server on your Wi-Fi so an iPhone can open http://<this PC>:5173/#/remote.
function clRemoteRelay(): Plugin {
  return {
    name: 'cl-remote-relay',
    configureServer(server) {
      server.ws.on('cl:remote', data => server.ws.send('cl:remote', data));
      server.middlewares.use('/__cl/lan', (_req, res) => {
        // real Wi-Fi/LAN first (192.168.x, then 10.x); virtual adapters (WSL, Hyper-V, Docker: usually 172.16–31.x) last
        const nets = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? []).filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ name, ip: a.address })));
        const rank = (n: { name: string; ip: string }) => (/vethernet|wsl|hyper-v|docker|virtualbox|vmware/i.test(n.name) ? 9 : 0) + (n.ip.startsWith('192.168.') ? 0 : n.ip.startsWith('10.') ? 1 : 3);
        const ips = nets.sort((a, b) => rank(a) - rank(b)).map(n => n.ip);
        const port = server.config.server.port ?? 5173, exposed = !!server.config.server.host;
        res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ips, port, exposed }));
      });
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  // pre-bundle the remote's QR library so adding it never re-optimises React mid-session (that showed a blank page)
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'three', 'qrcode-generator'] },
  plugins: mode === 'single' ? [react(), sketchRuntime(), viteSingleFile()] : [react(), sketchRuntime(), clRemoteRelay()],
  build: mode === 'single' ? { outDir: 'dist-single', chunkSizeWarningLimit: 4000 } : { chunkSizeWarningLimit: 1200 },
}))
