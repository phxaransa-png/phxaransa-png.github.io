const creditDataPromise = fetch('../credits.json').then(response => {
    if (!response.ok) throw new Error('Could not load project credits');
    return response.json();
}).catch(error => {
    console.error(error);
    return null;
});

function makeInstagramLink(handle) {
    const link = document.createElement('a');
    link.href = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `@${handle}`;
    return link;
}

function renderProjectCredits(content, project) {
    content.replaceChildren();

    if (project.intro) {
        const intro = document.createElement('p');
        intro.className = 'project-credits-intro';
        intro.append(document.createTextNode(`${project.intro.text} `));
        intro.appendChild(makeInstagramLink(project.intro.instagram));
        content.appendChild(intro);
    }

    (project.sections || []).forEach(item => {
        if (item.type === 'instagram') {
            const line = document.createElement('p');
            line.className = 'project-credits-person';
            line.appendChild(makeInstagramLink(item.instagram));
            content.appendChild(line);
            return;
        }

        if (item.type === 'heading') {
            const heading = document.createElement('h3');
            heading.className = 'project-credits-additional-heading';
            heading.textContent = item.text;
            content.appendChild(heading);
            return;
        }

        const group = document.createElement('section');
        group.className = 'project-credits-group';

        const role = document.createElement('h3');
        role.className = 'project-credits-role';
        role.textContent = item.role;
        group.appendChild(role);

        (item.people || []).forEach(person => {
            const line = document.createElement('p');
            line.className = 'project-credits-person';
            line.append(document.createTextNode(`${person.name} (`));
            const instagramHandles = [person.instagram, ...(person.additionalInstagrams || [])].filter(Boolean);
            instagramHandles.forEach((handle, index) => {
                if (index > 0) line.append(document.createTextNode(' / '));
                line.appendChild(makeInstagramLink(handle));
            });
            line.append(document.createTextNode(')'));
            group.appendChild(line);
        });

        content.appendChild(group);
    });
}

function initializeCreditTrigger(trigger) {
    if (trigger.dataset.creditsReady === 'true') return;

    const projectKey = trigger.dataset.projectCreditTrigger;
    if (!projectKey) return;

    trigger.dataset.creditsReady = 'true';
    const popover = document.createElement('aside');
    popover.className = 'project-credits-popover';
    popover.hidden = true;
    popover.dataset.projectKey = projectKey;
    popover.id = `project-credits-${projectKey}`;
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-modal', 'false');

    const heading = document.createElement('h2');
    heading.className = 'project-credits-heading';
    heading.id = `${popover.id}-heading`;
    heading.textContent = 'PROJECT CREDITS';
    popover.setAttribute('aria-labelledby', heading.id);

    const content = document.createElement('div');
    content.className = 'project-credits-content';
    popover.append(heading, content);
    document.body.appendChild(popover);

    trigger.setAttribute('aria-controls', popover.id);
    trigger.setAttribute('aria-haspopup', 'dialog');

    const indicator = trigger.querySelector('.project-credit-indicator');
    let isOpen = false;
    let openingPromise = null;
    let closeTimer = null;

    function updateTrigger() {
        trigger.setAttribute('aria-expanded', String(isOpen));
        if (indicator) indicator.textContent = isOpen ? '−' : '+';
    }

    function openCredits() {
        if (isOpen) return;
        isOpen = true;
        window.clearTimeout(closeTimer);
        popover.hidden = false;
        updateTrigger();
        document.dispatchEvent(new CustomEvent('project-credits-state', {
            detail: { projectKey, open: true }
        }));
        window.requestAnimationFrame(() => popover.classList.add('is-open'));
    }

    function closeCredits({ returnFocus = false } = {}) {
        if (!isOpen) return;
        isOpen = false;
        popover.classList.remove('is-open');
        updateTrigger();
        document.dispatchEvent(new CustomEvent('project-credits-state', {
            detail: { projectKey, open: false }
        }));
        closeTimer = window.setTimeout(() => {
            if (!isOpen) popover.hidden = true;
        }, 240);
        if (returnFocus) trigger.focus();
    }

    trigger.addEventListener('click', () => {
        if (isOpen) {
            closeCredits();
            return;
        }
        openCredits();
        if (openingPromise) return;

        openingPromise = creditDataPromise
            .then(allCredits => {
                const project = allCredits && allCredits[projectKey];
                if (!project) throw new Error(`Credits not found for ${projectKey}`);
                renderProjectCredits(content, project);
            })
            .catch(error => {
                console.error(error);
                content.textContent = 'Project credits are unavailable.';
            })
            .finally(() => {
                openingPromise = null;
            });
    });

    document.addEventListener('click', event => {
        if (!isOpen || popover.contains(event.target) || trigger.contains(event.target)) return;
        closeCredits();
    });

    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !isOpen) return;
        event.preventDefault();
        closeCredits({ returnFocus: true });
    });
}

function initializeProjectCredits() {
    document.querySelectorAll('[data-project-credit-trigger]').forEach(initializeCreditTrigger);
}

initializeProjectCredits();
new MutationObserver(initializeProjectCredits).observe(document.body, {
    childList: true,
    subtree: true
});
