class JunsCampaigns extends HTMLElement {
  connectedCallback() {
    this.list = this.querySelector('[data-juns-list]');
    this.stories = Array.from(this.querySelectorAll('[data-juns-story]'));
    this.prevButton = this.querySelector('[data-juns-prev]');
    this.nextButton = this.querySelector('[data-juns-next]');
    this.status = this.querySelector('[data-juns-status]');
    this.liveRegion = this.querySelector('[data-juns-live]');
    if (!this.stories.length) return;

    this.index = 0;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.autoAdvanceEnabled = this.dataset.autoAdvance === 'true' && !this.reduceMotion && this.stories.length > 1;
    this.imageMs = Number(this.dataset.imageInterval) || 5000;
    this.videoMs = Number(this.dataset.videoInterval) || 10000;
    this.timer = null;
    this.resumeTimer = null;
    this.userPaused = false;
    this.hoverPaused = false;
    this.focusPaused = false;
    this.inView = true;
    this.programmaticScroll = false;
    this.scrollRaf = 0;
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchActive = false;
    this.mobileQuery = window.matchMedia('(max-width: 749px)');

    this.controls = this.querySelector('.juns-campaigns__controls');

    this.onPrev = this.onPrev.bind(this);
    this.onNext = this.onNext.bind(this);
    this.onPointerEnter = this.onPointerEnter.bind(this);
    this.onPointerLeave = this.onPointerLeave.bind(this);
    this.onFocusIn = this.onFocusIn.bind(this);
    this.onFocusOut = this.onFocusOut.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);
    this.onWindowScroll = this.onWindowScroll.bind(this);
    this.onReduceMotionChange = this.onReduceMotionChange.bind(this);

    this.reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (this.reduceMotionQuery.addEventListener) {
      this.reduceMotionQuery.addEventListener('change', this.onReduceMotionChange);
    } else if (this.reduceMotionQuery.addListener) {
      this.reduceMotionQuery.addListener(this.onReduceMotionChange);
    }

    if (this.prevButton) this.prevButton.addEventListener('click', this.onPrev);
    if (this.nextButton) this.nextButton.addEventListener('click', this.onNext);
    if (this.controls) {
      this.controls.addEventListener('pointerenter', this.onPointerEnter);
      this.controls.addEventListener('pointerleave', this.onPointerLeave);
    }
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    this.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.addEventListener('touchend', this.onTouchEnd, { passive: true });
    window.addEventListener('scroll', this.onWindowScroll, { passive: true });

