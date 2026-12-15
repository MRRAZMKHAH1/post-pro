(function () {
    "use strict";

    const themes = [
        "ocean", "violet", "emerald",
        "sunset", "crystal", "graphite"
    ];

    const styles = [
        "glass", "neon", "minimal", "depth3d"
    ];

    function readCookie(name) {
        const prefix = name + "=";

        const item = document.cookie
            .split(";")
            .map(value => value.trim())
            .find(value => value.startsWith(prefix));

        if (!item) return null;

        try {
            return decodeURIComponent(item.slice(prefix.length));
        } catch {
            return null;
        }
    }

    const root = document.documentElement;

    let theme = readCookie("postpro-theme") || "ocean";
    let style = readCookie("postpro-style") || "glass";
    let accent = readCookie("postpro-accent") || "#00d4ff";

    if (!themes.includes(theme)) theme = "ocean";
    if (!styles.includes(style)) style = "glass";

    if (!/^#[0-9a-fA-F]{6}$/.test(accent)) {
        accent = "#00d4ff";
    }

    root.dataset.postproTheme = theme;
    root.dataset.postproStyle = style;
    root.dataset.postproAccent = "custom";

    root.style.setProperty("--postpro-custom-accent", accent);
})();