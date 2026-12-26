self.addEventListener('push', (event) => {
  const payload = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(payload.title || 'SmartQueue', {
    body: payload.body || '',
    icon: '/favicon.ico',
  }));
});
