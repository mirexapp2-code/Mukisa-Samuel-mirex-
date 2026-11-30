// Mirex Call Push & Notification Service Worker Extension
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Incoming Mirex Call', body: 'Someone is calling you' };
  }

  const title = data.title || 'Incoming Mirex Call';
  const options = {
    body: data.body || 'Tap to answer or decline this call',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag || 'mirex-incoming-call',
    requireInteraction: true,
    vibrate: [500, 250, 500, 250, 500, 500],
    actions: [
      { action: 'accept', title: 'Accept' },
      { action: 'decline', title: 'Decline' },
    ],
    data: data.url || '/',
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const action = event.action;
  const targetUrl = event.notification.data || '/';

  if (action === 'accept') {
    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.postMessage({ type: 'MIREX_ACCEPT_CALL' });
            return client.focus();
          }
        }
        return clients.openWindow(targetUrl + (targetUrl.includes('?') ? '&' : '?') + 'action=accept');
      })
    );
  } else if (action === 'decline') {
    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          client.postMessage({ type: 'MIREX_DECLINE_CALL' });
        }
      })
    );
  } else {
    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            return client.focus();
          }
        }
        return clients.openWindow(targetUrl);
      })
    );
  }
});

// Handle Android / OS Web Share Target POSTs (video/*, image/*, text/plain)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '');
          const text = String(formData.get('text') || '');
          const sharedUrl = String(formData.get('url') || '');
          const mediaFile = formData.get('media');
          const cache = await caches.open('mirex-share-target-v1');
          const meta = {
            title,
            text,
            url: sharedUrl,
            hasMedia: Boolean(mediaFile && typeof mediaFile !== 'string'),
            fileName:
              mediaFile && typeof mediaFile !== 'string' ? mediaFile.name || 'shared-media' : '',
            mimeType:
              mediaFile && typeof mediaFile !== 'string' ? mediaFile.type || '' : '',
            createdAt: Date.now(),
          };
          await cache.put(
            '/_shared-meta.json',
            new Response(JSON.stringify(meta), {
              headers: { 'Content-Type': 'application/json' },
            })
          );
          if (mediaFile && typeof mediaFile !== 'string') {
            await cache.put(
              '/_shared-media',
              new Response(mediaFile, {
                headers: {
                  'Content-Type': mediaFile.type || 'application/octet-stream',
                },
              })
            );
          } else {
            await cache.delete('/_shared-media');
          }
        } catch {
          // Proceed cleanly to app root even if empty payload
        }
        return Response.redirect('/?share-target=1', 303);
      })()
    );
  }
});
