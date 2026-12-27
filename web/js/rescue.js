// Safety net (plain script, loads before the app): if the sign-in page or the app has not appeared after a while, or a file failed to load,
// show a small card with "Reload" and "Reset saved copy" so nobody is left looking at a blank screen. Open /?reset=1 to reset directly.
(function () {
  function clean(then) {
    var jobs = [];
    try { if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); })); } catch (e) { }
    try { if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })); } catch (e) { }
    Promise.all(jobs).catch(function () { }).then(then, then);
  }
  function fresh() { clean(function () { location.replace(location.pathname + '?r=' + Date.now()); }); }
  if (/[?&]reset=1/.test(location.search)) { fresh(); return; }
  var shown = false;
  function visible(id) { var e = document.getElementById(id); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; }
  function panel(why) {
    if (shown) return; shown = true;
    var d = document.createElement('div'), S = function (el, css) { el.style.cssText = css; return el; };
    S(d, 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(6,60,24,.96);font-family:Calibri,Arial,sans-serif;padding:16px');
    var c = S(document.createElement('div'), 'background:#fff;color:#1b2a1f;border-radius:16px;max-width:420px;width:100%;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.35)');
    c.innerHTML = '<h2 style="margin:0 0 8px;color:#0E812E;font-size:22px">BP Master did not open properly</h2><p style="margin:0 0 16px;line-height:1.45">' + why + ' This usually clears with a fresh copy of the app. Your data is safe.</p>';
    var b1 = S(document.createElement('button'), 'width:100%;padding:12px;border:0;border-radius:10px;background:#0E812E;color:#fff;font-size:16px;font-weight:700;margin-bottom:8px;cursor:pointer'); b1.textContent = 'Reload'; b1.onclick = function () { location.reload(); };
    var b2 = S(document.createElement('button'), 'width:100%;padding:12px;border:1px solid #0E812E;border-radius:10px;background:#fff;color:#0E812E;font-size:16px;font-weight:700;cursor:pointer'); b2.textContent = 'Reset saved copy and reload'; b2.onclick = fresh;
    c.appendChild(b1); c.appendChild(b2); d.appendChild(c); document.body.appendChild(d);
  }
  var failed = false;
  addEventListener('error', function (e) { var t = e.target; if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK')) { failed = true; setTimeout(function () { if (!visible('login') && !visible('app')) panel('A page file could not be loaded.'); }, 2500); } }, true);
  addEventListener('unhandledrejection', function (e) { var m = String(e.reason && e.reason.message || e.reason || ''); if (/module|import|Failed to fetch dynamically/i.test(m)) failed = true; });
  setTimeout(function () { if (!visible('login') && !visible('app')) panel(failed ? 'A page file could not be loaded.' : 'The sign-in page is taking too long to appear.'); }, 12000);
})();
