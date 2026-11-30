/* Service Worker external notification click handler for Nidhi */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  var targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) ||
    '/?open=ledger';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          var client = clientList[i];
          if ('focus' in client) {
            client.postMessage({ type: 'NIDHI_OPEN_LEDGER', url: targetUrl });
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
