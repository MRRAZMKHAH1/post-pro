
document.addEventListener("DOMContentLoaded", () => {

    function showPostMessage(message) {
        let toast = document.querySelector(".post-toast");
        if (!toast) {
            toast = document.createElement("div");
            toast.className = "post-toast";
            toast.setAttribute("role", "status");
            Object.assign(toast.style, {
                position: "fixed", bottom: "20px", right: "20px",
                maxWidth: "min(90vw, 420px)", padding: "13px 18px",
                background: "#06366d", color: "#fff", borderRadius: "12px",
                boxShadow: "0 10px 30px #0004", zIndex: "10000",
                fontFamily: "Vazirmatn, Tahoma, sans-serif",
                opacity: "0", transition: "opacity .25s ease"
            });
            document.body.appendChild(toast);
        }
        toast.textContent = String(message);
        toast.style.opacity = "1";
        clearTimeout(showPostMessage.timer);
        showPostMessage.timer = setTimeout(() => { toast.style.opacity = "0"; }, 2800);
    }

        // برآورد نمایشی هزینه؛ برای تعرفه واقعی باید به API یا بک‌اند متصل شود.
        const calculator = document.getElementById("priceCalculator");
        const result = document.getElementById("priceResult");

        if (calculator && result) {
            calculator.addEventListener("submit", (event) => {
                event.preventDefault();
                const weight = Number(document.getElementById("parcelWeight").value);
                const type = document.getElementById("parcelType").value;

                if (!Number.isFinite(weight) || weight <= 0 || weight > 30) {
                    result.textContent = "لطفاً وزن معتبری بین ۰٫۱ تا ۳۰ کیلوگرم وارد کنید.";
                    return;
                }

                const base = 45000;
                const extraWeight = Math.max(0, Math.ceil(weight - 1)) * 12000;
                const multiplier = type === "express" ? 1.7 : type === "insured" ? 1.35 : 1;
                const estimate = Math.round((base + extraWeight) * multiplier);
                result.textContent = "برآورد نمونه: " + estimate.toLocaleString("fa-IR") +
                    " تومان — مبلغ نهایی به مقصد، ابعاد و تعرفه واقعی وابسته است.";
            });
        }

        // نمایش تدریجی کارت‌ها هنگام اسکرول
        const revealItems = document.querySelectorAll(
            ".tool-card, .service-showcase, .info-strip-item, .why-card, .process-card, .feature-card"
        );

        revealItems.forEach(item => item.classList.add("reveal"));

        if ("IntersectionObserver" in window) {
            const observer = new IntersectionObserver((entries, obs) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add("is-visible");
                        obs.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.12 });

            revealItems.forEach(item => observer.observe(item));
        } else {
            revealItems.forEach(item => item.classList.add("is-visible"));
        }

        // دکمه بازگشت به بالای صفحه
        const topButton = document.createElement("button");
        topButton.className = "back-to-top";
        topButton.type = "button";
        topButton.setAttribute("aria-label", "بازگشت به بالای صفحه");
        topButton.textContent = "↑";
        document.body.appendChild(topButton);

        window.addEventListener("scroll", () => {
            topButton.classList.toggle("visible", window.scrollY > 500);
        }, { passive: true });

        topButton.addEventListener("click", () => {
            window.scrollTo({ top: 0, behavior: "smooth" });
        });
    });

    // FAQ آکاردئونی: باز و بسته شدن پرسش‌ها با صفحه‌کلید و ماوس
    document.querySelectorAll(".faq-question").forEach((button) => {
        button.addEventListener("click", () => {
            const answer = button.nextElementSibling;
            const isOpen = button.getAttribute("aria-expanded") === "true";
            button.setAttribute("aria-expanded", String(!isOpen));
            if (answer) answer.hidden = isOpen;
        });
    });

    // افکت شیب سه‌بعدی با حرکت نشانگر؛ روی موبایل غیرفعال است.
    const tiltCards = document.querySelectorAll(
        ".feature-card, .tool-card, .why-card, .process-card"
    );
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (canHover && !reduceMotion) {
        tiltCards.forEach((card) => {
            card.addEventListener("pointermove", (event) => {
                const rect = card.getBoundingClientRect();
                const x = (event.clientX - rect.left) / rect.width;
                const y = (event.clientY - rect.top) / rect.height;
                const rotateY = (x - 0.5) * 8;
                const rotateX = (0.5 - y) * 8;
                card.style.transform =
                    `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-7px)`;
            });
            card.addEventListener("pointerleave", () => {
                card.style.transform = "";
            });
        });
    }

    // شمارنده‌های آماری هنگام ورود به صفحه؛ ارقام صرفاً نمایشی باقی می‌مانند.
    const statNumbers = document.querySelectorAll(".stat-number");
    if ("IntersectionObserver" in window && !reduceMotion) {
        const numberObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const el = entry.target;
                if (el.dataset.counted === "true") {
                    observer.unobserve(el);
                    return;
                }
                el.dataset.counted = "true";
                const raw = el.textContent.trim();
                const match = raw.match(/[0-9۰-۹][0-9۰-۹.,]*/);
                if (match) {
                    const toEnglish = (value) => value.replace(/[۰-۹]/g, d =>
                        String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))
                    );
                    const numeric = Number(toEnglish(match[0]).replace(/,/g, ""));
                    if (Number.isFinite(numeric) && numeric > 0 && numeric < 10000000) {
                        const prefix = raw.slice(0, match.index);
                        const suffix = raw.slice(match.index + match[0].length);
                        const start = performance.now();
                        const duration = 1100;
                        const tick = (now) => {
                            const progress = Math.min((now - start) / duration, 1);
                            const eased = 1 - Math.pow(1 - progress, 3);
                            const value = Math.round(numeric * eased);
                            el.textContent = prefix + value.toLocaleString("fa-IR") + suffix;
                            if (progress < 1) requestAnimationFrame(tick);
                        };
                        requestAnimationFrame(tick);
                    }
                }
                observer.unobserve(el);
            });
        }, { threshold: 0.65 });
        statNumbers.forEach(el => numberObserver.observe(el));
    }


    /* =====================================
       QUICK ACCESS DOCK - FIXED CONTROLLER
    ===================================== */
    const quickDock = document.getElementById("quickAccessDock");
    const dockToggle = document.getElementById("dockToggle");

    if (quickDock && dockToggle) {
        const storageKey = "postProDock";
        let savedState = null;

        try {
            savedState = window.localStorage.getItem(storageKey);
        } catch (error) {
            // در حالت مرور خصوصی یا محدودیت ذخیره‌سازی، منو همچنان کار می‌کند.
        }

        if (savedState === "collapsed") {
            quickDock.classList.add("is-collapsed");
        }

        const syncDockState = () => {
            const collapsed = quickDock.classList.contains("is-collapsed");
            dockToggle.textContent = collapsed ? "›" : "‹";
            dockToggle.setAttribute("aria-expanded", String(!collapsed));
            dockToggle.setAttribute("aria-label",
                collapsed ? "نمایش مرکز دسترسی" : "مخفی کردن مرکز دسترسی");
            dockToggle.title = collapsed ? "نمایش مرکز دسترسی" : "مخفی کردن مرکز دسترسی";
        };

        dockToggle.addEventListener("click", () => {
            const collapsed = quickDock.classList.toggle("is-collapsed");
            try {
                window.localStorage.setItem(storageKey, collapsed ? "collapsed" : "expanded");
            } catch (error) {}
            syncDockState();
        });

        const dockLinks = [...quickDock.querySelectorAll(".dock-menu-item")];
        dockLinks.forEach(link => {
            link.addEventListener("click", () => {
                dockLinks.forEach(item => {
                    item.classList.remove("dock-current");
                    item.removeAttribute("aria-current");
                });
                link.classList.add("dock-current");
                link.setAttribute("aria-current", "location");
                link.classList.add("dock-pressed");
                window.setTimeout(() => link.classList.remove("dock-pressed"), 380);
            });
        });

        const dockScrollArea = quickDock.querySelector(".dock-scroll-area");
        if (dockScrollArea) {
            // Keep wheel/trackpad scrolling inside the menu instead of moving the page.
            dockScrollArea.addEventListener("wheel", () => {}, { passive: true });
        }

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && !quickDock.classList.contains("is-collapsed")) {
                quickDock.classList.add("is-collapsed");
                try { window.localStorage.setItem(storageKey, "collapsed"); } catch (error) {}
                syncDockState();
                dockToggle.focus();
            }
        });

        quickDock.querySelectorAll("a").forEach(link => {
            link.addEventListener("click", () => {
                if (window.matchMedia("(max-width: 700px)").matches) {
                    quickDock.classList.add("is-collapsed");
                    try { window.localStorage.setItem(storageKey, "collapsed"); } catch (error) {}
                    syncDockState();
                }
            });
        });

        syncDockState();
    }

    /* منوی موبایل، بدون افزودن دکمه تکراری */
    const navbar = document.querySelector(".navbar");
    const navLinks = navbar ? navbar.querySelector(".nav-links") : null;
    if (navbar && navLinks) {
        let menuButton = navbar.querySelector(".mobile-menu-btn");
        if (!menuButton) {
            menuButton = document.createElement("button");
            menuButton.className = "mobile-menu-btn";
            menuButton.type = "button";
            menuButton.textContent = "☰ منو";
            menuButton.setAttribute("aria-expanded", "false");
            menuButton.setAttribute("aria-label", "باز کردن منوی اصلی");
            navbar.appendChild(menuButton);
        }
        menuButton.addEventListener("click", () => {
            const opened = navLinks.classList.toggle("mobile-open");
            menuButton.textContent = opened ? "✕ بستن منو" : "☰ منو";
            menuButton.setAttribute("aria-expanded", String(opened));
        });
        navLinks.querySelectorAll("a").forEach(link => {
            link.addEventListener("click", () => {
                navLinks.classList.remove("mobile-open");
                menuButton.textContent = "☰ منو";
                menuButton.setAttribute("aria-expanded", "false");
            });
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                navLinks.classList.remove("mobile-open");
                menuButton.textContent = "☰ منو";
                menuButton.setAttribute("aria-expanded", "false");
            }
        });
    }
    /* ===== POST PRO: scroll progress, header state and reveal ===== */
    const progressBar = document.getElementById("pageProgressBar");
    const header = document.querySelector(".navbar");
    let scrollTicking = false;
    const updatePageEffects = () => {
        const doc = document.documentElement;
        const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
        const progress = Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100));
        if (progressBar) progressBar.style.width = progress + "%";
        if (header) header.classList.toggle("is-scrolled", window.scrollY > 24);
        scrollTicking = false;
    };
    window.addEventListener("scroll", () => {
        if (!scrollTicking) {
            window.requestAnimationFrame(updatePageEffects);
            scrollTicking = true;
        }
    }, { passive: true });
    window.addEventListener("resize", updatePageEffects, { passive: true });
    updatePageEffects();

    const revealTargets = document.querySelectorAll(
        ".section-title, .quick-track, .stats-bar, .feature-card, .tool-card, .service-showcase, .info-strip-item, .final-cta, .control-center-section"
    );
    if ("IntersectionObserver" in window) {
        const revealObserver = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("reveal-on-scroll", "is-visible");
                    revealObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
        revealTargets.forEach(el => revealObserver.observe(el));
    }

    /* POST PRO ELITE — interactive parcel scene */
    const logisticsStage = document.querySelector(".hero-logistics-stage");
    if (logisticsStage && window.matchMedia("(pointer:fine)").matches &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        logisticsStage.addEventListener("pointermove", event => {
            const rect = logisticsStage.getBoundingClientRect();
            const x = (event.clientX - rect.left) / rect.width - .5;
            const y = (event.clientY - rect.top) / rect.height - .5;
            const parcel = logisticsStage.querySelector(".parcel-main");
            if (parcel) parcel.style.setProperty("--pointer-depth", `${x * 5}deg`);
            logisticsStage.style.setProperty("--scene-x", `${x * 9}px`);
            logisticsStage.style.setProperty("--scene-y", `${y * 7}px`);
        });
        logisticsStage.addEventListener("pointerleave", () => {
            logisticsStage.style.setProperty("--scene-x", "0px");
            logisticsStage.style.setProperty("--scene-y", "0px");
        });
    }

    /* Earth / globe / WebGL engine removed completely. */

