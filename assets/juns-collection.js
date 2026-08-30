const JUNS_COLLECTION_VIEW_KEY = 'juns-collection-view';

class JunsCollection extends HTMLElement {
  connectedCallback() {
    if (this.dataset.junsReady === 'true') return;
    this.dataset.junsReady = 'true';

    this.buttons = Array.from(this.querySelectorAll('[data-juns-view-btn]'));
    this.grid = this.querySelector('#product-grid');
    const stored = window.localStorage.getItem(JUNS_COLLECTION_VIEW_KEY);
    const fallback = this.dataset.defaultView || '1';
    this.setView(stored || fallback, false);

    this.buttons.forEach((button) => {
      button.addEventListener('click', () => {
        this.setView(button.getAttribute('data-juns-view-btn'), true);
      });
    });

    this.observeVideos();

    const gridContainer = this.querySelector('#ProductGridContainer');
    if (gridContainer && 'MutationObserver' in window) {
      this.gridObserver = new MutationObserver(() => this.observeVideos());
      this.gridObserver.observe(gridContainer, { childList: true, subtree: true });
    }
  }

  setView(view, persist) {
    const next = ['1', '2', '3'].includes(view) ? view : '1';
    this.dataset.junsView = next;
    this.buttons.forEach((button) => {
      const active = button.getAttribute('data-juns-view-btn') === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (persist !== false) {
      window.localStorage.setItem(JUNS_COLLECTION_VIEW_KEY, next);
    }
  }

  observeVideos() {
    const templates = this.querySelectorAll('template[data-juns-collection-video]:not([data-juns-observed])');
    if (!templates.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const loadVideo = (template) => {
      if (template.dataset.loaded === 'true') return;
      const parent = template.parentElement;
      if (!parent) return;
      const fragment = template.content.cloneNode(true);
      const video = fragment.querySelector('video');
      if (video) {
        video.muted = true;
        video.playsInline = true;
        parent.appendChild(fragment);
        video.play().catch(() => {});
      }
      template.dataset.loaded = 'true';
    };

    if (!('IntersectionObserver' in window)) {
      templates.forEach(loadVideo);
      return;
    }

    if (!this.videoObserver) {
      this.videoObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              loadVideo(entry.target);
              this.videoObserver.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '120px 0px' }
      );
    }

    templates.forEach((template) => {
      template.setAttribute('data-juns-observed', 'true');
      this.videoObserver.observe(template);
    });
  }
}

class JunsProductCard extends HTMLElement {
  connectedCallback() {
    if (this.dataset.junsCardReady !== 'true') {
      this.dataset.junsCardReady = 'true';

      const jsonEl = this.querySelector('[data-juns-card-json]');
      try {
        this.data = jsonEl ? JSON.parse(jsonEl.textContent) : { variants: [] };
      } catch (error) {
        this.data = { variants: [] };
      }

      this.colorIndex = Number(this.data.colorIndex);
      this.sizeIndex = Number(this.data.sizeIndex);
      this.selectedColor = this.currentColor();
      this.addButton = this.querySelector('[data-juns-add]');
      this.sizesRoot = this.querySelector('[data-juns-sizes]');
      this.sizeList = this.querySelector('[data-juns-size-list]');
      this.image = this.querySelector('.juns-card__image');
      this.gallery = this.querySelector('[data-juns-gallery]');
      this.priceWrap = this.querySelector('[data-juns-price]');
      this.chartType = this.getAttribute('data-chart-type') || 'generic';

      this.querySelectorAll('[data-juns-swatch]').forEach((swatch) => {
        swatch.addEventListener('click', (event) => {
          event.preventDefault();
          this.selectColor(swatch.getAttribute('data-color'));
        });
      });

      if (this.addButton) {
        this.addButton.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.onAddClick();
        });
      }

      if (this.sizesRoot) {
        this.sizesRoot.addEventListener('click', (event) => {
          if (event.target === this.sizesRoot) this.closeSizes();
        });
      }

      const closeBtn = this.querySelector('[data-juns-close-sizes]');
      if (closeBtn) {
        closeBtn.addEventListener('click', (event) => {
          event.preventDefault();
          this.closeSizes();
        });
      }

