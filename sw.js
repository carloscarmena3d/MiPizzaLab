const VERSION="5.9.0";
const CACHE="mipizzalab-"+VERSION;
const ASSETS=["./","index.html","manifest.webmanifest","caprasimo.woff2","icon-pizza-192.png","icon-pizza-512.png","icon-pizza-maskable-512.png","icon-pizza-180.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:"reload"})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("mipizzalab-")&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
const guardado=r=>caches.open(CACHE).then(c=>c.match(r,{ignoreSearch:true}));
const red=r=>fetch(r,{cache:"no-cache"}).then(async res=>{if(res.ok){const c=await caches.open(CACHE);await c.put(r,res.clone()).catch(()=>{})}return res});
// La página: red primero (así las actualizaciones llegan solas), pero si no hay conexión, falla o tarda más de 2,5 s, se abre la guardada.
// Lo demás (letra, iconos): lo guardado primero; cambia con VERSION.
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET"||new URL(r.url).origin!==location.origin)return;
 if(r.mode!=="navigate"){e.respondWith(guardado(r).then(m=>m||red(r)));return}
 const n=red(r);e.waitUntil(n.catch(()=>{}));
 const copia=()=>guardado(r).then(m=>m||guardado("index.html"));
 e.respondWith(Promise.race([n.then(res=>res.ok?res:null,()=>null),new Promise(ok=>setTimeout(ok,2500))]).then(res=>res||copia().then(m=>m||n)))});
