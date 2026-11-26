import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    {
      name: "offline-shell",
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter((k) => /\.(css|js)$/.test(k));
        const key = "fieldboard-shell-" + files.join("-");
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const name=${JSON.stringify(key)},files=${JSON.stringify(["./", "./index.html", "./favicon.svg", "./photos/concrete.webp", "./photos/clay.webp", "./photos/olive.webp", ...files.map((k) => "./" + k)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('fieldboard-shell-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.open(name).then(c=>c.match('./index.html'))));return;}
if(files.some(f=>new URL(f,self.registration.scope).href===e.request.url))e.respondWith(caches.open(name).then(async c=>(await c.match(e.request))||fetch(e.request)));});`,
        });
      },
    },
  ],
});