    this.stageObserver = new IntersectionObserver(
      (entries) => {
        this.inView = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio > 0.12);
        this.classList.toggle('is-past-stories', !this.inView);
        if (this.inView) this.startTimer();
        else this.stopTimer();
      },
      { threshold: [0, 0.12, 0.5] }
    );
    this.stageObserver.observe(this);

    this.storyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) this.syncMedia(entry.target, true);
          else this.pauseVideos(entry.target);
        });
      },
      { rootMargin: '200px 0px', threshold: 0.2 }
    );
    this.stories.forEach((story) => this.storyObserver.observe(story));

    this.updateScales();
    this.syncIndexFromScroll();
    this.startTimer();
  }

  disconnectedCallback() {
    this.stopTimer();
    if (this.resumeTimer) window.clearTimeout(this.resumeTimer);
    if (this.scrollRaf) window.cancelAnimationFrame(this.scrollRaf);
    if (this.prevButton) this.prevButton.removeEventListener('click', this.onPrev);
    if (this.nextButton) this.nextButton.removeEventListener('click', this.onNext);
    if (this.controls) {
      this.controls.removeEventListener('pointerenter', this.onPointerEnter);
      this.controls.removeEventListener('pointerleave', this.onPointerLeave);
    }
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    this.removeEventListener('touchstart', this.onTouchStart);
    this.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('scroll', this.onWindowScroll);
    if (this.reduceMotionQuery) {
      if (this.reduceMotionQuery.removeEventListener) {
        this.reduceMotionQuery.removeEventListener('change', this.onReduceMotionChange);
      } else if (this.reduceMotionQuery.removeListener) {
        this.reduceMotionQuery.removeListener(this.onReduceMotionChange);
      }
    }
    if (this.stageObserver) this.stageObserver.disconnect();
    if (this.storyObserver) this.storyObserver.disconnect();
  }

  get isMobile() {
    return this.mobileQuery.matches;
  }

  onReduceMotionChange(event) {
    this.reduceMotion = event.matches;
    this.autoAdvanceEnabled = this.dataset.autoAdvance === 'true' && !this.reduceMotion && this.stories.length > 1;
    if (this.reduceMotion) {
      this.stopTimer();
      this.pauseVideos(this);
      this.stories.forEach((story) => story.style.setProperty('--juns-campaign-scale', '1'));
    } else {
      this.updateScales();
      this.startTimer();
    }
  }

  onPrev(event) {
    event.preventDefault();
    this.goTo(this.index - 1, { user: true });
  }

  onNext(event) {
    event.preventDefault();
    this.goTo(this.index + 1, { user: true });
  }

  onPointerEnter() {
    this.hoverPaused = true;
    this.stopTimer();
  }

  onPointerLeave() {
    this.hoverPaused = false;
    this.startTimer();
  }

  onFocusIn() {
    this.focusPaused = true;
    this.stopTimer();
  }

  onFocusOut(event) {
    if (this.contains(event.relatedTarget)) return;
    this.focusPaused = false;
    this.startTimer();
  }

  onTouchStart(event) {
    if (!event.changedTouches || !event.changedTouches[0]) return;
    this.touchActive = true;
    this.touchStartX = event.changedTouches[0].clientX;
    this.touchStartY = event.changedTouches[0].clientY;
  }

  onTouchEnd(event) {
    if (!this.touchActive || !event.changedTouches || !event.changedTouches[0]) return;
    this.touchActive = false;
    if (this.stories.length < 2) return;

    const dx = event.changedTouches[0].clientX - this.touchStartX;
    const dy = event.changedTouches[0].clientY - this.touchStartY;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;

    this.goTo(dx < 0 ? this.index + 1 : this.index - 1, { user: true });
  }

  onWindowScroll() {
    if (this.scrollRaf) return;
    this.scrollRaf = window.requestAnimationFrame(() => {
      this.scrollRaf = 0;
      this.updateScales();
      this.syncIndexFromScroll();
      if (!this.programmaticScroll) this.pauseForUser();
    });
  }

  pauseForUser() {
    this.userPaused = true;
    this.stopTimer();
    if (this.resumeTimer) window.clearTimeout(this.resumeTimer);
    this.resumeTimer = window.setTimeout(() => {
      this.userPaused = false;
      this.startTimer();
    }, 2500);
  }

  goTo(nextIndex, { user = false } = {}) {
    if (!this.stories.length) return;
    const total = this.stories.length;
    const index = ((nextIndex % total) + total) % total;
    this.index = index;
    this.updateStatus();
    this.scrollToStory(this.stories[index]);
    if (user) this.pauseForUser();
    else this.startTimer();
  }

  scrollToStory(story) {
    if (!story) return;
    this.programmaticScroll = true;
    const top = story.getBoundingClientRect().top + window.pageYOffset;
    window.scrollTo({ top, behavior: this.reduceMotion ? 'auto' : 'smooth' });
    window.setTimeout(() => {
      this.programmaticScroll = false;
      this.updateScales();
      this.syncIndexFromScroll();
    }, this.reduceMotion ? 0 : 900);
  }

  syncIndexFromScroll() {
    const vh = window.innerHeight || 1;
    let best = this.index;
    let bestVisible = 0;
    this.stories.forEach((story, storyIndex) => {
      const pin = story.querySelector('.juns-campaign__pin') || story;
      const rect = pin.getBoundingClientRect();
      const visible = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = storyIndex;
      }
      story.classList.toggle('is-active', storyIndex === best);
    });
    if (best !== this.index) {
      this.index = best;
      this.updateStatus();
    } else {
      this.stories.forEach((story, storyIndex) => {
        story.classList.toggle('is-active', storyIndex === this.index);
      });
    }
    this.syncMedia(this.stories[this.index], this.inView);
  }

  durationForCurrent() {
    const story = this.stories[this.index];
    if (!story) return this.imageMs;
    const media = this.isMobile
      ? story.dataset.mediaMobile || story.dataset.mediaDesktop
      : story.dataset.mediaDesktop || story.dataset.mediaMobile;
    return media === 'video' ? this.videoMs : this.imageMs;
  }

  updateScales() {
    if (this.reduceMotion || this.isMobile) {
      this.stories.forEach((story) => story.style.setProperty('--juns-campaign-scale', '1'));
      return;
    }

    const vh = window.innerHeight || 1;
    this.stories.forEach((story) => {
      const rect = story.getBoundingClientRect();
      const extra = Math.max(story.offsetHeight - vh, 1);
      const scrolled = Math.min(Math.max(-rect.top, 0), extra);
      const progress = scrolled / extra;
      const scale = 1 - progress * 0.1;
      story.style.setProperty('--juns-campaign-scale', scale.toFixed(4));
    });
  }

  updateStatus() {
    const current = String(this.index + 1).padStart(2, '0');
    const total = String(this.stories.length).padStart(2, '0');
    if (this.status) this.status.textContent = `${current} — ${total}`;
    if (this.liveRegion) {
      const template = this.liveRegion.dataset.template || '';
      this.liveRegion.textContent = template
        .replace('[current]', String(this.index + 1))
        .replace('[total]', String(this.stories.length));
    }
  }

  startTimer() {
    this.stopTimer();
    if (!this.autoAdvanceEnabled || this.userPaused || this.hoverPaused || this.focusPaused || !this.inView) return;
    if (window.Shopify && window.Shopify.designMode) return;
    this.timer = window.setTimeout(() => this.goTo(this.index + 1), this.durationForCurrent());
  }

  stopTimer() {
    if (this.timer) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  syncMedia(root, play) {
    if (!root) return;
    const media = root.querySelector('[data-juns-media]');
    if (!media) return;

    const template = media.querySelector('template[data-juns-video]');
    if (template && play && !this.reduceMotion) {
      media.appendChild(template.content.cloneNode(true));
      template.remove();
    }

    const visible = this.visibleVideos(media);
    media.querySelectorAll('video').forEach((video) => {
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.setAttribute('playsinline', '');
      if (play && !this.reduceMotion && visible.includes(video)) {
        const playback = video.play();
        if (playback && playback.catch) playback.catch(() => {});
      } else {
        video.pause();
      }
    });
  }

  visibleVideos(root) {
    const mobile = this.isMobile;
    return Array.from(root.querySelectorAll('video')).filter((video) => {
      const isMobile = video.classList.contains('juns-campaign__video--mobile') || video.classList.contains('juns-entry__video--mobile');
      const isDesktop = video.classList.contains('juns-campaign__video--desktop') || video.classList.contains('juns-entry__video--desktop');
      if (isMobile) return mobile;
      if (isDesktop) return !mobile;
      return true;
    });
  }

  pauseVideos(root) {
    if (!root) return;
    root.querySelectorAll('video').forEach((video) => video.pause());
  }
}

