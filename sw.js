// sw.js
const CACHE_NAME = 'bpt-shell-v1';

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-180.png',
  './css/base.css',
  './css/layout.css',
  './css/hero-balance.css',
  './css/mirror.css',
  './css/drawer.css',
  './css/mobile.css',
  './js/main.js',
  './js/api-budget.js',
  './js/config.js',
  './js/storage.js',
];

// Installation : mise en cache initiale de l'enveloppe statique
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

// Activation : suppression des anciens caches lors d'une montée de version
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Interception : Network First sur les fichiers du site uniquement
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Laisser passer les appels externes (API Bercy, Google Fonts) sans interférer
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
