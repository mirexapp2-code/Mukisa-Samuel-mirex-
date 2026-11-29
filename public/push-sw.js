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
