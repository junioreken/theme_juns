class JunsEditorialNav extends HTMLElement {
  connectedCallback() {
    this.tabs = Array.from(this.querySelectorAll('[role="tab"]'));
    this.panels = Array.from(this.querySelectorAll('[role="tabpanel"]'));
    this.backButton = this.querySelector('.juns-nav__back');
    this.backLabel = this.querySelector('.juns-nav__back-label');
    this.drawerDetails = this.closest('details');
    this.view = 'groups';
    this.nestedSection = null;

    this.onTabClick = this.onTabClick.bind(this);
    this.onTabKeydown = this.onTabKeydown.bind(this);
    this.onNavClick = this.onNavClick.bind(this);
    this.onDrawerToggle = this.onDrawerToggle.bind(this);

    this.tabs.forEach((tab) => {
      tab.addEventListener('click', this.onTabClick);
      tab.addEventListener('keydown', this.onTabKeydown);
    });
    this.addEventListener('click', this.onNavClick);
    this.mediaQuery = window.matchMedia('(min-width: 990px)');
    this.onBreakpoint = this.onBreakpoint.bind(this);
    if (this.mediaQuery.addEventListener) {
      this.mediaQuery.addEventListener('change', this.onBreakpoint);
    } else {
      this.mediaQuery.addListener(this.onBreakpoint);
    }
    if (this.drawerDetails) {
      this.drawerDetails.addEventListener('toggle', this.onDrawerToggle);
    }
  }

  disconnectedCallback() {
    this.tabs.forEach((tab) => {
      tab.removeEventListener('click', this.onTabClick);
      tab.removeEventListener('keydown', this.onTabKeydown);
    });
    this.removeEventListener('click', this.onNavClick);
    if (this.mediaQuery) {
      if (this.mediaQuery.removeEventListener) {
        this.mediaQuery.removeEventListener('change', this.onBreakpoint);
      } else {
        this.mediaQuery.removeListener(this.onBreakpoint);
      }
    }
    if (this.drawerDetails) {
      this.drawerDetails.removeEventListener('toggle', this.onDrawerToggle);
    }
  }

  get reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  get isDesktop() {
    return this.mediaQuery ? this.mediaQuery.matches : window.matchMedia('(min-width: 990px)').matches;
  }

  onBreakpoint() {
    this.clearNested();
    this.setView('groups');
  }

  onTabClick(event) {
    this.activate(event.currentTarget);
    if (!this.isDesktop) this.setView('panel');
  }

  onTabKeydown(event) {
    if (!this.tabs.length) return;

    const currentIndex = this.tabs.indexOf(event.currentTarget);
    let nextIndex = currentIndex;

    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % this.tabs.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        nextIndex = (currentIndex - 1 + this.tabs.length) % this.tabs.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = this.tabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    this.activate(this.tabs[nextIndex], true);
    if (!this.isDesktop) this.setView('panel');
  }

  onNavClick(event) {
    const back = event.target.closest('.juns-nav__back');
    if (back && this.contains(back)) {
      event.preventDefault();
      this.goBack();
      return;
    }

    const drill = event.target.closest('.juns-nav__drill');
    if (drill && this.contains(drill) && !this.isDesktop) {
      event.preventDefault();
      this.openNested(drill.getAttribute('data-section'));
      return;
    }

    const indexLink = event.target.closest('.juns-nav__index-link');
    if (!indexLink || !this.contains(indexLink) || !this.isDesktop) return;

    const id = (indexLink.getAttribute('href') || '').replace('#', '');
    if (!id) return;
    const section = this.querySelector(`#${CSS.escape(id)}`);
    const scroller = section && section.closest('.juns-nav__sections');
    if (!section || !scroller) return;

    event.preventDefault();
    scroller.scrollTo({
      top: section.offsetTop - scroller.offsetTop,
      behavior: this.reducedMotion ? 'auto' : 'smooth',
    });
  }

  onDrawerToggle() {
    if (this.drawerDetails && !this.drawerDetails.open) this.resetView();
  }

  activate(nextTab, focus = false) {
    this.tabs.forEach((tab) => {
      const selected = tab === nextTab;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    });

    this.panels.forEach((panel) => {
      if (panel.id === nextTab.getAttribute('aria-controls')) {
        panel.removeAttribute('hidden');
        panel.querySelector('.juns-nav__panel-body')?.scrollTo(0, 0);
        panel.querySelector('.juns-nav__sections')?.scrollTo(0, 0);
      } else {
        panel.setAttribute('hidden', '');
      }
    });

    this.clearNested();
    this.updateBackLabel();

    if (this.isDesktop) {
      nextTab.scrollIntoView({
        inline: 'nearest',
        block: 'nearest',
        behavior: this.reducedMotion ? 'auto' : 'smooth',
      });
    }

    if (focus) nextTab.focus();
  }

  setView(view) {
    this.view = view;
    this.setAttribute('data-view', view);
    this.updateBackLabel();
  }

  openNested(sectionId) {
    const section = sectionId && this.querySelector(`#${CSS.escape(sectionId)}`);
    if (!section) return;
    this.clearNested();
    this.nestedSection = section;
    section.classList.add('is-open');
    this.setView('nested');
    this.backButton?.focus();
  }

  clearNested() {
    this.querySelectorAll('.juns-nav__section.is-open').forEach((section) => {
      section.classList.remove('is-open');
    });
    this.nestedSection = null;
  }

  goBack() {
    if (this.view === 'nested') {
      this.clearNested();
      this.setView('panel');
      this.backButton?.focus();
      return;
    }
    this.setView('groups');
    const selected = this.querySelector('.juns-nav-tab[aria-selected="true"]');
    selected?.focus();
  }

  resetView() {
    this.clearNested();
    this.setView('groups');
    if (this.tabs[0]) this.activate(this.tabs[0]);
  }

  updateBackLabel() {
    if (!this.backLabel) return;
    const selected = this.querySelector('.juns-nav-tab[aria-selected="true"]');
    if (selected) this.backLabel.textContent = selected.textContent.trim();
  }
}

if (!customElements.get('juns-editorial-nav')) {
  customElements.define('juns-editorial-nav', JunsEditorialNav);
}
