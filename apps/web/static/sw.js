// Service worker « autodestructeur ». MyTrips n'a plus de PWA ni de mode hors ligne (retirés le
// 02/12/2026). Un navigateur qui avait installé l'ancien service worker vérifie /sw.js à chaque
// visite : il reçoit celui-ci, qui s'active aussitôt, efface les caches, se désinscrit et recharge
// les onglets ouverts, qui chargent alors la version courante du site. Ne pas supprimer ce
// fichier tant que d'anciens navigateurs peuvent encore avoir l'ancien service worker.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      // Prendre le contrôle des onglets : `navigate` n'agit que sur un onglet contrôlé.
      await self.clients.claim();
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) await client.navigate(client.url).catch(() => undefined);
    })(),
  );
});
