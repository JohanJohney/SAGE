/* Appearance: theme, glass, text size, accessibility. Loaded in <head> so the right look is applied before the first paint.
 * The saved choice lives in the planner (settings.appearance); a copy is kept in localStorage['sage-appearance'] purely so this
 * script can apply it instantly on the next launch (and so the floating widget, a separate window, can follow it live).
 * Text is never made transparent: only the glass behind it changes.
 */
(function (root) {
  const KEY = 'sage-appearance';
  const SHADOW = { off: 0, low: 0.28, medium: 0.5, high: 0.75 };
  const PRESETS = {
    'Crystal Clear': { glassOpacity: 18, blur: 8, border: 60, shadow: 'low' },
    'Frosted Glass': { glassOpacity: 38, blur: 32, border: 45, shadow: 'medium' },
    'Balanced': { glassOpacity: 52, blur: 26, border: 35, shadow: 'medium' },
    'High Contrast': { glassOpacity: 88, blur: 14, border: 75, shadow: 'high' },
    'Solid': { glassOpacity: 100, blur: 0, border: 30, shadow: 'medium' },
  };
  const DEFAULTS = Object.assign({ theme: 'dark', preset: 'Balanced', brightness: 100, widgetOpacity: 92, textScale: 1, reduceMotion: false, noConfetti: false, highContrast: false, noSound: false, largeControls: false }, PRESETS.Balanced);
  const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };

  function normalize(p) {
    p = Object.assign({}, DEFAULTS, p || {});
    p.glassOpacity = clamp(p.glassOpacity, 10, 100, 52); p.blur = clamp(p.blur, 0, 40, 26); p.border = clamp(p.border, 0, 100, 35);
    p.brightness = clamp(p.brightness, 50, 120, 100); p.widgetOpacity = clamp(p.widgetOpacity, 30, 100, 92); p.textScale = clamp(p.textScale, 0.9, 1.5, 1);
    if (!(p.shadow in SHADOW)) p.shadow = 'medium'; if (!['dark', 'light', 'system'].includes(p.theme)) p.theme = 'dark';
    for (const k of ['reduceMotion', 'noConfetti', 'highContrast', 'noSound', 'largeControls']) p[k] = !!p[k];
    return p;
  }
  const effectiveTheme = p => (p.theme === 'system' ? (root.matchMedia && root.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : p.theme);

  function apply(raw) {
    const p = normalize(raw); const el = document.documentElement; const st = el.style;
    el.dataset.theme = effectiveTheme(p);
    st.setProperty('--glass-a', (p.glassOpacity / 100).toFixed(2));
    st.setProperty('--blur', p.blur + 'px');
    st.setProperty('--border-a', ((p.border / 100) * 0.5).toFixed(3));
    st.setProperty('--shadow-a', SHADOW[p.shadow]);
    st.setProperty('--bright', (p.brightness / 100).toFixed(2));
    el.dataset.contrast = p.highContrast ? 'high' : '';
    const osReduce = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    el.dataset.reduceMotion = p.reduceMotion || osReduce ? 'on' : 'off';
    el.dataset.largeControls = p.largeControls ? 'on' : 'off';
    el.dataset.noConfetti = p.noConfetti ? 'on' : 'off'; el.dataset.noSound = p.noSound ? 'on' : 'off';
    try { if (root.sageHost && root.sageHost.window && root.sageHost.window.setZoom) root.sageHost.window.setZoom(p.textScale); } catch (e) {}
    current = p; return p;
  }
  let current = null;
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }
  /** Apply + remember. Returns the normalised settings that were applied. */
  function set(p) { const n = apply(p); save(n); return n; }

  apply(load());
  if (root.matchMedia) {
    const mq = root.matchMedia('(prefers-color-scheme: light)'); const again = () => { if (current && current.theme === 'system') apply(current); };
    if (mq.addEventListener) mq.addEventListener('change', again);
  }
  root.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { apply(JSON.parse(e.newValue)); } catch (err) {} } });   // the widget follows the main window live
  root.SageAppearance = { PRESETS, DEFAULTS, normalize, apply, set, load, current: () => current, effectiveTheme };
})(window);
