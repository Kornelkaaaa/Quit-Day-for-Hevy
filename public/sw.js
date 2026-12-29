self.addEventListener('push', e => {
  const m = e.data?.json() ?? { title: 'Quit Day', body: 'Open Quit Day to see your next visit.' };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: '/icon-192.png', tag: 'quit-day' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(w => (w[0] ? w[0].focus() : clients.openWindow('/'))));
});