      const chartBtn = this.querySelector('[data-juns-size-chart]');
      if (chartBtn) {
        chartBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.openSizeChart();
        });
      }

      this.bindGallery();
    }

    this.onKeyDown =
      this.onKeyDown ||
      ((event) => {
        if (event.key === 'Escape' && this.classList.contains('is-sizes-open')) this.closeSizes();
      });
    this.onDocPointer =
      this.onDocPointer ||
      ((event) => {
        if (!this.classList.contains('is-sizes-open')) return;
        if (event.target.closest('[data-juns-size-chart-root]')) return;
        if (this.sizesRoot?.contains(event.target) || this.contains(event.target)) return;
        this.closeSizes();
      });
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('pointerdown', this.onDocPointer);
  }

  disconnectedCallback() {
    document.removeEventListener('pointerdown', this.onDocPointer);
    document.removeEventListener('keydown', this.onKeyDown);
  }

  currentColor() {
    const variant = (this.data.variants || []).find((item) => item.id === this.data.firstId) || this.data.variants?.[0];
    if (!variant || this.colorIndex < 0) return null;
    return this.optionLabel(variant, this.colorIndex) || null;
  }

  matchingVariants() {
    return (this.data.variants || []).filter((variant) => {
      if (this.colorIndex < 0 || !this.selectedColor) return true;
      return this.optionLabel(variant, this.colorIndex) === String(this.selectedColor);
    });
  }

  selectColor(color) {
    this.selectedColor = color;
    this.querySelectorAll('[data-juns-swatch]').forEach((swatch) => {
      const active = swatch.getAttribute('data-color') === color;
      swatch.classList.toggle('is-active', active);
      swatch.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const variant = this.matchingVariants().find((item) => item.available) || this.matchingVariants()[0];
    if (!variant) return;
    if (variant.image && this.image) {
      this.image.src = variant.image;
      this.image.removeAttribute('srcset');
      if (this.gallery) this.gallery.scrollTo({ left: 0, behavior: 'smooth' });
    }
    this.updatePrice(variant);
    if (this.classList.contains('is-sizes-open')) this.renderSizes();
  }

  updatePrice(variant) {
    if (!this.priceWrap || !variant) return;
    const sale = Boolean(variant.compare);
    this.priceWrap.innerHTML = `<div class="price juns-card__price${sale ? ' price--on-sale' : ''}"><div class="price__container"><div class="price__regular"><span class="price-item price-item--regular">${
      sale ? variant.compare : variant.price
    }</span></div>${
      sale
        ? `<div class="price__sale"><span class="price-item price-item--sale">${variant.price}</span></div>`
        : ''
    }</div></div>`;
  }

  optionLabel(variant, index) {
    const option = variant?.options?.[index];
    if (option == null) return '';
    if (typeof option === 'object') return String(option.name || option.value || '');
    return String(option);
  }

  sizeChoices(variants) {
    const seen = new Map();
    if (this.sizeIndex < 0) return seen;
    variants.forEach((variant) => {
      const label = this.optionLabel(variant, this.sizeIndex);
      if (!label || seen.has(label)) return;
      seen.set(label, variant);
    });
    return seen;
  }

  firstAvailable(list) {
    const variants = list || this.data.variants || [];
    return variants.find((item) => item.available) || variants[0] || null;
  }

  ensureSizeIndex() {
    if (this.sizeIndex >= 0) return;
    const first = this.data.variants?.[0];
    const count = first?.options?.length || 0;
    for (let index = 0; index < count; index += 1) {
      if (index !== this.colorIndex) {
        this.sizeIndex = index;
        return;
      }
    }
  }

  ensureSizesRoot() {
    if (this.sizesRoot && this.sizeList) return;
    this.sizesRoot = document.createElement('div');
    this.sizesRoot.className = 'juns-card__sizes';
    this.sizesRoot.setAttribute('data-juns-sizes', '');
    this.sizesRoot.hidden = true;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'juns-card__sizes-close juns-text-ui';
    closeBtn.setAttribute('data-juns-close-sizes', '');
    closeBtn.setAttribute('aria-label', 'Close size selector');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.closeSizes();
    });
    const title = document.createElement('p');
    title.className = 'juns-card__sizes-title juns-text-ui';
    title.textContent = 'Select a size';
    this.sizeList = document.createElement('div');
    this.sizeList.className = 'juns-card__sizes-list';
    this.sizeList.setAttribute('data-juns-size-list', '');
    this.sizesRoot.appendChild(closeBtn);
    this.sizesRoot.appendChild(title);
    this.sizesRoot.appendChild(this.sizeList);
    this.appendChild(this.sizesRoot);
  }

  onAddClick() {
    this.ensureSizeIndex();
    const matches = this.matchingVariants();
    const sizes = this.sizeChoices(matches);
    if (sizes.size >= 1) {
      this.ensureSizesRoot();
      if (this.classList.contains('is-sizes-open')) this.closeSizes();
      else this.openSizes();
      return;
    }

    const variant = this.firstAvailable(matches) || this.firstAvailable(this.data.variants);
    if (variant) this.addToCart(variant.id);
  }

  openSizes() {
    document.querySelectorAll('juns-product-card.is-sizes-open').forEach((card) => {
      if (card !== this) card.closeSizes();
    });
    this.ensureSizesRoot();
    this.renderSizes();
    this.classList.add('is-sizes-open');
    if (this.sizesRoot) {
      const useSheet =
        this.classList.contains('juns-card--look') || window.matchMedia('(max-width: 749px)').matches;
      if (useSheet) {
        this.sizesRoot.classList.add('juns-card-sizes-sheet');
        if (this.classList.contains('juns-card--look')) this.sizesRoot.classList.add('juns-look-sizes');
        this.sizesHome = this.sizesHome || this.sizesRoot.parentElement;
        document.body.appendChild(this.sizesRoot);
        document.body.classList.add('juns-card-sizes-open');
      }
      this.sizesRoot.hidden = false;
    }
    if (this.addButton) {
      this.addButton.setAttribute('aria-expanded', 'true');
      this.addButton.setAttribute('aria-label', this.addButton.dataset.closeLabel || this.addButton.getAttribute('aria-label'));
    }
  }

  bindGallery() {
    if (!this.gallery) return;
    let startX = 0;
    this.gallery.addEventListener('pointerdown', (event) => {
      startX = event.clientX;
    });
    this.gallery.addEventListener('click', (event) => {
      if (Math.abs(event.clientX - startX) > 10) {
        event.preventDefault();
        event.stopPropagation();
      }
    });
  }

  openSizeChart() {
    const root = document.querySelector('[data-juns-size-chart-root]');
    if (!root) return;
    const type = this.chartType || 'generic';
    root.querySelectorAll('[data-juns-chart-panel]').forEach((panel) => {
      panel.hidden = panel.getAttribute('data-juns-chart-panel') !== type;
    });
    const fallback = root.querySelector('[data-juns-chart-panel="generic"]');
    const active = root.querySelector(`[data-juns-chart-panel="${type}"]`);
    if ((!active || active.hidden) && fallback) fallback.hidden = false;
    root.hidden = false;
    document.body.classList.add('juns-chart-open');
  }

  closeSizes() {
    this.classList.remove('is-sizes-open');
    if (this.sizesRoot) {
      this.sizesRoot.hidden = true;
      this.sizesRoot.classList.remove('juns-look-sizes', 'juns-card-sizes-sheet');
      if (this.sizesHome && this.sizesRoot.parentElement !== this.sizesHome) {
        this.sizesHome.appendChild(this.sizesRoot);
      }
    }
    if (!document.querySelector('juns-product-card.is-sizes-open')) {
      document.body.classList.remove('juns-card-sizes-open');
    }
    if (this.addButton) {
      this.addButton.setAttribute('aria-expanded', 'false');
      this.addButton.setAttribute('aria-label', this.addButton.dataset.openLabel || 'Open size selector');
    }
  }

  renderSizes() {
    if (!this.sizeList || this.sizeIndex < 0) return;
    const seen = this.sizeChoices(this.matchingVariants());

    this.sizeList.innerHTML = '';
    seen.forEach((variant, label) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'juns-card__size juns-text-ui';
      button.textContent = label;
      if (!variant.available) {
        button.disabled = true;
        button.classList.add('is-unavailable');
      } else {
        button.addEventListener('click', (event) => {
          event.preventDefault();
          this.addToCart(variant.id);
        });
      }
      this.sizeList.appendChild(button);
    });
  }

  async addToCart(id) {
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
      if (typeof cart.setActiveElement === 'function') cart.setActiveElement(document.activeElement);
    }

    const config = typeof fetchConfig === 'function' ? fetchConfig('javascript') : { method: 'POST', headers: { Accept: 'application/javascript' } };
    config.headers['X-Requested-With'] = 'XMLHttpRequest';
    delete config.headers['Content-Type'];
    config.body = formData;

    try {
      const addUrl = window.routes?.cart_add_url || `${window.Shopify?.routes?.root || '/'}cart/add.js`;
      const response = await fetch(addUrl, config);
      const data = await response.json();
      if (data.status) return;
      if (typeof publish === 'function' && window.PUB_SUB_EVENTS) {
        publish(PUB_SUB_EVENTS.cartUpdate, {
          source: 'juns-product-card',
          productVariantId: id,
          cartData: data,
        });
      }
      this.closeSizes();
      if (cart && cart.classList.contains('is-empty')) cart.classList.remove('is-empty');
      if (cart && typeof cart.renderContents === 'function') cart.renderContents(data);
    } catch (error) {
      console.error(error);
    }
  }
}

if (!customElements.get('juns-collection')) {
  customElements.define('juns-collection', JunsCollection);
}

if (!customElements.get('juns-product-card')) {
  customElements.define('juns-product-card', JunsProductCard);
}

document.addEventListener('shopify:section:load', (event) => {
  const collection = event.target.querySelector('juns-collection');
  if (collection && collection.connectedCallback) collection.connectedCallback();
});

document.addEventListener('click', (event) => {
  const root = document.querySelector('[data-juns-size-chart-root]');
  if (!root || root.hidden) return;
  if (event.target.closest('[data-juns-close-chart]') || event.target === root) {
    root.hidden = true;
    document.body.classList.remove('juns-chart-open');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const root = document.querySelector('[data-juns-size-chart-root]');
  if (!root || root.hidden) return;
  root.hidden = true;
  document.body.classList.remove('juns-chart-open');
});
