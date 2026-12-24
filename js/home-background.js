(() => {
    const layers = [
        document.getElementById('home-background-a'),
        document.getElementById('home-background-b')
    ];
    const rotationIntervals = {
        desktop: 4000,
        mobile: 3000
    };
    const fadeDuration = 1400;
    const backgroundFolders = {
        desktop: 'assets/home-backgrounds',
        mobile: 'assets/home-backgrounds-mobile'
    };
    const darkMobileNavigationBackgrounds = new Set([
        'SOL02.JPEG',
        'SOL03.JPEG',
        'SOL04 2.JPEG'
    ]);
    const mobilePortraitQuery = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
    const pendingImageLoads = new Map();
    const manifestCache = new Map();

    if (layers.some(layer => !layer)) return;

    let activeLayer = -1;
    let activeSession = null;
    let sessionNumber = 0;

    function syncNavigationTone(mode, filename) {
        const useDarkNavigation = mode === 'mobile'
            && darkMobileNavigationBackgrounds.has(filename.toUpperCase());
        document.body.classList.toggle('has-dark-mobile-navigation', useDarkNavigation);
    }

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

    function loadImage(layer, folder, filename) {
        cancelImageLoad(layer);

        return new Promise(resolve => {
            let settled = false;

            const finish = loaded => {
                if (settled) return;
                settled = true;
                layer.onload = null;
                layer.onerror = null;
                if (pendingImageLoads.get(layer) === cancel) pendingImageLoads.delete(layer);
                resolve(Boolean(loaded && layer.naturalWidth));
            };

            const cancel = () => finish(false);
            pendingImageLoads.set(layer, cancel);

            layer.onload = () => finish(layer.naturalWidth > 0);
            layer.onerror = () => finish(false);
            layer.src = `${folder}/${encodeURIComponent(filename)}`;

            if (layer.complete && layer.naturalWidth > 0) finish(true);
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

    function stopSession(session) {
        if (!session) return;
        session.cancelled = true;
        window.clearTimeout(session.advanceTimer);
        session.advanceTimer = null;

        if (activeLayer === -1) {
            layers.forEach(cancelImageLoad);
        } else {
            cancelImageLoad(layers[1 - activeLayer]);
        }
    }

    function scheduleAdvance(session) {
        if (activeSession !== session || session.cancelled || session.filenames.length < 2) return;

        const incomingLayer = activeLayer === -1 ? 0 : 1 - activeLayer;
        const nextImageReady = prepareNext(session, layers[incomingLayer]);
        session.advanceTimer = window.setTimeout(async () => {
            session.advanceTimer = null;
            const incomingFilename = await nextImageReady;
            if (activeSession !== session || session.cancelled) return;
            if (!incomingFilename) {
                scheduleAdvance(session);
                return;
            }

            const outgoingLayer = activeLayer;
            syncNavigationTone(session.mode, incomingFilename);
            layers[incomingLayer].classList.add('is-visible');
            if (outgoingLayer !== -1) layers[outgoingLayer].classList.remove('is-visible');
            activeLayer = incomingLayer;
            session.lastShown = incomingFilename;
            scheduleAdvance(session);
        }, rotationIntervals[session.mode]);
    }

    async function selectBackgroundSet() {
        const mode = mobilePortraitQuery.matches ? 'mobile' : 'desktop';
        if (activeSession && activeSession.mode === mode && !activeSession.cancelled) return;

        stopSession(activeSession);
        const session = {
            id: ++sessionNumber,
            mode,
            folder: backgroundFolders[mode],
            filenames: [],
            sequence: [],
            sequenceIndex: 0,
            lastShown: null,
            advanceTimer: null,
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
        if (activeSession !== session) return;
        if (!filenames.length) {
            console.error(`No HOME background photographs found in ${session.folder}.`);
            return;
        }
        session.filenames = filenames;
        session.sequence = shuffle(filenames);
        const incomingLayer = activeLayer === -1 ? 0 : 1 - activeLayer;
        let firstFilename = null;

        for (let attempt = 0; attempt < filenames.length; attempt += 1) {
            if (activeSession !== session) return;
            const filename = nextFilename(session);
            if (await loadImage(layers[incomingLayer], session.folder, filename)) {
                firstFilename = filename;
                break;
            }
        }

        if (activeSession !== session) return;
        if (!firstFilename) {
            console.error(`No HOME background photograph could be loaded from ${session.folder}.`);
            return;
        }

        const outgoingLayer = activeLayer;
        syncNavigationTone(session.mode, firstFilename);
        layers[incomingLayer].classList.add('is-visible');
        if (outgoingLayer !== -1) layers[outgoingLayer].classList.remove('is-visible');
        activeLayer = incomingLayer;
        session.lastShown = firstFilename;
        scheduleAdvance(session);
    }

    const handleViewportChange = () => { void selectBackgroundSet(); };
    if (typeof mobilePortraitQuery.addEventListener === 'function') {
        mobilePortraitQuery.addEventListener('change', handleViewportChange);
    } else {
        mobilePortraitQuery.addListener(handleViewportChange);
    }

    void selectBackgroundSet();
})();
