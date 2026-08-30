(() => {
  const getRoot = () => document.querySelector('product-info.juns-product');
  if (!getRoot()) return;
  if (window.__junsProductBound) {
    document.dispatchEvent(new CustomEvent('juns-product:refresh'));
    return;
  }
  window.__junsProductBound = true;

  const root = new Proxy(
    {},
    {
      get(_target, prop) {
        const el = getRoot();
        if (!el) return undefined;
        const value = el[prop];
        return typeof value === 'function' ? value.bind(el) : value;
      },
      set(_target, prop, value) {
        const el = getRoot();
        if (!el) return false;
        el[prop] = value;
        return true;
      },
    }
  );

  const mobileQuery = window.matchMedia('(max-width: 749px)');
  let observer;
  let addObserver;
  let pendingSizeAdd = false;
  let sizeReady = false;
  let ignoreSizePickUntil = 0;
  let colorChanging = false;

  const getAdd = () => getRoot()?.querySelector('.product-form__submit');
  const getForm = () => getRoot()?.querySelector('form[data-type="add-to-cart-form"]');
  const getSticky = () => document.querySelector('[data-juns-sticky]');
  const getStickyAdd = () => document.querySelector('[data-juns-sticky-add]');
  const getStickyPrice = () => document.querySelector('[data-juns-sticky-price]');
  const getSizeOption = () =>
    document.querySelector(
      '[data-juns-size], .juns-product-option--size.is-sheet-open, .juns-product .juns-product-option--size'
    ) ||
    Array.from(document.querySelectorAll('.juns-product variant-selects fieldset.product-form__input--pill')).find(
      (fieldset) => !fieldset.classList.contains('juns-product-option--color')
    ) ||
    null;

  const restoreAddLabel = () => {
    const inPageAdd = getAdd();
    if (!inPageAdd || inPageAdd.disabled) return;
    const addLabel = inPageAdd.getAttribute('data-juns-add');
    if (!addLabel) return;
    const label =
      inPageAdd.querySelector('span:not(.loading-overlay__spinner, .svg-wrapper, .spinner)') || inPageAdd;
    if (root.classList.contains('is-size-open')) return;
    if (label && label.textContent.trim() !== addLabel) {
      label.textContent = addLabel;
    }
  };

  const openDescription = () => {
    const details = root.querySelector('.product__accordion details');
    if (details) details.open = true;
  };

  const setupDescriptionToggle = () => {
    const description = root.querySelector('.product-description');
    if (!description || description.dataset.junsSeeReady) return;
    description.dataset.junsSeeReady = 'true';
    const seeMore = root.getAttribute('data-juns-see-more') || 'See more';
    const seeLess = root.getAttribute('data-juns-see-less') || 'See less';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'juns-product-see';
    const applyClamp = () => {
      const wasClamped = description.classList.contains('is-clamped');
      description.classList.remove('is-clamped');
      const needsToggle = description.scrollHeight > 140;
      if (!needsToggle) {
        button.hidden = true;
        return;
      }
      button.hidden = false;
      if (wasClamped || button.dataset.expanded !== 'true') {
        description.classList.add('is-clamped');
        button.textContent = seeMore;
        button.dataset.expanded = 'false';
      } else {
        button.textContent = seeLess;
      }
    };
    button.addEventListener('click', () => {
      const expanded = button.dataset.expanded === 'true';
      description.classList.toggle('is-clamped', expanded);
      button.dataset.expanded = expanded ? 'false' : 'true';
      button.textContent = expanded ? seeMore : seeLess;
      requestAnimationFrame(syncInfoSpill);
    });
    description.insertAdjacentElement('afterend', button);
    applyClamp();
  };

  const getGalleryItems = () => {
    const product = document.querySelector('.juns-product .product');
    if (!product) return [];
    return Array.from(product.querySelectorAll('.product__media-item'));
  };

  const getItemMediaId = (item) => {
    const raw = item?.dataset?.mediaId || '';
    const match = String(raw).match(/(\d+)$/);
    return match ? Number(match[1]) : null;
  };

  const getSelectedVariant = () => {
    const raw = document.querySelector('variant-selects [data-selected-variant]')?.textContent;
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  };

  let lastVariant = getSelectedVariant();

  const pickHero = (items) => {
    const visible = items.filter((item) => !item.classList.contains('hidden'));
    const featuredId = Number(
      lastVariant?.featured_media?.id || getSelectedVariant()?.featured_media?.id
    );
    if (featuredId) {
      const featured = visible.find((item) => getItemMediaId(item) === featuredId);
      if (featured) return featured;
    }
    return visible[0] || null;
  };

  const accordionLabel = (el) => (el?.querySelector('.accordion__title')?.textContent || '').trim().toLowerCase();

  const syncInfoSpill = () => {
    const product = document.querySelector('.juns-product .product');
    const info = document.querySelector('.juns-product .product__info-wrapper');
    const hero = document.querySelector('.juns-product .juns-media-hero');
    if (!product) return;
    if (mobileQuery.matches || !info || !hero) {
      product.style.removeProperty('--juns-info-spill');
      return;
    }
    const extra = Math.max(0, info.getBoundingClientRect().height - hero.getBoundingClientRect().height);
    product.style.setProperty('--juns-info-spill', extra ? `${extra + 24}px` : '0px');
  };

  let infoSpillObserver = null;
  const observeInfoSpill = () => {
    const info = document.querySelector('.juns-product .product__info-wrapper');
    if (!info || !('ResizeObserver' in window)) return;
    infoSpillObserver?.disconnect();
    infoSpillObserver = new ResizeObserver(() => syncInfoSpill());
    infoSpillObserver.observe(info);
    syncInfoSpill();
  };

  let galleryObserver = null;
  let layingOut = false;
  let layoutQueued = false;
  let heroTimers = [];
  let tabsReady = false;

  const stampInfoOrder = () => {
    const info = document.querySelector('.juns-product .product__info-container');
    if (!info) return;
    Array.from(info.children).forEach((child, index) => {
      if (child.dataset.junsHome == null) child.dataset.junsHome = String(index);
    });
  };

  const restoreInfoOrder = () => {
    const info = document.querySelector('.juns-product .product__info-container');
    if (!info) return;
    Array.from(document.querySelectorAll('.juns-product [data-juns-home]'))
      .sort((a, b) => Number(a.dataset.junsHome) - Number(b.dataset.junsHome))
      .forEach((child) => info.appendChild(child));
  };

  const placeSizeChart = (inline) => {
    const chart =
      document.querySelector('.juns-product-measurements .dynamic-size-chart') ||
      document.querySelector('#PopupModal-juns-measurements .dynamic-size-chart');
    if (!chart) return;
    if (inline) {
      const panel = document.querySelector('.juns-product-measurements');
      if (panel && chart.parentElement !== panel) panel.appendChild(chart);
      return;
    }
    const modalInfo = document.querySelector('#PopupModal-juns-measurements .product-popup-modal__content-info');
    if (modalInfo && chart.parentElement !== modalInfo) modalInfo.appendChild(chart);
  };

  const syncDescriptionRef = () => {
    const ref = document.querySelector('[data-juns-desc-ref]');
    const legend = document.querySelector('.juns-product-option--color legend');
    if (!ref || !legend) return;
    ref.textContent = legend.textContent.replace(/\s+/g, ' ').trim();
  };

  const syncColorTabVisibility = () => {
    if (!mobileQuery.matches) return;
    const color = document.querySelector('.juns-product-after .juns-product-option--color');
    if (!color) return;
    const colorTab = document.querySelector('.juns-product-tabs__btn[data-juns-tab="color"]') ||
      Array.from(document.querySelectorAll('.juns-product-tabs__btn')).find((button) =>
        /color|colour|couleur/i.test(button.textContent || '')
      );
    const colorActive = Boolean(
      colorTab?.classList.contains('is-active') || colorTab?.getAttribute('aria-selected') === 'true'
    );
    color.hidden = !colorActive;
    color.classList.toggle('is-tab-active', colorActive);
  };

  const setupMobileTabs = () => {
    const after = document.querySelector('[data-juns-after]');
    if (!after || tabsReady || !mobileQuery.matches) return;

    const desc = after.querySelector('.product__accordion:has(.product-description)');
    const color = Array.from(after.querySelectorAll('.juns-product-option--color')).find(
      (el) => el.style.display !== 'none'
    );
    const contents = Array.from(after.querySelectorAll('.product__accordion')).find((el) =>
      /composition|care|content/.test(accordionLabel(el))
    );
    const measurements = after.querySelector('.juns-product-measurements');
    const panels = [
      {
        key: 'description',
        label: root.getAttribute('data-juns-tab-description') || 'Description',
        node: desc,
      },
      {
        key: 'color',
        label: root.getAttribute('data-juns-tab-color') || 'Color',
        node: color,
      },
      {
        key: 'contents',
        label: root.getAttribute('data-juns-tab-contents') || 'Contents',
        node: contents,
      },
      {
        key: 'measurements',
        label: root.getAttribute('data-juns-tab-measurements') || 'Measurements',
        node: measurements,
      },
    ].filter((panel) => panel.node);

    if (!panels.length) return;

    if (desc && color && !desc.querySelector('[data-juns-desc-ref]')) {
      const ref = document.createElement('p');
      ref.className = 'juns-product-ref';
      ref.setAttribute('data-juns-desc-ref', '');
      desc.appendChild(ref);
    }
    syncDescriptionRef();

    const tabs = document.createElement('div');
    tabs.className = 'juns-product-tabs';
    tabs.setAttribute('data-juns-tabs', '');
    tabs.setAttribute('role', 'tablist');
    after.prepend(tabs);

    const livePanel = (panel) => {
      if (panel.key === 'color') {
        panel.node = after.querySelector('.juns-product-option--color') || panel.node;
      }
      return panel.node;
    };

    const setActive = (index) => {
      panels.forEach((panel, panelIndex) => {
        const selected = panelIndex === index;
        const node = livePanel(panel);
        panel.button.setAttribute('aria-selected', selected ? 'true' : 'false');
        panel.button.classList.toggle('is-active', selected);
        if (!node) return;
        node.hidden = !selected;
        node.classList.toggle('is-tab-active', selected);
        const details = node.querySelector('details');
        if (details) details.open = selected;
      });
      syncColorTabVisibility();
    };

    panels.forEach((panel, index) => {
      panel.node.classList.add('juns-product-panel');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'juns-product-tabs__btn';
      button.setAttribute('role', 'tab');
      button.dataset.junsTab = panel.key;
      button.textContent = panel.label;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        setActive(index);
      });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        setActive(index);
      });
      panel.button = button;
      tabs.appendChild(button);
    });
    tabsReady = true;
    setActive(0);
    syncColorTabVisibility();
  };

  const ensureAfterBlock = (product) => {
    let after = product.querySelector('[data-juns-after]');
    if (after) return after;
    after = document.createElement('li');
    after.className = 'juns-product-after';
    after.setAttribute('data-juns-after', '');
    return after;
  };

  const returnMovedMedia = (list) => {
    const extra = list.closest('.juns-product')?.querySelector('[data-juns-more-media]');
    if (!extra) return;
    Array.from(extra.querySelectorAll('.product__media-item')).forEach((item) => {
      list.appendChild(item);
    });
    extra.remove();
  };

  const layoutMobilePage = () => {
    const product = document.querySelector('.juns-product .product');
    const info = document.querySelector('.juns-product .product__info-wrapper');
    const media = product?.querySelector('.product__media-wrapper');
    const list = product?.querySelector('.product__media-list');
    if (!product || !info || !media || !list) return;

    stampInfoOrder();
    const after = ensureAfterBlock(product);
    returnMovedMedia(list);

    if (!mobileQuery.matches) {
      after.hidden = true;
      placeSizeChart(false);
      restoreInfoOrder();
      after.querySelector('[data-juns-tabs]')?.remove();
      after.querySelector('[data-juns-desc-ref]')?.remove();
      after.querySelectorAll('.juns-product-panel').forEach((panel) => {
        panel.hidden = false;
        panel.classList.remove('is-tab-active', 'juns-product-panel');
      });
      tabsReady = false;
      return;
    }

    after.hidden = false;
    list.appendChild(after);

    const variants = product.querySelector('variant-selects');
    const accordions = Array.from(product.querySelectorAll('.product__accordion'));
    const desc = accordions.find((el) => el.querySelector('.product-description'));
    const contents = accordions.find((el) => /composition|care|content/.test(accordionLabel(el)));
    const shipping = accordions.find((el) => accordionLabel(el).includes('shipping'));
    const measurements = product.querySelector('.juns-product-measurements');
    const help = product.querySelector('.juns-product-help');
    const look = product.querySelector('.juns-complete-look');

    [desc, variants, contents, measurements].forEach((node) => {
      if (node && node.parentElement !== after) after.appendChild(node);
    });
    placeSizeChart(true);

    let cursor = media;
    [shipping, help, look].forEach((node) => {
      if (!node) return;
      cursor.after(node);
      cursor = node;
    });
    setupMobileTabs();
  };

  const restackMobileGallery = () => {
    const list = document.querySelector('.juns-product .product__media-list');
    if (!list) return;
    returnMovedMedia(list);
  };

  const markGalleryHero = ({ relayout = true } = {}) => {
    if (layingOut) {
      layoutQueued = true;
      return;
    }
    layingOut = true;
    galleryObserver?.disconnect();
    const items = getGalleryItems();
    const hero = pickHero(items);
    items.forEach((item) => {
      item.classList.toggle('juns-media-hero', item === hero);
    });
    if (relayout) {
      restackMobileGallery();
      layoutMobilePage();
    }
    requestAnimationFrame(() => {
      layingOut = false;
      bindGalleryObserver();
      syncInfoSpill();
      syncColorTabVisibility();
      restoreStickyColorScroll();
      if (heroDockObserver) {
        const hero = document.querySelector('.juns-product .juns-media-hero');
        const after = document.querySelector('.juns-product-after');
        if (hero) heroDockObserver.observe(hero);
        if (after) heroDockObserver.observe(after);
      }
      if (layoutQueued) {
        layoutQueued = false;
        markGalleryHero({ relayout });
      }
    });
  };

  const scheduleHeroLayout = (variant) => {
    if (variant) lastVariant = variant;
    const relayout = !document.documentElement.hasAttribute('data-juns-keep-scroll');
    markGalleryHero({ relayout });
    heroTimers.forEach((timer) => clearTimeout(timer));
    heroTimers = [80, 240, 560].map((ms) =>
      window.setTimeout(() => markGalleryHero({ relayout: false }), ms)
    );
  };

  const bindGalleryObserver = () => {
    const product = document.querySelector('.juns-product .product');
    if (!product) return;
    galleryObserver?.disconnect();
    galleryObserver = new MutationObserver((mutations) => {
      const hiddenChanged = mutations.some((mutation) => {
        if (mutation.type !== 'attributes' || mutation.attributeName !== 'class') return false;
        const target = mutation.target;
        if (!target.classList?.contains('product__media-item')) return false;
        const wasHidden = (mutation.oldValue || '').split(/\s+/).includes('hidden');
        const isHidden = target.classList.contains('hidden');
        return wasHidden !== isHidden;
      });
      if (hiddenChanged) {
        const afterReady = Boolean(document.querySelector('[data-juns-tabs]'));
        markGalleryHero({
          relayout: !afterReady && !document.documentElement.hasAttribute('data-juns-keep-scroll'),
        });
      }
    });
    galleryObserver.observe(product, {
      attributes: true,
      subtree: true,
      attributeFilter: ['class'],
      attributeOldValue: true,
    });
  };

  const observeGallery = () => {
    const list = document.querySelector('.juns-product .product__media-list');
    if (!list) return;
    markGalleryHero();
  };

  const setupCompleteLook = () => {
    const scroller = root.querySelector('[data-juns-look-list]');
    if (!scroller || scroller.dataset.junsLookReady) return;
    scroller.dataset.junsLookReady = 'true';
    const look = scroller.closest('[data-juns-look]');
    const prev = look?.querySelector('[data-juns-look-prev]');
    const next = look?.querySelector('[data-juns-look-next]');
    const scrollByItem = (direction) => {
      const item = scroller.querySelector('.juns-complete-look__item');
      const amount = (item?.getBoundingClientRect().width || 72) + 12;
      scroller.scrollBy({ left: amount * direction, behavior: 'smooth' });
    };
    prev?.addEventListener('click', () => scrollByItem(-1));
    next?.addEventListener('click', () => scrollByItem(1));
  };

  const updateSku = (variant) => {
    const skuNodes = root.querySelectorAll('[data-juns-sku]');
    if (!skuNodes.length) return;
    const sku = variant?.sku ? String(variant.sku).trim() : '';
    skuNodes.forEach((node) => {
      if (sku) {
        node.hidden = false;
        node.textContent = ` | ${sku}`;
      } else {
        node.hidden = true;
        node.textContent = '';
      }
    });
  };

  const syncWalletSizeLock = () => {
    const wallets =
      document.querySelector('.juns-product-wallets') || getRoot()?.querySelector('.juns-product-wallets');
    if (!wallets) return;
    wallets.classList.toggle('is-size-locked', Boolean(getSizeOption()) && !sizeReady);
  };

  const ensureVariantInCart = () => {
    if (getSizeOption() && !sizeReady) return;
    const form = getForm();
    const id = form?.querySelector('[name="id"]')?.value;
    if (!id) return;
    fetch(`${window.Shopify?.routes?.root || '/'}cart/add.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, quantity: 1 }),
    }).catch(() => {});
  };

  const submitProduct = () => {
    const form = getForm();
    const add = getAdd();
    if (!form || !add || add.disabled) return;
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(add);
    } else {
      form.submit();
    }
  };

  const closeSizes = ({ keepPending } = {}) => {
    if (!root.classList.contains('is-size-open')) {
      if (!keepPending) pendingSizeAdd = false;
      return;
    }
    getSizeOption()?.classList.remove('is-sheet-open');
    root.classList.remove('is-size-open', 'is-size-picked');
    if (!keepPending) pendingSizeAdd = false;
    if (mobileQuery.matches) updateDockFromScroll();
  };

  const ensureSizeClose = () => {
    const sizeOption = getSizeOption();
    if (!sizeOption || sizeOption.querySelector('[data-juns-size-close]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'juns-product-size-close';
    button.setAttribute('data-juns-size-close', '');
    button.setAttribute('aria-label', root.getAttribute('data-juns-close-size') || 'Close');
    button.textContent = '×';
    sizeOption.prepend(button);
  };

  const openSizes = () => {
    const sizeOption = getSizeOption();
    if (!sizeOption) return false;
    ensureSizeClose();
    sizeOption.classList.add('is-sheet-open');
    root.classList.add('is-size-open');
    ignoreSizePickUntil = Date.now() + 450;
    dockPinnedFull = false;
    setDockMode('hidden');
    sizeOption.removeAttribute('hidden');
    return true;
  };

  let stickyHome = null;
  let walletsHome = null;
  let heroDockObserver = null;

  const colorFromName = (name) => {
    const key = String(name || '').toLowerCase();
    if (key.includes('black') || key.includes('noir')) return '#111111';
    if (key.includes('white') || key.includes('ivory') || key.includes('cream')) return '#f4efe6';
    if (key.includes('beige') || key.includes('sand') || key.includes('khaki') || key.includes('camel')) return '#cbb79a';
    if (key.includes('navy')) return '#1b2a4a';
    if (key.includes('blue') || key.includes('denim')) return '#3d5a80';
    if (key.includes('red')) return '#b42318';
    if (key.includes('pink') || key.includes('rose')) return '#e8b4b8';
    if (key.includes('brown') || key.includes('mocha')) return '#6b4423';
    if (key.includes('olive') || key.includes('green')) return '#5c6145';
    if (key.includes('grey') || key.includes('gray') || key.includes('charcoal')) return '#8a8a8a';
    if (key.includes('gold')) return '#c4a35a';
    if (key.includes('yellow')) return '#e2c044';
    if (key.includes('orange') || key.includes('rust')) return '#c45c26';
    if (key.includes('purple') || key.includes('lilac')) return '#7a5c8a';
    return '#c8c4bc';
  };

  const getColorOption = () => {
    const live = getRoot();
    if (mobileQuery.matches) {
      return (
        document.querySelector('.juns-product-after .juns-product-option--color') ||
        live?.querySelector('.juns-product-option--color') ||
        live?.querySelector('variant-selects fieldset.product-form__input--swatch')
      );
    }
    return (
      live?.querySelector('.juns-product-option--color') ||
      live?.querySelector('variant-selects fieldset.product-form__input--swatch')
    );
  };

  const colorLabelKey = (label, input) => {
    const raw =
      input?.value ||
      label.getAttribute('aria-label') ||
      label.dataset.color ||
      label.textContent;
    return String(raw || '')
      .replace(/variant sold out or unavailable/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const isColorUnavailable = (input) =>
    Boolean(
      input?.disabled ||
        input?.classList.contains('disabled') ||
        input?.classList.contains('visually-disabled')
    );

  const beginColorChange = () => {
    colorChanging = true;
    pendingSizeAdd = false;
    sizeReady = false;
    if (root.classList.contains('is-size-open')) closeSizes();
    syncWalletSizeLock();
    window.setTimeout(() => {
      colorChanging = false;
    }, 800);
  };

  const findColorInput = (value) => {
    const key = String(value || '').toLowerCase();
    if (!key) return null;
    const inputs = Array.from(
      document.querySelectorAll('.juns-product .juns-product-option--color input[type="radio"]')
    );
    return (
      inputs.find((input) => input.value.toLowerCase() === key && input.closest('.juns-product-after')) ||
      inputs.find((input) => input.value.toLowerCase() === key) ||
      null
    );
  };

  let stickyColorLock = null;
  let stickyColorLockUntil = 0;
  let stickyColorLockRaf = 0;

  const restoreStickyColorScroll = () => {
    if (stickyColorLock == null || Date.now() > stickyColorLockUntil) {
      stickyColorLock = null;
      stickyColorLockUntil = 0;
      stickyColorLockRaf = 0;
      document.documentElement.removeAttribute('data-juns-keep-scroll');
      return;
    }
    if (window.scrollY !== stickyColorLock) window.scrollTo(0, stickyColorLock);
    stickyColorLockRaf = requestAnimationFrame(restoreStickyColorScroll);
  };

  const unlockStickyColorScroll = () => {
    stickyColorLock = null;
    stickyColorLockUntil = 0;
    if (stickyColorLockRaf) cancelAnimationFrame(stickyColorLockRaf);
    stickyColorLockRaf = 0;
    document.documentElement.removeAttribute('data-juns-keep-scroll');
  };

  const lockStickyColorScroll = () => {
    stickyColorLock = window.scrollY;
    stickyColorLockUntil = Date.now() + 500;
    document.documentElement.setAttribute('data-juns-keep-scroll', '');
    if (!stickyColorLockRaf) stickyColorLockRaf = requestAnimationFrame(restoreStickyColorScroll);
  };

  const markStickyColor = (value) => {
    const sticky = getSticky();
    const slot = sticky?.querySelector('[data-juns-sticky-swatches]');
    if (!slot) return;
    const key = String(value || '').toLowerCase();
    let selectedLabel = '';
    slot.querySelectorAll('.juns-product-sticky__swatch').forEach((button) => {
      const match = String(button.dataset.junsColorValue || button.getAttribute('aria-label') || '').toLowerCase() === key;
      button.classList.toggle('is-active', match);
      button.setAttribute('aria-pressed', match ? 'true' : 'false');
      if (match) selectedLabel = button.dataset.junsColorValue || button.getAttribute('aria-label') || '';
    });
    const nameEl = sticky.querySelector('[data-juns-sticky-color-name]');
    if (nameEl && selectedLabel) nameEl.textContent = selectedLabel;
  };

  const selectColorValue = (value) => {
    const input = findColorInput(value);
    markStickyColor(value);
    if (!input || input.checked) return;
    beginColorChange();
    lockStickyColorScroll();
    input.checked = true;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const syncColorAvailability = () => {
    document.querySelectorAll('.juns-product .juns-product-option--color input[type="radio"]').forEach((input) => {
      const unavailable = isColorUnavailable(input);
      const label = input.labels?.[0] || document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (label) label.classList.toggle('is-unavailable', unavailable);
    });
    syncStickySwatches();
  };

  const syncStickySwatches = () => {
    const sticky = getSticky();
    const slot = sticky?.querySelector('[data-juns-sticky-swatches]');
    if (!slot) return;
    const scope = getColorOption();
    const labels = [];
    const seen = new Set();
    Array.from(scope?.querySelectorAll('input[type="radio"] + label, .swatch-input__label') || []).forEach(
      (label) => {
        const input = label.control || scope.querySelector(`#${CSS.escape(label.htmlFor || '')}`);
        const key = colorLabelKey(label, input);
        if (!key || seen.has(key)) return;
        seen.add(key);
        labels.push({ label, input, key });
      }
    );
    const existing = Array.from(slot.querySelectorAll('.juns-product-sticky__swatch'));
    const sameSet =
      existing.length === labels.length &&
      labels.every((item, index) => existing[index]?.dataset.junsColorValue === (item.input?.value || item.key));
    if (!sameSet) {
      slot.innerHTML = '';
      const nameEl = document.createElement('p');
      nameEl.className = 'juns-product-sticky__color-name';
      nameEl.setAttribute('data-juns-sticky-color-name', '');
      slot.appendChild(nameEl);
      labels.forEach(({ label, input, key }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'juns-product-sticky__swatch';
        button.dataset.junsColorValue = input?.value || key;
        button.setAttribute('aria-label', input?.value || key);
        const fill = label.getAttribute('data-juns-color') || colorFromName(key);
        button.style.backgroundImage = 'none';
        button.style.background = fill;
        slot.appendChild(button);
      });
    }
    labels.forEach(({ input, key }, index) => {
      const button = slot.querySelectorAll('.juns-product-sticky__swatch')[index];
      if (!button) return;
      button.classList.toggle('is-unavailable', isColorUnavailable(input));
    });
    const selected = labels.find(({ input }) => input?.checked);
    markStickyColor(selected?.input?.value || selected?.key || '');
    if (!slot.dataset.junsColorReady) {
      slot.dataset.junsColorReady = 'true';
      const pick = (event) => {
        const button = event.target.closest('.juns-product-sticky__swatch');
        if (!button || !slot.contains(button)) return;
        event.preventDefault();
        event.stopPropagation();
        selectColorValue(button.dataset.junsColorValue || button.getAttribute('aria-label'));
      };
      slot.addEventListener('pointerdown', pick);
      slot.addEventListener('click', pick);
    }
    slot.hidden = slot.querySelectorAll('.juns-product-sticky__swatch').length < 2;
  };

  const placeStickyDock = () => {
    const sticky = getSticky();
    const form = getForm();
    const wallets = root.querySelector('.juns-product-wallets');
    if (!sticky) return;
    stickyHome = stickyHome || sticky.parentElement;
    if (wallets) walletsHome = walletsHome || wallets.parentElement;
    if (!mobileQuery.matches) {
      sticky.hidden = true;
      sticky.classList.remove('is-visible', 'is-slim');
      root.classList.remove('is-dock-visible');
      if (stickyHome && sticky.parentElement !== stickyHome) stickyHome.appendChild(sticky);
      if (wallets && walletsHome && wallets.parentElement !== walletsHome) walletsHome.appendChild(wallets);
      return;
    }
    if (sticky.parentElement !== document.body) document.body.appendChild(sticky);
    const slot = sticky.querySelector('[data-juns-sticky-wallets]');
    if (wallets && slot && wallets.parentElement !== slot) slot.appendChild(wallets);
    syncWalletSizeLock();
  };

  let dockPinnedFull = false;
  let dockPinY = 0;

  const setDockMode = (mode) => {
    const sticky = getSticky();
    if (!sticky) return;
    if (!mobileQuery.matches || root.classList.contains('is-size-open') || mode === 'hidden') {
      sticky.hidden = true;
      sticky.classList.remove('is-visible', 'is-slim');
      root.classList.remove('is-dock-visible');
      return;
    }
    sticky.hidden = false;
    sticky.classList.add('is-visible');
    sticky.classList.toggle('is-slim', mode === 'slim');
    root.classList.toggle('is-dock-visible', mode === 'full');
  };

  const updateDockFromScroll = () => {
    if (!mobileQuery.matches || root.classList.contains('is-size-open')) {
      setDockMode('hidden');
      return;
    }
    if (dockPinnedFull) {
      if (Math.abs(window.scrollY - dockPinY) > 48) {
        dockPinnedFull = false;
      } else {
        setDockMode('full');
        return;
      }
    }
    const hero = document.querySelector('.juns-product .juns-media-hero');
    const after = document.querySelector('.juns-product-after');
    const headerH = document.querySelector('sticky-header, .section-header')?.getBoundingClientRect().height || 56;
    const heroVisible = hero ? hero.getBoundingClientRect().bottom > headerH + 40 : false;
    const afterBox = after?.getBoundingClientRect();
    const afterVisible = afterBox ? afterBox.bottom > headerH + 40 && afterBox.top < window.innerHeight : false;
    setDockMode(heroVisible || afterVisible ? 'full' : 'slim');
  };

  const syncSticky = () => {
    restoreAddLabel();
    const inPageAdd = getAdd();
    const stickyAdd = getStickyAdd();
    const stickyPrice = getStickyPrice();
    if (!stickyAdd) return;
    const priceSource = root.querySelector('[id^="price-"]') || root.querySelector('.price');
    if (stickyPrice && priceSource) stickyPrice.innerHTML = priceSource.innerHTML;
    if (inPageAdd) {
      stickyAdd.disabled = inPageAdd.disabled;
      const label = inPageAdd.querySelector('span:not(.loading-overlay__spinner, .svg-wrapper)') || inPageAdd;
      if (label && !root.classList.contains('is-size-open')) {
        stickyAdd.textContent = (label.textContent || '').trim() || stickyAdd.textContent;
      }
    }
    syncStickySwatches();
    syncWalletSizeLock();
  };

  const observeAdd = () => {
    const sticky = getSticky();
    const inPageAdd = getAdd();
    heroDockObserver?.disconnect();
    addObserver?.disconnect();
    placeStickyDock();
    if (!mobileQuery.matches || !sticky) {
      setDockMode('hidden');
      return;
    }
    setDockMode('full');
    const watched = [
      document.querySelector('.juns-product .juns-media-hero'),
      document.querySelector('.juns-product-after'),
    ].filter(Boolean);
    if (watched.length && 'IntersectionObserver' in window) {
      heroDockObserver = new IntersectionObserver(() => updateDockFromScroll(), {
        threshold: [0, 0.05, 0.2, 0.5, 1],
        rootMargin: '-56px 0px 0px 0px',
      });
      watched.forEach((node) => heroDockObserver.observe(node));
    }
    if (inPageAdd) {
      addObserver = new MutationObserver(restoreAddLabel);
      addObserver.observe(inPageAdd, { childList: true, subtree: true, characterData: true });
    }
    syncSticky();
  };

  const optionText = (variant, index) => {
    const option = variant?.options?.[index];
    if (option == null) return '';
    return typeof option === 'object' ? String(option.name || option.value || '') : String(option);
  };

  const lookAddToCart = async (id) => {
    const cart = document.querySelector('cart-drawer') || document.querySelector('cart-notification');
    const formData = new FormData();
    formData.append('id', id);
    formData.append('quantity', '1');
    if (cart && typeof cart.getSectionsToRender === 'function') {
      formData.append(
        'sections',
        cart
          .getSectionsToRender()
          .map((section) => section.id)
          .join(',')
      );
      formData.append('sections_url', window.location.pathname);
    }
    const config =
      typeof fetchConfig === 'function'
        ? fetchConfig('javascript')
        : { method: 'POST', headers: { Accept: 'application/javascript' } };
    config.headers['X-Requested-With'] = 'XMLHttpRequest';
    delete config.headers['Content-Type'];
    config.body = formData;
    const addUrl = window.routes?.cart_add_url || `${window.Shopify?.routes?.root || '/'}cart/add.js`;
    const response = await fetch(addUrl, config);
    const data = await response.json();
    if (data.status) return;
    if (cart && typeof cart.renderContents === 'function') {
      if (cart.classList.contains('is-empty')) cart.classList.remove('is-empty');
      cart.renderContents(data);
    }
  };

  const closeLookSizes = () => {
    document.querySelector('.juns-look-quickadd')?.remove();
  };

  const openLookSizes = (card) => {
    closeLookSizes();
    const jsonEl = card.querySelector('[data-juns-card-json]');
    let data = { variants: [], colorIndex: -1, sizeIndex: -1 };
    try {
      data = jsonEl ? JSON.parse(jsonEl.textContent) : data;
    } catch (error) {
      data = { variants: [], colorIndex: -1, sizeIndex: -1 };
    }
    const variants = data.variants || [];
    let colorIndex = Number(data.colorIndex);
    let sizeIndex = Number(data.sizeIndex);
    if (!(sizeIndex >= 0)) {
      sizeIndex = [...Array(variants[0]?.options?.length || 0).keys()].find((index) => index !== colorIndex);
    }
    const first = variants.find((item) => item.id === data.firstId) || variants[0];
    const selectedColor = first && colorIndex >= 0 ? optionText(first, colorIndex) : '';
    const matches = variants.filter((variant) => {
      if (!(colorIndex >= 0) || !selectedColor) return true;
      return optionText(variant, colorIndex) === selectedColor;
    });
    const sizes = new Map();
    matches.forEach((variant) => {
      const label = sizeIndex >= 0 ? optionText(variant, sizeIndex) : '';
      if (!label || sizes.has(label)) return;
      sizes.set(label, variant);
    });

    if (sizes.size < 1) {
      const variant = matches.find((item) => item.available) || variants.find((item) => item.available) || variants[0];
      if (variant) lookAddToCart(variant.id);
      return;
    }

    const sheet = document.createElement('div');
    sheet.className = 'juns-look-quickadd';
    sheet.innerHTML = `
      <button class="juns-look-quickadd__close" type="button" aria-label="Close">×</button>
      <p class="juns-look-quickadd__title">SELECT A SIZE</p>
      <div class="juns-look-quickadd__list"></div>
    `;
    const list = sheet.querySelector('.juns-look-quickadd__list');
    sizes.forEach((variant, label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'juns-look-quickadd__size';
      button.textContent = label;
      if (!variant.available) {
        button.disabled = true;
        button.classList.add('is-unavailable');
      } else {
        button.addEventListener('click', async (event) => {
          event.preventDefault();
          button.disabled = true;
          await lookAddToCart(variant.id);
          closeLookSizes();
        });
      }
      list.appendChild(button);
    });
    sheet.querySelector('.juns-look-quickadd__close').addEventListener('click', closeLookSizes);
    sheet.addEventListener('click', (event) => {
      if (event.target === sheet) closeLookSizes();
    });
    document.body.appendChild(sheet);
  };

  const setupLookQuickAdd = () => {
    if (root.dataset.junsLookAddReady === 'true') return;
    root.dataset.junsLookAddReady = 'true';
    document.addEventListener(
      'click',
      (event) => {
        const button = event.target.closest('[data-juns-add]');
        if (!button) return;
        const card = button.closest('juns-product-card.juns-card--look');
        if (!card) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        openLookSizes(card);
      },
      true
    );
  };

  const onAddClick = (event) => {
    const add = event.target.closest('.product-form__submit, [data-juns-sticky-add]');
    if (!add) return;
    if (!root.contains(add) && !add.closest('[data-juns-sticky]')) return;
    if (add.disabled) return;
    if (!getSizeOption()) return;
    if (root.classList.contains('is-size-open')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const sticky = add.closest('[data-juns-sticky]');
    if (sticky?.classList.contains('is-slim')) {
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'pointerdown') {
        add.addEventListener('click', (next) => next.preventDefault(), { capture: true, once: true });
      }
      dockPinnedFull = true;
      dockPinY = window.scrollY;
      setDockMode('full');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'pointerdown') {
      add.addEventListener('click', (next) => next.preventDefault(), { capture: true, once: true });
    }
    openSizes();
  };

  const chooseSize = (input) => {
    if (!input || input.disabled || input.classList.contains('disabled')) return;
    root.classList.add('is-size-picked');
    sizeReady = true;
    colorChanging = false;
    syncWalletSizeLock();
    if (input.checked) {
      pendingSizeAdd = false;
      submitProduct();
      closeSizes();
      return;
    }
    pendingSizeAdd = true;
    input.checked = true;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    closeSizes({ keepPending: true });
  };

  const onSizePick = (event) => {
    if (!root.classList.contains('is-size-open')) return;
    if (event.target.closest('.juns-product-option--color') || event.target.closest('[data-juns-sticky-swatches]')) {
      return;
    }
    if (event.target.closest('[data-juns-size-close]')) {
      event.preventDefault();
      closeSizes();
      return;
    }
    const sizeOption = getSizeOption();
    if (!sizeOption || !sizeOption.contains(event.target)) return;
    const control = event.target.closest('label, input[type="radio"]');
    if (!control) return;
    if (Date.now() < ignoreSizePickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const input = control.matches('input')
      ? control
      : control.htmlFor
        ? sizeOption.querySelector(`#${CSS.escape(control.htmlFor)}`)
        : control.control;
    if (input?.disabled || input?.classList.contains('disabled') || control.control?.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    chooseSize(input);
  };

  const refreshProductPage = () => {
    lastVariant = getSelectedVariant();
    openDescription();
    setupDescriptionToggle();
    setupCompleteLook();
    const afterReady = Boolean(document.querySelector('[data-juns-tabs]'));
    markGalleryHero({ relayout: !afterReady });
    syncColorTabVisibility();
    syncSticky();
    observeAdd();
    observeInfoSpill();
  };

  setupLookQuickAdd();
  document.addEventListener('pointerdown', onAddClick, true);
  document.addEventListener('click', onAddClick, true);
  document.addEventListener('click', onSizePick, true);
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.target.closest('[data-juns-sticky-swatches]')) {
        if (!event.target.closest('.juns-product-option--color')) return;
        if (!event.target.closest('label, input[type="radio"]')) return;
        beginColorChange();
      }
    },
    true
  );
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root.classList.contains('is-size-open')) {
      event.preventDefault();
      closeSizes();
    }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const add = event.target.closest('.product-form__submit, [data-juns-sticky-add]');
    if (!add) return;
    onAddClick(event);
  });
  document.addEventListener('pointerdown', (event) => {
    const wallets = event.target.closest('.juns-product-wallets');
    if (!wallets) return;
    if (getSizeOption() && !sizeReady) {
      event.preventDefault();
      event.stopPropagation();
      openSizes();
      return;
    }
    ensureVariantInCart();
  }, true);

  openDescription();
  setupDescriptionToggle();
  setupCompleteLook();
  observeGallery();
  observeInfoSpill();
  syncSticky();
  observeAdd();
  window.addEventListener('scroll', () => {
    restoreStickyColorScroll();
    if (!mobileQuery.matches) return;
    updateDockFromScroll();
  }, { passive: true });
  window.addEventListener('touchmove', () => {
    if (stickyColorLock == null) return;
    if (Date.now() < stickyColorLockUntil - 350) return;
    unlockStickyColorScroll();
  }, { passive: true });
  mobileQuery.addEventListener('change', () => {
    observeAdd();
    markGalleryHero();
    observeInfoSpill();
  });
  document.addEventListener(
    'focusin',
    (event) => {
      if (!mobileQuery.matches) return;
      const input = event.target.closest?.('.juns-product-option--color input');
      if (!input) return;
      if (input.closest('.juns-product-option--color.is-tab-active')) return;
      input.blur();
      restoreStickyColorScroll();
    },
    true
  );
  document.addEventListener('variant:change', (event) => {
    const keepScroll = stickyColorLock != null || document.documentElement.hasAttribute('data-juns-keep-scroll');
    syncColorTabVisibility();
    syncColorAvailability();
    syncSticky();
    if (!keepScroll) observeAdd();
    scheduleHeroLayout(event.detail?.variant);
    updateSku(event.detail?.variant);
    syncDescriptionRef();
    if (colorChanging) {
      colorChanging = false;
      requestAnimationFrame(() => unlockStickyColorScroll());
    }
    if (pendingSizeAdd) {
      sizeReady = true;
      pendingSizeAdd = false;
      submitProduct();
      closeSizes();
    }
    syncWalletSizeLock();
  });
  document.addEventListener('product-info:loaded', (event) => {
    if (!event.target?.classList?.contains('juns-product')) return;
    if (stickyColorLock != null || document.querySelector('[data-juns-tabs]')) {
      syncColorTabVisibility();
      syncSticky();
      return;
    }
    refreshProductPage();
  });
  document.addEventListener('juns-product:refresh', refreshProductPage);
})();
