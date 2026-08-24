if (!customElements.get('media-gallery')) {
  customElements.define(
    'media-gallery',
    class MediaGallery extends HTMLElement {
      constructor() {
        super();
        this.section = {
          settings: JSON.parse(this.getAttribute('data-section-settings') || '{}')
        };
        this.elements = {
          liveRegion: this.querySelector('[id^="GalleryStatus"]'),
          viewer: this.querySelector('[id^="GalleryViewer"]'),
          thumbnails: this.querySelector('[id^="GalleryThumbnails"]'),
          dots: this.querySelector('.mobile-dot-navigation'),
        };
        this.mql = window.matchMedia('(min-width: 750px)');
        this.productInfo = document.getElementById(`ProductInfo-${this.dataset.section}`);
        this.prependMedia = this.dataset.disablePrepend != 'true';
        if (this.productInfo && Shopify.postLinksRetry) this.productInfo.initShareLinks();
        this.filteringOption = this.dataset.filteringOption;
        this.productSpecificFiltering = this.dataset.productSpecificFiltering === 'true';
        this.handleVariantChangeBound = this.handleVariantChange.bind(this);
        this.handlePubSubVariantChangeBound = this.handlePubSubVariantChange.bind(this);
        this.handleVariantInputChangeBound = this.handleVariantInputChange.bind(this);
        this.variantChangeUnsubscriber = null;
        this.variantImageMap = null;
        this.variantImageMapPromise = null;
        this.variantObserver = null;

        // Always listen; custom Dawn forks may skip one of these event paths.
        document.addEventListener('variant:change', this.handleVariantChangeBound);
        if (typeof subscribe === 'function' && typeof PUB_SUB_EVENTS !== 'undefined' && PUB_SUB_EVENTS?.variantChange) {
          this.variantChangeUnsubscriber = subscribe(
            PUB_SUB_EVENTS.variantChange,
            this.handlePubSubVariantChangeBound
          );
        }
        this.bindVariantChangeFallbacks();
        this.applyInitialFiltering();

        if (!this.elements.thumbnails && !this.elements.dots) return;

        this.elements.viewer.addEventListener('slideChanged', debounce(this.onSlideChanged.bind(this), 500));
        
        // Add thumbnail event listeners
        if (this.elements.thumbnails) {
          this.elements.thumbnails.querySelectorAll('[data-target]').forEach((mediaToSwitch) => {
            mediaToSwitch
              .querySelector('button')
              .addEventListener('click', (event) => {
                // First set the active media
                this.setActiveMedia(mediaToSwitch.dataset.target, false);
                // Then handle thumbnail scrolling behavior
                this.handleThumbnailClick(event, mediaToSwitch);
              });
          });
        }
        
        // Add dot navigation event listeners
        if (this.elements.dots) {
          this.elements.dots.querySelectorAll('[data-target]').forEach((dot) => {
            dot.addEventListener('click', () => {
              this.setActiveMedia(dot.dataset.target, false);
            });
          });
        }
        if (this.dataset.desktopLayout.includes('thumbnail') && this.mql.matches) this.removeListSemantic();
        
      }

      disconnectedCallback() {
        if (this.handleVariantChangeBound) {
          document.removeEventListener('variant:change', this.handleVariantChangeBound);
        }
        this.variantChangeUnsubscriber?.();
        const variantSelects = this.closest('product-info')?.querySelector('variant-selects');
        variantSelects?.removeEventListener('change', this.handleVariantInputChangeBound);
        this.variantObserver?.disconnect();
      }

      onSlideChanged(event) {
        // Update thumbnail navigation
        if (this.elements.thumbnails) {
          const thumbnail = this.elements.thumbnails.querySelector(
            `[data-target="${event.detail.currentElement.dataset.mediaId}"]`
          );
          if (thumbnail && !thumbnail.classList.contains('hidden')) {
            this.setActiveThumbnail(thumbnail);
          }
        }
        
        // Update dot navigation
        if (this.elements.dots) {
          this.setActiveDot(event.detail.currentElement.dataset.mediaId);
        }
      }

      setActiveMedia(mediaId, prepend, filtering = false, currentVariant = null) {
        if (filtering && currentVariant) {
          // Use the dedicated filtering method
          this.updateMediaFiltering(currentVariant);
        }

        const activeMedia =
          this.elements.viewer.querySelector(`[data-media-id="${mediaId}"]`) ||
          this.elements.viewer.querySelector('[data-media-id]');
        if (!activeMedia) {
          return;
        }
        this.elements.viewer.querySelectorAll('[data-media-id]').forEach((element) => {
          element.classList.remove('is-active');
        });
        activeMedia?.classList?.add('is-active');

        if (prepend && this.prependMedia) {
          activeMedia.parentElement.firstChild !== activeMedia && activeMedia.parentElement.prepend(activeMedia);

          if (this.elements.thumbnails) {
            const activeThumbnail = this.elements.thumbnails.querySelector(`[data-target="${mediaId}"]`);
            activeThumbnail.parentElement.firstChild !== activeThumbnail && activeThumbnail.parentElement.prepend(activeThumbnail);
          }

          if (this.elements.viewer.slider) this.elements.viewer.resetPages();
        }

        this.preventStickyHeader();
        window.setTimeout(() => {
          if (!this.mql.matches || this.elements.thumbnails) {
            activeMedia.parentElement.scrollTo({ left: activeMedia.offsetLeft });
          }
          const activeMediaRect = activeMedia.getBoundingClientRect();
          // Don't scroll if the image is already in view
          if (activeMediaRect.top > -0.5) return;
          const top = activeMediaRect.top + window.scrollY;
          if (!this.section?.settings?.no_scroll) {
            window.scrollTo({ top: top, behavior: 'smooth' });
          }
        });
        this.playActiveMedia(activeMedia);

        if (filtering && currentVariant) {
          if (this.elements.viewer && this.elements.viewer.initPages) this.elements.viewer.initPages();
          if (this.elements.viewer && this.elements.viewer.update) this.elements.viewer.update();

          // Update thumbnail navigation after filtering
          if (this.elements.thumbnails) {
            const activeThumbnail = this.elements.thumbnails.querySelector(`[data-target="${mediaId}"]`);
            if (activeThumbnail && !activeThumbnail.classList.contains('hidden')) {
              this.setActiveThumbnail(activeThumbnail);
              this.announceLiveRegion(activeMedia, activeThumbnail.dataset.mediaPosition);
            }
          }
          
          // Update dot navigation after filtering
          if (this.elements.dots) {
            this.setActiveDot(mediaId);
          }
          
          return; // Skip the regular navigation update when filtering
        }

        if (!this.elements.thumbnails && !this.elements.dots) return;
        
        // Update thumbnail navigation (regular flow)
        if (this.elements.thumbnails) {
          const activeThumbnail = this.elements.thumbnails.querySelector(`[data-target="${mediaId}"]`);
          if (activeThumbnail) {
            this.setActiveThumbnail(activeThumbnail);
            this.announceLiveRegion(activeMedia, activeThumbnail.dataset.mediaPosition);
          }
        }
        
        // Update dot navigation (regular flow)
        if (this.elements.dots) {
          this.setActiveDot(mediaId);
        }
      }

      setActiveThumbnail(thumbnail) {
        if (!this.elements.thumbnails || !thumbnail) return;

        this.elements.thumbnails
          .querySelectorAll('button')
          .forEach((element) => element.removeAttribute('aria-current'));
        thumbnail.querySelector('button').setAttribute('aria-current', true);
        
        // Check if thumbnail is visible, if not, scroll to make it visible
        if (this.elements.thumbnails.isSlideVisible(thumbnail, 10)) return;

        // Get thumbnail position relative to the slider
        const thumbnailRect = thumbnail.getBoundingClientRect();
        const sliderRect = this.elements.thumbnails.slider.getBoundingClientRect();
        
        // Calculate if thumbnail is on the left or right side of the visible area
        const isLeftSide = thumbnailRect.left < sliderRect.left + (sliderRect.width * 0.3);
        const isRightSide = thumbnailRect.right > sliderRect.right - (sliderRect.width * 0.3);
        
        if (isLeftSide) {
          // Scroll to show previous thumbnails (scroll left)
          const scrollAmount = Math.max(0, this.elements.thumbnails.slider.scrollLeft - (this.elements.thumbnails.sliderItemOffset * 2));
          this.elements.thumbnails.slider.scrollTo({ left: scrollAmount, behavior: 'smooth' });
        } else if (isRightSide) {
          // Scroll to show next thumbnails (scroll right)
          const scrollAmount = this.elements.thumbnails.slider.scrollLeft + (this.elements.thumbnails.sliderItemOffset * 2);
          this.elements.thumbnails.slider.scrollTo({ left: scrollAmount, behavior: 'smooth' });
        } else {
          // Default behavior - scroll to make thumbnail visible
          this.elements.thumbnails.slider.scrollTo({ left: thumbnail.offsetLeft, behavior: 'smooth' });
        }
      }

      setActiveDot(mediaId) {
        if (!this.elements.dots) return;

        this.elements.dots
          .querySelectorAll('.dot-navigation-dot')
          .forEach((dot) => {
            dot.classList.remove('active');
            dot.removeAttribute('aria-current');
          });
        
        const activeDot = this.elements.dots.querySelector(`[data-target="${mediaId}"]`);
        if (activeDot) {
          activeDot.classList.add('active');
          activeDot.setAttribute('aria-current', true);
        }
      }

      announceLiveRegion(activeItem, position) {
        const image = activeItem.querySelector('.product__modal-opener--image img');
        if (!image) return;
        image.onload = () => {
          this.elements.liveRegion.setAttribute('aria-hidden', false);
          this.elements.liveRegion.innerHTML = window.accessibilityStrings.imageAvailable.replace('[index]', position);
          setTimeout(() => {
            this.elements.liveRegion.setAttribute('aria-hidden', true);
          }, 2000);
        };
        image.src = image.src;
      }

      playActiveMedia(activeItem) {
       // window.pauseAllMedia();
        const deferredMedia = activeItem.querySelector('.deferred-media');
        if (deferredMedia) deferredMedia.loadContent(false);
      }

      preventStickyHeader() {
        this.stickyHeader = this.stickyHeader || document.querySelector('sticky-header');
        if (!this.stickyHeader) return;
        this.stickyHeader.dispatchEvent(new Event('preventHeaderReveal'));
      }

      removeListSemantic() {
        if (!this.elements.viewer.slider) return;
        this.elements.viewer.slider.setAttribute('role', 'presentation');
        this.elements.viewer.sliderItems.forEach((slide) => slide.setAttribute('role', 'presentation'));
      }

      handleThumbnailClick(event, thumbnail) {
        if (!this.elements.thumbnails || !this.elements.thumbnails.slider) return;
        
        // Get thumbnail position relative to the slider
        const thumbnailRect = thumbnail.getBoundingClientRect();
        const sliderRect = this.elements.thumbnails.slider.getBoundingClientRect();
        
        // Calculate if thumbnail is on the left or right side of the visible area
        const isLeftSide = thumbnailRect.left < sliderRect.left + (sliderRect.width * 0.3);
        const isRightSide = thumbnailRect.right > sliderRect.right - (sliderRect.width * 0.3);
        
        if (isLeftSide) {
          // Scroll to show previous thumbnails (scroll left)
          const scrollAmount = Math.max(0, this.elements.thumbnails.slider.scrollLeft - (this.elements.thumbnails.sliderItemOffset * 2));
          this.elements.thumbnails.slider.scrollTo({ left: scrollAmount, behavior: 'smooth' });
        } else if (isRightSide) {
          // Scroll to show next thumbnails (scroll right)
          const scrollAmount = this.elements.thumbnails.slider.scrollLeft + (this.elements.thumbnails.sliderItemOffset * 2);
          this.elements.thumbnails.slider.scrollTo({ left: scrollAmount, behavior: 'smooth' });
        }
      }

      handleVariantChange(event) {
        if (!event.detail.variant) return;
        if (
          event.detail.sectionId &&
          String(event.detail.sectionId) !== String(this.dataset.section)
        ) {
          return;
        }

        // Get the current variant from the event
        const currentVariant = event.detail.variant;

        // Update the filtering based on the new variant
        this.updateMediaFiltering(currentVariant);

        // Find the first visible media item and set it as active
        const firstVisibleMedia = this.elements.viewer?.querySelector('.product__media-item:not(.hidden)');
        if (firstVisibleMedia) {
          const mediaId = firstVisibleMedia.dataset.mediaId;
          this.setActiveMedia(mediaId, false);
        }
      }

      handlePubSubVariantChange(event) {
        const eventSectionId = event?.data?.sectionId;
        if (eventSectionId && String(eventSectionId) !== String(this.dataset.section)) return;

        const currentVariant = event?.data?.variant || this.getCurrentVariant();
        if (!currentVariant) return;

        this.updateMediaFiltering(currentVariant);
      }

      updateMediaFiltering(currentVariant) {
        if (!currentVariant) return;
        const currentVariantId = Number(currentVariant.id);
        if (!currentVariantId) return;

        this.getVariantImageMap().then((variantImageMap) => {
          // Filter all media items, thumbnails, and dots using real variant media mapping.
          const allSlides = this.querySelectorAll('.product__media-item, .thumbnail-list__item, .dot-navigation-dot');
          allSlides.forEach((slide) => {
            const shouldShow = this.shouldShowElementForVariant(slide, currentVariantId, variantImageMap);

            if (shouldShow) {
              slide.classList.remove('hidden');
            } else {
              slide.classList.add('hidden');
            }
          });

          // If links are mapped to media ids, keep them in sync too.
          const sliderLinks = this.querySelectorAll('.slider-counter__link');
          sliderLinks.forEach((link) => {
            const shouldShow = this.shouldShowElementForVariant(link, currentVariantId, variantImageMap);

            if (shouldShow) {
              link.classList.remove('hidden');
            } else {
              link.classList.add('hidden');
            }
          });

          // Keep an active visible media item after filtering.
          const activeMedia = this.elements.viewer?.querySelector('.product__media-item.is-active');
          if (!activeMedia || activeMedia.classList.contains('hidden')) {
            const firstVisibleMedia = this.elements.viewer?.querySelector('.product__media-item:not(.hidden)');
            if (firstVisibleMedia?.dataset?.mediaId) {
              this.setActiveMedia(firstVisibleMedia.dataset.mediaId, false);
            }
          } else if (activeMedia?.dataset?.mediaId) {
            // Sync thumbnail/dot active state with current active media.
            this.setActiveMedia(activeMedia.dataset.mediaId, false);
          }
        });
      }

      applyInitialFiltering() {
        const currentVariant = this.getCurrentVariant();
        if (!currentVariant) return;
        this.updateMediaFiltering(currentVariant);
      }

      bindVariantChangeFallbacks() {
        const productInfo = this.closest('product-info');
        const variantSelects = productInfo?.querySelector('variant-selects');
        if (variantSelects) {
          variantSelects.addEventListener('change', this.handleVariantInputChangeBound);
          const selectedVariantNode = variantSelects.querySelector('[data-selected-variant]');
          if (selectedVariantNode) {
            this.variantObserver = new MutationObserver(() => {
              this.applyInitialFiltering();
            });
            this.variantObserver.observe(selectedVariantNode, {
              characterData: true,
              childList: true,
              subtree: true,
            });
          }
        }
      }

      handleVariantInputChange() {
        // Product info updates asynchronously; queue a couple of retries.
        window.setTimeout(() => this.applyInitialFiltering(), 60);
        window.setTimeout(() => this.applyInitialFiltering(), 240);
        window.setTimeout(() => this.applyInitialFiltering(), 500);
      }

      getCurrentVariant() {
        const productInfo = this.closest('product-info');
        const selectedVariantJson = productInfo?.querySelector('variant-selects [data-selected-variant]')?.textContent;
        if (!selectedVariantJson) return null;

        try {
          return JSON.parse(selectedVariantJson);
        } catch (error) {
          console.error('Unable to parse selected variant data:', error);
          return null;
        }
      }

      getProductUrl() {
        const productInfo = this.closest('product-info');
        const rawUrl = productInfo?.dataset?.url;
        if (!rawUrl) return null;
        return String(rawUrl).split('?')[0];
      }

      getVariantImageMap() {
        if (this.variantImageMap) return Promise.resolve(this.variantImageMap);
        if (this.variantImageMapPromise) return this.variantImageMapPromise;

        const productUrl = this.getProductUrl();
        if (!productUrl) {
          this.variantImageMap = {
            byImageId: new Map(),
            byImageSrc: new Map(),
            byMediaId: new Map(),
            featuredMediaByVariant: new Map(),
          };
          return Promise.resolve(this.variantImageMap);
        }

        this.variantImageMapPromise = fetch(`${productUrl}.js`)
          .then((response) => response.json())
          .then((productData) => {
            const imageMap = new Map();
            const imageSrcById = new Map();
            const srcMap = new Map();
            const mediaMap = new Map();
            const mediaIdBySrc = new Map();
            const featuredMediaByVariant = new Map();
            const canonicalMediaOrder = (productData?.media || [])
              .slice()
              .sort((a, b) => Number(a?.position || 0) - Number(b?.position || 0))
              .map((media) => Number(media?.id))
              .filter(Boolean);
            const galleryMediaOrder = canonicalMediaOrder.length
              ? canonicalMediaOrder
              : this.getGalleryMediaOrder();
            const domMediaIdBySrc = new Map();

            // Build a DOM-based src -> mediaId map (works even when productData.media is missing).
            this.querySelectorAll('.product__media-item[data-media-id]').forEach((item) => {
              const mediaId = this.getElementMediaId(item);
              const imageSrc = this.getElementImageSrc(item);
              if (mediaId && imageSrc) domMediaIdBySrc.set(imageSrc, Number(mediaId));
            });

            (productData?.images || []).forEach((image) => {
              const imageId = Number(image.id);
              if (!imageId) return;
              const variantIds = Array.isArray(image.variant_ids)
                ? image.variant_ids.map((id) => Number(id)).filter(Boolean)
                : [];
              imageMap.set(imageId, variantIds);

              const normalizedSrc = this.normalizeImagePath(image.src);
              if (normalizedSrc) {
                srcMap.set(normalizedSrc, variantIds);
                imageSrcById.set(imageId, normalizedSrc);
              }
            });

            // Some Shopify payloads include media objects with media IDs.
            (productData?.media || []).forEach((media) => {
              const mediaId = Number(media.id);
              if (!mediaId) return;

              const candidateSrc =
                media?.preview_image?.src ||
                media?.src ||
                media?.image?.src ||
                '';
              const normalizedSrc = this.normalizeImagePath(candidateSrc);
              const variantIds = normalizedSrc ? srcMap.get(normalizedSrc) : undefined;
              if (normalizedSrc) mediaIdBySrc.set(normalizedSrc, mediaId);
              if (variantIds) mediaMap.set(mediaId, variantIds);
            });

            (productData?.variants || []).forEach((variant) => {
              const variantId = Number(variant?.id);
              if (!variantId) return;

              // 1) direct media id (best case)
              let resolvedFeaturedMediaId = Number(variant?.featured_media?.id) || null;

              // 2) image id -> src -> media id
              if (!resolvedFeaturedMediaId) {
                const featuredImageId = Number(variant?.featured_image?.id) || null;
                const featuredImageSrc = featuredImageId ? imageSrcById.get(featuredImageId) : null;
                if (featuredImageSrc) {
                  resolvedFeaturedMediaId =
                    mediaIdBySrc.get(featuredImageSrc) ||
                    domMediaIdBySrc.get(featuredImageSrc) ||
                    null;
                }
              }

              // 3) src directly from variant payload -> media id
              if (!resolvedFeaturedMediaId) {
                const variantImageSrc = this.normalizeImagePath(
                  variant?.featured_media?.preview_image?.src ||
                  variant?.featured_media?.src ||
                  variant?.featured_image?.src ||
                  ''
                );
                if (variantImageSrc) {
                  resolvedFeaturedMediaId =
                    mediaIdBySrc.get(variantImageSrc) ||
                    domMediaIdBySrc.get(variantImageSrc) ||
                    null;
                }
              }

              if (resolvedFeaturedMediaId && galleryMediaOrder.includes(Number(resolvedFeaturedMediaId))) {
                featuredMediaByVariant.set(variantId, Number(resolvedFeaturedMediaId));
              }
            });

            this.variantImageMap = {
              byImageId: imageMap,
              byImageSrc: srcMap,
              byMediaId: mediaMap,
              featuredMediaByVariant,
              mediaOrder: galleryMediaOrder,
            };
            return this.variantImageMap;
          })
          .catch(() => {
            this.variantImageMap = {
              byImageId: new Map(),
              byImageSrc: new Map(),
              byMediaId: new Map(),
              featuredMediaByVariant: new Map(),
              mediaOrder: this.getGalleryMediaOrder(),
            };
            return this.variantImageMap;
          });

        return this.variantImageMapPromise;
      }

      getElementMediaId(element) {
        if (!element) return null;
        return (
          this.extractMediaId(element.dataset?.mediaId) ||
          this.extractMediaId(element.dataset?.target) ||
          this.extractMediaId(element.getAttribute('data-media-id')) ||
          this.extractMediaId(element.getAttribute('data-target'))
        );
      }

      extractMediaId(value) {
        if (!value) return null;
        const stringValue = String(value);

        if (/^\d+$/.test(stringValue)) return Number(stringValue);

        const match = stringValue.match(/(\d+)$/);
        return match ? Number(match[1]) : null;
      }

      shouldShowElementForVariant(element, variantId, variantImageMap) {
        if (!element) return true;

        const mediaId = this.getElementMediaId(element);
        let assignedVariantIds = mediaId ? variantImageMap.byMediaId.get(Number(mediaId)) : null;

        if (!assignedVariantIds) {
          const imageSrc = this.getElementImageSrc(element);
          if (imageSrc) assignedVariantIds = variantImageMap.byImageSrc.get(imageSrc);
        }

        const anchorBoundaries = this.getAnchorBoundaries(variantImageMap);
        const fallbackFeaturedRange = this.getFeaturedMediaRangeSet(variantId, variantImageMap, anchorBoundaries);
        const mediaPosition = mediaId ? anchorBoundaries.mediaOrder.indexOf(Number(mediaId)) : -1;

        // Keep non-grouped prefix media (before first anchor) visible for all variants.
        if (
          mediaPosition !== -1 &&
          anchorBoundaries.firstAnchorIndex !== -1 &&
          mediaPosition < anchorBoundaries.firstAnchorIndex
        ) {
          return true;
        }

        // If this element isn't tied to a variant-mapped product image, keep it visible.
        if (!assignedVariantIds) {
          if (fallbackFeaturedRange && mediaId) {
            return fallbackFeaturedRange.has(Number(mediaId));
          }
          return true;
        }

        // Anchor-only setup: unassigned images belong to the current anchor range.
        if (!assignedVariantIds.length) {
          if (fallbackFeaturedRange && mediaId) return fallbackFeaturedRange.has(Number(mediaId));
          return false;
        }

        return assignedVariantIds.includes(Number(variantId));
      }

      getFeaturedMediaRangeSet(variantId, variantImageMap, anchorBoundaries = null) {
        const featuredMediaId = Number(variantImageMap.featuredMediaByVariant.get(Number(variantId)));
        if (!featuredMediaId) return null;

        const boundaries = anchorBoundaries || this.getAnchorBoundaries(variantImageMap);
        const mediaOrder = boundaries.mediaOrder;
        const startIndex = mediaOrder.indexOf(featuredMediaId);
        if (startIndex === -1) return null;
        const boundaryIds = boundaries.anchorIds;

        let nextBoundaryIndex = -1;
        boundaryIds.forEach((boundaryId) => {
          const boundaryIndex = mediaOrder.indexOf(boundaryId);
          if (boundaryIndex > startIndex && (nextBoundaryIndex === -1 || boundaryIndex < nextBoundaryIndex)) {
            nextBoundaryIndex = boundaryIndex;
          }
        });

        const rangeEnd = nextBoundaryIndex === -1 ? mediaOrder.length : nextBoundaryIndex;
        return new Set(mediaOrder.slice(startIndex, rangeEnd));
      }

      getAnchorBoundaries(variantImageMap) {
        const mediaOrder = (variantImageMap?.mediaOrder && variantImageMap.mediaOrder.length)
          ? variantImageMap.mediaOrder
          : this.getGalleryMediaOrder();
        const rawAnchorIds = Array.from(new Set(
          Array.from(variantImageMap.featuredMediaByVariant.values())
            .map((id) => Number(id))
            .filter((id) => mediaOrder.includes(id))
        ));

        // Anchor boundaries must follow gallery order (not variant iteration order).
        const anchorIds = rawAnchorIds.sort(
          (a, b) => mediaOrder.indexOf(a) - mediaOrder.indexOf(b)
        );
        const firstAnchorIndex = anchorIds.length ? mediaOrder.indexOf(anchorIds[0]) : -1;
        return { mediaOrder, anchorIds, firstAnchorIndex };
      }

      getGalleryMediaOrder() {
        return Array.from(this.querySelectorAll('.product__media-item[data-media-id]'))
          .map((item) => this.getElementMediaId(item))
          .filter((id) => Number(id));
      }

      getElementImageSrc(element) {
        const img = element.querySelector('img');
        if (!img) return null;
        return this.normalizeImagePath(img.currentSrc || img.src || '');
      }

      normalizeImagePath(urlValue) {
        if (!urlValue) return null;
        try {
          const parsedUrl = new URL(urlValue, window.location.origin);
          // Drop query params and Shopify CDN size modifiers to compare canonical image paths.
          return parsedUrl.pathname
            .replace(/_(pico|icon|thumb|small|compact|medium|large|grande|original|master)(?=\.[^/.]+$)/, '')
            .replace(/_\d+x\d*(?=\.[^/.]+$)/, '')
            .replace(/@2x(?=\.[^/.]+$)/, '');
        } catch (error) {
          return null;
        }
      }
    }
  );
}
