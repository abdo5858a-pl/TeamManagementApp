// Team Management App: keeps the app working offline after the first visit, and shows notifications while it is closed.
const CACHE='tma-v3';
const FILES=['./','./index.html','./manifest.webmanifest','./config.js','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png','./icons/favicon-32.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Network first, so a new version shows as soon as it is uploaded; the cache is used when offline.
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(m=>m||caches.match('./index.html'))))});

/* ---------- notifications ---------- */
const wins=()=>self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l.filter(c=>c.url.startsWith(self.registration.scope)&&!/owner\.html/.test(c.url)));
self.addEventListener('push',e=>{e.waitUntil((async()=>{
 let d={};try{d=e.data.json()}catch(x){}
 // The app already shows its own message while it is open in front of the person. Safari insists on a notification every time.
 const safari=/safari/i.test(navigator.userAgent)&&!/chrome|chromium|android|crios|fxios/i.test(navigator.userAgent);
 if(!d.test&&!safari&&(await wins()).some(c=>c.visibilityState==='visible'))return;
 const ar=d.lang!=='en';
 await self.registration.showNotification(d.title||(ar?'عندك جديد في البرنامج':'Something new in the app'),{body:d.body||'',icon:'icons/icon-192.png',tag:'tma-'+(d.id||Date.now()),lang:ar?'ar':'en',dir:ar?'rtl':'ltr',data:{go:/^[a-z]{0,20}$/.test(d.go||'')?d.go:''}})})())});
self.addEventListener('notificationclick',e=>{e.notification.close();const go=(e.notification.data||{}).go||'';e.waitUntil((async()=>{
 const c=(await wins())[0];if(c){try{await c.focus()}catch(x){}c.postMessage({tmaGo:go});return}
 await self.clients.openWindow('./'+(go?'#'+go:''))})())});
