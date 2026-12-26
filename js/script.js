(() => {
    'use strict';

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    let observeModalVideos = () => {};

    function waitForImage(image) {
        if (!image) return Promise.resolve();
        if (image.complete && image.naturalWidth > 0) return Promise.resolve();
        if (typeof image.decode === 'function') {
            return image.decode().catch(() => undefined);
        }
        return new Promise(resolve => {
            image.addEventListener('load', resolve, { once: true });
            image.addEventListener('error', resolve, { once: true });
        });
    }

    function initLoader() {
        const loader = $('#site-loader');
        if (!loader) return Promise.resolve();

        const startedAt = performance.now();
        const visibleImages = $$('img').filter(image => {
            if (image.hasAttribute('data-gif-src')) return false;
            const rect = image.getBoundingClientRect();
            return rect.bottom > -80 && rect.top < window.innerHeight + 80;
        });
        const imageTasks = visibleImages.map(waitForImage);

        // 動畫分頁的主要角色 GIF 屬於作品展示，必須完整載入
const featuredGif = $('.char-gif-col img[data-gif-src]');

    const featuredGifTask = featuredGif
    ? new Promise(resolve => {
        const gifUrl = featuredGif.dataset.gifSrc;
        const gifPreloader = new Image();

        gifPreloader.onload = () => {
            featuredGif.src = gifUrl;
            featuredGif.removeAttribute('data-gif-src');
            featuredGif.classList.add('is-animated-gif');
            resolve();
        };

        gifPreloader.onerror = () => {
            // GIF 載入失敗時保留 PNG，避免載入畫面無限等待
            featuredGif.removeAttribute('data-gif-src');
            resolve();
        };

        gifPreloader.src = gifUrl;
    })
    : Promise.resolve();

    // 等待所有主畫面影片的預覽圖載入完成
    // 排除燈箱影片，頁尾 GIF 也不納入等待
    const mainPageVideos = $$('video').filter(video => {
        return !video.closest('.work-lightbox-overlay');
    });

    const videoPosterTasks = mainPageVideos.map(video => {

        const posterUrl = video.dataset.poster || video.getAttribute('poster');

        if (!posterUrl) return Promise.resolve();

        // 先設定 poster，讓影片在 MP4 載入前就有畫面
        if (!video.getAttribute('poster')) {
            video.setAttribute('poster', posterUrl);
        }

        // 預先載入影片預覽圖
        const posterImage = new Image();
        posterImage.decoding = 'async';
        posterImage.src = new URL(posterUrl, document.baseURI).href;

        return waitForImage(posterImage);
    });

    // 將所有主畫面影片預覽圖加入載入等待
    imageTasks.push(...videoPosterTasks);

        // Also wait briefly for the page's hero background, without waiting for off-screen media.
        const hero = $('[class*="hero-bg-"]');
        const background = hero ? getComputedStyle(hero).backgroundImage : '';
        const backgroundMatch = background && background.match(/url\(["']?(.*?)["']?\)/i);
        if (backgroundMatch && backgroundMatch[1]) {
            const backgroundImage = new Image();
            const stylesheet = $('link[rel="stylesheet"][href*="style.css"]');
            const baseUrl = stylesheet ? stylesheet.href : document.baseURI;
            try {
                backgroundImage.src = new URL(backgroundMatch[1], baseUrl).href;
            } catch (error) {
                backgroundImage.src = backgroundMatch[1];
            }
            imageTasks.push(waitForImage(backgroundImage));
        }

        // 必須等待所有必要圖片、主畫面影片預覽圖載入完成
        const boundedWait = Promise.allSettled(imageTasks);

        // 1.2 秒強制關閉限制
        // const boundedWait = Promise.all([
        //     Promise.race([
        //         Promise.allSettled(imageTasks),
        //         new Promise(resolve => window.setTimeout(resolve, 1200))
        //     ]),
        //     featuredGifTask
        // ]);

        return boundedWait.then(() => new Promise(resolve => {
            const minimumVisibleTime = 320;
            const remaining = Math.max(0, minimumVisibleTime - (performance.now() - startedAt));
            window.setTimeout(() => {
                loader.classList.add('is-hidden');
                loader.setAttribute('aria-hidden', 'true');
                document.documentElement.classList.remove('is-loading');
                window.setTimeout(() => loader.remove(), 500);
                resolve();
            }, remaining);
        }));
    }

    function initDeferredGifs(loaderPromise) {
        let started = false;

        const beginGifLoad = () => {
            if (started) return;

            // 重新取得尚未載入的 GIF
            const placeholders = $$('img[data-gif-src]');

            if (!placeholders.length) return;

            started = true;

            const gifUrl = placeholders[0].dataset.gifSrc;
            if (!gifUrl) return;

            const gifPreloader = new Image();
            gifPreloader.decoding = 'async';
            gifPreloader.fetchPriority = 'low';

            gifPreloader.onload = () => {
                placeholders.forEach(image => {
                    image.src = image.dataset.gifSrc || gifUrl;
                    image.removeAttribute('data-gif-src');
                    image.classList.add('is-animated-gif');
                });
            };

            gifPreloader.onerror = () => {
                // 保留原本的 PNG 靜態圖片
            };

            gifPreloader.src = gifUrl;
        };

        loaderPromise.then(() => {
            // 載入畫面結束後，重新確認尚未載入的 GIF
            const placeholders = $$('img[data-gif-src]');

            if (!placeholders.length) return;

            if ('IntersectionObserver' in window) {
                const observer = new IntersectionObserver(entries => {
                    if (entries.some(entry => entry.isIntersecting)) {
                        observer.disconnect();
                        beginGifLoad();
                    }
                }, { rootMargin: '900px 0px' });

                placeholders.forEach(image => observer.observe(image));
            } else {
                window.setTimeout(beginGifLoad, 1800);
            }
        });
    }

    function activateVideoSource(video) {
        if (!video || video.dataset.videoReady === 'true') return;

        let changed = false;
        if (video.dataset.poster && !video.getAttribute('poster')) {
            video.setAttribute('poster', video.dataset.poster);
            delete video.dataset.poster;
        }

        if (video.dataset.src && !video.getAttribute('src')) {
            video.setAttribute('src', video.dataset.src);
            delete video.dataset.src;
            changed = true;
        }

        $$('source[data-src]', video).forEach(source => {
            source.setAttribute('src', source.dataset.src);
            delete source.dataset.src;
            changed = true;
        });

        video.dataset.videoReady = 'true';
        if (changed) {
            video.preload = 'metadata';
            video.load();
        }
    }

    function safePlay(video) {
        if (!video || video.dataset.autoplay !== 'true' || document.visibilityState === 'hidden') return;
        activateVideoSource(video);
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
                // Browsers may temporarily block playback; the next visibility event retries it.
            });
        }
    }

    function initLazyVideos() {
        const videos = $$('video');
        if (!videos.length) return;

        videos.forEach(video => {
            video.preload = 'none';
            // Autoplay clips remain muted and loop, but the browser no longer starts them all at once.
            if (video.dataset.autoplay === 'true') {
                video.muted = true;
                video.playsInline = true;
            }
        });

        if (!('IntersectionObserver' in window)) {
            const checkVideos = () => {
                videos.forEach(video => {
                    const hiddenModal = video.closest('.work-lightbox-overlay:not(.active)');
                    if (hiddenModal) return;
                    const rect = video.getBoundingClientRect();
                    const near = rect.bottom > -700 && rect.top < window.innerHeight + 700;
                    const visible = rect.bottom > 0 && rect.top < window.innerHeight;
                    if (near) activateVideoSource(video);
                    if (video.dataset.autoplay === 'true') {
                        if (visible) safePlay(video);
                        else video.pause();
                    }
                });
            };
            checkVideos();
            window.addEventListener('scroll', checkVideos, { passive: true });
            window.addEventListener('resize', checkVideos, { passive: true });
            return;
        }

        // Start loading only when a clip is getting close to the viewport.
        const observedVideos = new WeakSet();
        const preloadObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    activateVideoSource(entry.target);
                    preloadObserver.unobserve(entry.target);
                }
            });
        }, { rootMargin: '700px 0px', threshold: 0.01 });

        // Start/pause looping clips based on actual visibility, not the preload margin.
        const playbackObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                const video = entry.target;
                if (entry.isIntersecting) safePlay(video);
                else if (video.dataset.autoplay === 'true') video.pause();
            });
        }, { rootMargin: '0px', threshold: 0.05 });

        const observeVideo = video => {
            if (!video || observedVideos.has(video)) return;
            observedVideos.add(video);
            preloadObserver.observe(video);
            if (video.dataset.autoplay === 'true') playbackObserver.observe(video);
        };

        // Hidden lightboxes are deliberately excluded until the user opens them.
        videos.forEach(video => {
            if (!video.closest('.work-lightbox-overlay')) observeVideo(video);
        });
        observeModalVideos = modal => {
            if (!modal || !modal.classList.contains('active')) return;
            $$('video', modal).forEach(observeVideo);
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                videos.forEach(video => {
                    if (video.dataset.autoplay === 'true') video.pause();
                });
                return;
            }
            videos.forEach(video => {
                if (video.dataset.autoplay !== 'true') return;
                const rect = video.getBoundingClientRect();
                if (rect.bottom > 0 && rect.top < window.innerHeight) safePlay(video);
            });
        });
    }

    function initSecretModal() {
        const trigger = $('#secret-gif-trigger');
        const modal = $('#secret-modal');
        if (!trigger || !modal) return;

        const closeBtn = $('#close-modal-btn', modal);
        const passwordInput = $('#secret-password-input', modal);
        const submitBtn = $('#submit-password-btn', modal);
        const errorMsg = $('#password-error-msg', modal);
        const SECRET_PASS = 'naiyu2026';
        const SECRET_URL = 'wip-secret.html';

        trigger.addEventListener('dblclick', () => {
            modal.classList.add('active');
            if (errorMsg) errorMsg.classList.remove('show');
            if (passwordInput) {
                passwordInput.value = '';
                window.setTimeout(() => passwordInput.focus(), 100);
            }
        });

        const closeModal = () => modal.classList.remove('active');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', event => {
            if (event.target === modal) closeModal();
        });

        const verifyPassword = () => {
            if (!passwordInput) return;
            if (passwordInput.value.trim() === SECRET_PASS) {
                window.location.href = SECRET_URL;
                return;
            }
            if (errorMsg) errorMsg.classList.add('show');
            passwordInput.value = '';
            passwordInput.focus();
        };
        if (submitBtn) submitBtn.addEventListener('click', verifyPassword);
        if (passwordInput) passwordInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') verifyPassword();
        });
    }

    function initFlipbook() {
        const flipbookEl = $('#ebook-flipbook');
        if (!flipbookEl || !window.St || !window.St.PageFlip) return;

        const prevBtn = $('#ebook-prev-btn');
        const nextBtn = $('#ebook-next-btn');
        const pageFlip = new window.St.PageFlip(flipbookEl, {
            width: 340,
            height: 480,
            size: 'stretch',
            minWidth: 220,
            maxWidth: 450,
            minHeight: 310,
            maxHeight: 635,
            maxShadowOpacity: 0.45,
            showCover: true,
            mobileScrollSupport: false
        });

        pageFlip.loadFromHTML($$('#ebook-flipbook .page'));
        if (prevBtn) prevBtn.addEventListener('click', () => pageFlip.flipPrev());
        if (nextBtn) nextBtn.addEventListener('click', () => pageFlip.flipNext());
    }

    function initLightboxes() {
        const modalTriggers = $$('[data-modal-target]');
        const lightboxes = $$('.work-lightbox-overlay');
        const fsViewer = $('#fullscreen-media-viewer');
        const fsContainer = $('#fs-media-container');
        const fsCloseBtn = fsViewer ? $('.fs-close-btn', fsViewer) : null;

        const closeFullscreenViewer = () => {
            if (!fsViewer || !fsContainer) return;
            fsViewer.classList.remove('active');
            fsViewer.setAttribute('aria-hidden', 'true');
            // Clearing the clone stops its network / playback activity.
            fsContainer.querySelectorAll('video').forEach(video => video.pause());
            fsContainer.innerHTML = '';
            if (!$('.work-lightbox-overlay.active')) document.body.style.overflow = '';
        };

        const closeAllLightboxes = () => {
            closeFullscreenViewer();
            lightboxes.forEach(modal => {
                modal.classList.remove('active');
                modal.setAttribute('aria-hidden', 'true');
                $$('video', modal).forEach(video => video.pause());
            });
            document.body.style.overflow = '';
        };

        const openFullscreenMedia = (mediaEl, unmute = false) => {
            if (!mediaEl || !fsViewer || !fsContainer) return;
            fsContainer.innerHTML = '';
            const clonedMedia = mediaEl.cloneNode(true);
            if (clonedMedia.tagName.toLowerCase() === 'video') {
                activateVideoSource(clonedMedia);
                clonedMedia.controls = true;
                clonedMedia.autoplay = false;
                if (unmute) clonedMedia.muted = false;
                fsContainer.appendChild(clonedMedia);
                const playPromise = clonedMedia.play();
                if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(() => {});
            } else {
                fsContainer.appendChild(clonedMedia);
            }
            fsViewer.classList.add('active');
            fsViewer.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
        };

        modalTriggers.forEach(trigger => {
            trigger.addEventListener('click', event => {
                event.preventDefault();
                const targetId = trigger.getAttribute('data-modal-target');
                const targetModal = targetId ? document.getElementById(targetId) : null;
                if (!targetModal) return;
                targetModal.classList.add('active');
                targetModal.setAttribute('aria-hidden', 'false');
                document.body.style.overflow = 'hidden';
                observeModalVideos(targetModal);
            });
        });

        lightboxes.forEach(modal => {
            const closeBtn = $('.lightbox-close-btn', modal);
            if (closeBtn) closeBtn.addEventListener('click', closeAllLightboxes);

            modal.addEventListener('click', event => {
                const target = event.target;
                const closeOnBlank = target === modal || [
                    'work-lightbox-panel', 'lb-npr-top-center', 'lb-pbr-bottom-row',
                    'lb-cloud-layout', 'lb-shader-layout', 'lb-cloud-left', 'lb-cloud-right',
                    'lb-lighting-dual-grid', 'lb-env-process-wrap', 'lb-obj-grid-2x2',
                    'lb-vfx-asymmetric-layout', 'lb-vfx-left-stack'
                ].some(className => target.classList && target.classList.contains(className));
                if (closeOnBlank) closeAllLightboxes();
            });

            $$('.lb-media-box', modal).forEach(box => {
                box.addEventListener('click', event => {
                    event.stopPropagation();
                    openFullscreenMedia($('img, video', box), false);
                });
            });
        });

        if (fsCloseBtn) fsCloseBtn.addEventListener('click', closeFullscreenViewer);
        if (fsViewer) fsViewer.addEventListener('click', event => {
            if (event.target === fsViewer || event.target === fsContainer) closeFullscreenViewer();
        });

        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            if (fsViewer && fsViewer.classList.contains('active')) closeFullscreenViewer();
            else closeAllLightboxes();
        });

        $$('.direct-fullscreen-media').forEach(box => {
            box.addEventListener('click', () => {
                openFullscreenMedia($('img, video', box), true);
            });
        });
    }

    function init() {
        const loaderPromise = initLoader();
        initDeferredGifs(loaderPromise);
        initLazyVideos();
        initSecretModal();
        initFlipbook();
        initLightboxes();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }

    /* ================= 導覽列滾動背景 ================= */