/* ===== POST PRO DASHBOARD PRO INTERACTIONS ===== */
(() => {
    const panel = document.querySelector(".dashboard-pro-shell");
    if (!panel) return;

    const clock = panel.querySelector("[data-live-clock]");
    const date = panel.querySelector("[data-live-date]");
    const refresh = panel.querySelector("[data-dashboard-refresh]");
    const scrollViewport = panel.querySelector(".dashboard-scroll-viewport");
    const scrollProgress = panel.querySelector(".dashboard-scroll-progress span");
    if (scrollViewport && scrollProgress) {
        const updateScrollProgress = () => {
            const maxScroll = scrollViewport.scrollHeight - scrollViewport.clientHeight;
            const ratio = maxScroll > 0 ? scrollViewport.scrollTop / maxScroll : 0;
            scrollProgress.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
        };
        scrollViewport.addEventListener("scroll", updateScrollProgress, {passive:true});
        window.addEventListener("resize", updateScrollProgress, {passive:true});
        updateScrollProgress();
    }
    const faDigits = value => String(value).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

    const updateClock = () => {
        const now = new Date();
        if (clock) clock.textContent = faDigits(now.toLocaleTimeString("fa-IR", {hour12:false}));
        if (date) date.textContent = now.toLocaleDateString("fa-IR", {weekday:"long", year:"numeric", month:"long", day:"numeric"});
    };
    updateClock();
    window.setInterval(updateClock, 1000);

    if (refresh) {
        refresh.addEventListener("click", () => {
            refresh.classList.add("is-refreshing");
            panel.classList.remove("dashboard-refreshing");
            void panel.offsetWidth;
            panel.classList.add("dashboard-refreshing");
            updateClock();
            panel.querySelectorAll(".metric-pro").forEach((card, index) => {
                card.animate(
                    [{transform:"translateY(0) scale(1)"},{transform:"translateY(-7px) scale(1.02)"},{transform:"translateY(0) scale(1)"}],
                    {duration:520, delay:index*70, easing:"ease-out"}
                );
            });
            window.setTimeout(() => refresh.classList.remove("is-refreshing"), 650);
        });
    }

    // پنل اصلی داشبورد عمداً ثابت می‌ماند تا با حرکت موس یا اسکرول از مرکز خارج نشود.
    // افکت‌های سه‌بعدی فقط روی کارت‌های داخلی اعمال می‌شوند و چیدمان اصلی را جابه‌جا نمی‌کنند.
    panel.style.transform = "none";
    panel.addEventListener("pointerleave", () => {
        panel.style.transform = "none";
    });

    // نمایش ورود کارت‌ها هنگام رسیدن داشبورد به محدوده دید.
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("dashboard-in-view");
                    observer.unobserve(entry.target);
                }
            });
        }, {threshold:.12});
        panel.querySelectorAll(".metric-pro,.dashboard-widget").forEach(item => observer.observe(item));
    }
})();


/* POST PRO GLOBAL NETWORK — independent branch beacon timing */
document.addEventListener("DOMContentLoaded", () => {
  const beacons = document.querySelectorAll(".branch-beacon");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!beacons.length || reduced) return;
  beacons.forEach((beacon, index) => {
    const duration = 2.2 + ((index * 7) % 9) * 0.19;
    beacon.style.animationDuration = duration.toFixed(2) + "s";
    beacon.style.setProperty("--delay", (index * 0.37 % 2.9).toFixed(2) + "s");
  });
});
