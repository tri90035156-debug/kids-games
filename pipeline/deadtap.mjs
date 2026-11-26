#!/usr/bin/env node
// 「點了沒反應／點了沒過」檢查（2026-11-26）
// 其他試玩腳本（play3d、playtest、mobile375）照遊戲自己給的答案座標 aid() 用滑鼠點、還加 ?fast=1，所以抓不到家長真機遇到的
// 「點了沒反應」「點了沒過」。這支改成：
//   1. 真觸控：CDP Input.dispatchTouchEvent 送 touchStart／touchMove／touchEnd（點、按住、拖都是），375×812、hasTouch、isMobile，
//      不加 ?fast=1（旁白照常唸、時序照真的來）。
//   2. 每關撒點：?ch=N 開這一關，等 __<hook>.aid() 出現（可以操作了），在 3D 畫面（.k3-v）上每 40px 點一下，看 1 秒內有沒有反應。
//      「有反應」＝下面任一項：DOM 變了（MutationObserver）、#bubble 換字、有音效（包住 G.sfx）、配音／WebAudio 開始播、
//      3D 物件位置／旋轉／縮放變了（比對整個場景的 matrixWorld）、畫面像素變了超過門檻。
//      閒置動畫（風車轉、鴨子晃、空拍機懸停）先量 3 秒當「背景雜訊」扣掉；每點一下前先觀察 0.5 秒確認畫面回穩。
//      點完東西有留下改變（答對、東西被移走）才重新載入這一關，沒改變就只等畫面回穩再點下一格。
//   3. 點歪測試：aid().ptr 的答案點（點、按住、拖的起點）正中間一次、往 8 個方向偏 20、30px 各一次，另外
//      「旁白還在唸就照答案點」一次（aid 剛出現時）、「連點三下」一次（只有點一下的關）。結果分：過／有改變／有反應／沒反應。
//   4. 按鈕檢查：每個看得到的 button、.k3-btn、.dr-base、.dr-shot，用 elementFromPoint 看中心點有沒有被別的圖層擋住；
//      寬或高 < 44px 列出來（孩子手指以 44px 為準，WCAG 2.5.8 最低 24px）。
//   5. --monkey：參考 gremlins.js，從封面開始用真觸控亂點、亂拖、亂按住（預設 2 分鐘，--monkey-sec 改），
//      抓 console 錯誤，還有「20 秒畫面完全沒變」的卡住狀態。亂點會避開回首頁鈕和聲音鈕；三成的手勢會瞄準看得到的按鈕，免得一直卡在封面。
// 用法（先在專案根目錄開靜態伺服器，例如 python3 -m http.server 8786 --bind 127.0.0.1 --directory .）：
//   node pipeline/deadtap.mjs --game lab/drone-game --hook __dr [--levels 1,2,3] [--port 8786] [--monkey]
//   只重寫摘要（不重跑）：加 --resummarize
//   想看每一格怎麼判斷：前面加 DT_DEBUG=1
//   其他選項：--step 40（撒點間距）、--workers 3（同時開幾關；python 伺服器同時太多連線會斷，有自動重載）、--dpr 1、--monkey-sec 120、--only-monkey（只跑亂點）
//   一個遊戲十關大約 20～40 分鐘（不加 fast，每次重新載入都要等旁白唸完），建議在背景跑。
// 結果：pipeline/shots/<slug>/deadtap-L01.png …（熱點圖）、deadtap-results.json、deadtap-summary.md（給家長看的中文摘要）；
//   --monkey 另有 deadtap-monkey-*.png。
// 熱點圖顏色：綠點＝點了有反應；紅點＝點到東西（或按鈕）卻沒反應；淡紅小點＝點到空白／地板沒反應；
//   藍圈＝答案點正中間；綠圈＝點歪也一樣有效；橘點＝點歪有反應但沒過；紫點＝點歪就完全沒反應。
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const flag = k => argv.includes(k);
const GAME = arg('--game', 'lab/drone-game').replace(/\/+$/, ''), HOOK = arg('--hook', '__dr');
const PORT = +arg('--port', 8786), STEP = +arg('--step', 40), WORKERS = Math.max(1, +arg('--workers', 3)), DPR = +arg('--dpr', 1);
const MONKEY = flag('--monkey') || flag('--only-monkey'), ONLY_MONKEY = flag('--only-monkey'), MONKEY_SEC = +arg('--monkey-sec', 120);
const LEVEL_ARG = arg('--levels', '');
const W = 375, H = 812;
const SLUG = GAME.split('/').pop();
const OUT = path.join(ROOT, 'pipeline/shots', SLUG); fs.mkdirSync(OUT, { recursive: true });
const BASE = `http://127.0.0.1:${PORT}/${GAME}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t00 = Date.now();
const DBG = !!process.env.DT_DEBUG;
const dbg = (...a) => { if (DBG) log('  ·', ...a); };
const log = (...a) => console.log(`[${((Date.now() - t00) / 1000).toFixed(0).padStart(4)}s]`, ...a);

// 畫面像素比對用 playwright 內附的 pngjs（找不到就不比像素，其他訊號照常）
let PNG = null;
try { ({ PNG } = require(path.join(ROOT, 'pipeline/node_modules/playwright-core/lib/utilsBundle.js'))); } catch (e) { console.warn('找不到 PNG 解碼器，略過像素比對：', e.message); }

// ---------- 頁面裡的探針（每次載入都先裝好） ----------
const PROBE = () => {
  const D = window.__dt = { ev: [], domLast: new Map(), ids: new WeakMap(), nid: 0, noise: new WeakMap() };
  const now = () => performance.now();
  const push = (cat, key) => { D.ev.push([now(), cat, key]); if (D.ev.length > 3000) D.ev.splice(0, 1500); };
  const idOf = el => { let i = D.ids.get(el); if (!i) { i = ++D.nid; D.ids.set(el, i); } return i; };
  const desc = el => {
    if (!el || el.nodeType !== 1) return String(el);
    let s = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
    const p = el.parentElement;
    if (p && p !== document.body && !el.id) s = (p.id ? '#' + p.id : p.tagName.toLowerCase() + (typeof p.className === 'string' && p.className.trim() ? '.' + p.className.trim().split(/\s+/)[0] : '')) + ' > ' + s;
    return s;
  };
  D.desc = desc;
  // 音效：包住 G.sfx（讀的時候、sound.js 換掉發聲層的時候都包）
  let realG;
  const wrap = (f, tag) => function (name) { push('sfx', String(name)); return f.apply(this, arguments); };
  try {
    Object.defineProperty(window, 'G', {
      configurable: true, get: () => realG,
      set: g => {
        if (!g || typeof g !== 'object') { realG = g; return; }
        let wrapped = null, src = null;
        realG = new Proxy(g, {
          get(t, k, r) {
            if (k === 'sfx') { const f = Reflect.get(t, k, r); if (typeof f !== 'function') return f; if (f !== src) { src = f; wrapped = wrap(f); } return wrapped; }
            return Reflect.get(t, k, r);
          },
          set(t, k, v) { if (k === 'sfx' && typeof v === 'function') v = wrap(v); return Reflect.set(t, k, v); },
        });
      },
    });
  } catch (e) { /* ignore */ }
  // 聲音：WebAudio 開始發聲、<audio> 開始播（解鎖用的無聲 data: 不算）
  try {
    const AS = window.AudioScheduledSourceNode && AudioScheduledSourceNode.prototype;
    if (AS) { const s0 = AS.start; AS.start = function () { push('audio', this.constructor.name); return s0.apply(this, arguments); }; }
    // 讀 src 屬性：剛換 src 時 currentSrc 還是上一句
    const MP = HTMLMediaElement.prototype, p0 = MP.play;
    MP.play = function () { const s = this.getAttribute('src') || this.src || ''; if (!/^data:/.test(s)) push('voice', s.split('/').pop()); return p0.apply(this, arguments); };
  } catch (e) { /* ignore */ }
  // DOM 變化＋字幕泡泡換字
  const bubbleText = () => { const b = document.querySelector('#bubble'); return b && !(b.closest('#say') || {}).hidden ? b.textContent : ''; };
  let lastB = '';
  const mo = new MutationObserver(list => {
    const t = now();
    for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el || el.id === '__dtov' || (el.closest && el.closest('#__dtov'))) continue;
      if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every(n => n.id === '__dtov')) continue;
      D.domLast.set(idOf(el) + ':' + (m.type === 'attributes' ? '@' + m.attributeName : m.type), t);
    }
    const b = bubbleText(); if (b !== lastB) { lastB = b; if (b) push('bubble', b.slice(0, 30)); }
  });
  const startMO = () => { lastB = bubbleText(); mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startMO); else startMO();
  D.since = t => ({ ev: D.ev.filter(e => e[0] > t), dom: [...D.domLast].filter(([, v]) => v > t).map(([k]) => k) });
  D.quiet = () => {
    let last = 0; for (const e of D.ev) if (e[1] === 'bubble' || e[1] === 'voice' || e[1] === 'sfx') last = Math.max(last, e[0]);
    let vp = null; try { vp = window.G && G.voicePos ? G.voicePos() : null; } catch (e) { /* ignore */ }
    return { ms: now() - last, playing: vp != null };
  };
  // 3D：每一幀比對整個場景（含相機）每個看得到的物件的 matrixWorld，記這段時間裡偏離起點最多多少
  // 偏離量的單位：位置 0.03（世界座標）或旋轉／縮放 3% ＝ 1
  const devOf = (a, b) => {
    const dp = Math.hypot(b[12] - a[12], b[13] - a[13], b[14] - a[14]) / .03;
    const sc = Math.max(Math.hypot(a[0], a[1], a[2]), Math.hypot(a[4], a[5], a[6]), Math.hypot(a[8], a[9], a[10]), 1e-6);
    let dl = 0; for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) dl = Math.max(dl, Math.abs(b[i] - a[i]));
    return Math.max(dp, dl / sc / .03);
  };
  let trk = null;
  const K = () => window.K3 && window.K3.scene ? window.K3 : null;
  function sample() {
    const k = K(); if (!trk || !k) return;
    const seen = new Set();
    const f = o => {
      const r = trk.ref.get(o);
      if (!r) { trk.added.add(o); return; }
      seen.add(o);
      const d = devOf(r, o.matrixWorld.elements);
      if (d > (trk.max.get(o) || 0)) trk.max.set(o, d);
    };
    k.scene.traverseVisible(f); if (k.cam) f(k.cam);
    trk.seen = seen;
  }
  D.begin = () => {
    trk = { ref: new Map(), max: new Map(), added: new Set(), seen: new Set() };
    const k = K();
    if (k) { k.scene.traverseVisible(o => trk.ref.set(o, Float64Array.from(o.matrixWorld.elements))); if (k.cam) trk.ref.set(k.cam, Float64Array.from(k.cam.matrixWorld.elements)); }
    sample();
    return now();
  };
  // mode：idle＝記成背景雜訊；peek＝只看有沒有超過雜訊（不記）；post＝點完以後，超過雜訊的才算
  D.end = mode => {
    if (!trk) return { moved: 0, top: 0, added: 0, gone: 0 };
    sample();
    const res = { moved: 0, top: 0, added: trk.added.size, gone: 0 };
    for (const o of trk.ref.keys()) if (!trk.seen.has(o)) res.gone++;
    for (const [o, d] of trk.max) {
      const n = D.noise.get(o) || 0;
      if (mode === 'idle') { if (d > n) D.noise.set(o, d); continue; }
      const ex = d - (n * 1.5 + 1);
      if (ex > 0) { res.moved++; res.top = Math.max(res.top, +ex.toFixed(1)); }
    }
    trk = null;
    return res;
  };
  const loop = () => { try { sample(); } catch (e) { /* ignore */ } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  // 這一點點到什麼：DOM 元素、3D 物件、還是空白／地板（大於畫面 1/4 的物件當地板、背景）
  D.what = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return { on: 'none' };
    const k = K(), T = window.THREE;
    if (el.tagName === 'CANVAS' && k && k.v && k.v.el && k.v.el.contains(el) && T) {
      const r = k.v.el.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), k.cam);
      const vis = o => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };
      const shown = o => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return !m || (m.visible !== false && (m.opacity == null || m.opacity > .05)); };
      const hit = ray.intersectObject(k.lv || k.scene, true).find(h => (h.object.isMesh || h.object.isSprite) && vis(h.object) && shown(h.object));
      if (!hit) return { on: 'empty' };
      // 佔畫面多少（投影到螢幕的外框面積 ÷ 畫布面積）
      const ratio = obj => {
        const box = new T.Box3().setFromObject(obj);
        if (box.isEmpty()) return 0;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (let i = 0; i < 8; i++) {
          const p = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(k.cam);
          const sx = (p.x + 1) / 2 * r.width, sy = (1 - p.y) / 2 * r.height;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
        return Math.max(0, Math.min(x1, r.width) - Math.max(x0, 0)) * Math.max(0, Math.min(y1, r.height) - Math.max(y0, 0)) / (r.width * r.height);
      };
      // 地板、桌子、整片城鎮：打到的那塊很大，或它所屬的那一整組（關卡底下第一層）蓋住半個畫面以上
      const o = hit.object;
      let top = o; while (top.parent && top.parent !== k.lv && top.parent !== k.scene) top = top.parent;
      const bg = ratio(o) > .25 || (top !== o && ratio(top) > .55);
      return { on: bg ? 'bg' : 'obj', name: o.name || (o.parent && o.parent.name) || '' };
    }
    // 點到 DOM：按鈕之類才算「東西」，#stage 這種背景容器（例如 3D 畫面的圓角外面）算空白
    const act = el.closest('button,a,input,select,label,[role=button],.k3-btn,.dr-base,.dr-shot,.drag,.holdbtn') || getComputedStyle(el).cursor === 'pointer';
    return { on: act ? 'dom' : 'empty', el: desc(el) };
  };
  // 現在的狀態（拿來判斷「點完有沒有留下改變」，有改變才重新載入）
  D.fp = hook => {
    let aid = null; try { aid = window[hook] && window[hook].aid ? window[hook].aid() : null; } catch (e) { /* ignore */ }
    const $ = s => document.querySelector(s);
    const dots = [...document.querySelectorAll('#dots i')].findIndex(i => i.classList.contains('cur'));
    const btns = [...document.querySelectorAll('button,.k3-btn,.dr-base,.dr-shot')].filter(b => !b.closest('#say') && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden')
      .map(b => (b.id || '') + '|' + (b.textContent || '').replace(/\s+/g, '').slice(0, 10)).join(',');
    let nVis = 0, h = 0; const top = [];
    const k = K();
    if (k) {
      k.scene.traverseVisible(o => {
        nVis++;
        if (!((D.noise.get(o) || 0) > .3)) { const e = o.matrixWorld.elements; h = (h * 31 + Math.round(e[12] * 10) * 7 + Math.round(e[13] * 10) * 13 + Math.round(e[14] * 10) * 17) | 0; }
      });
      if (k.lv) k.lv.children.forEach(o => top.push(o.position.toArray().map(v => +v.toFixed(2))));
      if (k.cam) top.push(k.cam.position.toArray().map(v => +v.toFixed(2)));
    }
    return { aid, dots, nx: !!$('#nx'), again: !!$('#again'), title: !!$('.chtitle'), btns, nVis, h, top };
  };
  // 按鈕：中心點有沒有被別的圖層擋住、夠不夠大
  D.buttons = () => {
    const out = [];
    for (const el of document.querySelectorAll('button, .k3-btn, .dr-base, .dr-shot')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
      let hidden = false;
      for (let a = el; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .05) { hidden = true; break; } }
      if (hidden) continue;
      const at = (fx, fy) => {
        const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width * fx)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height * fy));
        const hit = document.elementFromPoint(x, y);
        return { ok: !!hit && (hit === el || el.contains(hit)), hit };
      };
      const c = at(.5, .5), q = [at(.25, .25), at(.75, .25), at(.25, .75), at(.75, .75)];
      out.push({
        el: desc(el), txt: (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, '').slice(0, 16),
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        small: r.width < 44 || r.height < 44, tiny: r.width < 24 || r.height < 24,
        blocked: !c.ok, by: c.ok ? '' : desc(c.hit), partly: c.ok && q.some(p => !p.ok),
        pe: getComputedStyle(el).pointerEvents,
      });
    }
    return out;
  };
  // 熱點圖的圖層
  D.overlay = (marks, legend) => {
    const old = document.getElementById('__dtov'); if (old) old.remove();
    const ov = document.createElement('div'); ov.id = '__dtov';
    ov.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;font:12px/1.35 -apple-system,"PingFang TC",sans-serif';
    for (const m of marks) {
      const d = document.createElement('div');
      const s = m.size || 12;
      d.style.cssText = `position:absolute;left:${m.x - s / 2}px;top:${m.y - s / 2}px;width:${s}px;height:${s}px;border-radius:50%;box-sizing:border-box;` +
        (m.ring ? `border:3px solid ${m.color};background:transparent;` : `background:${m.color};border:1.5px solid rgba(255,255,255,.9);`) + (m.alpha ? `opacity:${m.alpha};` : '');
      ov.appendChild(d);
      if (m.line) {
        const l = document.createElement('div'), dx = m.line.x - m.x, dy = m.line.y - m.y, len = Math.hypot(dx, dy);
        l.style.cssText = `position:absolute;left:${m.x}px;top:${m.y - 1}px;width:${len}px;height:2px;background:${m.color};opacity:.6;transform-origin:0 50%;transform:rotate(${Math.atan2(dy, dx)}rad)`;
        ov.appendChild(l);
      }
    }
    const lg = document.createElement('div');
    lg.style.cssText = 'position:absolute;left:6px;right:6px;bottom:6px;background:rgba(255,255,255,.93);color:#222;border-radius:10px;padding:6px 9px;box-shadow:0 1px 6px rgba(0,0,0,.25)';
    lg.innerHTML = legend;
    ov.appendChild(lg);
    document.body.appendChild(ov);
  };
};

// ---------- 真觸控 ----------
// 每個 CDP 指令最多等 8 秒（頁面正在重新載入時，觸控、截圖可能一直等不到回應）
const withTO = (p, ms = 8000, what = 'CDP') => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' 逾時')), ms))]);
const touchPt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1, radiusX: 9, radiusY: 9, force: 1 }];
async function tStart(w, x, y) { await withTO(w.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPt(x, y) }), 8000, 'touchStart'); }
async function tMove(w, x, y) { await withTO(w.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPt(x, y) }), 8000, 'touchMove'); }
async function tEnd(w) { await withTO(w.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }), 8000, 'touchEnd'); }
async function tap(w, x, y, ms = 60) { await tStart(w, x, y); await sleep(ms); await tEnd(w); }
async function hold(w, x, y, ms) { await tStart(w, x, y); await sleep(ms); await tEnd(w); }
async function drag(w, a, b, steps = 14) {
  await tStart(w, a.x, a.y); await sleep(40);
  for (let i = 1; i <= steps; i++) { await tMove(w, a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); await sleep(16); }
  await sleep(150); await tEnd(w);
}
// aid().ptr 的手勢，整個平移 (dx, dy)；回傳實際下手的點
const gKind = p => !p ? null : p.tapEl ? 'tapEl' : p.tap ? 'tap' : p.hold ? 'hold' : p.drag ? 'drag' : p.circle ? 'circle' : p.wipe ? 'wipe' : null;
const GNAME = { tap: '點一下', tapEl: '點一下', hold: '按住', drag: '拖曳', circle: '畫圈', wipe: '來回擦' };
async function doGesture(w, p, dx = 0, dy = 0) {
  const k = gKind(p);
  if (k === 'tapEl') {
    const c = await w.page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, p.tapEl);
    if (!c) return null; await tap(w, c.x + dx, c.y + dy); return { x: c.x + dx, y: c.y + dy };
  }
  if (k === 'tap') { await tap(w, p.tap.x + dx, p.tap.y + dy); return { x: p.tap.x + dx, y: p.tap.y + dy }; }
  if (k === 'hold') { await hold(w, p.hold.x + dx, p.hold.y + dy, p.ms || 700); return { x: p.hold.x + dx, y: p.hold.y + dy }; }
  if (k === 'drag') {
    const [a, b] = p.drag; const a2 = { x: a.x + dx, y: a.y + dy }, b2 = { x: b.x + dx, y: b.y + dy };
    await drag(w, a2, b2); return { ...a2, to: b2 };
  }
  if (k === 'circle') {
    const c = { x: p.circle.x + dx, y: p.circle.y + dy };
    await tStart(w, c.x + 60, c.y);
    for (let i = 0; i <= 48; i++) { const a = (p.ccw ? -1 : 1) * i / 48 * Math.PI * 4; await tMove(w, c.x + Math.cos(a) * 60, c.y + Math.sin(a) * 60); await sleep(8); }
    await tEnd(w); return c;
  }
  if (k === 'wipe') {
    const c = { x: p.wipe.x + dx, y: p.wipe.y + dy }, ww = p.wipe.w || 55, hh = p.wipe.h || 60;
    await tStart(w, c.x - ww, c.y - hh);
    for (let i = 0; i <= 40; i++) { await tMove(w, c.x + Math.sin(i * .6) * ww, c.y - hh + i * hh / 20); await sleep(8); }
    await tEnd(w); return c;
  }
  return null;
}
const gestureMs = p => { const k = gKind(p); return k === 'hold' ? (p.ms || 700) : k === 'drag' ? 450 : k === 'circle' || k === 'wipe' ? 500 : 60; };

// ---------- 像素比對 ----------
async function snap(w, clip = w.clip) {
  if (!PNG || !clip) return null;
  const r = await withTO(w.cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 / DPR }, captureBeyondViewport: false }), 15000, '截圖');
  const p = PNG.sync.read(Buffer.from(r.data, 'base64'));
  return { w: p.width, h: p.height, d: p.data };
}
function diff(a, b, thr = 48) {
  if (!a || !b) return null;
  const n = a.w * a.h, m = new Uint8Array(n);
  if (a.w !== b.w || a.h !== b.h) return m.fill(1);
  const A = a.d, B = b.d;
  for (let i = 0, j = 0; i < n; i++, j += 4) if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) > thr) m[i] = 1;
  return m;
}
function dilate(m, w, h, r = 3) {
  if (!m) return m;
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) t[y * w + k] = 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (t[y * w + x]) for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) o[k * w + x] = 1;
  return o;
}
const orInto = (dst, src) => { if (dst && src && dst.length === src.length) for (let i = 0; i < src.length; i++) if (src[i]) dst[i] = 1; };
const countOut = (m, mask) => { if (!m) return 0; let c = 0; for (let i = 0; i < m.length; i++) if (m[i] && !(mask && mask[i])) c++; return c; };

// ---------- 狀態比較 ----------
function aidSame(a, b) {
  if (!a || !b) return !a === !b;
  const pa = a.ptr || {}, pb = b.ptr || {};
  if (gKind(pa) !== gKind(pb)) return false;
  const nums = o => JSON.stringify(o).match(/-?\d+(\.\d+)?/g) || [];
  const na = nums(pa), nb = nums(pb);
  if (na.length !== nb.length) return false;
  return na.every((v, i) => Math.abs(+v - +nb[i]) <= 30);
}
function fpDiff(a, b) {
  if (!a || !b) return 'null';
  if (Math.abs(a.nVis - b.nVis) > 3) return 'nVis:' + a.nVis + '→' + b.nVis;
  for (const k of ['dots', 'nx', 'again', 'title', 'btns']) if (a[k] !== b[k]) return k + ':' + String(a[k]).slice(0, 40) + '→' + String(b[k]).slice(0, 40);
  if (!aidSame(a.aid, b.aid)) return 'aid:' + JSON.stringify(a.aid && a.aid.ptr) + '→' + JSON.stringify(b.aid && b.aid.ptr);
  if (a.top.length !== b.top.length || !a.top.every((p, i) => p.every((v, j) => Math.abs(v - b.top[i][j]) <= .2))) return 'top';
  return '';
}
function fpSame(a, b) {
  if (!a || !b) return false;
  if (a.dots !== b.dots || a.nx !== b.nx || a.again !== b.again || a.title !== b.title || a.btns !== b.btns || Math.abs(a.nVis - b.nVis) > 3) return false;
  if (!aidSame(a.aid, b.aid)) return false;
  if (a.top.length !== b.top.length) return false;
  return a.top.every((p, i) => p.every((v, j) => Math.abs(v - b.top[i][j]) <= .2));
}
// 還沒量過閒置雜訊時（旁白中測試）只比大的狀態：aid、關卡、按鈕、物件數
function fpSameCoarse(a, b) {
  return !!a && !!b && a.dots === b.dots && a.nx === b.nx && a.again === b.again && a.title === b.title && a.btns === b.btns && Math.abs(a.nVis - b.nVis) <= 3 && aidSame(a.aid, b.aid) &&
    a.top.length === b.top.length && a.top.every((p, i) => p.every((v, j) => Math.abs(v - b.top[i][j]) <= .5));
}
const advanced = (a, b) => !!b && (b.nx || b.again || b.title || (a && b.dots !== a.dots));

// ---------- 一個工作者＝一個獨立的瀏覽器分頁 ----------
async function newWorker(browser) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('__dtls')) { localStorage.clear(); sessionStorage.setItem('__dtls', '1'); } } catch (e) { /* ignore */ } });
  await ctx.addInitScript(PROBE);
  const w = { ctx, page: null, cdp: null, errs: [], phase: '' };
  return w;
}
async function newPage(w) {
  if (w.page) { try { await w.page.close(); } catch (e) { /* ignore */ } }
  w.page = await w.ctx.newPage();
  w.cdp = await w.ctx.newCDPSession(w.page);
  w.page.on('pageerror', e => w.errs.push({ phase: w.phase, msg: 'pageerror: ' + e.message }));
  w.page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) w.errs.push({ phase: w.phase, msg: 'console: ' + m.text() }); });
  w.page.on('requestfailed', q => { if (q.url().startsWith('http://127.0.0.1:' + PORT) && !/favicon/.test(q.url())) w.errs.push({ phase: w.phase, msg: 'requestfailed: ' + q.url().split('/').slice(-2).join('/') }); });
}
const ev = (w, f, a) => w.page.evaluate(f, a);
async function goto(w, url) {
  for (let i = 0; i < 3; i++) {
    try { await w.page.goto(url, { waitUntil: 'load', timeout: 30000 }); return true; } catch (e) { if (i === 2) throw e; await sleep(1000); }
  }
}
// 開某一關、等 aid() 出現；回傳 aid 出現的秒數與當下旁白是不是還在唸
// python http.server 同時太多連線會斷（ERR_CONNECTION_RESET）：有檔案沒載到、或遊戲物件不在，就重新載入（最多 5 次）
async function loadLevel(w, L, { maxMs = 70000 } = {}) {
  let t0 = Date.now();
  for (let k = 0; ; k++) {
    const e0 = w.errs.length;
    t0 = Date.now();
    await goto(w, BASE + '?ch=' + L);
    await sleep(800);
    const ok = await ev(w, h => !!(window.G && window.K3 && window[h]), HOOK).catch(() => false);
    const netBad = w.errs.slice(e0).some(e => /requestfailed|ERR_CONNECTION|is not defined/.test(e.msg));
    if (ok && !netBad) break;
    w.errs.splice(e0);
    w.netRetries = (w.netRetries || 0) + 1;
    if (k >= 4) { w.errs.push({ phase: w.phase, msg: '載入五次都有檔案沒載到（伺服器連線被斷）' }); return null; }
    dbg(`L${L} 有檔案沒載到，重新載入`);
    await sleep(800 + Math.random() * 2000);
  }
  while (Date.now() - t0 < maxMs) {
    const s = await ev(w, h => { let a = null; try { a = window[h] && window[h].aid ? window[h].aid() : null; } catch (e) { /* ignore */ } return a ? { aid: a, q: window.__dt.quiet() } : null; }, HOOK).catch(() => null);
    if (s && gKind(s.aid.ptr)) { w.reloads = (w.reloads || 0) + 1; dbg(`L${L} 載入→aid ${((Date.now() - t0) / 1000).toFixed(1)}s`); return { at: +((Date.now() - t0) / 1000).toFixed(1), narrating: s.q.playing || s.q.ms < 400, aid: s.aid }; }
    await sleep(100);
  }
  return null;
}
// 等旁白唸完、1.5 秒沒有新字幕／音效（最多 25 秒）
async function waitQuiet(w, maxMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const q = await ev(w, () => window.__dt.quiet()).catch(() => ({ ms: 0, playing: true }));
    if (!q.playing && q.ms > 1500) { dbg(`等安靜 ${((Date.now() - t0) / 1000).toFixed(1)}s`); return true; }
    await sleep(200);
  }
  return false;
}
async function clipOf(w) {
  const r = await ev(w, () => { const k = window.K3; const e = k && k.v && k.v.el; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  if (!r) return null;
  const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(W, Math.ceil(r.x + r.w)), y1 = Math.min(H, Math.ceil(r.y + r.h));
  return x1 - x > 20 && y1 - y > 20 ? { x, y, width: x1 - x, height: y1 - y } : null;
}
// 量 3 秒閒置：哪些 DOM 本來就一直在變、哪些 3D 物件本來就在動、哪些像素本來就在閃
async function calibrate(w) {
  w.noisyDom = new Set(); w.noisySfx = new Set(); w.noisyAudio = false; w.addNoise = 0;
  w.clip = await clipOf(w);
  const t = await ev(w, () => window.__dt.begin());
  const s = [await snap(w)];
  for (let i = 0; i < 3; i++) { await sleep(900); s.push(await snap(w)); }
  const r = await ev(w, t => ({ s: window.__dt.since(t), m: window.__dt.end('idle') }), t);
  r.s.dom.forEach(k => w.noisyDom.add(k));
  r.s.ev.forEach(e => { if (e[1] === 'sfx') w.noisySfx.add(e[2]); if (e[1] === 'audio') w.noisyAudio = true; });
  w.addNoise = Math.max(r.m.added, r.m.gone);
  w.mask = null;
  if (s[0]) {
    w.mask = new Uint8Array(s[0].w * s[0].h);
    for (let i = 1; i < s.length; i++) for (let j = 0; j < i; j++) orInto(w.mask, dilate(diff(s[j], s[i]), s[0].w, s[0].h));
  }
  w.lastShot = s[s.length - 1];
  w.fp = await ev(w, h => window.__dt.fp(h), HOOK);
  w.dirty = false;
  return { quietBubble: !r.s.ev.some(e => e[1] === 'bubble'), maskPct: w.mask ? +(countOut(w.mask) / w.mask.length * 100).toFixed(1) : null };
}
// 每點一下前：觀察 0.5 秒，確認畫面回穩（沒有新字幕、音效、超出雜訊的 3D 動作）
async function settle(w) {
  for (let i = 0; i < 4; i++) {
    const t = await ev(w, () => window.__dt.begin());
    const a = await snap(w); await sleep(450); const b = await snap(w);
    const last = i === 3;
    const r = await ev(w, ([t, mode]) => ({ s: window.__dt.since(t), m: window.__dt.end(mode) }), [t, last ? 'idle' : 'peek']);
    r.s.dom.forEach(k => w.noisyDom.add(k));
    if (a && b && w.mask) orInto(w.mask, dilate(diff(a, b), a.w, a.h));
    w.lastShot = b;
    const busy = r.s.ev.some(e => e[1] === 'bubble' || e[1] === 'voice' || e[1] === 'sfx') || r.m.moved > 0 || Math.max(r.m.added, r.m.gone) > w.addNoise;
    if (!busy) { if (i) dbg(`回穩重試 ${i} 次`); return true; }
    dbg('還沒回穩', JSON.stringify({ ev: r.s.ev.map(e => e[1] + ':' + e[2]).slice(0, 4), m: r.m, add: w.addNoise }));
    if (last) { r.s.ev.forEach(e => { if (e[1] === 'sfx') w.noisySfx.add(e[2]); if (e[1] === 'audio') w.noisyAudio = true; }); w.addNoise = Math.max(w.addNoise, r.m.added, r.m.gone); return false; }
    await sleep(600);
  }
  return false;
}
// 下手（act）以後 tail 毫秒內有沒有反應
async function observe(w, act, tail = 1000) {
  const base = w.lastShot;
  const t = await ev(w, () => window.__dt.begin());
  const at = await act();
  const end = Date.now() + tail, shots = [];
  do { shots.push(await snap(w)); } while (Date.now() < end);
  const r = await ev(w, t => ({ s: window.__dt.since(t), m: window.__dt.end('post') }), t);
  const why = [];
  const sfx = [...new Set(r.s.ev.filter(e => e[1] === 'sfx').map(e => e[2]))];
  const sfxNew = sfx.filter(n => !w.noisySfx.has(n));
  if (sfxNew.length) why.push('音效:' + sfxNew.join('/'));
  if (r.s.ev.some(e => e[1] === 'bubble')) why.push('字幕');
  if (r.s.ev.some(e => e[1] === 'voice')) why.push('配音');
  if (!w.noisyAudio && !sfxNew.length && r.s.ev.some(e => e[1] === 'audio')) why.push('聲音');
  const dom = r.s.dom.filter(k => !w.noisyDom.has(k));
  if (dom.length) why.push('DOM×' + dom.length);
  if (r.m.moved > 0 || Math.max(r.m.added, r.m.gone) > w.addNoise * 1.5) why.push('3D×' + (r.m.moved + Math.max(0, r.m.added - w.addNoise)));
  let px = 0;
  if (base && w.mask) for (const s of shots) px = Math.max(px, countOut(diff(base, s), w.mask));
  const pxThr = base ? Math.max(150, base.w * base.h * .0015) : Infinity;
  if (px > pxThr) why.push('像素' + px);
  return { at, react: why.length > 0, why, sfx, px };
}
async function fpNow(w) { return ev(w, h => window.__dt.fp(h), HOOK); }
async function fresh(w, L) {
  const ld = await loadLevel(w, L);
  if (!ld) return null;
  await waitQuiet(w);
  const c = await calibrate(w);
  return { ...ld, ...c };
}
// aid 手勢測試：過（答對／進下一步）、有改變、有反應、沒反應
async function aidTest(w, ptr, dx, dy, { rapid = false, early = false } = {}) {
  const fp0 = w.fp;
  const o = await observe(w, async () => {
    if (!rapid) return doGesture(w, ptr, dx, dy);
    const p = ptr.tap; for (let i = 0; i < 3; i++) { await tap(w, p.x, p.y, 50); await sleep(90); }
    return { x: p.x, y: p.y };
  }, 1300);
  await sleep(500);
  const fp1 = await fpNow(w);
  const ok = o.sfx.includes('ok') || o.sfx.includes('win');
  const pass = ok || advanced(fp0, fp1) || !aidSame(fp0.aid, fp1.aid);
  const changed = early ? !fpSameCoarse(fp0, fp1) : !fpSame(fp0, fp1);
  // 旁白中測試還沒量雜訊，分不出「有反應」和「沒反應」，只看有沒有過
  const outcome = pass ? 'pass' : changed ? 'state' : early ? 'nopass' : o.react ? 'react' : 'dead';
  if (pass || changed) w.dirty = true;
  return { dx, dy, at: o.at, outcome, why: o.why };
}
const OUTC = { pass: '過', state: '有改變', react: '有反應', dead: '沒反應', nopass: '沒過', skip: '略過' };
const rank = o => ({ pass: 3, state: 2, react: 1, dead: 0 }[o] ?? -1);

// ---------- 一關 ----------
async function scanLevel(w, L, TX) {
  const res = { L, title: (TX['c' + L + '.title'] || {}).t || '', notes: [], errors: [], grid: [], aidTests: [], buttons: [] };
  const t0 = Date.now();
  w.errs = []; w.reloads = 0; w.netRetries = 0;
  await newPage(w);
  // 1. 旁白還在唸就照答案點（aid 剛出現）
  w.phase = 'early';
  const ld = await loadLevel(w, L);
  if (!ld) { res.notes.push('等了 70 秒都沒進到可以操作的階段（aid() 一直是 null）'); res.errors = w.errs; return res; }
  res.aidAt = ld.at; res.narratingAtAid = ld.narrating; res.gesture = gKind(ld.aid.ptr); res.aidPtr = ld.aid.ptr;
  {
    w.noisyDom = new Set(); w.noisySfx = new Set(); w.noisyAudio = false; w.addNoise = 0; w.clip = await clipOf(w); w.mask = null; w.lastShot = null;
    w.fp = await fpNow(w);
    const r = await aidTest(w, ld.aid.ptr, 0, 0, { early: true });
    res.early = { ...r, narrating: ld.narrating };
    log(`L${L} 旁白中照答案點：${OUTC[r.outcome]}（${r.why.join(' ') || '—'}）`);
  }
  // 2. 重新載入、等旁白唸完、量閒置雜訊
  w.phase = 'calibrate';
  let fr = await fresh(w, L);
  if (!fr) { res.notes.push('第二次載入等不到可以操作的階段'); res.errors = w.errs; return res; }
  res.maskPct = fr.maskPct;
  res.buttons = await ev(w, () => window.__dt.buttons());
  // 重新載入的額度：撒點 45 次、點歪測試另外 40 次（連連看這種每點一下都會選取東西的關，才不會把點歪測試的額度用光）
  let budget = w.reloads + 45;
  const ensure = async () => {
    if (!w.dirty) return true;
    if (w.reloads > budget) return false;
    fr = await fresh(w, L);
    return !!fr;
  };
  // 3. 撒點
  w.phase = 'grid';
  const clip = w.clip;
  if (clip) {
    const pts = [];
    for (let y = clip.y + STEP / 2; y < clip.y + clip.height; y += STEP) for (let x = clip.x + STEP / 2; x < clip.x + clip.width; x += STEP) pts.push({ x: Math.round(x), y: Math.round(y) });
    for (const p of pts) {
      if (!(await ensure())) { res.notes.push(`撒點時重新載入超過 45 次（每點一下都會改變狀態），剩下 ${pts.length - res.grid.length} 格沒點`); break; }
      await settle(w);
      const what = await ev(w, ([x, y]) => window.__dt.what(x, y), [p.x, p.y]);
      const o = await observe(w, async () => { await tap(w, p.x, p.y); return p; }, 1000);
      await sleep(300);
      const fp1 = await fpNow(w);
      if (!fpSame(w.fp, fp1)) { dbg('狀態變了', fpDiff(w.fp, fp1)); if (o.react) w.dirty = true; else w.fp = fp1; }
      res.grid.push({ x: p.x, y: p.y, on: what.on, el: what.el || '', react: o.react, why: o.why, changed: !!w.dirty });
      dbg(`(${p.x},${p.y}) ${what.on} ${o.react ? '有' : '無'} ${o.why.join(' ')}${w.dirty ? ' →重載' : ''}`);
    }
  } else res.notes.push('找不到 3D 畫面（.k3-v），沒撒點');
  const red = res.grid.filter(g => !g.react);
  log(`L${L} 撒點 ${res.grid.length} 格：紅 ${red.length}（點到東西 ${red.filter(g => g.on === 'obj' || g.on === 'dom').length}）`);
  // 4. 點歪測試：正中間、8 方向 × 20／30px、連點
  w.phase = 'aid';
  budget = w.reloads + 40;
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const plan = [[0, 0]];
  for (const r of [20, 30]) for (const [a, b] of dirs) { const n = Math.hypot(a, b); plan.push([Math.round(a / n * r), Math.round(b / n * r)]); }
  for (const [dx, dy] of plan) {
    for (let k = 0; k < 2; k++) {
      if (!(await ensure())) break;
      await settle(w);
      const a = (await fpNow(w)).aid;
      if (!a || !gKind(a.ptr)) { w.dirty = true; continue; }     // 這時候剛好不能操作：重新載入再試一次
      res.aidTests.push(await aidTest(w, a.ptr, dx, dy));
      break;
    }
  }
  if (res.gesture === 'tap' && (await ensure())) {
    await settle(w);
    const a = (await fpNow(w)).aid;
    if (a && a.ptr && a.ptr.tap) {
      const e0 = w.errs.length;
      const r = await aidTest(w, a.ptr, 0, 0, { rapid: true });
      res.rapid = { ...r, newErrors: w.errs.slice(e0).map(e => e.msg) };
    }
  }
  const center = res.aidTests.find(t => !t.dx && !t.dy);
  res.center = center ? center.outcome : null;
  log(`L${L} 點歪測試：正中間 ${center ? OUTC[center.outcome] : '—'}；` + [20, 30].map(r => r + 'px ' + res.aidTests.filter(t => Math.round(Math.hypot(t.dx, t.dy)) === r).map(t => OUTC[t.outcome][0]).join('')).join('、'));
  // 5. 熱點圖
  w.phase = 'shot';
  if (w.dirty) await ensure(); else await settle(w);
  const marks = [];
  for (const g of res.grid) {
    if (g.react) marks.push({ x: g.x, y: g.y, color: '#16a34a', size: 11 });
    else if (g.on === 'obj' || g.on === 'dom') marks.push({ x: g.x, y: g.y, color: '#dc2626', size: 13 });
    else marks.push({ x: g.x, y: g.y, color: '#f87171', size: 8, alpha: .75 });
  }
  const cr = rank(res.center);
  for (const t of res.aidTests) {
    if (!t.at) continue;
    if (!t.dx && !t.dy) { marks.push({ x: t.at.x, y: t.at.y, color: '#2563eb', size: 26, ring: true, line: t.at.to }); continue; }
    if (rank(t.outcome) >= cr) marks.push({ x: t.at.x, y: t.at.y, color: '#16a34a', size: 15, ring: true });
    else if (t.outcome === 'dead') marks.push({ x: t.at.x, y: t.at.y, color: '#a21caf', size: 14 });
    else marks.push({ x: t.at.x, y: t.at.y, color: '#ea580c', size: 14 });
  }
  const off = res.aidTests.filter(t => t.dx || t.dy), offBad = off.filter(t => rank(t.outcome) < cr);
  const dot = c => `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c};vertical-align:-1px"></span>`;
  const ring = c => `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;border:2.5px solid ${c};vertical-align:-2px;box-sizing:border-box"></span>`;
  const legend = `<b>第 ${L} 關 ${res.title}</b>（要${GNAME[res.gesture] || '?'}）<br>` +
    `${dot('#16a34a')} 有反應 ${res.grid.length - red.length}　${dot('#dc2626')} 點到東西沒反應 ${red.filter(g => g.on === 'obj' || g.on === 'dom').length}　${dot('#f87171')} 空白沒反應 ${red.filter(g => !(g.on === 'obj' || g.on === 'dom')).length}<br>` +
    `${ring('#2563eb')} 答案正中間：${OUTC[res.center] || '—'}　點歪 ${off.length} 次：${ring('#16a34a')} 一樣 ${off.length - offBad.length}　${dot('#ea580c')} 沒過 ${offBad.filter(t => t.outcome !== 'dead').length}　${dot('#a21caf')} 沒反應 ${offBad.filter(t => t.outcome === 'dead').length}<br>` +
    `旁白還在唸就點：${OUTC[res.early.outcome]}${res.rapid ? '　連點三下：' + OUTC[res.rapid.outcome] : ''}`;
  await ev(w, ([m, l]) => window.__dt.overlay(m, l), [marks, legend]);
  await sleep(150);
  const f = path.join(OUT, 'deadtap-L' + String(L).padStart(2, '0') + '.png');
  await w.page.screenshot({ path: f, caret: 'initial' });
  res.shot = path.relative(ROOT, f);
  res.reloads = w.reloads; res.netRetries = w.netRetries || 0; res.sec = Math.round((Date.now() - t0) / 1000);
  res.errors = w.errs;
  return res;
}

