const container = document.getElementById('project-slideshow');

if (container) {
    const galleryFolder = container.dataset.folder;
    const projectLabel = container.dataset.label || galleryFolder;
    const projectTitle = container.dataset.projectTitle || projectLabel;
    const projectSubtitle = container.dataset.projectSubtitle || '';
    const status = container.querySelector('.slideshow-status');

    function assetUrl(file) {
        const encodedPath = file.split('/').map(encodeURIComponent).join('/');
        return `../assets/${encodeURIComponent(galleryFolder)}/${encodedPath}`;
    }

    function createArrow(className, label, path) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `slideshow-arrow ${className}`;
        button.setAttribute('aria-label', label);
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;
        return button;
    }

    const stage = document.createElement('div');
    stage.className = 'slideshow-stage';
    stage.setAttribute('aria-label', `${projectTitle} photographs`);

    const slideLayers = [0, 1].map(() => {
        const image = document.createElement('img');
        image.className = 'slideshow-image';
        image.alt = '';
        image.decoding = 'async';
        image.draggable = false;
        image.setAttribute('aria-hidden', 'true');
        stage.appendChild(image);
        return image;
    });

    const previousButton = createArrow(
        'slideshow-arrow-previous',
        'Previous photograph',
        'M15 5 8 12l7 7'
    );
    const nextButton = createArrow(
        'slideshow-arrow-next',
        'Next photograph',
        'M9 5l7 7-7 7'
    );

    const caption = document.createElement('section');
    caption.className = 'slideshow-caption';
    const title = document.createElement('h1');
    const creditTrigger = document.createElement('button');
    creditTrigger.type = 'button';
    creditTrigger.className = 'project-credit-trigger';
    creditTrigger.dataset.projectCreditTrigger = container.dataset.projectKey;
    creditTrigger.setAttribute('aria-expanded', 'false');
    const creditName = document.createElement('span');
    creditName.className = 'project-credit-name';
    creditName.textContent = projectTitle;
    const creditIndicator = document.createElement('span');
    creditIndicator.className = 'project-credit-indicator';
    creditIndicator.setAttribute('aria-hidden', 'true');
    creditIndicator.textContent = '+';
    creditTrigger.append(creditName, creditIndicator);
    title.appendChild(creditTrigger);
    caption.appendChild(title);
    if (projectSubtitle) {
        const subtitle = document.createElement('p');
        subtitle.textContent = projectSubtitle;
        caption.appendChild(subtitle);
    }

    const toggleButton = document.createElement('button');
    toggleButton.type = 'button';
    toggleButton.className = 'slideshow-toggle';
    toggleButton.innerHTML = '<span class="slideshow-toggle-icon" aria-hidden="true"></span><span class="slideshow-toggle-label"></span>';
    const toggleLabel = toggleButton.querySelector('.slideshow-toggle-label');

    container.replaceChildren(stage, previousButton, nextButton, caption, toggleButton, status);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let entries = [];
    let currentIndex = 0;
    let activeLayer = -1;
    let activeRequest = 0;
    let slideLoaded = false;
    let isPaused = reducedMotion.matches;
    let autoplayTimer = null;
    let preloadedIndex = -1;
    let preloadedImage = null;
    let creditsOpen = false;
    let pauseBeforeCredits = null;

    function clearAutoplay() {
        window.clearTimeout(autoplayTimer);
        autoplayTimer = null;
    }

    function updateToggle() {
        toggleButton.classList.toggle('is-paused', isPaused);
        toggleButton.setAttribute('aria-pressed', String(isPaused));
        toggleButton.setAttribute('aria-label', isPaused ? 'Resume slideshow' : 'Pause slideshow');
        toggleLabel.textContent = isPaused ? 'PLAY' : 'PAUSE';
    }

    function scheduleAutoplay() {
        clearAutoplay();
        if (isPaused || document.hidden || !slideLoaded || entries.length < 2) return;

        autoplayTimer = window.setTimeout(() => {
            showSlide((currentIndex + 1) % entries.length);
        }, 6000);
    }

    document.addEventListener('project-credits-state', event => {
        if (event.detail.projectKey !== container.dataset.projectKey) return;

        if (event.detail.open) {
            if (!creditsOpen) pauseBeforeCredits = isPaused;
            creditsOpen = true;
            isPaused = true;
            clearAutoplay();
            updateToggle();
            return;
        }

        if (!creditsOpen) return;
        creditsOpen = false;
        isPaused = pauseBeforeCredits;
        pauseBeforeCredits = null;
        updateToggle();
        scheduleAutoplay();
    });

    function preloadNextSlide() {
        if (entries.length < 2) return;

        const nextIndex = (currentIndex + 1) % entries.length;
        if (preloadedIndex === nextIndex && preloadedImage) return;

        preloadedIndex = nextIndex;
        preloadedImage = new Image();
        preloadedImage.decoding = 'async';
        preloadedImage.src = assetUrl(entries[nextIndex].file);
    }

    function showSlide(index) {
        if (!entries.length) return;

        clearAutoplay();
        const previousIndex = currentIndex;
        currentIndex = (index + entries.length) % entries.length;
        slideLoaded = false;

        const requestId = ++activeRequest;
        const incomingLayer = activeLayer === 0 ? 1 : 0;
        const incomingImage = slideLayers[incomingLayer];
        const entry = entries[currentIndex];
        let revealed = false;

        incomingImage.classList.remove('is-visible');
        incomingImage.setAttribute('aria-hidden', 'true');
        incomingImage.alt = `${projectTitle}, photograph ${currentIndex + 1} of ${entries.length}`;

        const revealImage = () => {
            if (revealed || requestId !== activeRequest) return;
            revealed = true;
            incomingImage.onload = null;
            incomingImage.onerror = null;

            if (activeLayer !== -1) {
                slideLayers[activeLayer].classList.remove('is-visible');
                slideLayers[activeLayer].setAttribute('aria-hidden', 'true');
            }

            incomingImage.classList.add('is-visible');
            incomingImage.setAttribute('aria-hidden', 'false');
            activeLayer = incomingLayer;
            slideLoaded = true;
            status.hidden = true;
            preloadNextSlide();
            scheduleAutoplay();
        };

        incomingImage.onload = revealImage;
        incomingImage.onerror = () => {
            if (requestId !== activeRequest) return;
            incomingImage.onload = null;
            incomingImage.onerror = null;
            currentIndex = previousIndex;
            slideLoaded = activeLayer !== -1;
            status.textContent = `Unable to load a photograph for ${projectTitle}.`;
            status.hidden = false;
            scheduleAutoplay();
        };

        incomingImage.src = assetUrl(entry.file);
        if (incomingImage.complete && incomingImage.naturalWidth > 0) {
            window.requestAnimationFrame(revealImage);
        }
    }

    function moveSlide(direction) {
        if (creditsOpen || entries.length < 2) return;
        showSlide((currentIndex + direction + entries.length) % entries.length);
    }

    previousButton.addEventListener('click', () => moveSlide(-1));
    nextButton.addEventListener('click', () => moveSlide(1));

    toggleButton.addEventListener('click', () => {
        if (creditsOpen) return;
        isPaused = !isPaused;
        updateToggle();
        if (isPaused) clearAutoplay();
        else scheduleAutoplay();
    });

    document.addEventListener('keydown', event => {
        if (creditsOpen) return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const target = event.target;
        if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;

        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            moveSlide(-1);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            moveSlide(1);
        }
    });

    let touchStart = null;
    stage.addEventListener('touchstart', event => {
        if (event.touches.length !== 1) {
            touchStart = null;
            return;
        }
        touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });

    stage.addEventListener('touchend', event => {
        if (!touchStart || event.changedTouches.length !== 1) return;
        const deltaX = event.changedTouches[0].clientX - touchStart.x;
        const deltaY = event.changedTouches[0].clientY - touchStart.y;
        touchStart = null;

        if (Math.abs(deltaX) < 45 || Math.abs(deltaX) < Math.abs(deltaY)) return;
        moveSlide(deltaX < 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) clearAutoplay();
        else scheduleAutoplay();
    });

    window.addEventListener('pagehide', () => {
        clearAutoplay();
    });

    window.addEventListener('pageshow', () => {
        if (activeLayer === -1 && entries.length) showSlide(currentIndex);
        else scheduleAutoplay();
    });

    const handleReducedMotionChange = event => {
        if (!event.matches) return;
        isPaused = true;
        updateToggle();
        clearAutoplay();
    };
    if (typeof reducedMotion.addEventListener === 'function') {
        reducedMotion.addEventListener('change', handleReducedMotionChange);
    } else {
        reducedMotion.addListener(handleReducedMotionChange);
    }

    updateToggle();

    fetch(`gallery-photos/${encodeURIComponent(galleryFolder)}.json`)
        .then(response => {
            if (!response.ok) throw new Error(`Could not load ${galleryFolder} gallery`);
            return response.json();
        })
        .then(files => {
            entries = files
                .map(entry => typeof entry === 'string' ? { file: entry } : entry)
                .filter(entry => entry && typeof entry.file === 'string');

            if (!entries.length) throw new Error(`No photographs found for ${galleryFolder}`);

            previousButton.disabled = entries.length < 2;
            nextButton.disabled = entries.length < 2;
            status.hidden = true;
            showSlide(0);
        })
        .catch(error => {
            console.error(error);
            status.textContent = `Unable to load ${projectTitle} photographs.`;
            status.hidden = false;
            previousButton.disabled = true;
            nextButton.disabled = true;
        });
}
