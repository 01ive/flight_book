// Progressive Web App registration, install prompt, offline badge, and automatic IGC track precaching
(function initPWA() {
    const TRACKS_CACHE = 'flight-book-tracks-v1';
    const SYNC_BATCH_SIZE = 6;

    let deferredInstallPrompt = null;
    let isSyncing = false;

    function isStandaloneApp() {
        return (
            window.matchMedia('(display-mode: standalone)').matches ||
            window.navigator.standalone === true
        );
    }

    function updateOfflineBadge() {
        const badge = document.getElementById('pwa-offline-badge');
        if (!badge) return;
        badge.style.display = navigator.onLine ? 'none' : 'inline-flex';
    }

    function updateSyncButton(label, title, stateClass) {
        const btn = document.getElementById('pwa-sync-btn');
        if (!btn) return;
        btn.textContent = label;
        if (title) btn.title = title;
        btn.classList.remove('syncing', 'synced');
        if (stateClass) btn.classList.add(stateClass);
    }

    async function refreshCachedCountDisplay() {
        if (!('caches' in window)) return;
        try {
            const cache = await caches.open(TRACKS_CACHE);
            const keys = await cache.keys();
            if (keys.length > 0) {
                updateSyncButton(
                    `📦 ${keys.length}`,
                    `${keys.length} traces IGC en cache hors-ligne — cliquer pour synchroniser`,
                    'synced'
                );
            }
        } catch (_) {
            // Ignore cache read error
        }
    }

    async function syncAllOfflineData() {
        if (isSyncing || !('caches' in window)) return;
        if (!navigator.onLine) {
            await refreshCachedCountDisplay();
            return;
        }
        if (typeof loadTableFromSupabase !== 'function' || typeof getIGCFileUrl !== 'function') {
            return;
        }

        isSyncing = true;
        updateSyncButton('⬇️ Sync…', 'Synchronisation des données et traces IGC…', 'syncing');

        try {
            // Request persistent storage so Android keeps cached tracks
            if (navigator.storage && navigator.storage.persist) {
                navigator.storage.persist().catch(() => {});
            }

            // 1. Pre-fetch all 3 tables (cached by flight_book/sw.js)
            const [flights] = await Promise.all([
                loadTableFromSupabase(supabaseTableFlightsName),
                loadTableFromSupabase(supabaseTableGroundName).catch(() => null),
                loadTableFromSupabase(supabaseTableStatsName).catch(() => null)
            ]);

            if (!Array.isArray(flights)) {
                await refreshCachedCountDisplay();
                return;
            }

            // 2. Collect unique track URLs
            const urlSet = new Set();
            for (const flight of flights) {
                const fileName = flight && (flight.file_name || flight.igc_file);
                if (!fileName) continue;
                const url = getIGCFileUrl(fileName);
                if (url) urlSet.add(url);
            }

            const allUrls = Array.from(urlSet);
            const total = allUrls.length;
            const cache = await caches.open(TRACKS_CACHE);

            // 3. Determine which tracks are missing from cache (incremental)
            const missingUrls = [];
            for (const url of allUrls) {
                const hit = await cache.match(url);
                if (!hit) missingUrls.push(url);
            }

            let done = total - missingUrls.length;
            if (missingUrls.length === 0) {
                updateSyncButton(
                    `📦 ${done}/${total}`,
                    `Toutes les ${total} traces IGC sont en cache hors-ligne — cliquer pour vérifier`,
                    'synced'
                );
                return;
            }

            updateSyncButton(`⬇️ ${done}/${total}`, `Téléchargement des traces IGC (${done}/${total})…`, 'syncing');

            // 4. Download missing tracks in small parallel batches
            let failed = 0;
            for (let i = 0; i < missingUrls.length; i += SYNC_BATCH_SIZE) {
                if (!navigator.onLine) break;
                const batch = missingUrls.slice(i, i + SYNC_BATCH_SIZE);
                await Promise.all(
                    batch.map(async (url) => {
                        try {
                            const response = await fetch(url);
                            if (response && (response.ok || response.type === 'opaque')) {
                                await cache.put(url, response);
                                done++;
                            } else {
                                failed++;
                            }
                        } catch (_) {
                            failed++;
                        }
                    })
                );
                updateSyncButton(
                    `⬇️ ${done}/${total}`,
                    `Téléchargement des traces IGC (${done}/${total})…`,
                    'syncing'
                );
            }

            const title = failed > 0
                ? `${done}/${total} traces IGC en cache (${failed} échecs) — cliquer pour réessayer`
                : `Toutes les ${done}/${total} traces IGC sont disponibles hors-ligne`;
            updateSyncButton(`📦 ${done}/${total}`, title, failed === 0 ? 'synced' : '');
            console.log(`[PWA] Sync traces IGC terminée : ${done}/${total} en cache (${failed} échecs).`);
        } catch (err) {
            console.warn('[PWA] Erreur lors de la sync hors-ligne :', err);
            await refreshCachedCountDisplay();
        } finally {
            isSyncing = false;
        }
    }

    window.syncAllOfflineData = syncAllOfflineData;

    function setupButtons() {
        const installBtn = document.getElementById('pwa-install-btn');
        if (installBtn) {
            installBtn.addEventListener('click', async () => {
                if (!deferredInstallPrompt) return;
                deferredInstallPrompt.prompt();
                await deferredInstallPrompt.userChoice;
                deferredInstallPrompt = null;
                installBtn.style.display = 'none';
            });
        }

        const syncBtn = document.getElementById('pwa-sync-btn');
        if (syncBtn) {
            syncBtn.addEventListener('click', () => {
                syncAllOfflineData();
            });
        }
    }

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredInstallPrompt = event;
        const installBtn = document.getElementById('pwa-install-btn');
        if (installBtn) {
            installBtn.style.display = 'inline-block';
        }
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        const installBtn = document.getElementById('pwa-install-btn');
        if (installBtn) {
            installBtn.style.display = 'none';
        }
        const syncBtn = document.getElementById('pwa-sync-btn');
        if (syncBtn) {
            syncBtn.style.display = 'inline-block';
        }
        // Trigger full offline track sync right upon PWA installation
        syncAllOfflineData();
    });

    window.addEventListener('online', () => {
        updateOfflineBadge();
        if (isStandaloneApp()) {
            syncAllOfflineData();
        }
    });
    window.addEventListener('offline', updateOfflineBadge);

    window.addEventListener('DOMContentLoaded', () => {
        setupButtons();
        updateOfflineBadge();
        const syncBtn = document.getElementById('pwa-sync-btn');
        if (syncBtn) {
            syncBtn.style.display = isStandaloneApp() ? 'inline-block' : 'none';
        }
        if (isStandaloneApp()) {
            refreshCachedCountDisplay();
        }
    });

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', async () => {
            const analyserSwUrl = new URL('../igc_trace_analyser/sw.js', window.location.href).href;
            const analyserScope = new URL('../igc_trace_analyser/', window.location.href).href;

            await Promise.allSettled([
                navigator.serviceWorker
                    .register('./sw.js', { scope: './' })
                    .then((reg) => {
                        console.log('[PWA] Service Worker flight_book actif :', reg.scope);
                        return reg.update().catch(() => {});
                    })
                    .catch((error) => {
                        console.warn('[PWA] Échec enregistrement SW flight_book :', error);
                    }),
                navigator.serviceWorker
                    .register(analyserSwUrl, { scope: analyserScope })
                    .then((reg) => {
                        console.log('[PWA] Service Worker igc_trace_analyser actif :', reg.scope);
                        return reg.update().catch(() => {});
                    })
                    .catch((error) => {
                        console.warn('[PWA] Échec enregistrement SW igc_trace_analyser :', error);
                    })
            ]);

            // Only pre-download all IGC tracks when running as the installed PWA
            if (isStandaloneApp()) {
                setTimeout(() => {
                    syncAllOfflineData();
                }, 600);
            }
        });
    }
})();