// ---------- 亂點（gremlins 的做法，真觸控） ----------
async function monkey(w) {
  const res = { sec: MONKEY_SEC, actions: 0, errors: [], stuck: [], levels: [], shots: [] };
  w.errs = [];
  await newPage(w);
  w.phase = 'monkey';
  await goto(w, BASE);
  const vclip = { x: 0, y: 0, width: W, height: H };
  const smallSnap = async () => {
    if (!PNG) return null;
    const r = await withTO(w.cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...vclip, scale: .5 / DPR }, captureBeyondViewport: false }), 8000, '截圖');
    const p = PNG.sync.read(Buffer.from(r.data, 'base64')); return { w: p.width, h: p.height, d: p.data };
  };
  const t0 = Date.now();
  let prev = await smallSnap(), lastChange = Date.now(), stuckOn = false, lastShotT = 0, avoid = [], targets = [], lastScan = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const inAvoid = (x, y) => avoid.some(r => x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 6 && y <= r.y + r.h + 6);
  while (Date.now() - t0 < MONKEY_SEC * 1000) {
    if (Date.now() - lastScan > 1500) {
      lastScan = Date.now();
      const s = await withTO(ev(w, () => {
        const box = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
        const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).visibility !== 'hidden'; };
        return {
          avoid: ['#homeBtn', '#sndBtn'].map(s => document.querySelector(s)).filter(Boolean).filter(vis).map(box),
          targets: [...document.querySelectorAll('button, .k3-btn, .dr-base, .dr-shot, .drag, .holdbtn')].filter(vis).filter(e => !['homeBtn', 'sndBtn'].includes(e.id)).map(box),
          lv: [...document.querySelectorAll('#dots i')].findIndex(i => i.classList.contains('cur')),
          end: !!document.querySelector('#again'),
        };
      }), 5000, 'evaluate').catch(() => null);
      if (s) {
        avoid = s.avoid; targets = s.targets;
        const lvNow = s.end ? 'end' : s.lv + 1;
        if (!res.levels.length || res.levels[res.levels.length - 1].lv !== lvNow) res.levels.push({ lv: lvNow, t: Math.round((Date.now() - t0) / 1000) });
      }
    }
    let x, y;
    if (targets.length && Math.random() < .3) { const r = targets[Math.floor(Math.random() * targets.length)]; x = r.x + r.w / 2 + rnd(-20, 20); y = r.y + r.h / 2 + rnd(-20, 20); }
    else { do { x = rnd(8, W - 8); y = rnd(60, H - 8); } while (inAvoid(x, y)); }
    x = Math.max(1, Math.min(W - 1, x)); y = Math.max(1, Math.min(H - 1, y));
    const k = Math.random();
    try {
      if (k < .55) await tap(w, x, y, rnd(30, 120));
      else if (k < .75) { const a = rnd(0, Math.PI * 2), d = rnd(40, 220); await drag(w, { x, y }, { x: Math.max(1, Math.min(W - 1, x + Math.cos(a) * d)), y: Math.max(1, Math.min(H - 1, y + Math.sin(a) * d)) }, 10); }
      else if (k < .92) await hold(w, x, y, rnd(300, 1800));
      else { for (let i = 0; i < 4; i++) { await tap(w, x + rnd(-6, 6), y + rnd(-6, 6), 40); await sleep(60); } }
      res.actions++;
    } catch (e) { res.touchFail = (res.touchFail || 0) + 1; try { await withTO(tEnd(w), 3000); } catch (e2) { /* ignore */ } await sleep(500); }
    await sleep(rnd(80, 400));
    if (Date.now() - lastShotT > 1000) {
      lastShotT = Date.now();
      const cur = await smallSnap().catch(() => null);
      if (!cur) { prev = null; lastShotT = Date.now(); continue; }
      const n = prev && cur ? countOut(diff(prev, cur)) : 999;
      if (n > 30) { lastChange = Date.now(); stuckOn = false; }
      prev = cur;
      if (!stuckOn && Date.now() - lastChange >= 20000) {
        stuckOn = true;
        const f = path.join(OUT, 'deadtap-monkey-stuck-' + (res.stuck.length + 1) + '.png');
        await withTO(w.page.screenshot({ path: f, caret: 'initial' }), 15000).catch(() => {});
        const lv = res.levels.length ? res.levels[res.levels.length - 1].lv : '?';
        res.stuck.push({ t: Math.round((Date.now() - t0) / 1000), lv, shot: path.relative(ROOT, f) });
        log(`亂點：第 ${lv} 關 20 秒畫面沒變`);
      }
    }
  }
  const f = path.join(OUT, 'deadtap-monkey-end.png');
  await withTO(w.page.screenshot({ path: f, caret: 'initial' }), 15000).catch(() => {});
  res.shots.push(path.relative(ROOT, f));
  res.errors.push(...w.errs.map(e => ({ msg: e.msg })));
  return res;
}

