// Elastic glass side bar: gliding active pill, dock-style icon magnification when the bar is narrow, floating tooltips, click ripple.
const nav = document.getElementById('nav'), app = document.getElementById('app');
if (nav && app) {
  const tip = document.createElement('div'); tip.id = 'dtip'; document.body.append(tip);
  let pill = null;
  const place = () => {
    if (!pill || !pill.isConnected) { pill = nav.querySelector('.navpill') || nav.insertBefore(Object.assign(document.createElement('div'), { className: 'navpill' }), nav.firstChild); }
    const b = nav.querySelector('button[aria-current=page]');
    if (!b) return void pill.classList.remove('on');
    pill.style.top = b.offsetTop + 'px'; pill.style.height = b.offsetHeight + 'px'; pill.classList.add('on');
  };
  const prep = () => {
    for (const b of nav.querySelectorAll('button')) {
      if (b.dataset.dk) continue; b.dataset.dk = '1';
      const t = b.getAttribute('title') || b.textContent.trim(); b.setAttribute('aria-label', t); b.removeAttribute('title'); b._tip = t;
      b.addEventListener('pointerenter', () => { if (!app.classList.contains('collapsed') || innerWidth <= 900) return; const r = b.getBoundingClientRect(); tip.textContent = b._tip; tip.style.left = (r.right + 12) + 'px'; tip.style.top = (r.top + r.height / 2 - 16) + 'px'; tip.classList.add('on'); });
      b.addEventListener('pointerleave', () => tip.classList.remove('on'));
      b.addEventListener('pointerdown', e => { const s = document.createElement('span'); s.className = 'nrip'; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; document.body.append(s); setTimeout(() => s.remove(), 650); });
    }
    place();
  };
  new MutationObserver(() => { prep(); }).observe(nav, { childList: true });
  new MutationObserver(place).observe(nav, { attributes: true, subtree: true, attributeFilter: ['aria-current'] });
  new ResizeObserver(place).observe(nav);
  // dock magnification: icons near the pointer grow, like the macOS dock (only while the bar is narrow)
  nav.addEventListener('pointermove', e => {
    if (!app.classList.contains('collapsed') || innerWidth <= 900) return; nav.classList.add('dockhov');
    for (const b of nav.querySelectorAll('button')) { const r = b.getBoundingClientRect(), d = (e.clientY - (r.top + r.height / 2)) / 46; b.style.setProperty('--s', (1 + 0.5 * Math.exp(-d * d)).toFixed(3)); }
  });
  nav.addEventListener('pointerleave', () => { nav.classList.remove('dockhov'); for (const b of nav.querySelectorAll('button')) b.style.removeProperty('--s'); });
  app.addEventListener('transitionend', e => { if (e.target.id === 'side') place(); });
  prep();
}
