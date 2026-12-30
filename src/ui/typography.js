/* Capitalisation: headings, labels, buttons and names get Title Case (important words capitalised, small words like "of", "the", "and" left
 * lower case). Everything else (descriptions, messages, quotes, notes) keeps the sentence case it was written in.
 * The rule is applied by one observer over the whole page, so text set at any time ends up the same way. Works in the app and the widget.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { const T = factory(); root.SageTypography = T; if (root.document) T.install(root.document); }
})(typeof self !== 'undefined' ? self : this, function () {
  const MINOR = new Set(['a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet', 'of', 'in', 'on', 'at', 'to', 'by', 'as', 'with', 'from', 'into', 'per', 'vs', 'via']);
  const MAX_WORDS = 8;                                  // longer than this is a sentence or a note, not a heading

  /** True for text that reads as a sentence: it ends like one, or has several. */
  const isSentence = s => /[.!?…]["')\]]?\s*$/.test(s.trim()) && !/(^|\s)[A-Za-z]\.$/.test(s.trim()) && !/\b(etc|vs|e\.g|i\.e|S\.A\.G\.E)\.$/i.test(s.trim()) || /[.!?]\s+[A-Za-z]/.test(s.trim());

  /** Words that must be left exactly as written: acronyms, mixed case (iPhone), numbers, times, ratios, S.A.G.E. and friends. */
  const keep = w => /[A-Z].*[A-Z]/.test(w) || /[a-z][A-Z]/.test(w) || /^\d/.test(w) || /\d/.test(w) || /[A-Za-z]\.[A-Za-z]/.test(w) || /^[^A-Za-z]*$/.test(w);

  function capWord(w, forceCap) {
    const m = w.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/); if (!m || !m[2]) return w;
    const core = m[2]; if (keep(core)) return w;
    const parts = core.split('-');                       // hyphenated words: every part gets the rule
    const done = parts.map((p, i) => {
      if (!p) return p;
      const lower = p.toLowerCase();
      if (!(forceCap && i === 0) && i === 0 && parts.length === 1 && MINOR.has(lower)) return p.toLowerCase();
      return p.charAt(0).toUpperCase() + p.slice(1);
    });
    return m[1] + done.join('-') + m[3];
  }

  function titleCase(s) {
    if (typeof s !== 'string' || !/[A-Za-z]/.test(s)) return s;
    const trimmed = s.trim(); if (!trimmed) return s;
    const words = trimmed.split(/\s+/); if (words.length > MAX_WORDS || isSentence(trimmed)) return s;
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
    const parts = trimmed.split(/(\s+)/); let wi = 0; const real = parts.filter((_, i) => i % 2 === 0).length;
    const out = parts.map((p, i) => {
      if (i % 2 === 1) return p;                          // whitespace
      const idx = wi++; const prev = idx > 0 ? parts[(idx - 1) * 2] : '';
      const force = idx === 0 || idx === real - 1 || /[:—·|]$/.test(prev) || prev === '-' || prev === '–';
      if (force) return capWord(p, true);
      return capWord(p, false);
    });
    return lead + out.join('') + tail;
  }

  /* what counts as a heading, label, button or name */
  const SEL = [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'summary', 'legend', 'label', 'th', 'button', 'b', 'strong',
    '.navgroup', '.wlabel', '.kick', '.utitle', '.ttl', '.sec', '.pill', '.chip', '.rar', '.tier', '.lab', '.t', '#now', '#lab',
    '.kv > span:first-child', '.what > b', '.tab', '.seg > *'
  ].join(',');
  const SKIP = 'textarea,input,select,option,code,pre,[data-raw],.linkified,.mute,.sm,q,svg,script,style';

  function fix(el) {
    if (el.closest && el.closest(SKIP)) return;
    for (const n of el.childNodes) if (n.nodeType === 3) { const v = n.data, out = titleCase(v); if (out !== v) n.data = out; }
  }
  function scan(rootEl) {
    if (!rootEl || rootEl.nodeType !== 1) return;
    if (rootEl.matches(SEL)) fix(rootEl);
    for (const el of rootEl.querySelectorAll(SEL)) fix(el);
  }
  function install(doc) {
    const go = () => {
      scan(doc.documentElement);
      new MutationObserver(muts => {
        for (const m of muts) {
          if (m.type === 'characterData') { const p = m.target.parentElement; if (p && p.matches(SEL)) fix(p); }
          else for (const n of m.addedNodes) { if (n.nodeType === 1) scan(n); else if (n.nodeType === 3 && n.parentElement && n.parentElement.matches(SEL)) fix(n.parentElement); }
        }
      }).observe(doc.documentElement, { subtree: true, childList: true, characterData: true });
    };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go); else go();
  }

  return { titleCase, isSentence, install, SEL };
});
