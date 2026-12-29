// Change the version whenever the cached files change.
const prefix = 'garage-' + self.registration.scope + '-'
const cacheName = prefix + '10'
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([
    './','./index.html','./app.js','./sync.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'
  ])))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))
  )))
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(event.request, {ignoreSearch:true}) || fetch(event.request)
  ))
})
