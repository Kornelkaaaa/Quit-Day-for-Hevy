// Quit Day no longer sends notifications. This removes the helper from browsers that installed it.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.registration.unregister()));