class JunsWomenMen extends HTMLElement {
  connectedCallback() {
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.entries = Array.from(this.querySelectorAll('[data-juns-entry]'));
    this.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) this.loadMedia(entry.target, true);
          else this.pauseVideos(entry.target);
        });
      },
      { rootMargin: '200px 0px', threshold: 0.2 }
    );
    this.entries.forEach((item) => this.observer.observe(item));
  }

  disconnectedCallback() {
    if (this.observer) this.observer.disconnect();
  }

  loadMedia(root, play) {
    const media = root.querySelector('[data-juns-media]');
    if (!media) return;
    const template = media.querySelector('template[data-juns-video]');
    if (template && play && !this.reduceMotion) {
      media.appendChild(template.content.cloneNode(true));
      template.remove();
    }
    const mobile = window.matchMedia('(max-width: 749px)').matches;
    media.querySelectorAll('video').forEach((video) => {
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      const isMobile = video.classList.contains('juns-entry__video--mobile');
      const isDesktop = video.classList.contains('juns-entry__video--desktop');
      const matchesViewport = (isMobile && mobile) || (isDesktop && !mobile) || (!isMobile && !isDesktop);
      if (play && !this.reduceMotion && matchesViewport) {
        const playback = video.play();
        if (playback && playback.catch) playback.catch(() => {});
      } else {
        video.pause();
      }
    });
  }

  pauseVideos(root) {
    root.querySelectorAll('video').forEach((video) => video.pause());
  }
}

