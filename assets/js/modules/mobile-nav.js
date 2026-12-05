export function initMobileNav() {
	const topbar = document.querySelector('.topbar');
	const toggle = topbar?.querySelector('[data-nav-toggle]');
	const nav = topbar?.querySelector('#site-navigation');
	const visitLink = topbar?.querySelector('.topbar__link');
	const backdrop = document.querySelector('[data-nav-backdrop]');
	const mobile = matchMedia('(max-width: 760px)');
	if (!topbar || !toggle || !nav || !backdrop) return;

	let isOpen = false;
	const setOpen = (open, restoreFocus = false) => {
		const next = open && mobile.matches;
		if (next === isOpen) return;
		isOpen = next;
		topbar.classList.toggle('is-menu-open', isOpen);
		toggle.setAttribute('aria-expanded', String(isOpen));
		toggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
		document.documentElement.classList.toggle('nav-open', isOpen);
		document.body.classList.toggle('nav-open', isOpen);

		if (isOpen) {
			window.__lenis?.stop();
			nav.querySelector('a[href]')?.focus();
		} else {
			window.__lenis?.start();
			if (restoreFocus) toggle.focus();
		}
	};

	toggle.addEventListener('click', () => setOpen(!isOpen));
	backdrop.addEventListener('click', () => setOpen(false, true));
	nav.addEventListener('click', (event) => {
		if (event.target instanceof Element && event.target.closest('a[href]')) setOpen(false);
	});
	visitLink?.addEventListener('click', () => setOpen(false));

	document.addEventListener('keydown', (event) => {
		if (!isOpen) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			setOpen(false, true);
			return;
		}
		if (event.key !== 'Tab') return;

		const focusable = [toggle, ...nav.querySelectorAll('a[href]'), visitLink].filter(Boolean);
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	});

	window.addEventListener('resize', () => {
		if (isOpen && !mobile.matches) setOpen(false);
	}, { passive: true });
}
