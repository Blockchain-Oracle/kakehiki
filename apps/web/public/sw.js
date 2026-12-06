// Kakehiki's service worker: web push for agents' asks and alerts. It caches nothing: pages always come from the network.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// A push carries { title, body, url, tag, kind, ask?, critical?, silent? }: an ask shows Approve and Decline; a
// critical one (guardian risk) stays until touched and always rings; in quiet hours the rest arrive silently. Every
// push shows a notification, even one that can't be read (the browser's rule for visible-only pushes).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Kakehiki", body: event.data ? event.data.text() : "" };
  }
  const options = {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || undefined,
    renotify: Boolean(data.tag) && !data.silent,
    requireInteraction: Boolean(data.ask || data.critical),
    silent: Boolean(data.silent) && !data.critical,
    vibrate: data.critical ? [200, 100, 200] : undefined,
    data: { url: data.url || "/", ask: data.ask || null },
    actions: data.ask
      ? [
          { action: "approve", title: "Approve" },
          { action: "decline", title: "Decline" },
        ]
      : [],
  };
  event.waitUntil(self.registration.showNotification(data.title || "Kakehiki", options));
});

async function answer(ask, choice) {
  const response = await fetch(`/api/agents/${ask.agentId}/asks/${ask.askId}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answer: choice, on: "push" }),
  });
  return response.ok ? response.json() : null;
}

async function focusOrOpen(url) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of all) {
    if (new URL(client.url).origin === self.location.origin) {
      await client.focus();
      if ("navigate" in client) return client.navigate(url);
      return client;
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  const { url, ask } = event.notification.data || {};
  event.notification.close();
  if (ask && (event.action === "approve" || event.action === "decline")) {
    event.waitUntil(
      answer(ask, event.action).then((result) => {
        // Signed out on this device, or the ask already closed: open its page so the owner sees why.
        if (!result) return focusOrOpen(url || "/agents?tab=yours");
        const state = result.state;
        const said =
          state === "approved"
            ? "Approved · it sends the call now"
            : state === "declined"
              ? "Declined · nothing was sent"
              : state === "expired"
                ? "Expired · nothing was sent"
                : `Already ${state}`;
        return self.registration.showNotification("Kakehiki", {
          body: said,
          icon: "/icon-192.png",
          tag: `answered-${ask.askId}`,
          data: { url: url || "/agents?tab=yours", ask: null },
        });
      }),
    );
    return;
  }
  event.waitUntil(focusOrOpen(url || "/"));
});
