class JunsCampaigns extends HTMLElement {
  connectedCallback() {
    this.stage = this.querySelector('[data-juns-stage]');
    if (!this.stage) return;

    this.slides = Array.from(this.stage.querySelectorAll('[data-juns-slide]'));
    this.prevButton = this.querySelector('[data-juns-prev]');
    this.nextButton = this.querySelector('[data-juns-next]');
    this.status = this.querySelector('[data-juns-status]');
    this.liveRegion = this.querySelector('[data-juns-live]');
    this.stories = Array.from(this.querySelectorAll('[data-juns-story]'));

    this.index = Math.max(
      0,
      this.slides.findIndex((slide) => slide.classList.contains('is-active'))
    );
    if (this.index < 0) this.index = 0;

    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.autoAdvanceEnabled = this.dataset.autoAdvance === 'true' && !this.reduceMotion && this.slides.length > 1;
    this.intervalMs = Number(this.dataset.interval) || 7000;
    this.timer = null;
    this.userPaused = false;
    this.hoverPaused = false;
    this.focusPaused = false;
    this.inView = true;
    this.fadeTimer = null;
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchActive = false;

    this.onPrev = this.onPrev.bind(this);
    this.onNext = this.onNext.bind(this);
    this.onPointerEnter = this.onPointerEnter.bind(this);
    this.onPointerLeave = this.onPointerLeave.bind(this);
    this.onFocusIn = this.onFocusIn.bind(this);
    this.onFocusOut = this.onFocusOut.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);
    this.onReduceMotionChange = this.onReduceMotionChange.bind(this);

    this.reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (this.reduceMotionQuery.addEventListener) {
      this.reduceMotionQuery.addEventListener('change', this.onReduceMotionChange);
    } else if (this.reduceMotionQuery.addListener) {
      this.reduceMotionQuery.addListener(this.onReduceMotionChange);
    }

    if (this.prevButton) this.prevButton.addEventListener('click', this.onPrev);
    if (this.nextButton) this.nextButton.addEventListener('click', this.onNext);
    this.stage.addEventListener('pointerenter', this.onPointerEnter);
    this.stage.addEventListener('pointerleave', this.onPointerLeave);
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    this.stage.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.stage.addEventListener('touchend', this.onTouchEnd, { passive: true });

    this.stageObserver = new IntersectionObserver(
      (entries) => {
        this.inView = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio > 0.35);
        if (this.inView) {
          this.syncMedia(this.slides[this.index], true);
          this.startTimer();
        } else {
          this.stopTimer();
          this.pauseVideos(this.stage);
        }
      },
      { threshold: [0, 0.35, 0.7] }
    );
    this.stageObserver.observe(this.stage);

    this.storyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            this.syncMedia(entry.target, true);
          } else {
            this.pauseVideos(entry.target);
          }
        });
      },
      { rootMargin: '200px 0px', threshold: 0.2 }
    );
    this.stories.forEach((story) => this.storyObserver.observe(story));

    this.goTo(this.index, { user: false, instant: true });
  }

  disconnectedCallback() {
    this.stopTimer();
    if (this.prevButton) this.prevButton.removeEventListener('click', this.onPrev);
    if (this.nextButton) this.nextButton.removeEventListener('click', this.onNext);
    if (this.stage) {
      this.stage.removeEventListener('pointerenter', this.onPointerEnter);
      this.stage.removeEventListener('pointerleave', this.onPointerLeave);
      this.stage.removeEventListener('touchstart', this.onTouchStart);
      this.stage.removeEventListener('touchend', this.onTouchEnd);
    }
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    if (this.reduceMotionQuery) {
      if (this.reduceMotionQuery.removeEventListener) {
        this.reduceMotionQuery.removeEventListener('change', this.onReduceMotionChange);
      } else if (this.reduceMotionQuery.removeListener) {
        this.reduceMotionQuery.removeListener(this.onReduceMotionChange);
      }
    }
    if (this.fadeTimer) window.clearTimeout(this.fadeTimer);
    if (this.stageObserver) this.stageObserver.disconnect();
    if (this.storyObserver) this.storyObserver.disconnect();
  }

  onReduceMotionChange(event) {
    this.reduceMotion = event.matches;
    this.autoAdvanceEnabled = this.dataset.autoAdvance === 'true' && !this.reduceMotion && this.slides.length > 1;
    if (this.reduceMotion) {
      this.stopTimer();
      this.pauseVideos(this);
    } else {
      this.syncMedia(this.slides[this.index], true);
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
    if (this.slides.length < 2) return;

    const dx = event.changedTouches[0].clientX - this.touchStartX;
    const dy = event.changedTouches[0].clientY - this.touchStartY;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;

    this.goTo(dx < 0 ? this.index + 1 : this.index - 1, { user: true });
  }

  goTo(nextIndex, { user = false, instant = false } = {}) {
    if (!this.slides.length) return;

    this.fadeTimer = null;
    const total = this.slides.length;
    const index = ((nextIndex % total) + total) % total;
    const previous = this.slides[this.index];
    const current = this.slides[index];

    current.removeAttribute('hidden');

    const activate = () => {
      this.slides.forEach((slide, slideIndex) => {
        const active = slideIndex === index;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', active ? 'false' : 'true');
      });
    };

    if (instant || previous === current) {
      activate();
    } else {
      requestAnimationFrame(activate);
    }

    if (this.fadeTimer) window.clearTimeout(this.fadeTimer);
    this.fadeTimer = window.setTimeout(() => {
      this.slides.forEach((slide, slideIndex) => {
        if (slideIndex !== this.index) slide.setAttribute('hidden', '');
      });
    }, instant ? 0 : 950);

    this.index = index;
    this.pauseVideos(this);
    this.syncMedia(current, this.inView);
    this.updateStatus();

    if (user) {
      this.userPaused = true;
      this.stopTimer();
    } else if (!instant) {
      this.startTimer();
    } else {
      this.startTimer();
    }
  }

  updateStatus() {
    const current = String(this.index + 1).padStart(2, '0');
    const total = String(this.slides.length).padStart(2, '0');
    if (this.status) this.status.textContent = `${current} — ${total}`;
    if (this.liveRegion) {
      const template = this.liveRegion.dataset.template || '';
      this.liveRegion.textContent = template
        .replace('[current]', String(this.index + 1))
        .replace('[total]', String(this.slides.length));
    }
  }

  startTimer() {
    this.stopTimer();
    if (!this.autoAdvanceEnabled || this.userPaused || this.hoverPaused || this.focusPaused || !this.inView) return;
    if (window.Shopify && window.Shopify.designMode) return;
    this.timer = window.setInterval(() => this.goTo(this.index + 1), this.intervalMs);
  }

  stopTimer() {
    if (this.timer) {
      window.clearInterval(this.timer);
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
    const mobile = window.matchMedia('(max-width: 749px)').matches;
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

if (!customElements.get('juns-campaigns')) {
  customElements.define('juns-campaigns', JunsCampaigns);
}

if (!customElements.get('juns-women-men')) {
  customElements.define('juns-women-men', JunsWomenMen);
}
