// Turns a slide (the same HTML as on screen) into a 1280 x 720 picture, so the report service can make a video of it.
// The slide is drawn by the browser itself (copy with all styles into an SVG image), so charts, tables and photos look exactly as presented.
const W = 1280, H = 720;
// these inherited "currentcolor" properties are reported as the parent's colour, which would paint white header text dark: left out
const SKIP = new Set(['-webkit-text-fill-color', '-webkit-text-stroke-color', 'caret-color', 'text-emphasis-color', '-webkit-tap-highlight-color']);
const inl = (el, out) => { const cs = getComputedStyle(el); let s = ''; for (let i = 0; i < cs.length; i++) if (!SKIP.has(cs[i])) s += cs[i] + ':' + cs.getPropertyValue(cs[i]) + ';'; out.setAttribute('style', s); };
async function dataUrl(src) {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL(c.width * c.height < 400000 ? 'image/png' : 'image/jpeg', 0.85);   // small pictures are logos with transparency: keep PNG
  } catch { return null; }
}
// state: 'full' (as presented) or 'base' (the comment box hidden, shown while the title is being spoken)
export async function rasterize(node, state = 'full') {
  const host = document.createElement('div'); host.className = 'pframe'; host.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;aspect-ratio:auto;overflow:hidden;background:#fff`;
  const slot = document.createElement('div'); slot.className = 'pslot'; slot.style.transform = 'none'; host.append(slot);
  const clone = node.cloneNode(true); clone.classList.remove('anim'); clone.querySelectorAll('.phide,.pin,.pdraw,.pgrow,.ppop,.prow,.pkb').forEach(e => e.classList.remove('phide', 'pin', 'pdraw', 'pgrow', 'ppop', 'prow', 'pkb'));
  slot.append(clone); document.body.append(host);
  try {
    if (state === 'base') clone.querySelectorAll('.sbox').forEach(b => { b.style.visibility = 'hidden'; });
    await Promise.all([...clone.querySelectorAll('img')].map(i => i.complete && i.naturalWidth ? 1 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 8000); })));
    for (const i of clone.querySelectorAll('img')) { const d = await dataUrl(i.currentSrc || i.src); if (d) i.src = d; else i.remove(); }
    const all = [clone, ...clone.querySelectorAll('*')]; all.forEach(e => inl(e, e));
    for (const e of all) { e.removeAttribute('class'); e.style.animation = 'none'; if (e === clone) { e.style.width = W + 'px'; e.style.height = H + 'px'; e.style.position = 'relative'; } }
    const xml = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
  } finally { host.remove(); }
}
export const blobToB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });
