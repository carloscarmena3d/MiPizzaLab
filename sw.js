const VERSION="4.5.1";
const CACHE="mipizzalab-"+VERSION;
const ASSETS=["./","index.html","manifest.webmanifest","caprasimo.woff2","icon-pizza-192.png","icon-pizza-512.png","icon-pizza-maskable-512.png","icon-pizza-180.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("mipizzalab-")&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// Red primero (así las actualizaciones llegan solas); sin conexión, usa lo guardado.
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET"||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r,{cache:"no-cache"}).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(m=>m||(r.mode==="navigate"?caches.match("index.html"):Response.error()))))});
