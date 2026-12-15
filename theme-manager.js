(function () {
    "use strict";

    const palettes = {
        ocean: "#00d4ff",
        violet: "#ce91ff",
        emerald: "#60dba5",
        sunset: "#ffd34e",
        crystal: "#287bea",
        graphite: "#ff596c"
    };

    const allowedStyles = ["glass", "neon", "minimal", "depth3d"];

    function readCookie(name) {
        const prefix = name + "=";
        const item = document.cookie
            .split(";")
            .map(value => value.trim())
            .find(value => value.startsWith(prefix));

        return item ? decodeURIComponent(item.slice(prefix.length)) : null;
    }

    const state = {
        theme: readCookie("postpro-theme") || "ocean",
        style: readCookie("postpro-style") || "glass",
        accent: readCookie("postpro-accent") || "#00d4ff"
    };

    const preview = document.querySelector(".preview-window");
    const picker = document.getElementById("accentPicker");
    const accentCode = document.getElementById("accentCode");
    const message = document.getElementById("applyMessage");
    const applyButton = document.getElementById("applyTheme");

    if (!preview || !picker || !applyButton) {
        return;
    }

    if (!Object.prototype.hasOwnProperty.call(palettes, state.theme)) {
        state.theme = "ocean";
    }

    if (!allowedStyles.includes(state.style)) {
        state.style = "glass";
    }

    if (!/^#[0-9a-fA-F]{6}$/.test(state.accent)) {
        state.accent = palettes[state.theme];
    }

    function updatePreview() {
        preview.dataset.theme = state.theme;
        preview.dataset.style = state.style;
        preview.style.setProperty("--preview-accent", state.accent);

        picker.value = state.accent;
        accentCode.textContent = state.accent.toUpperCase();

        document.querySelectorAll("[data-theme-pick]").forEach(button => {
            const active = button.dataset.themePick === state.theme;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", String(active));
        });

        document.querySelectorAll("[data-style-pick]").forEach(button => {
            const active = button.dataset.stylePick === state.style;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", String(active));
        });
    }

    document.querySelectorAll("[data-theme-pick]").forEach(button => {
        button.addEventListener("click", () => {
            const selected = button.dataset.themePick;

            if (!Object.prototype.hasOwnProperty.call(palettes, selected)) {
                return;
            }

            state.theme = selected;
            state.accent = palettes[selected];
            updatePreview();
        });
    });

    document.querySelectorAll("[data-style-pick]").forEach(button => {
        button.addEventListener("click", () => {
            const selected = button.dataset.stylePick;

            if (!allowedStyles.includes(selected)) {
                return;
            }

            state.style = selected;
            updatePreview();
        });
    });

    picker.addEventListener("input", () => {
        state.accent = picker.value;
        updatePreview();
    });

    applyButton.addEventListener("click", async () => {
        applyButton.disabled = true;
        message.classList.remove("error");
        message.textContent = "در حال ذخیره تنظیمات قالب...";

        try {
            const response = await fetch("/themes/apply", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(state)
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "ذخیره قالب انجام نشد.");
            }

            message.textContent =
                "قالب با موفقیت ذخیره شد. تنظیمات انتخابی شما ثبت شدند.";

        } catch (error) {
            message.classList.add("error");
            message.textContent =
                error.message || "ارتباط با سرور برقرار نشد.";
        } finally {
            applyButton.disabled = false;
        }
    });

    updatePreview();
})();