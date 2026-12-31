import { setPonds } from './engine.js?v=202612311236';
import { h, $, clear, toast, loader } from './util.js?v=202612311236';
import { db, isDemo } from './db.js?v=202612311236';
import { S, currentWeek, setWeek } from './state.js?v=202612311236';
import { weeksAvailable } from './analytics.js?v=202612311236';
import { ensure, cacheClear } from './state.js?v=202612311236';
import { initIcons2d } from './icons2d.js?v=202612311236';
import { startLive } from './realtime.js?v=202612311236';
import { initNetStatus } from './netstatus.js?v=202612311236';
import { initInstall } from './install.js?v=202612311236';
import './intro.js?v=202612311236';
import './craft.js?v=202612311236';
import './dock.js?v=202612311236';
import './fx.js?v=202612311236';

const CFG = window.BPM_CONFIG || {};
const ICON = {
  dash: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  entry: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  rep: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>',
  video: '<path d="M3 5h13v14H3zM16 10l5-3v10l-5-3z"/>',
  pres: '<path d="M3 4h18v12H3zM12 16v4M8 21h8M10 8l5 2-5 2z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  upd: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/>',
  col: '<path d="M15 6l-6 6 6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};
const svg = p => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.innerHTML = p; return s; };

// Menu icons: small two-tone "3D" glyphs (gradient fill, lit top edge, darker side, soft shadow from CSS). Each shape says what the tab does.
const G = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const HI = 'fill="#fff" opacity=".32"', SIDE = 'fill="#000" opacity=".2"';
const ICON3D = {
  dash: () => `<defs>${G('d1', '#8fdcff', '#2a8fd6')}${G('d2', '#a8f5c0', '#1fa34a')}${G('d3', '#ffe08a', '#e8941a')}</defs>
    <rect x="2.5" y="12" width="5.6" height="9.5" rx="1.3" fill="url(#d1)"/><rect x="2.5" y="12" width="5.6" height="2.6" rx="1.2" ${HI}/><rect x="6.9" y="12.4" width="1.2" height="9" ${SIDE}/>
    <rect x="9.2" y="7" width="5.6" height="14.5" rx="1.3" fill="url(#d2)"/><rect x="9.2" y="7" width="5.6" height="2.6" rx="1.2" ${HI}/><rect x="13.6" y="7.4" width="1.2" height="14" ${SIDE}/>
    <rect x="15.9" y="2.5" width="5.6" height="19" rx="1.3" fill="url(#d3)"/><rect x="15.9" y="2.5" width="5.6" height="2.6" rx="1.2" ${HI}/><rect x="20.3" y="2.9" width="1.2" height="18.4" ${SIDE}/>`,
  entry: () => `<defs>${G('e1', '#ffcf70', '#d98412')}${G('e2', '#ffffff', '#dfe8f2')}${G('e3', '#fff08a', '#f0b400')}</defs>
    <rect x="3.5" y="3.5" width="14" height="18" rx="2.2" fill="url(#e1)"/><rect x="3.5" y="3.5" width="14" height="4" rx="2" ${HI}/>
    <rect x="7.5" y="2" width="6" height="3.6" rx="1.2" fill="#8a5a12"/><rect x="5.5" y="7.2" width="10" height="12.4" rx="1" fill="url(#e2)"/>
    <path d="M7.4 10.6h6M7.4 13.2h6M7.4 15.8h3.5" stroke="#9aa9bb" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M13.6 20.6l1-3.6 6.2-6.2 2.6 2.6-6.2 6.2z" fill="url(#e3)"/><path d="M13.6 20.6l1-3.6 2.6 2.6z" fill="#e0a98a"/><path d="M18.9 11.1l2.6 2.6 1-1a1.2 1.2 0 0 0 0-1.7l-.9-.9a1.2 1.2 0 0 0-1.7 0z" fill="#e5546b"/>`,
  chat: () => `<defs>${G('c1', '#7ff0a8', '#14a64d')}</defs>
    <path d="M12 2.5c5.3 0 9.5 3.8 9.5 8.6S17.300 19.700 12 19.700c-1.100 0-2.200-.2-3.200-.5L4 21.500l1.300-4.200C3.700 15.800 2.500 13.600 2.500 11.100 2.500 6.300 6.700 2.500 12 2.500z" fill="url(#c1)"/>
    <path d="M12 2.5c5.3 0 9.5 3.8 9.5 8.6 0 .4 0 .8-.1 1.200C20.100 8 16.700 5.500 12.600 5.500c-3.800 0-7 2.100-8.300 5.200C4 6 7.600 2.500 12 2.500z" ${HI}/>
    <path d="M8 9.200c.2 2.800 2.300 4.900 5.200 5.300l1.200-1.300-1.800-.9-.8.7c-1-.4-1.800-1.200-2.200-2.200l.7-.8-.9-1.800z" fill="#fff"/>`,
  users: () => `<defs>${G('u1', '#a6c8ff', '#2f5fcf')}${G('u2', '#7fa3e8', '#223f93')}</defs>
    <circle cx="16.800" cy="8" r="2.900" fill="url(#u2)"/><path d="M15.600 14c3.400.1 5.900 2.400 5.900 6h-5.200c0-2.500-.5-4.400-.7-6z" fill="url(#u2)"/>
    <circle cx="9" cy="7.800" r="3.700" fill="url(#u1)"/><ellipse cx="8" cy="6.300" rx="1.900" ry="1.100" ${HI}/><path d="M2 21c0-4 3-6.600 7-6.600s7 2.600 7 6.600z" fill="url(#u1)"/><path d="M2.600 18.500c.9-2.500 3.200-4 6.400-4s5.500 1.500 6.400 4c-1.700-1.300-3.800-1.800-6.400-1.800s-4.700.5-6.400 1.800z" ${HI}/>`,
  statistics: () => `<defs>${G('s1', '#d9a8ff', '#7a35c9')}</defs>
    <path d="M2.500 20.500c2.300 0 3.300-.3 4.500-3 1.400-3.200 2.600-13 5-13s3.600 9.800 5 13c1.200 2.700 2.200 3 4.500 3z" fill="url(#s1)"/>
    <path d="M7 17.500c1.400-3.200 2.600-13 5-13 1.300 0 2.200 2.400 3 5.200C13.700 7.600 12.900 6.500 12 6.500c-2 0-3.300 8.300-5 11z" ${HI}/>
    <path d="M2 21.500h20" stroke="#e8dcff" stroke-width="1.600" stroke-linecap="round"/><path d="M12 4.500v17" stroke="#fff" stroke-width="1" stroke-dasharray="1.600 1.800" opacity=".75"/>`,
  sops: () => `<defs>${G('o1', '#ffffff', '#d4e4d8')}${G('o2', '#3fbf6b', '#0e812e')}</defs>
    <rect x="4.500" y="3.500" width="15" height="18" rx="2" fill="url(#o1)"/><rect x="8" y="2" width="8" height="4" rx="1.200" fill="url(#o2)"/>
    <path d="M7.500 11.500l1.700 1.700 3-3.400" stroke="#0e812e" stroke-width="1.800" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.500 12h4M7.500 17h10" stroke="#8aa393" stroke-width="1.500" stroke-linecap="round"/>`,
  rep: () => `<defs>${G('r1', '#ffffff', '#cfdcee')}${G('r2', '#ff9a6b', '#d9441c')}</defs>
    <rect x="3" y="3.500" width="18" height="14" rx="1.800" fill="url(#r1)"/><rect x="3" y="3.500" width="18" height="3.800" rx="1.800" fill="url(#r2)"/><rect x="3" y="3.500" width="18" height="1.600" rx="0.800" ${HI}/>
    <rect x="6" y="11" width="2.600" height="4.500" rx=".6" fill="#2a8fd6"/><rect x="10.700" y="9" width="2.600" height="6.500" rx=".6" fill="#1fa34a"/><rect x="15.400" y="12.400" width="2.600" height="3.100" rx=".6" fill="#e8941a"/>
    <path d="M12 17.500v3M7.500 21.200L12 19.500l4.500 1.700" stroke="#b9c7da" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  video: () => `<defs>${G('w1', '#ff9a8a', '#d6342a')}${G('w2', '#ffffff', '#dfe6ee')}</defs>
    <rect x="2" y="5" width="14.500" height="14" rx="2.600" fill="url(#w1)"/><rect x="2" y="5" width="14.500" height="4" rx="2" ${HI}/><path d="M16.500 10.400l5.200-3.200v9.600l-5.200-3.200z" fill="url(#w2)"/><path d="M7.200 9.300v5.400l4.400-2.700z" fill="#fff"/>`,
  pres: () => `<defs>${G('v1', '#7fd0ff', '#1f6fd1')}${G('v2', '#ffffff', '#cfe3f7')}</defs>
    <rect x="2.500" y="3" width="19" height="13" rx="2" fill="url(#v1)"/><rect x="4" y="4.500" width="16" height="10" rx="1.200" fill="url(#v2)"/>
    <path d="M10 7l5 2.500-5 2.500z" fill="#1f6fd1"/><path d="M12 16.500v3M7.500 21l4.500-1.500 4.500 1.500" stroke="#9db4cc" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  upd: () => `<defs>${G('p1', '#8ff0e6', '#0f9a9a')}</defs>
    <circle cx="12" cy="12" r="9.500" fill="url(#p1)"/><path d="M12 2.500a9.500 9.500 0 0 1 9.300 7.600C19 7.300 15.700 5.800 12 5.800S5 7.300 2.700 10.100A9.500 9.500 0 0 1 12 2.500z" ${HI}/>
    <path d="M12 6.800v7.200" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/><path d="M8 11.600l4 4.100 4-4.100" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M7.500 18.200h9" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/>`,
  kpi: () => `<defs>${G('k1', '#ffe58a', '#e8a317')}${G('k2', '#9be7b0', '#1b9a4a')}</defs>
    <rect x="2.500" y="13" width="4.600" height="8.500" rx="1.200" fill="url(#k2)"/><rect x="9.700" y="9.500" width="4.600" height="12" rx="1.200" fill="url(#k2)"/><rect x="16.900" y="6" width="4.600" height="15.500" rx="1.200" fill="url(#k2)"/>
    <rect x="2.500" y="13" width="4.600" height="2.200" rx="1" ${HI}/><rect x="9.700" y="9.500" width="4.600" height="2.200" rx="1" ${HI}/><rect x="16.900" y="6" width="4.600" height="2.200" rx="1" ${HI}/>
    <path d="M12 1.200l1.900 3.900 4.200.6-3 3 .7 4.200L12 10.900l-3.800 2 .7-4.200-3-3 4.200-.6z" fill="url(#k1)" transform="translate(0 -.4) scale(.9) translate(1.2 .4)"/>`,
  contrib: () => `<defs>${G('c1', '#9be7b0', '#1b9a4a')}${G('c2', '#ffe58a', '#e8a317')}${G('c3', '#ffffff', '#d9e6dc')}</defs>
    <circle cx="11" cy="13" r="9" fill="url(#c1)"/><circle cx="11" cy="13" r="6.300" fill="url(#c3)"/><circle cx="11" cy="13" r="3.600" fill="url(#c1)"/><circle cx="11" cy="13" r="1.300" fill="url(#c2)"/>
    <path d="M11 13L20.500 3.500" stroke="#7a4a0a" stroke-width="1.600" stroke-linecap="round"/><path d="M17 3l4.500-.5L21 7z" fill="url(#c2)" stroke="#b87400" stroke-width=".6" stroke-linejoin="round"/>
    <path d="M2 22h2.500M6.500 22H9" stroke="#8aa393" stroke-width="1.200" stroke-linecap="round" opacity="0"/>`,
  matlab: () => `<defs>${G('m1', '#ffb36b', '#d9441c')}${G('m2', '#8fdcff', '#2a62c9')}</defs>
    <path d="M2.500 15.500l7-3.800 5 2.600 7-3.800v6.200l-7 3.800-5-2.600-7 3.800z" fill="url(#m2)"/><path d="M2.500 15.500l7-3.800 5 2.600 7-3.800" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1"/>
    <path d="M2.500 9.500c3-1 4.500-6.500 7-6.500s3.500 6 6 6 4 -3 6-3.500v4.500c-2 .5-3.500 3.500-6 3.500s-3.500-6-6-6-4 5.500-7 6.500z" fill="url(#m1)"/><path d="M2.500 9.500c3-1 4.500-6.500 7-6.500s3.500 6 6 6 4-3 6-3.500" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1"/>
    <path d="M9.500 3v10M15.500 9v7" stroke="#fff" stroke-opacity=".35" stroke-width=".8"/>`,
  gear: () => `<defs>${G('g1', '#f3f6f9', '#8996a3')}</defs>
    <g fill="url(#g1)"><rect x="10.200" y="1.800" width="3.600" height="20.400" rx="1.200"/><rect x="10.200" y="1.800" width="3.600" height="20.400" rx="1.200" transform="rotate(45 12 12)"/><rect x="10.200" y="1.800" width="3.600" height="20.400" rx="1.200" transform="rotate(90 12 12)"/><rect x="10.200" y="1.800" width="3.600" height="20.400" rx="1.200" transform="rotate(135 12 12)"/><circle cx="12" cy="12" r="7.600"/></g>
    <path d="M12 4.400a7.600 7.600 0 0 1 6.900 4.400C17.300 7.400 14.800 6.600 12 6.600S6.700 7.400 5.100 8.800A7.600 7.600 0 0 1 12 4.400z" ${HI}/><circle cx="12" cy="12" r="3" fill="#3f4d59"/><circle cx="12" cy="12" r="3" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width=".8"/>`,
};
const svg3 = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i3d'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICON3D[name]?.() || ''; return s; };
const ROUTES = [
  { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', icon: 'dash', load: () => import('./views/dashboard.js?v=202612311236') },
  { id: 'entry', label: 'Data Entry', title: 'Data Entry & Import', icon: 'entry', load: () => import('./views/entry.js?v=202612311236') },
  { id: 'chat', label: 'WhatsApp', title: 'WhatsApp import', icon: 'chat', load: () => import('./views/chat.js?v=202612311236') },
  { id: 'users', label: 'Users', title: 'User management', icon: 'users', admin: true, load: () => import('./views/users.js?v=202612311236') },
  { id: 'kpis', label: 'KPIs', title: 'Best Practice KPIs', icon: 'kpi', admin: true, load: () => import('./views/kpis.js?v=202612311236') },
  { id: 'contrib', label: 'Contribution', title: 'Audit contribution to company targets', icon: 'contrib', admin: true, load: () => import('./views/contrib.js?v=202612311236') },
  { id: 'statistics', label: 'Statistics', title: 'Statistics', icon: 'statistics', admin: true, load: () => import('./views/statistics.js?v=202612311236') },
  { id: 'matlab', label: 'AQUALAB', title: 'AQUALAB', icon: 'matlab', admin: true, load: () => import('./views/matlab.js?v=202612311236') },
  { id: 'sops', label: 'SOPs', title: 'Standard Operating Procedures', icon: 'sops', load: () => import('./views/sops.js?v=202612311236') },
  { id: 'reports', label: 'Reports', title: 'Weekly Report', icon: 'rep', load: () => import('./views/reports.js?v=202612311236') },
  { id: 'present', label: 'Presentation', title: 'Presentation', icon: 'pres', load: () => import('./views/presentation.js?v=202612311236') },
  { id: 'updates', label: 'App updates', title: 'App updates', icon: 'upd', load: () => import('./views/updates.js?v=202612311236') },
  { id: 'settings', label: 'Settings', title: 'Settings', icon: 'gear', admin: true, load: () => import('./views/settings.js?v=202612311236') },
];
let idleT;
function idleReset() { clearTimeout(idleT); idleT = setTimeout(() => signOut('idle_sign_out'), (window.bpmPrefs?.get().idle || CFG.IDLE_LOGOUT_MINUTES || 15) * 60000); }
async function signOut(event) { clearTimeout(idleT); await db.signOut(typeof event === 'string' ? event : 'sign_out'); S.data = {}; S.loaded.clear(); cacheClear(); showLogin('You have been signed out.'); }

function showLogin(msg, ok) {
  $('#app').hidden = true; const L = $('#login'); L.hidden = false; clear(L);
  const err = h('div', { class: ok ? 'note' : 'err-msg', hidden: !msg }, msg || '');
  const em = h('input', { type: 'email', autocomplete: 'username', required: true, placeholder: 'name@victoryfarms.com' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const box = h('form', { class: 'box', onsubmit: async e => {
    e.preventDefault(); err.hidden = true;
    try { const r = await db.signIn(em.value.trim(), pw.value); r.mfa ? mfaStep(r.mfa) : start(); } catch (x) { if (/Request sent|approval/.test(x.message)) { showLogin(x.message, true); return; } err.className = 'err-msg'; err.textContent = x.message; err.hidden = false; }
  } },
    h('img', { src: 'assets/victoryfarms-logo.png', alt: 'Victory Farms' }), h('h1', {}, 'BP Master'),
    h('div', { class: 'muted' }, 'Best Practice audit reporting. Authorised users only.'), err,
    h('label', { class: 'f' }, 'Email', em), h('label', { class: 'f' }, 'Password', pw),
    isDemo() ? h('div', { class: 'note' }, 'Demo mode: any email and password. Data stays in this browser tab and is never saved.') : null,
    h('button', { class: 'btn', type: 'submit' }, 'Sign in'),
    h('button', { class: 'btn sec', type: 'button', onclick: () => showSignup() }, 'Create account'),
    h('button', { class: 'btn sec', type: 'button', onclick: () => showForgot(em.value.trim()) }, 'Forgot password?'));
  L.append(box);
}
function showForgot(prefill) {
  const L = clear($('#login')); const err = h('div', { class: 'err-msg', hidden: true });
  const em = h('input', { type: 'email', required: true, autocomplete: 'username', placeholder: 'name@victoryfarms.com', value: prefill || '' });
  L.append(h('form', { class: 'box', onsubmit: async e => {
    e.preventDefault(); err.hidden = true;
    try { await db.requestPasswordReset(em.value.trim()); showLogin('If an account exists for that email, a password reset link has been sent. Check your inbox (and spam folder).', true); }
    catch (x) { err.textContent = x.message; err.hidden = false; }
  } },
    h('img', { src: 'assets/victoryfarms-logo.png', alt: 'Victory Farms' }), h('h1', {}, 'Reset password'),
    h('div', { class: 'muted' }, 'Enter your email and we will send you a link to choose a new password.'), err,
    h('label', { class: 'f' }, 'Email', em),
    h('button', { class: 'btn', type: 'submit' }, 'Send reset link'),
    h('button', { class: 'btn sec', type: 'button', onclick: () => showLogin() }, 'Back to sign in')));
}
function showReset() {   // reached from the emailed reset link
  const L = clear($('#login')); $('#app').hidden = true; L.hidden = false; const err = h('div', { class: 'err-msg', hidden: true });
  const pw = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' }), pw2 = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' });
  L.append(h('form', { class: 'box', onsubmit: async e => {
    e.preventDefault(); err.hidden = true;
    if (pw.value !== pw2.value) { err.textContent = 'The two passwords do not match.'; err.hidden = false; return; }
    try { await db.updatePassword(pw.value); showLogin('Password updated. Sign in with your new password.', true); }
    catch (x) { err.textContent = x.message; err.hidden = false; }
  } },
    h('img', { src: 'assets/victoryfarms-logo.png', alt: 'Victory Farms' }), h('h1', {}, 'Choose a new password'),
    h('div', { class: 'muted' }, 'Use at least 12 characters.'), err,
    h('label', { class: 'f' }, 'New password', pw), h('label', { class: 'f' }, 'Repeat new password', pw2),
    h('button', { class: 'btn', type: 'submit' }, 'Update password')));
}
function showSignup() {
  const L = clear($('#login')); const err = h('div', { class: 'err-msg', hidden: true });
  const nm = h('input', { required: true, autocomplete: 'name', maxlength: 100 }), em = h('input', { type: 'email', required: true, autocomplete: 'username' });
  const pw = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' }), pw2 = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' });
  L.append(h('form', { class: 'box', onsubmit: async e => {
    e.preventDefault(); err.hidden = true;
    if (pw.value !== pw2.value) { err.textContent = 'Passwords do not match.'; err.hidden = false; return; }
    if (pw.value.length < 12) { err.textContent = 'Use at least 12 characters.'; err.hidden = false; return; }
    try {
      const r = await db.signUp(nm.value.trim(), em.value.trim(), pw.value);
      showLogin(r.needsConfirm ? 'Account created. Check your email and confirm your address, then sign in. An administrator must approve your account before you can use BP Master.' : 'Account created. Sign in to set up two-step verification. An administrator must approve your account before you can use BP Master.', true);
    } catch (x) { err.textContent = x.message; err.hidden = false; }
  } },
    h('img', { src: 'assets/victoryfarms-logo.png', alt: 'Victory Farms' }), h('h1', {}, 'Create account'),
    h('div', { class: 'muted' }, 'New accounts need administrator approval before they can open BP Master.'), err,
    h('label', { class: 'f' }, 'Full name', nm), h('label', { class: 'f' }, 'Work email', em), h('label', { class: 'f' }, 'Password (12+ characters)', pw), h('label', { class: 'f' }, 'Repeat password', pw2),
    h('button', { class: 'btn', type: 'submit' }, 'Create account'), h('button', { class: 'btn sec', type: 'button', onclick: () => showLogin() }, 'Back to sign in')));
}
function mfaStep(mfa) {
  const L = clear($('#login')); const err = h('div', { class: 'err-msg', hidden: true });
  const code = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, required: true, placeholder: '6-digit code' });
  L.append(h('form', { class: 'box', onsubmit: async e => { e.preventDefault(); try { await db.verifyMfa(mfa.factorId, code.value.trim()); start(); } catch (x) { err.textContent = x.message; err.hidden = false; if (/Request sent|approval|disabled/.test(x.message)) setTimeout(() => showLogin(x.message, /Request sent|approval/.test(x.message)), 50); } } },
    h('img', { src: 'assets/victoryfarms-logo.png', alt: 'Victory Farms' }), h('h1', {}, 'Two-step verification'),
    mfa.enroll ? h('div', {}, h('p', {}, 'Scan this QR code with an authenticator app (Google Authenticator, Microsoft Authenticator), then enter the code.'),
      (() => { const i = h('img', { alt: 'MFA QR code', src: mfa.enroll.qr, style: 'height:170px' }); return i; })(), h('div', { class: 'muted' }, 'Manual key: ' + mfa.enroll.secret)) : h('div', { class: 'muted' }, 'Enter the 6-digit code from your authenticator app.'),
    err, code, h('button', { class: 'btn', type: 'submit' }, 'Verify')));
}