// ---------- 給家長看的摘要 ----------
function region(pts, clip) {
  if (!pts.length || !clip) return '';
  const cnt = {};
  for (const p of pts) {
    const cx = (p.x - clip.x) / clip.width, cy = (p.y - clip.y) / clip.height;
    const k = (cy < 1 / 3 ? '上' : cy < 2 / 3 ? '中' : '下') + (cx < 1 / 3 ? '左' : cx < 2 / 3 ? '中' : '右');
    cnt[k] = (cnt[k] || 0) + 1;
  }
  const NM = { 上左: '左上', 上中: '上方', 上右: '右上', 中左: '左邊', 中中: '正中間', 中右: '右邊', 下左: '左下', 下中: '下方', 下右: '右下' };
  return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => NM[k] + ' ' + n + ' 格').join('、');
}
// 按鈕的名字：去掉注音、鍵帽符號；搖桿、拍照鈕直接叫名字
const bName = b => /dr-base/.test(b.el) ? '搖桿' : /dr-shot/.test(b.el) ? '拍照鈕' : (b.txt || '').replace(/[\u3100-\u312F\u02CA\u02C7\u02CB\u02D9␣]/g, '') || b.el;
function dirName(dx, dy) {
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return { 0: '右', 1: '右下', 2: '下', 3: '左下', 4: '左', '-4': '左', '-3': '左上', '-2': '上', '-1': '右上' }[a];
}
function summarize(R) {
  const L = [];
  const title = R.title || SLUG;
  L.push(`# 《${title}》點了沒反應檢查`, '');
  L.push(`${R.when.slice(0, 10)}｜手機直式 375×812、真的手指觸控、旁白照常唸（沒有加速）｜每 ${STEP}px 點一下，1 秒內有任何動靜就算有反應。`, '');
  // 結論
  const lv = R.levels.filter(l => l.grid);
  const problems = [];
  for (const l of lv) {
    const off = l.aidTests.filter(t => t.dx || t.dy), cr = rank(l.center);
    const offBad = off.filter(t => rank(t.outcome) < cr);
    const deadObj = l.grid.filter(g => !g.react && (g.on === 'obj' || g.on === 'dom'));
    l._offBad = offBad; l._deadObj = deadObj;
    if (l.center === 'dead') problems.push(`第 ${l.L} 關照答案正中間${GNAME[l.gesture]}也沒反應`);
    if (l.early && cr === 3 && rank(l.early.outcome) < 3) problems.push(`第 ${l.L} 關旁白還在唸的時候${GNAME[l.gesture]}不算`);
    if (offBad.length >= 4) problems.push(`第 ${l.L} 關手指偏一點就不算（${offBad.length}/${off.length} 次）`);
  }
  const small = new Map(), blocked = new Map();
  for (const l of lv) for (const b of l.buttons) {
    const k = b.el + '|' + b.w + 'x' + b.h;
    if (b.small) { const o = small.get(k) || { ...b, L: [] }; o.L.push(l.L); small.set(k, o); }
    if (b.blocked || b.partly) { const o = blocked.get(b.el) || { ...b, L: [] }; o.L.push(l.L); blocked.set(b.el, o); }
  }
  L.push('## 結論', '');
  if (!problems.length && !blocked.size) L.push('- 沒有發現「照答案點也不算」或「按鈕被擋住」的大問題。');
  problems.forEach(p => L.push('- ' + p));
  if (blocked.size) L.push(`- 有 ${blocked.size} 個按鈕的中心點被別的圖層蓋住（點下去可能沒反應）。`);
  if (small.size) L.push(`- 有 ${small.size} 個按鈕比孩子的手指（44px）小。`);
  L.push('');
  L.push('## 每一關', '');
  L.push('| 關 | 要做的事 | 撒點：紅／全部（點到東西沒反應） | 答案正中間 | 點歪 20／30px 不一樣的 | 旁白還在唸就點 | 連點三下 |', '|---|---|---|---|---|---|---|');
  for (const l of R.levels) {
    if (!l.grid) { L.push(`| ${l.L} ${l.title} | — | ${l.notes.join('；')} | | | | |`); continue; }
    const red = l.grid.filter(g => !g.react).length;
    L.push(`| ${l.L} ${l.title} | ${GNAME[l.gesture] || '?'} | ${red}／${l.grid.length}（${l._deadObj.length}） | ${OUTC[l.center] || '—'} | ${l._offBad.length ? l._offBad.length + '／' + l.aidTests.filter(t => t.dx || t.dy).length : '都一樣'} | ${l.early ? OUTC[l.early.outcome] : '—'} | ${l.rapid ? OUTC[l.rapid.outcome] + (l.rapid.newErrors.length ? '（有錯誤）' : '') : '—'} |`);
  }
  L.push('', '「過」＝答對或進到下一步；「有改變」＝東西被動到但還沒過；「有反應」＝有聲音、動畫或字，但狀態沒變；「沒反應」＝什麼都沒發生。', '');
  L.push('## 哪裡點了沒反應、建議怎麼改', '');
  for (const l of lv) {
    const items = [];
    const g = GNAME[l.gesture];
    const deadEmpty = l.grid.filter(x => !x.react && !(x.on === 'obj' || x.on === 'dom'));
    if (l.center === 'dead') items.push(`照答案的位置${g}完全沒反應（真的手指觸控；舊的自動試玩用滑鼠點，抓不到這種情況）。可能是觸控和滑鼠的處理不一樣，或要${g}的時間／距離不夠。建議：檢查這關的 pointer 事件在觸控下有沒有被取消（touch-action、setPointerCapture），${l.gesture === 'hold' ? '按住的判定時間縮短一點' : l.gesture === 'drag' ? '拖曳的距離門檻放寬' : '點的判定範圍放大'}。`);
    if (l.early && rank(l.center) === 3 && rank(l.early.outcome) < 3) items.push(`旁白還在唸的時候${g}${l.early.outcome === 'dead' ? '沒有任何反應' : '不算'}，要等唸完才行。孩子通常一聽到就動手。建議：唸題目的時候就接受操作，或在唸完前把東西變灰、加「等一下」的動畫，讓孩子知道還不能點。`);
    if (l._offBad.length) {
      const by = {};
      l._offBad.forEach(t => { const r = Math.round(Math.hypot(t.dx, t.dy)); (by[r] = by[r] || []).push(dirName(t.dx, t.dy) + (t.outcome === 'dead' ? '（沒反應）' : '（沒過）')); });
      const c0 = (l.aidTests.find(t => !t.dx && !t.dy) || {}).at;
      const stick = c0 && l.buttons.find(b => /dr-base/.test(b.el) && c0.x >= b.x && c0.x <= b.x + b.w && c0.y >= b.y && c0.y <= b.y + b.h);
      const fix = stick ? `答案點在搖桿（${stick.w}px 的圓）邊緣，手指再往外一點就落在圓外。建議：搖桿的感應範圍比畫出來的圓大一圈（外圍再多 30px 透明感應區），推到圓外也照樣算推到底。`
        : `建議：把${l.gesture === 'drag' ? '可以抓起來' : '可以點'}的範圍做成比東西大一圈的隱形判定區（半徑至少 30px），${l.gesture === 'drag' ? '放下的目標也放寬' : '點到附近就算'}。`;
      items.push(`手指點歪一點就不算：${Object.entries(by).map(([r, a]) => '偏 ' + r + 'px 往' + a.join('、')).join('；')}。${fix}`);
    }
    if (l._deadObj.length) {
      const doms = [...new Set(l._deadObj.filter(x => x.on === 'dom').map(x => x.el))];
      // 答案是畫面上的按鈕（不是 3D 物件）：3D 裡的東西點了沒反應，提示孩子去按按鈕
      const c1 = (l.aidTests.find(t => !t.dx && !t.dy) || {}).at;
      const ansBtn = c1 && l.buttons.find(b => !/#(homeBtn|rstBtn|sndBtn)/.test(b.el) && c1.x >= b.x && c1.x <= b.x + b.w && c1.y >= b.y && c1.y <= b.y + b.h);
      const tip = ansBtn ? `這關的答案是${/dr-base/.test(ansBtn.el) ? '' : '按鈕'}「${bName(ansBtn)}」，3D 畫面裡的東西點了沒反應；孩子常會先去點畫面裡的東西，建議點到時讓按鈕發光、說「${g}${/dr-base/.test(ansBtn.el) ? '搖桿' : '下面的按鈕'}」。`
        : l.gesture === 'drag' || l.gesture === 'hold' ? `這關要${g}，孩子常常先點一下：建議點一下也給回饋（東西晃一下、出聲、說「${g}它」）。`
        : '建議：不是答案的東西點了也要有一點回饋（晃一下、輕輕的聲音），孩子才知道有點到。';
      items.push(`點到畫面上的東西卻沒反應 ${l._deadObj.length} 格（多在${region(l._deadObj, l.clip)}）${doms.length ? '，其中點到的 DOM：' + doms.slice(0, 4).map(d => '`' + d + '`').join('、') : ''}。${tip}`);
    }
    if (deadEmpty.length > l.grid.length * .6) items.push(`空白的地方幾乎都沒反應（${deadEmpty.length} 格），這通常沒關係；如果孩子常點空白，可以點空白時讓答案發光提示。`);
    if (l.rapid && (l.rapid.newErrors.length || rank(l.rapid.outcome) < rank(l.center))) items.push(`連點三下${l.rapid.newErrors.length ? '出現錯誤：' + l.rapid.newErrors.slice(0, 2).join('；') : '反而沒過（' + OUTC[l.rapid.outcome] + '）'}。建議：答對後馬上鎖住，重複的點擊不要再算。`);
    const bb = l.buttons.filter(b => b.blocked || b.partly);
    if (bb.length) items.push('按鈕被擋住：' + bb.map(b => `\`${b.el}\`「${bName(b)}」${b.blocked ? '中心被 `' + b.by + '` 蓋住' : '邊角被蓋住'}`).join('、') + '。建議：上面那層加 `pointer-events:none`，或把按鈕的 z-index 調高。');
    l.notes.forEach(n => items.push('（測試備註）' + n));
    if (l.errors.length) items.push(`console 錯誤 ${l.errors.length} 則：${[...new Set(l.errors.map(e => e.msg))].slice(0, 3).join('；')}`);
    L.push(`### 第 ${l.L} 關 ${l.title}（要${g}）`, '');
    if (!items.length) L.push('- 沒問題：答案點正中間和點歪都算，點到東西都有反應。');
    items.forEach(s => L.push('- ' + s));
    L.push('', `熱點圖：\`${l.shot}\``, '');
  }
  L.push('## 按鈕', '');
  if (!small.size && !blocked.size) L.push('- 每個按鈕都夠大、沒被擋住。');
  for (const b of small.values()) L.push(`- 太小：\`${b.el}\`「${bName(b)}」 ${b.w}×${b.h}px（第 ${b.L.join('、')} 關）${b.tiny ? '，連 WCAG 最低的 24px 都不到' : ''}。建議放大到 44×44 以上，或加透明的 padding 讓可以點的範圍變大。`);
  for (const b of blocked.values()) L.push(`- 被擋住：\`${b.el}\`「${bName(b)}」（第 ${b.L.join('、')} 關）${b.blocked ? '中心被 `' + b.by + '` 蓋住' : '中心可以點，但邊角被蓋住'}。`);
  L.push('');
  if (R.monkey) {
    const m = R.monkey;
    L.push('## 亂點測試', '');
    L.push(`- 從封面開始，用手指亂點、亂拖、亂按住 ${m.sec} 秒，一共 ${m.actions} 下；走到：${m.levels.map(x => x.lv === 'end' ? '結尾' : x.lv === 0 ? '封面' : '第 ' + x.lv + ' 關').join(' → ') || '—'}。`);
    L.push(m.stuck.length ? `- 畫面 20 秒完全沒變（可能卡住）${m.stuck.length} 次：` + m.stuck.map(s => `第 ${s.lv} 關（${s.t} 秒，\`${s.shot}\`）`).join('、') : '- 沒有 20 秒畫面不動的卡住狀態。');
    const errs = [...new Set(m.errors.map(e => e.msg))];
    L.push(errs.length ? `- console 錯誤 ${errs.length} 種：` + errs.slice(0, 6).map(e => '`' + e.slice(0, 160) + '`').join('；') : '- 沒有 console 錯誤。');
    L.push('');
  }
  L.push('## 怎麼看熱點圖', '');
  L.push('- 綠點＝點了有反應；紅點＝點到東西（或按鈕）卻沒反應；淡紅小點＝點到空白、地板沒反應。');
  L.push('- 藍圈＝答案正中間（拖曳會畫一條線到放下的地方）；綠圈＝點歪也一樣算；橘點＝點歪有反應但沒過；紫點＝點歪就完全沒反應。');
  L.push(`- 原始資料：\`${path.relative(ROOT, path.join(OUT, 'deadtap-results.json'))}\`。`);
  return L.join('\n') + '\n';
}

// ---------- 主程式 ----------
// --resummarize：不重跑，只用現有的 deadtap-results.json 重寫 deadtap-summary.md
if (flag('--resummarize')) {
  const R0 = JSON.parse(fs.readFileSync(path.join(OUT, 'deadtap-results.json'), 'utf8'));
  fs.writeFileSync(path.join(OUT, 'deadtap-summary.md'), summarize(R0));
  log('重寫：' + path.relative(ROOT, path.join(OUT, 'deadtap-summary.md')));
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const R = { game: GAME, hook: HOOK, when: new Date().toISOString(), viewport: `${W}x${H}@${DPR}`, step: STEP, levels: [], monkey: null };
// 只跑某幾關（--levels）時，其他關沿用上次的結果
if (LEVEL_ARG || ONLY_MONKEY) {
  try {
    const old = JSON.parse(fs.readFileSync(path.join(OUT, 'deadtap-results.json'), 'utf8'));
    if (old.game === GAME) {
      const run = ONLY_MONKEY ? [] : LEVEL_ARG.split(',').map(Number);
      R.levels = (old.levels || []).filter(l => !run.includes(l.L));
      if (!MONKEY) R.monkey = old.monkey || null;
    }
  } catch (e) { /* 沒有舊結果 */ }
}
let TX = {}, nCh = 10;
{
  const w = await newWorker(browser); await newPage(w);
  await goto(w, BASE + '?ch=1');
  await sleep(1500);
  const info = await ev(w, () => ({ tx: window.TX || {}, n: document.querySelectorAll('#dots i').length, title: document.title }));
  TX = info.tx; nCh = info.n || 10; R.title = info.title;
  await w.ctx.close();
}
const levels = LEVEL_ARG ? LEVEL_ARG.split(',').map(Number).filter(Boolean) : Array.from({ length: nCh }, (_, i) => i + 1);
if (!ONLY_MONKEY) {
  log(`${GAME}（${R.title}）：${levels.length} 關，${Math.min(WORKERS, levels.length)} 個分頁同時跑`);
  const queue = levels.slice();
  let wi = 0;
  const work = async () => {
    await sleep(wi++ * 5000);                      // 錯開啟動，免得同時打爆靜態伺服器
    const w = await newWorker(browser);
    for (let L; (L = queue.shift());) {
      try { const r = await scanLevel(w, L, TX); r.clip = w.clip; R.levels.push(r); }
      catch (e) { R.levels.push({ L, title: (TX['c' + L + '.title'] || {}).t || '', notes: ['腳本出錯：' + e.message], errors: w.errs }); log(`L${L} 出錯`, e.message); }
      R.levels.sort((a, b) => a.L - b.L);
      fs.writeFileSync(path.join(OUT, 'deadtap-results.json'), JSON.stringify(R, null, 1));
    }
    await w.ctx.close();
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, levels.length) }, work));
}
if (MONKEY) {
  log(`亂點 ${MONKEY_SEC} 秒…`);
  const w = await newWorker(browser);
  R.monkey = await monkey(w);
  await w.ctx.close();
  log(`亂點：${R.monkey.actions} 下，卡住 ${R.monkey.stuck.length} 次，錯誤 ${R.monkey.errors.length} 則`);
}
await browser.close();
R.levels.sort((a, b) => a.L - b.L);
fs.writeFileSync(path.join(OUT, 'deadtap-results.json'), JSON.stringify(R, null, 1));
if (R.levels.length || R.monkey) fs.writeFileSync(path.join(OUT, 'deadtap-summary.md'), summarize(R));
log('完成：' + path.relative(ROOT, path.join(OUT, 'deadtap-summary.md')));
