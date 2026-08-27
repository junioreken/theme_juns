(() => {
  const root = document.querySelector('product-info.juns-product');
  if (!root) return;

  const mobileQuery = window.matchMedia('(max-width: 749px)');
  let observer;
  let addObserver;

  const getAdd = () => root.querySelector('.product-form__submit');
  const getSticky = () => root.querySelector('[data-juns-sticky]');
  const getStickyAdd = () => root.querySelector('[data-juns-sticky-add]');
  const getStickyPrice = () => root.querySelector('[data-juns-sticky-price]');

  const restoreAddLabel = () => {
    const inPageAdd = getAdd();
    if (!inPageAdd || inPageAdd.disabled) return;
    const addLabel = inPageAdd.getAttribute('data-juns-add');
    if (!addLabel) return;
    const label =
      inPageAdd.querySelector('span:not(.loading-overlay__spinner, .svg-wrapper, .spinner)') || inPageAdd;
    if (label && label.textContent.trim() !== addLabel) {
      label.textContent = addLabel;
    }
  };

  const syncSticky = () => {
    restoreAddLabel();
    const inPageAdd = getAdd();
    const stickyAdd = getStickyAdd();
    const stickyPrice = getStickyPrice();
    if (!stickyAdd || !inPageAdd) return;
    const priceSource = root.querySelector('[id^="price-"]') || root.querySelector('.price');
    if (stickyPrice && priceSource) {
      stickyPrice.innerHTML = priceSource.innerHTML;
    }
    stickyAdd.disabled = inPageAdd.disabled;
    const label = inPageAdd.querySelector('span:not(.loading-overlay__spinner, .svg-wrapper)') || inPageAdd;
    if (label) {
      stickyAdd.textContent = (label.textContent || '').trim() || stickyAdd.textContent;
    }
  };

  const setStickyVisible = (visible) => {
    const sticky = getSticky();
    if (!sticky) return;
    if (!mobileQuery.matches) {
      sticky.hidden = true;
      return;
    }
    sticky.hidden = !visible;
  };

  const updateStickyFromScroll = () => {
    const add = getAdd();
    if (!add || !mobileQuery.matches) {
      setStickyVisible(false);
      return;
    }
    setStickyVisible(add.getBoundingClientRect().bottom < 0);
  };

  const observeAdd = () => {
    const inPageAdd = getAdd();
    const sticky = getSticky();
    if (!sticky || !inPageAdd) return;
    observer?.disconnect();
    addObserver?.disconnect();
    if (!mobileQuery.matches) {
      sticky.hidden = true;
      return;
    }
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const scrolledPast = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        setStickyVisible(scrolledPast);
      },
      { threshold: 0 }
    );
    observer.observe(inPageAdd);
    addObserver = new MutationObserver(restoreAddLabel);
    addObserver.observe(inPageAdd, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    updateStickyFromScroll();
  };

  syncSticky();
  observeAdd();
  window.addEventListener('scroll', updateStickyFromScroll, { passive: true });
  mobileQuery.addEventListener('change', observeAdd);
  document.addEventListener('variant:change', () => {
    syncSticky();
    observeAdd();
  });
  root.addEventListener('product-info:loaded', () => {
    syncSticky();
    observeAdd();
  });
})();
