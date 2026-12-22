(() => {
    const layers = [
        document.getElementById('home-background-a'),
        document.getElementById('home-background-b')
    ];
    const rotationIntervals = {
        desktop: 4000,
        mobile: 3000
    };
    const darkNavigationPhotos = new Set([
        'SOL02.JPEG',
        'SOL03.JPEG',
        'SOL04 2.JPEG'
    ]);
    const fadeDuration = 1400;
    const backgroundFolders = {
        desktop: 'assets/home-backgrounds',
        mobile: 'assets/home-backgrounds-mobile'
    };
    const mobilePortraitQuery = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
    const pendingImageLoads = new Map();
    const manifestCache = new Map();

    if (layers.some(layer => !layer)) return;

    document.documentElement.style.setProperty('--home-background-fade-duration', `${fadeDuration}ms`);

    let activeLayer = -1;
    let activeSession = null;
    let transitionPromise = Promise.resolve();

    function shuffle(items) {
        const shuffled = [...items];
        for (let index = shuffled.length - 1; index > 0; index -= 1) {
            const randomIndex = Math.floor(Math.random() * (index + 1));
            [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
        }
        return shuffled;
    }

    function cancelImageLoad(layer) {
        const cancel = pendingImageLoads.get(layer);
        if (cancel) cancel();
    }

    function waitForNextFrame() {
        return new Promise(resolve => window.requestAnimationFrame(resolve));
    }

    function loadImage(layer, folder, filename) {
        cancelImageLoad(layer);
        layer.classList.remove('is-covered');
        layer.style.opacity = '0';

        return new Promise(resolve => {
            let settled = false;
            let decodeStarted = false;
            let timeoutId;

            const finish = loaded => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timeoutId);
                layer.onload = null;
                layer.onerror = null;
                if (pendingImageLoads.get(layer) === cancel) pendingImageLoads.delete(layer);
                resolve(Boolean(loaded && layer.naturalWidth));
            };

            const decodeLoadedImage = async () => {
                if (decodeStarted || settled) return;
                decodeStarted = true;

                if (!layer.naturalWidth) {
                    finish(false);
                    return;
                }

                try {
                    if (typeof layer.decode === 'function') {
                        await layer.decode();
                    } else {
                        await waitForNextFrame();
                        await waitForNextFrame();
                    }
                } catch (error) {
                    // Some Safari versions reject decode() for a cached image even
                    // after load; let WebKit finish a paint before checking it.
                    if (!layer.naturalWidth) {
                        finish(false);
                        return;
                    }
                    await waitForNextFrame();
                    await waitForNextFrame();
                }

                // decode() resolving is sufficient even if WebKit has not yet
                // updated `complete` for this image request.
                finish(layer.naturalWidth > 0);
            };

            const cancel = () => finish(false);
            pendingImageLoads.set(layer, cancel);
            layer.onload = () => { void decodeLoadedImage(); };
            layer.onerror = () => finish(false);
            timeoutId = window.setTimeout(() => finish(false), 15000);
            layer.src = `${folder}/${encodeURIComponent(filename)}`;

            // `complete` may still be true for an empty image in Safari just
            // after assigning src. Only take the cached-image fast path when
            // there are decoded pixels; otherwise wait for load/error.
            if (layer.complete && layer.naturalWidth > 0) void decodeLoadedImage();
        });
    }

    function getManifest(mode, folder) {
        if (!manifestCache.has(folder)) {
            const bundledManifest = window.homeBackgroundManifests?.[mode];
            const manifestRequest = Array.isArray(bundledManifest)
                ? Promise.resolve(bundledManifest)
                : fetch(`${folder}/manifest.json`, { cache: 'no-cache' }).then(response => {
                    if (!response.ok) throw new Error(`Could not load HOME background manifest: ${folder}`);
                    return response.json();
                });

            manifestCache.set(folder, manifestRequest
                .then(files => {
                    if (!Array.isArray(files)) throw new Error(`Invalid HOME background manifest: ${folder}`);
                    return [...new Set(files.filter(file => typeof file === 'string' && file.length))];
                }));
        }
        return manifestCache.get(folder);
    }

    function nextFilename(session) {
        if (session.sequenceIndex >= session.sequence.length) {
            session.sequence = shuffle(session.filenames);
            if (session.sequence.length > 1 && session.sequence[0] === session.lastShown) {
                const swapIndex = 1 + Math.floor(Math.random() * (session.sequence.length - 1));
                [session.sequence[0], session.sequence[swapIndex]] = [session.sequence[swapIndex], session.sequence[0]];
            }
            session.sequenceIndex = 0;
        }
        return session.sequence[session.sequenceIndex++];
    }

    async function prepareNext(session, layer) {
        for (let attempt = 0; attempt < session.filenames.length; attempt += 1) {
            if (activeSession !== session || session.cancelled) return null;
            const filename = nextFilename(session);
            if (await loadImage(layer, session.folder, filename)) return filename;
        }
        return null;
    }

    function waitUntil(session, targetTime) {
        return new Promise(resolve => {
            let settled = false;
            let timerId;

            const finish = ready => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timerId);
                if (session.cancelWait === cancel) session.cancelWait = null;
                resolve(Boolean(ready && activeSession === session && !session.cancelled));
            };

            const cancel = () => finish(false);
            session.cancelWait = cancel;
            timerId = window.setTimeout(() => finish(true), Math.max(0, targetTime - performance.now()));
        });
    }

    function transitionTo(session, incomingIndex, incomingFilename) {
        const incomingLayer = layers[incomingIndex];
        const outgoingLayer = activeLayer === -1 ? null : layers[activeLayer];
        incomingLayer.classList.remove('is-covered');
        incomingLayer.style.opacity = '0';

        // Commit opacity 0 before adding the visible class. This keeps the fade
        // reliable when WebKit reuses a composited image layer.
        void incomingLayer.offsetWidth;

        const useDarkNavigation = session.mode === 'mobile' && darkNavigationPhotos.has(incomingFilename);
        const navigationIsDark = document.body.classList.contains('home-navigation-dark');
        if (useDarkNavigation !== navigationIsDark) {
            document.body.classList.toggle('home-navigation-dark', useDarkNavigation);
        }

        const startedAt = performance.now();
        const fade = new Promise(resolve => {
            let settled = false;
            let fallbackTimer;

            const finish = () => {
                if (settled) return;
                settled = true;
                window.clearTimeout(fallbackTimer);
                incomingLayer.removeEventListener('transitionend', onTransitionEnd);
                resolve();
            };

            const onTransitionEnd = event => {
                if (event.target === incomingLayer && event.propertyName === 'opacity') finish();
            };

            incomingLayer.addEventListener('transitionend', onTransitionEnd);
            fallbackTimer = window.setTimeout(finish, fadeDuration + 200);
            incomingLayer.classList.add('is-visible');
            incomingLayer.style.opacity = '1';
            if (outgoingLayer) incomingLayer.classList.add('is-transitioning-in');
        }).then(() => {
            if (outgoingLayer) {
                outgoingLayer.classList.remove('is-visible', 'is-transitioning-in');
                outgoingLayer.classList.add('is-covered');
                outgoingLayer.style.opacity = '0';
                incomingLayer.classList.remove('is-transitioning-in');
            }
        });

        activeLayer = incomingIndex;
        transitionPromise = fade;
        return { startedAt, finished: fade };
    }

    function stopSession(session) {
        if (!session) return;
        session.cancelled = true;
        if (session.cancelWait) session.cancelWait();
        layers.forEach(cancelImageLoad);
    }

    async function rotateSession(session, nextTransitionAt) {
        if (session.filenames.length < 2) return;

        while (activeSession === session && !session.cancelled) {
            await transitionPromise;
            if (activeSession !== session || session.cancelled) return;

            const incomingIndex = 1 - activeLayer;
            const incomingFilename = await prepareNext(session, layers[incomingIndex]);
            if (activeSession !== session || session.cancelled) return;

            if (!incomingFilename) {
                const retryReady = await waitUntil(session, performance.now() + rotationIntervals[session.mode]);
                if (!retryReady) return;
                nextTransitionAt = performance.now();
                continue;
            }

            if (!await waitUntil(session, nextTransitionAt)) return;
            if (activeSession !== session || session.cancelled) return;

            const transition = transitionTo(session, incomingIndex, incomingFilename);
            session.lastShown = incomingFilename;
            nextTransitionAt = transition.startedAt + rotationIntervals[session.mode];
            await transition.finished;
        }
    }

    async function selectBackgroundSet() {
        const mode = mobilePortraitQuery.matches ? 'mobile' : 'desktop';
        if (activeSession && activeSession.mode === mode && !activeSession.cancelled) return;

        stopSession(activeSession);
        const session = {
            mode,
            folder: backgroundFolders[mode],
            filenames: [],
            sequence: [],
            sequenceIndex: 0,
            lastShown: null,
            cancelWait: null,
            cancelled: false
        };
        activeSession = session;

        let filenames;
        try {
            filenames = await getManifest(mode, session.folder);
        } catch (error) {
            if (activeSession === session) console.error(error);
            return;
        }
        if (activeSession !== session || session.cancelled) return;
        if (!filenames.length) {
            console.error(`No HOME background photographs found in ${session.folder}.`);
            return;
        }

        session.filenames = filenames;
        session.sequence = shuffle(filenames);

        // A viewport change can arrive during an existing crossfade. Wait for
        // it to settle before selecting or replacing either image layer.
        await transitionPromise;
        if (activeSession !== session || session.cancelled) return;

        const incomingIndex = activeLayer === -1 ? 0 : 1 - activeLayer;
        let firstFilename = null;
        for (let attempt = 0; attempt < filenames.length; attempt += 1) {
            if (activeSession !== session || session.cancelled) return;
            const filename = nextFilename(session);
            if (await loadImage(layers[incomingIndex], session.folder, filename)) {
                firstFilename = filename;
                break;
            }
        }

        if (activeSession !== session || session.cancelled) return;
        if (!firstFilename) {
            console.error(`No HOME background photograph could be loaded from ${session.folder}.`);
            return;
        }

        const transition = transitionTo(session, incomingIndex, firstFilename);
        session.lastShown = firstFilename;
        await transition.finished;
        if (activeSession !== session || session.cancelled) return;

        void rotateSession(session, transition.startedAt + rotationIntervals[session.mode]);
    }

    const handleViewportChange = () => { void selectBackgroundSet(); };
    if (typeof mobilePortraitQuery.addEventListener === 'function') {
        mobilePortraitQuery.addEventListener('change', handleViewportChange);
    } else {
        mobilePortraitQuery.addListener(handleViewportChange);
    }

    void selectBackgroundSet();
})();