function buildNav() {
  const nav = clear($('#nav'));
  for (const r of ROUTES.filter(r => !r.admin || db.user.role === 'admin')) nav.append(h('button', { 'data-r': r.id, title: r.label, onclick: () => { location.hash = '#/' + r.id; } }, svg3(r.icon), h('span', { class: 'lbl' }, r.label)));
  const mb = $('#menu'), app = $('#app'); mb.replaceChildren(svg(ICON.menu || ICON.col));
  const setNav = o => { app.classList.toggle('nav-open', o); mb.setAttribute('aria-expanded', String(o)); mb.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); };
  mb.onclick = () => setNav(!app.classList.contains('nav-open')); $('#backdrop').onclick = () => setNav(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setNav(false); }); window.addEventListener('hashchange', () => setNav(false));
  const cb = clear($('#collapse')); cb.append(svg(ICON.col));
  cb.onclick = () => { const a = $('#app'); a.classList.toggle('collapsed'); const c = a.classList.contains('collapsed'); cb.title = c ? 'Expand menu' : 'Collapse menu'; cb.setAttribute('aria-label', cb.title); cb.style.transform = c ? 'rotate(180deg)' : ''; };
}
let token = 0;
async function route() {
  const id = (location.hash.replace('#/', '') || 'dashboard').split('?')[0]; const r = ROUTES.find(x => x.id === id && (!x.admin || db.user.role === 'admin')) || ROUTES[0]; const my = ++token;
  document.querySelectorAll('#nav button').forEach(b => b.dataset.r === r.id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#title').textContent = r.title; clear($('#ctx')); const v = clear($('#view'));
  const busy = busyOn(v);   // the fish stays over the page until it has rendered and the network has gone quiet
  try { const mod = await r.load(); if (my !== token) return busy.off(); clear(v); await mod.render({ view: v, ctx: $('#ctx') }); v.focus({ preventScroll: true }); }
  catch (e) { console.error(e); clear(v); v.append(h('div', { class: 'err-msg' }, 'Could not open this page: ' + e.message)); }
  await busy.idle(); busy.off();
}
function busyOn(v) {
  const o = h('div', { class: 'view-busy' }, loader('Loading', 'Fetching the latest figures')), place = () => { const r = v.getBoundingClientRect(), top = Math.min(Math.max(r.top, 0), innerHeight - 120), left = Math.max(r.left, 0); Object.assign(o.style, { left: left + 'px', top: top + 'px', width: Math.min(r.width, innerWidth - left) + 'px', height: (innerHeight - top) + 'px' }); };   // always covers the visible part of the page, so the fish is in view even on a scrolled page
  place(); document.body.append(o); addEventListener('resize', place);
  return { off: () => { removeEventListener('resize', place); o.classList.add('gone'); setTimeout(() => o.remove(), 300); document.dispatchEvent(new Event('bpm:view-ready')); },
    idle: async () => { const t0 = Date.now(); let quiet = 0; while (Date.now() - t0 < 30000 && quiet < 3) { await new Promise(r => setTimeout(r, 120)); quiet = (window.bpmNet?.() || 0) === 0 ? quiet + 1 : 0; } } };
}
export async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = `${db.user.name || db.user.email} · ${db.user.role}`;
  $('#banner').replaceChildren(...(isDemo() ? [h('div', { class: 'demo' }, 'DEMO MODE: nothing is saved or sent anywhere. Connect Supabase in config.js to go live.')] : []));
  db.audit('login', 'session', db.user.id);   // fire and forget: do not make the screen wait for the audit write
  const w = currentWeek(); if (!S.week) S.week = w;
  buildNav(); route(); idleReset(); watchUpdates(); startLive(); initIcons2d(); initInstall();
}
// Offers a one-tap website update when a newer version has been deployed (checked at start, every 15 min and when the app comes back to the foreground)
let updTimer;
async function watchUpdates() {
  const check = async () => {
    try {
      const U = await import('./views/updates.js?v=202612311236'); const v = await U.latestWeb(); const box = $('#banner'); box.querySelector('.updbar')?.remove();
      if (v && v > U.runningWeb()) box.append(h('div', { class: 'demo updbar' }, 'A new version of BP Master is available. ', h('button', { class: 'btn sm', onclick: e => U.applyWeb(e.currentTarget) }, 'Update now')));
    } catch { }
  };
  check(); clearInterval(updTimer); updTimer = setInterval(check, 15 * 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
export async function init() {
  // Launch-time self-update: if a newer website version is deployed, load it before the sign-in screen (once per minute at most, so it can never loop)
  try {
    const U = await import('./views/updates.js?v=202612311236'); const last = Number(sessionStorage.getItem('bpm_autoupd') || 0);
    if (Date.now() - last > 60000) { const v = await Promise.race([U.latestWeb(), new Promise((_, no) => setTimeout(no, 4000))]); if (v && v > U.runningWeb()) { sessionStorage.setItem('bpm_autoupd', String(Date.now())); await U.applyWeb(); return; } }
  } catch { }
  S.reg = await (await fetch('modules.json')).json();
  try {   // pond list: every pond-name field becomes a required drop-down of these ponds
    S.ponds = (await (await fetch('ponds.json')).json()).map(p => p.pond); setPonds(S.ponds);
    for (const m of S.reg.modules) for (const f of m.fields) if (f.pond) { f.type = 'select'; f.options = S.ponds; f.req = true; }
  } catch { S.ponds = []; }
  await db.init();
  initNetStatus(document.querySelector('header.top'));
  $('#signout').onclick = () => signOut('sign_out');
  $('#refresh').onclick = async e => {   // reload every table from the server (drops the local copy) and pick up a newer app version if one was published
    const b = e.currentTarget; b.classList.add('busy');
    try {
      const cur = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1];
      const html = await (await fetch('index.html?r=' + Date.now(), { cache: 'no-store' })).text(), nu = (html.match(/app\.js\?v=(\d+)/) || [])[1];
      if (cur && nu && cur !== nu) { await cacheClear(); location.reload(); return; }
    } catch { }
    S.data = {}; S.loaded.clear(); S.since = {}; S.slim.clear(); S.failed.clear(); await cacheClear();
    try { if (db.user) await route(); } finally { b.classList.remove('busy'); }
  };
  let lastAct = 0; for (const ev of ['click', 'keydown', 'mousemove']) document.addEventListener(ev, () => { const t = Date.now(); if (db.user && t - lastAct > 1000) { lastAct = t; idleReset(); } }, { passive: true });
  window.addEventListener('hashchange', () => db.user && route());
  const rec = db.takeRecovery(location.hash);   // opened from a password-reset email?
  if (rec) { history.replaceState(null, '', location.pathname + location.search); return rec.error ? showLogin(rec.error) : showReset(); }
  if (await db.resume?.()) return start();
  showLogin();
}
init();
