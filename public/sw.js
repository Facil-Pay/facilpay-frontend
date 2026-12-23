// Service worker for the installable PWA.
// Handles browser push notifications for new payments.

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle incoming push events and show a notification.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (err) {
    payload = { title: 'New payment', body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'New payment received';
  const options = {
    body: payload.body || 'You have a new payment.',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag: payload.tag || 'new-payment',
    data: {
      url: payload.url || (payload.paymentId ? `/payments/${payload.paymentId}` : '/payments'),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Clicking a notification opens the payment detail page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data && event.notification.data.url) || '/payments';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
