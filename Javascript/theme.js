// =============================================================
// THEME & DESIGN STYLE MANAGER
// =============================================================
const THEME_STORAGE_MAIN = 'streamer_main_theme';
const THEME_STORAGE_ACCENT = 'streamer_accent_theme';
const THEME_STORAGE_STYLE = 'streamer_design_style';

const btnThemeToggle = document.getElementById('btnThemeToggle');
const themeModal = document.getElementById('themeModal');
const btnThemeClose = document.getElementById('btnThemeClose');
const btnThemeDone = document.getElementById('btnThemeDone');

function getCurrentMainTheme() {
    return document.documentElement.getAttribute('data-theme') || localStorage.getItem(THEME_STORAGE_MAIN) || 'light';
}

function getCurrentAccentTheme() {
    return document.documentElement.getAttribute('data-accent') || localStorage.getItem(THEME_STORAGE_ACCENT) || 'cyan';
}

function getCurrentDesignStyle() {
    return document.documentElement.getAttribute('data-style') || localStorage.getItem(THEME_STORAGE_STYLE) || 'expressive';
}

function setMainTheme(theme, save = true) {
    if (theme !== 'dark') theme = 'light';
    document.documentElement.setAttribute('data-theme', theme);
    if (save) {
        try { localStorage.setItem(THEME_STORAGE_MAIN, theme); } catch (e) { }
    }
    updateThemeUI();
}

function setAccentTheme(accent, save = true) {
    const validAccents = ['cyan', 'blue', 'purple', 'pink', 'amber', 'green'];
    if (!validAccents.includes(accent)) accent = 'cyan';
    document.documentElement.setAttribute('data-accent', accent);
    if (save) {
        try { localStorage.setItem(THEME_STORAGE_ACCENT, accent); } catch (e) { }
    }
    updateThemeUI();
}

function setDesignStyle(style, save = true) {
    if (style !== 'classic') style = 'expressive';
    document.documentElement.setAttribute('data-style', style);
    if (save) {
        try { localStorage.setItem(THEME_STORAGE_STYLE, style); } catch (e) { }
    }
    updateThemeUI();
    if (typeof mainWavySlider !== 'undefined' && mainWavySlider) {
        mainWavySlider.resize();
    }
}

function updateThemeUI() {
    const curMain = getCurrentMainTheme();
    const curAccent = getCurrentAccentTheme();
    const curStyle = getCurrentDesignStyle();

    document.querySelectorAll('[data-main-theme]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mainTheme === curMain);
    });

    document.querySelectorAll('[data-accent-theme]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.accentTheme === curAccent);
    });

    const cardM3 = document.getElementById('cardM3Expressive');
    const chipM3 = document.getElementById('m3CheckChip');
    const classicBtn = document.querySelector('[data-style-option="classic"]');

    if (cardM3) {
        cardM3.classList.toggle('active', curStyle === 'expressive');
    }
    if (chipM3) {
        chipM3.style.display = curStyle === 'expressive' ? 'inline-flex' : 'none';
    }
    if (classicBtn) {
        classicBtn.classList.toggle('active', curStyle === 'classic');
    }

    updateCachedThemeColors();
    if (typeof mainWavySlider !== 'undefined' && mainWavySlider) {
        mainWavySlider.wake();
    }
    if (!isPlaying) {
        renderFlatBaseline();
    }
}

function openThemeModal() {
    updateThemeUI();
    if (themeModal) {
        themeModal.style.display = 'flex';
        void themeModal.offsetHeight;
        themeModal.classList.add('show');
    }
    if (btnThemeToggle) btnThemeToggle.classList.add('active');
}

function closeThemeModal() {
    if (themeModal) {
        themeModal.classList.remove('show');
        setTimeout(() => {
            if (!themeModal.classList.contains('show')) {
                themeModal.style.display = 'none';
            }
        }, 300);
    }
    if (btnThemeToggle) btnThemeToggle.classList.remove('active');
}

function initThemeListeners() {
    if (btnThemeToggle) {
        btnThemeToggle.addEventListener('click', () => {
            if (themeModal && themeModal.classList.contains('show')) {
                closeThemeModal();
            } else {
                openThemeModal();
            }
        });
    }

    if (btnThemeClose) btnThemeClose.addEventListener('click', closeThemeModal);
    if (btnThemeDone) btnThemeDone.addEventListener('click', closeThemeModal);

    if (themeModal) {
        themeModal.addEventListener('click', (e) => {
            if (e.target === themeModal) closeThemeModal();
        });
    }

    // Design Style Option Selection (M3 Expressive Card & Classic Button)
    const cardM3 = document.getElementById('cardM3Expressive');
    if (cardM3) {
        cardM3.addEventListener('click', () => {
            setDesignStyle('expressive', true);
        });
        cardM3.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setDesignStyle('expressive', true);
            }
        });
    }

    document.querySelectorAll('[data-style-option]').forEach(btn => {
        btn.addEventListener('click', () => {
            setDesignStyle(btn.dataset.styleOption, true);
        });
    });

    document.querySelectorAll('[data-main-theme]').forEach(btn => {
        btn.addEventListener('click', () => {
            setMainTheme(btn.dataset.mainTheme, true);
        });
    });

    document.querySelectorAll('[data-accent-theme]').forEach(btn => {
        btn.addEventListener('click', () => {
            setAccentTheme(btn.dataset.accentTheme, true);
        });
    });

    window.addEventListener('storage', (e) => {
        if (e.key === THEME_STORAGE_MAIN && e.newValue) {
            setMainTheme(e.newValue, false);
        } else if (e.key === THEME_STORAGE_ACCENT && e.newValue) {
            setAccentTheme(e.newValue, false);
        } else if (e.key === THEME_STORAGE_STYLE && e.newValue) {
            setDesignStyle(e.newValue, false);
        }
    });

    updateThemeUI();
}

initThemeListeners();

