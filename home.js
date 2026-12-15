/* =====================================================
   POST PRO - HOME PAGE JAVASCRIPT
   Dedicated interactions
   ===================================================== */

(() => {
    'use strict';

    const initHomePage = () => {
        const page = document.querySelector('.pp-home-page');

        if (!page || page.dataset.initialized === 'true') {
            return;
        }

        page.dataset.initialized = 'true';

        // Mobile navigation
        const menuButton = page.querySelector('.pp-menu-toggle');
        const navigation = page.querySelector('.pp-nav');

        const closeMenu = () => {
            if (!menuButton || !navigation) return;

            navigation.classList.remove('is-open');
            menuButton.setAttribute('aria-expanded', 'false');
            menuButton.setAttribute('aria-label', 'باز کردن منو');
            menuButton.textContent = '☰';
        };

        if (menuButton && navigation) {
            menuButton.addEventListener('click', () => {
                const isOpen = navigation.classList.toggle('is-open');

                menuButton.setAttribute('aria-expanded', String(isOpen));
                menuButton.setAttribute(
                    'aria-label',
                    isOpen ? 'بستن منو' : 'باز کردن منو'
                );

                menuButton.textContent = isOpen ? '×' : '☰';
            });

            navigation.querySelectorAll('a').forEach(link => {
                link.addEventListener('click', closeMenu);
            });

            document.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    closeMenu();
                }
            });

            document.addEventListener('click', event => {
                if (
                    navigation.classList.contains('is-open') &&
                    !navigation.contains(event.target) &&
                    !menuButton.contains(event.target)
                ) {
                    closeMenu();
                }
            });

            window.addEventListener('resize', () => {
                if (window.innerWidth > 760) {
                    closeMenu();
                }
            });
        }

        // Tracking form
        const trackingForm = page.querySelector('.pp-tracking-form');
        const trackingInput = page.querySelector('#ppTrackingCode');
        const trackingMessage = page.querySelector('#ppTrackingMessage');

        if (trackingForm && trackingInput) {
            trackingForm.addEventListener('submit', event => {
                event.preventDefault();

                const code = trackingInput.value.trim();

                if (trackingMessage) {
                    trackingMessage.textContent = '';
                }

                if (!code) {
                    showTrackingError('لطفاً کد رهگیری را وارد کنید.');
                    trackingInput.focus();
                    return;
                }

                if (code.length > 30) {
                    showTrackingError('کد رهگیری نباید بیشتر از ۳۰ نویسه باشد.');
                    trackingInput.focus();
                    return;
                }

                if (!/^[a-zA-Z0-9-]+$/.test(code)) {
                    showTrackingError('کد رهگیری فقط می‌تواند شامل حروف انگلیسی، اعداد و خط تیره باشد.');
                    trackingInput.focus();
                    return;
                }

                window.location.href = '/tracking?code=' + encodeURIComponent(code);
            });

            trackingInput.addEventListener('input', () => {
                if (trackingMessage) {
                    trackingMessage.textContent = '';
                }
            });
        }

        function showTrackingError(message) {
            if (!trackingMessage) return;

            trackingMessage.textContent = message;
            trackingMessage.setAttribute('role', 'alert');
        }

        // Current year
        const yearElement = page.querySelector('[data-current-year]');

        if (yearElement) {
            yearElement.textContent = new Date().getFullYear();
        }

        // Reveal elements on scroll
        const revealElements = page.querySelectorAll('.pp-reveal');

        if ('IntersectionObserver' in window) {
            const observer = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        observer.unobserve(entry.target);
                    }
                });
            }, {
                threshold: 0.12,
                rootMargin: '0px 0px -35px 0px'
            });

            revealElements.forEach(element => observer.observe(element));
        } else {
            revealElements.forEach(element => {
                element.classList.add('is-visible');
            });
        }

        // Back to top
        const backTop = page.querySelector('.pp-back-top');

        if (backTop) {
            const updateBackTop = () => {
                backTop.classList.toggle('is-visible', window.scrollY > 450);
            };

            window.addEventListener('scroll', updateBackTop, {
                passive: true
            });

            updateBackTop();

            backTop.addEventListener('click', () => {
                window.scrollTo({
                    top: 0,
                    behavior: 'smooth'
                });
            });
        }

        // FAQ: keep one answer open at a time
        const faqItems = page.querySelectorAll('.pp-faq-item');

        faqItems.forEach(item => {
            item.addEventListener('toggle', () => {
                if (!item.open) return;

                faqItems.forEach(otherItem => {
                    if (otherItem !== item) {
                        otherItem.open = false;
                    }
                });
            });
        });

        // Active navigation link
        const sections = page.querySelectorAll('main section[id]');
        const navLinks = page.querySelectorAll('.pp-nav a[href^="#"]');

        if ('IntersectionObserver' in window && sections.length && navLinks.length) {
            const sectionObserver = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;

                    navLinks.forEach(link => {
                        const isActive = link.getAttribute('href') === '#' + entry.target.id;

                        if (isActive) {
                            link.classList.add('is-active');
                        } else {
                            link.classList.remove('is-active');
                        }
                    });
                });
            }, {
                rootMargin: '-25% 0px -65% 0px'
            });

            sections.forEach(section => sectionObserver.observe(section));
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHomePage);
    } else {
        initHomePage();
    }
})();
