const CACHE='home-finance-v50';
const FILES=[
  './','index.html','style.css?v=50','app.js?v=50','analysis.js?v=50','reports.js?v=50','family.js?v=50','vendor/exceljs.min.js','vendor/jszip.min.js','vendor/jspdf.umd.min.js','vendor/jspdf.plugin.autotable.min.js','drive-sync.js?v=50','device-pairing.js?v=50','vendor/qr-tools.js','manifest.webmanifest',
  'branding/launch-logo.webp','branding/header-logo.webp','branding/app-icon-32.png',
  'branding/app-icon-180.png','branding/app-icon-192.png','branding/app-icon-512.png'
];
self.addEventListener('install',e=>e.waitUntil(
  caches.open(CACHE).then(c=>c.addAll(FILES.map(file=>new Request(file,{cache:'reload'}))))
    .then(()=>self.skipWaiting())
));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>key.startsWith('home-finance-v')&&key!==CACHE).map(key=>caches.delete(key))
))));
self.addEventListener('fetch',e=>{
  const request=e.request;
  if(request.method!=='GET'||new URL(request.url).origin!==location.origin)return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const url=new URL(request.url);
    const scope=new URL(self.registration.scope);
    const appEntry=request.mode==='navigate'&&
      (url.pathname===scope.pathname||url.pathname===scope.pathname+'index.html');
    if(appEntry){
      try{
        const response=await fetch(request,{cache:'no-cache'});
        if(response.ok)return response;
      }catch{}
      return await cache.match('index.html')||Response.error();
    }
    return await cache.match(request)||fetch(request);
  })());
});
