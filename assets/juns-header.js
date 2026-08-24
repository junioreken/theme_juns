class JunsEditorialNav extends HTMLElement {
  connectedCallback() {
    this.tabs = Array.from(this.querySelectorAll('[role="tab"]'));
    this.panels = Array.from(this.querySelectorAll('[role="tabpanel"]'));
    this.closeButton = this.querySelector('.juns-nav-close');

    this.onTabClick = this.onTabClick.bind(this);
    this.onTabKeydown = this.onTabKeydown.bind(this);
    this.onClose = this.onClose.bind(this);

    this.tabs.forEach((tab) => {
      tab.addEventListener('click', this.onTabClick);
      tab.addEventListener('keydown', this.onTabKeydown);
    });

    if (this.closeButton) {
      this.closeButton.addEventListener('click', this.onClose);
    }
  }

  disconnectedCallback() {
    this.tabs.forEach((tab) => {
      tab.removeEventListener('click', this.onTabClick);
      tab.removeEventListener('keydown', this.onTabKeydown);
    });
    if (this.closeButton) {
      this.closeButton.removeEventListener('click', this.onClose);
    }
  }

  onTabClick(event) {
    this.activate(event.currentTarget);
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
      } else {
        panel.setAttribute('hidden', '');
      }
    });

    if (focus) nextTab.focus();
  }

  onClose(event) {
    event.preventDefault();
    const drawer = this.closest('header-drawer');
    const summary = drawer?.querySelector('summary');
    if (summary) summary.click();
  }
}

customElements.define('juns-editorial-nav', JunsEditorialNav);
