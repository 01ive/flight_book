const APP_CACHE = 'flight-book-app-v1';
const DATA_CACHE = 'flight-book-data-v1';
const TRACKS_CACHE = 'flight-book-tracks-v1';
const CDN_CACHE = 'flight-book-cdn-v1';
const VALID_CACHES = [APP_CACHE, DATA_CACHE, TRACKS_CACHE, CDN_CACHE];

const APP_SHELL_URLS = [
    './',
    './index.html',
    './ground.html',
    './stats.html',
    './flight.html',
    './styles.css',
    './supabase.js',
    './tabs.js',
    './pwa.js',
    './manifest.json',
    './icons/icon-192.png',
    './icons/icon-512.png',
    '../igc_trace_analyser/flight.js',
    '../igc_trace_analyser/geoparagliding.js',
    '../igc_trace_analyser/igc-parser.js'
];

const CDN_URLS = [
    'https://cdn.datatables.net/1.13.6/css/jquery.dataTables.min.css',
    'https://code.jquery.com/jquery-3.7.1.min.js',
    'https://cdn.datatables.net/1.13.6/js/jquery.dataTables.min.js',
    'https://cdn.jsdelivr.net/npm/chart.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
    'https://unpkg.com/gpxparser@3.0.8/dist/GPXParser.min.js'
];

const CDN_HOSTS = new Set([
    'code.jquery.com',
    'cdn.datatables.net',
    'cdn.jsdelivr.net',
    'unpkg.com'
]);

async function precacheUrls(cacheName, urls) {
    const cache = await caches.open(cacheName);
    await Promise.allSettled(
        urls.map(async (url) => {
            try {
                const response = await fetch(url);
                if (response && (response.ok || response.type === 'opaque')) {
                    await cache.put(url, response);
                }
            } catch (_) {
                // Ignore individual offline precache failures
            }
        })
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        Promise.all([
            precacheUrls(APP_CACHE, APP_SHELL_URLS),
            precacheUrls(CDN_CACHE, CDN_URLS)
        ]).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('flight-book-') && !VALID_CACHES.includes(key))
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

async function networkFirst(request, cacheName, { ignoreSearch = false } = {}) {
    const cache = await caches.open(cacheName);
    try {
        const response = await fetch(request);
        if (response && response.ok) {
            cache.put(request, response.clone());
            return response;
        }
        // Fallback to cache on server errors (e.g. paused Supabase returning 5xx)
        const cached = await cache.match(request, { ignoreSearch });
        return cached || response;
    } catch (_) {
        const cached = await cache.match(request, { ignoreSearch });
        if (cached) return cached;
        throw _;
    }
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;

    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone());
    }
    return response;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // 1. Supabase REST API & local JSON tables -> Network-first with data cache fallback
    if (
        (url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/')) ||
        (url.origin === self.location.origin && url.pathname.includes('/local_data/') && url.pathname.endsWith('.json'))
    ) {
        event.respondWith(networkFirst(request, DATA_CACHE));
        return;
    }

    // 2. IGC / GPX track files (Supabase Storage or local_data/tracks) -> Shared cache-first
    if (
        (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/')) ||
        (url.origin === self.location.origin && url.pathname.includes('/local_data/tracks/'))
    ) {
        event.respondWith(cacheFirst(request, TRACKS_CACHE));
        return;
    }

    // 3. External CDNs -> Cache-first for offline speed & resilience
    if (CDN_HOSTS.has(url.hostname)) {
        event.respondWith(cacheFirst(request, CDN_CACHE));
        return;
    }

    // 4. Same-origin app shell & shared ES modules -> Network-first with cache fallback
    if (url.origin === self.location.origin) {
        const isHtmlNav = request.mode === 'navigate' || url.pathname.endsWith('.html');
        event.respondWith(networkFirst(request, APP_CACHE, { ignoreSearch: isHtmlNav }));
    }
});
