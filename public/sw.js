const CACHE_BUCKET = 'app-cache-__BUILD_VERSION__';

self.addEventListener('install', (event) => {
	const extendable = /** @type {ExtendableEvent} */ (event);
	extendable.waitUntil(
		caches
			.open(CACHE_BUCKET)
			.then((cache) => cache.add('/index.html'))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	const extendable = /** @type {ExtendableEvent} */ (event);
	extendable.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys.filter((key) => key !== CACHE_BUCKET).map((key) => caches.delete(key))
				)
			)
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const fetchEvent = /** @type {FetchEvent} */ (event);
	const url = new URL(fetchEvent.request.url);
	if (url.origin === self.location.origin && url.pathname.startsWith('/docs')) {
		return;
	}

	fetchEvent.respondWith(
		fetch(fetchEvent.request)
			.then((networkResponse) => {
				if (networkResponse && networkResponse.ok) {
					const responseToCache = networkResponse.clone();
					caches.open(CACHE_BUCKET).then((cache) => {
						cache.put(fetchEvent.request, responseToCache);
					});
				}
				return networkResponse;
			})
			.catch(() => /** @type {Promise<Response>} */ (caches.match(fetchEvent.request)))
	);
});
