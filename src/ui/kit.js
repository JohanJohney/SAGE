/* Shared UI helpers for the screens. */
(function () {
  const { h, btn } = SageUI;
  /** A modal dialog. Returns { close, body }. Escape and the backdrop close it; focus is trapped inside while it is open. */
  SageUI.modal = function (title, build, { wide = false } = {}) {
    const prev = document.activeElement;
    const body = h('div', { class: 'stack' });
    const card = h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: wide ? 'width:min(760px,100%)' : '' }, h('div', { class: 'chead' }, h('h2', null, title), btn('✕', () => close(), 'icobtn plain', { 'aria-label': 'Close' })), body);
    const wrap = h('div', { class: 'modal' }, card);
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return; const f = [...card.querySelectorAll('button,input,select,textarea,a[href]')].filter(x => !x.disabled && x.offsetParent !== null); if (!f.length) return;
      const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    function close() { document.removeEventListener('keydown', onKey, true); wrap.remove(); if (prev && prev.focus) try { prev.focus(); } catch (e) {} }
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    document.addEventListener('keydown', onKey, true); document.body.append(wrap);
    build(body, close); const first = card.querySelector('input,select,textarea,button:not(.icobtn)'); if (first) first.focus();
    return { close, body };
  };
  /** Yes/No style confirmation. options: [{label, value, cls}] resolves with the value, or null when cancelled. */
  SageUI.confirm = (title, message, options) => new Promise(res => {
    SageUI.modal(title, (body, close) => {
      body.append(h('p', null, message), h('div', { class: 'row wrap', style: 'justify-content:flex-end' }, btn('Cancel', () => { close(); res(null); }), ...(options || [{ label: 'OK', value: true, cls: 'go' }]).map(o => btn(o.label, () => { close(); res(o.value); }, o.cls || ''))));
    });
  });
  SageUI.fmtMin = m => { m = Math.round(m || 0); const hh = Math.floor(m / 60), mm = m % 60; return hh ? (mm ? `${hh} h ${mm} min` : `${hh} h`) : `${mm} min`; };
  SageUI.field = (label, el) => h('div', { class: 'field' }, h('label', null, label), el);
  SageUI.seg = (items, current, onPick) => h('div', { class: 'seg', role: 'group' }, ...items.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(v === current), onclick: () => onPick(v) }, l)));
  SageUI.tip = (() => { let t; return { show(html, x, y) { if (!t) { t = h('div', { class: 'tip' }); document.body.append(t); } t.replaceChildren(...[].concat(html)); t.hidden = false; const w = t.offsetWidth; t.style.left = Math.min(innerWidth - w - 10, x + 14) + 'px'; t.style.top = Math.max(8, y - 12 - t.offsetHeight) + 'px'; }, hide() { if (t) t.hidden = true; } }; })();
})();
