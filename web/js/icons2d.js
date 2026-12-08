// Simple flat (2D) line icons for the buttons, in-page tabs and section titles inside every page. They are added automatically from the wording,
// so new buttons get one too. Nothing is added to buttons that already have an icon, to icon-only buttons or to the left menu (which has its own).
const P = {
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.500 4.500L20 16M20 20v-4h-4"/>',
  sync: '<path d="M4 12a8 8 0 0 1 13.500-5.800M20 4v4h-4M20 12a8 8 0 0 1-13.500 5.800M4 20v-4h4"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  save: '<path d="M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  login: '<path d="M15 4h4v16h-4M8 8l-4 4 4 4M4 12h11"/>',
  spark: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18 16l.8 2.200L21 19l-2.200.8L18 22l-.8-2.200L15 19l2.200-.8z"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  copy: '<path d="M9 9h11v11H9zM5 15V4h11"/>',
  print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  table: '<path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v5h5M12 8v4l3 2"/>',
  chart: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  file: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-6 8-6s8 2 8 6"/>',
  image: '<path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h.01"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.500 16.500a5 5 0 0 1 7 0M12 20h.01"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  back: '<path d="M10 6l-6 6 6 6M4 12h16"/>',
  share: '<circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="M8.300 11l7.400-4M8.300 13l7.400 4"/>',
  db: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
// first match wins; order matters
const RULES = [
  [/sign out|log ?out/, 'logout'], [/sign in|log ?in/, 'login'], [/check again|refresh|reload|retry|try again/, 'refresh'], [/sync/, 'sync'],
  [/clean and|categori[sz]e|auto-?fill|tidy/, 'spark'], [/prepare import|^check \d|validate|verify|accept|tick all|confirm/, 'check'], [/load .*file|import|upload|choose|browse|^drop/, 'upload'],
  [/export|download|\bpng\b|\bpdf\b|pptx|powerpoint|excel/, 'download'], [/delete|remove|discard|clear/, 'trash'], [/skip|cancel|close|dismiss|untick/, 'x'],
  [/save|apply|publish|submit|store/, 'save'], [/update now|update the app|app update|^update/, 'refresh'], [/\badd\b|\bnew\b|\bcreate\b|^\+/, 'plus'], [/edit|rename|correct/, 'pencil'],
  [/generate|build|run |start|calculate|analy[sz]e/, 'play'], [/copy/, 'copy'], [/print/, 'print'], [/share|send/, 'share'], [/search|find|filter/, 'search'],
  [/photo|image|picture|evidence/, 'image'], [/records|history|batches|log\b/, 'history'], [/\bform\b|entry|enter/, 'pencil'], [/report|slide|deck/, 'file'], [/statistic|analysis|hypothesis/, 'chart'],
  [/forecast|trend|chance/, 'trend'], [/setting|preference|theme/, 'gear'], [/\busers?\b|team|account|profile/, 'user'], [/connection|network|online/, 'wifi'], [/whatsapp|chat|message/, 'chat'],
  [/database|supabase/, 'db'], [/back|previous/, 'back'], [/open|view|show|details|preview/, 'eye'], [/folder|directory|onedrive|sharepoint/, 'folder'],
];
const pick = (t, max = 60) => { const s = t.trim().toLowerCase(); if (!s || s.length > max) return null; for (const [re, n] of RULES) if (re.test(s)) return n; return null; };
const mk = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic2'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.innerHTML = P[n]; return s; };
function decorate(root) {
  if (!root.querySelectorAll) return;
  const els = root.matches?.('button,h2,h3,summary,.tabs *') ? [root, ...root.querySelectorAll('button,h2,h3,summary')] : root.querySelectorAll('button,h2,h3,summary');
  for (const el of els) {
    if (el.dataset.ic || el.closest('nav,.chart-dl,.legend') || el.querySelector(':scope > svg:not(.ic2)') || el.matches('.net-chip,.mini,[role=switch]')) continue;
    if (el.closest('.modlist') && !/^\s*⬆/.test(el.textContent)) continue;   // the list of forms keeps plain names
    const txt = el.textContent || ''; if (!txt.trim() || el.querySelector('svg')) continue;
    el.dataset.ic = '1';
    const isBtn = el.tagName === 'BUTTON' || el.tagName === 'SUMMARY';
    const n = pick(txt.replace(/[✓✗↻⬆⬇▶▸▾•·]+/g, ' '), isBtn ? 34 : 60); if (!n) continue;
    const tn = el.firstChild?.nodeType === 3 ? el.firstChild : el.firstElementChild?.firstChild?.nodeType === 3 ? el.firstElementChild.firstChild : null;   // drop a typed arrow glyph: the icon replaces it
    if (tn) tn.nodeValue = tn.nodeValue.replace(/^\s*[↻⬆⬇▶✓]+\s*/, '');
    el.insertBefore(mk(n), el.firstChild);
  }
}
let t = 0; const q = new Set();
const SKIP = /^(svg|path|tr|td|th|tbody|thead|option|canvas|circle|line|polyline|rect|text|g|span)$/i;   // table rows/cells and chart parts never hold titled buttons of their own
export function initIcons2d() {
  decorate(document.body);
  new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType === 1) { if (!SKIP.test(n.tagName) || n.matches?.('button,summary')) q.add(n); }
      else if (n.nodeType === 3 && n.parentElement && /^(button|h2|h3|summary)$/i.test(n.parentElement.tagName) && !n.parentElement.querySelector(':scope > .ic2')) q.add(n.parentElement);
    }
    if (t || !q.size) return;
    t = setTimeout(() => {   // one pass per burst; nodes inside another queued node are covered by it
      t = 0; const roots = [...q]; q.clear();
      for (const n of roots) { if (!n.isConnected) continue; if (n.parentElement && /^(button|h2|h3|summary)$/i.test(n.tagName)) delete n.dataset.ic; decorate(n); }
    }, 60);
  }).observe(document.body, { childList: true, subtree: true });
}