function initNavbarScrollBackground() {
    const navbar = document.querySelector('.navbar');

    if (!navbar) return;

    let isScrolled = null;

    function updateNavbar() {
        const shouldHaveBackground = window.scrollY > 30;

        // 狀態沒有改變就不重複操作
        if (isScrolled === shouldHaveBackground) return;

        isScrolled = shouldHaveBackground;

        navbar.classList.toggle(
            'is-scrolled',
            shouldHaveBackground
        );
    }

    updateNavbar();

    window.addEventListener('scroll', updateNavbar, {
        passive: true
    });
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            initNavbarScrollBackground,
            { once: true }
        );
    } else {
        initNavbarScrollBackground();
    }
})();

document.addEventListener("DOMContentLoaded", function () {

    // 拆分聯絡資訊
    const contacts = {
        email: ["0614nancy", "gmail.com"].join("@"),
        phone: ["0934", "042", "566"].join("")
    };

    // 顯示完整聯絡資訊
    document.querySelectorAll(".contact-item").forEach(item => {

        const type = item.dataset.contact;
        const valueElement = item.querySelector(".contact-value");

        if (contacts[type] && valueElement) {
            valueElement.textContent = contacts[type];
        }

    });

    // 複製功能
    document.querySelectorAll(".contact-item").forEach(item => {

        item.addEventListener("click", async function () {

            const type = this.dataset.contact;
            const content = contacts[type];
            const feedback = this.querySelector(".copy-feedback");

            if (!content) return;

            try {

                // 優先使用 Clipboard API
                if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(content);
                } else {
                    // 相容性備用方案
                    const textarea = document.createElement("textarea");
                    textarea.value = content;
                    textarea.style.position = "fixed";
                    textarea.style.opacity = "0";

                    document.body.appendChild(textarea);
                    textarea.select();

                    const success = document.execCommand("copy");
                    textarea.remove();

                    if (!success) {
                        throw new Error("Copy failed");
                    }
                }

                feedback.textContent = "已複製";

                // 2 秒後恢復
                setTimeout(() => {
                    feedback.textContent = "";
                }, 2000);

            } catch (error) {
                feedback.textContent = "複製失敗";
                console.error("複製失敗：", error);
            }

        });

    });

});
