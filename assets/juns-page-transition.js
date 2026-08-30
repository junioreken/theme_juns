(() => {
  const FLAG = 'juns-pt';
  const LAYOUT_KEY = 'juns-pt-layout';
  const TILE_MS = 260;
  const STAGGER_MS = 80;
  const HOLD_MS = 50;

  if (window.Shopify && window.Shopify.designMode) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    try {
      sessionStorage.removeItem(FLAG);
      sessionStorage.removeItem(LAYOUT_KEY);
    } catch (error) {}
    document.documentElement.classList.remove('juns-pt-pending');
    return;
  }

  let busy = false;

  const skipPath = (url) => {
    try {
      const path = new URL(url, window.location.origin).pathname;
      return path.includes('/checkout') || path.startsWith('/challenge');
    } catch (error) {
      return true;
    }
  };

  const randomBetween = (min, max) => min + Math.random() * (max - min);

  const createLayout = () => {
    const cols = 6;
    const rows = 5;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const cellW = width / cols;
    const cellH = height / rows;
    const tiles = [];

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const extraW = cellW * randomBetween(0.25, 0.85);
        const extraH = cellH * randomBetween(0.25, 0.85);
        tiles.push({
          left: Math.max(-40, col * cellW - extraW * 0.32 + randomBetween(-cellW * 0.22, cellW * 0.22)),
          top: Math.max(-40, row * cellH - extraH * 0.32 + randomBetween(-cellH * 0.22, cellH * 0.22)),
          width: cellW + extraW,
          height: cellH + extraH,
          delay: randomBetween(0, STAGGER_MS / 1000),
        });
      }
    }

    for (let i = 0; i < 8; i += 1) {
      tiles.push({
        left: randomBetween(-80, width * 0.55),
        top: randomBetween(-80, height * 0.55),
        width: randomBetween(width * 0.22, width * 0.48),
        height: randomBetween(height * 0.18, height * 0.42),
        delay: randomBetween(0, STAGGER_MS / 1000),
      });
    }

    return tiles;
  };

  const readLayout = () => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(LAYOUT_KEY) || 'null');
      if (Array.isArray(stored) && stored.length) return stored;
    } catch (error) {}
    return createLayout();
  };

  const writeLayout = (layout) => {
    try {
      sessionStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch (error) {}
  };

  const paintTiles = (cover, layout) => {
    const fragment = document.createDocumentFragment();
    layout.forEach((item) => {
      const tile = document.createElement('span');
      tile.className = 'juns-pt-cover__tile';
      tile.style.left = `${item.left}px`;
      tile.style.top = `${item.top}px`;
      tile.style.width = `${item.width}px`;
      tile.style.height = `${item.height}px`;
      tile.style.setProperty('--juns-pt-delay', `${item.delay}s`);
      fragment.appendChild(tile);
    });
    cover.appendChild(fragment);
  };

  const getCover = () => document.querySelector('.juns-pt-cover');

  const makeCover = (layout, holding) => {
    const existing = getCover();
    if (existing) existing.remove();
    const cover = document.createElement('div');
    cover.className = 'juns-pt-cover is-blocking';
    cover.setAttribute('aria-hidden', 'true');
    paintTiles(cover, layout);
    if (holding) cover.classList.add('is-holding');
    document.body.appendChild(cover);
    return cover;
  };

  const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const nextFrame = () => new Promise((resolve) => window.requestAnimationFrame(() => resolve()));

  const playIn = async () => {
    const layout = createLayout();
    writeLayout(layout);
    const cover = makeCover(layout, false);
    await nextFrame();
    cover.classList.add('is-covering');
    await wait(TILE_MS + STAGGER_MS + HOLD_MS);
    cover.classList.remove('is-covering');
    cover.classList.add('is-holding');
    return cover;
  };

  const playOut = async (reuseCover) => {
    const layout = readLayout();
    const cover = reuseCover && reuseCover.isConnected ? reuseCover : makeCover(layout, true);
    cover.classList.add('is-holding', 'is-blocking');
    document.documentElement.classList.remove('juns-pt-pending');
    await wait(HOLD_MS);
    cover.classList.remove('is-holding');
    cover.classList.add('is-revealing');
    await wait(TILE_MS + STAGGER_MS);
    cover.remove();
    try {
      sessionStorage.removeItem(LAYOUT_KEY);
    } catch (error) {}
  };

  const isSamePage = (url) => {
    return url.pathname === window.location.pathname && url.search === window.location.search;
  };

  const resolveHref = (value) => {
    try {
      return new URL(value, window.location.href);
    } catch (error) {
      return null;
    }
  };

  const shouldNavigate = (url) => {
    if (!url) return false;
    if (url.origin !== window.location.origin) return false;
    if (skipPath(url.href)) return false;
    if (isSamePage(url) && url.hash) return false;
    if (url.href === window.location.href) return false;
    return true;
  };

  const isEssentialLink = (anchor) => {
    if (!anchor) return false;
    if (anchor.hasAttribute('data-juns-transition')) return true;
    if (anchor.closest('header-drawer .menu-drawer, .juns-nav')) return true;
    if (anchor.closest('.header__heading, .header__heading-link')) return true;
    if (anchor.closest('.juns-campaigns, .juns-women-men, .juns-details')) return true;
    if (anchor.closest('.juns-collection-nav')) return true;
    return false;
  };

  const go = async (href) => {
    if (busy) return;
    busy = true;
    try {
      sessionStorage.setItem(FLAG, '1');
    } catch (error) {}
    await playIn();
    window.location.assign(href);
  };

  const swapScreen = async (changeScreen) => {
    if (busy) return;
    busy = true;
    const cover = await playIn();
    changeScreen();
    await playOut(cover);
    busy = false;
  };

  const menuSummaryFrom = (target) => {
    const summary = target.closest && target.closest('header-drawer summary, header-drawer > details > summary');
    if (!summary) return null;
    if (summary.closest('.menu-drawer__submenu, .has-submenu > details')) return null;
    return summary.matches('.header__icon--menu, .header__icon--summary') ? summary : null;
  };

  document.addEventListener(
    'click',
    (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (event.button && event.button !== 0) return;

      const menuSummary = menuSummaryFrom(event.target);
      if (menuSummary) {
        event.preventDefault();
        event.stopPropagation();
        const details = menuSummary.closest('details');
        const drawer = menuSummary.closest('header-drawer');
        const isOpen = details && details.hasAttribute('open');
        swapScreen(() => {
          if (!details || !drawer) return;
          if (isOpen) {
            drawer.closeMenuDrawer(event, menuSummary);
          } else {
            details.setAttribute('open', '');
            drawer.openMenuDrawer(menuSummary);
          }
        });
        return;
      }

      const anchor = event.target.closest('a[href]');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const raw = anchor.getAttribute('href');
      if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) {
        return;
      }

      const url = resolveHref(anchor.href);
      if (!shouldNavigate(url)) return;
      if (!isEssentialLink(anchor)) return;
      event.preventDefault();
      go(url.href);
    },
    true
  );

  try {
    if (sessionStorage.getItem(FLAG) === '1') {
      sessionStorage.removeItem(FLAG);
      const startReveal = () => playOut();
      if (document.body) startReveal();
      else document.addEventListener('DOMContentLoaded', startReveal, { once: true });
    } else {
      document.documentElement.classList.remove('juns-pt-pending');
    }
  } catch (error) {
    document.documentElement.classList.remove('juns-pt-pending');
  }
})();