class JunsDetails extends HTMLElement {
  connectedCallback() {
    this.href = this.dataset.lookbookUrl || '';
    this.cue = this.querySelector('[data-juns-details-cue]');
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.progress = 0;
    this.armed = false;
    this.navigating = false;
    this.touchY = 0;
    this.footer = document.querySelector('.shopify-section-group-footer-group');

    this.onWheel = this.onWheel.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchMove = this.onTouchMove.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onIntersect = this.onIntersect.bind(this);
    this.syncFooterSpace = this.syncFooterSpace.bind(this);

    this.observer = new IntersectionObserver(this.onIntersect, { threshold: [0.45, 0.72, 0.92] });
    this.observer.observe(this);

    this.syncFooterSpace();
    this.resizeObserver = new ResizeObserver(this.syncFooterSpace);
    if (this.footer) this.resizeObserver.observe(this.footer);
    window.addEventListener('resize', this.syncFooterSpace);

    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('touchstart', this.onTouchStart, { passive: true });
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
  }

  disconnectedCallback() {
    if (this.observer) this.observer.disconnect();
    if (this.resizeObserver) this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.syncFooterSpace);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  syncFooterSpace() {
    const height = this.footer ? Math.ceil(this.footer.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--juns-footer-height', `${height}px`);
  }

  onIntersect(entries) {
    const entry = entries[0];
    this.armed = Boolean(entry && entry.isIntersecting && entry.intersectionRatio >= 0.72);
    if (!this.armed && this.progress > 0 && !this.navigating) {
      this.progress = 0;
      this.renderProgress();
    }
  }

  isBlockedTarget(target) {
    return Boolean(
      target &&
        target.closest &&
        target.closest('input, textarea, select, summary, [data-juns-cookie-settings]')
    );
  }

  onWheel(event) {
    if (!this.canCapture(event.target) || event.deltaY === 0) return;
    if (event.deltaY > 0 || this.progress > 0) {
      event.preventDefault();
      this.addProgress(event.deltaY);
    }
  }

  onTouchStart(event) {
    if (!event.touches || !event.touches.length) return;
    this.touchY = event.touches[0].clientY;
  }

  onTouchMove(event) {
    if (!this.canCapture(event.target) || !event.touches || !event.touches.length) return;
    const y = event.touches[0].clientY;
    const delta = this.touchY - y;
    this.touchY = y;
    if (delta > 0 || this.progress > 0) {
      event.preventDefault();
      this.addProgress(delta);
    }
  }

  onKeyDown(event) {
    if (!this.canCapture(event.target)) return;
    if (['ArrowDown', 'PageDown', ' '].includes(event.key)) {
      event.preventDefault();
      this.addProgress(event.key === 'PageDown' ? 320 : 90);
    } else if (event.key === 'ArrowUp' && this.progress > 0) {
      event.preventDefault();
      this.addProgress(-90);
    }
  }

  canCapture(target) {
    return Boolean(this.armed && this.href && !this.reduceMotion && !this.navigating && !this.isBlockedTarget(target));
  }

  addProgress(delta) {
    this.progress = Math.min(1, Math.max(0, this.progress + delta / 520));
    this.renderProgress();
    if (this.progress >= 1) this.goToLookbook();
  }

  renderProgress() {
    this.classList.toggle('is-forcing', this.progress > 0);
    this.style.setProperty('--juns-details-progress', String(this.progress));
  }

  goToLookbook() {
    if (!this.href || this.navigating) return;
    this.navigating = true;
    window.location.href = this.href;
  }
}

if (!customElements.get('juns-campaigns')) {
  customElements.define('juns-campaigns', JunsCampaigns);
}

if (!customElements.get('juns-women-men')) {
  customElements.define('juns-women-men', JunsWomenMen);
}

if (!customElements.get('juns-details')) {
  customElements.define('juns-details', JunsDetails);
}
