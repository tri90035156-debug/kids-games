// 《空拍機小飛手》（2026-11-26 新遊戲；設計書 設計.md）：先組一台黏土空拍機，再用實驗看懂它怎麼飛，最後拿遙控器一關多學一個動作。
// 共用引擎 engine.js（封面、標題卡、?ch=N、重來鈕、字幕泡泡＋配音），3D 用 kit3d.js，模型在 drone3d.js（DR），飛行在 fly.js（FLY）。十關手勢：
// 1 拖馬達到手臂  2 點同色的馬達裝螺旋槳  3 連連看（零件→工作）  4 猜，再按住讓螺旋槳越轉越快  5 猜，再點開關
// 6 點兩個要轉快的馬達  7 按住電源鈕配對＋左搖桿上下  8 右搖桿前後左右穿圈  9 左搖桿轉身＋拍照  10 兩支搖桿出任務  結尾自由飛
// 測試：?ch=N&fast=1、?fin=1；console：__dr.win()、__dr.aid()、__k.meshes()。
(() => {
  'use strict';
  const { $, stage, Z, say, sleep, shuffle, FAST } = G;
  const K = K3, { T } = K;
  const sfx = n => G.sfx(n);
  const note = i => G.note && G.note(i);
  const BG = 0xF7F0E4, SKY = 0xE4EEEC;
  K.init({ bg: BG, ground: 0xF3E8D6 });
  // 3D 畫面鋪滿整頁（2026-12-05：不要框框）。畫布用 CSS 固定在整個視窗（game.css），這裡只在「畫的那一下」把鏡頭往外延伸：
  // 原來 .k3 那一塊看到的東西一模一樣，四周多畫出來。畫完就還原，所以取景、點選、標籤位置都照舊，共用的 kit3d.js／space.js 不用改。
  (function bleed() {
    const sc = K.scene; if (!K.ok || !sc) return;
    const sz = new T.Vector2();
    sc.onBeforeRender = (r, s, cam, rt) => {
      const el = K.v.el;
      if (rt || cam !== K.cam || !el.isConnected) return;
      const c = r.domElement, W = c.clientWidth, H = c.clientHeight, b = el.getBoundingClientRect();
      if (!W || !H || !b.width || !b.height) return;
      r.getSize(sz);
      if (sz.x !== W || sz.y !== H) r.setSize(W, H, false);
      r.setViewport(0, 0, W, H);   // space.js 每一格都會把畫的範圍設回 .k3 那一塊，這裡改回整個視窗
      const cr = c.getBoundingClientRect();
      cam.setViewOffset(b.width, b.height, cr.left - b.left, cr.top - b.top, W, H);
    };
    sc.onAfterRender = (r, s, cam) => { if (cam.view && cam.view.enabled) cam.clearViewOffset(); };
  })();
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const W = (o, k = 150, d = 7) => K.wrap(o, k, d);
  const PT = () => K.portrait();
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  let winStep = null, aid = null;
  // 每關結束要拿掉的事件
  let offs = [];
  const listen = (t, ev, f, o) => { t.addEventListener(ev, f, o); offs.push(() => t.removeEventListener(ev, f, o)); };
  const cleanup = () => { offs.forEach(f => f()); offs = []; };
  // 3D 東西、DOM 元素在頁面上的座標（自動試玩用）
  const scr = (o, dy = 0) => { const q = K.sp(K.pos(o).add(V(0, dy, 0))), r = K.v.el.getBoundingClientRect(); return { x: Math.round(r.left + q.x), y: Math.round(r.top + q.y) }; };
  const ctr = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; };
  // 搖桿上某一點（x、y：-1～1，往上推＝y 正）
  const stickPt = (side, x, y) => { const st = side === 'L' ? FLY.s.L : FLY.s.Rs; const r = st.base.getBoundingClientRect(), R = r.width / 2; return { x: Math.round(r.left + R + x * R * .6), y: Math.round(r.top + R - y * R * .6) }; };
  // 15 秒沒動作＝重講要做的事＋示範
  function coach(goal, demo) {
    let last = performance.now(), off = null;
    const act = () => { last = performance.now(); if (off) { off(); off = null; } };
    addEventListener('pointerdown', act, true); addEventListener('keydown', act, true);
    const iv = setInterval(() => {
      const s = FLY.s;
      if (s && Math.abs(s.in.lx) + Math.abs(s.in.ly) + Math.abs(s.in.rx) + Math.abs(s.in.ry) > .05) last = performance.now();
      if (performance.now() - last < 15000) return;
      last = performance.now();
      const g = typeof goal === 'function' ? goal() : goal;
      if (g) say(g);
      if (demo) { if (off) off(); off = demo(); setTimeout(() => { if (off) { off(); off = null; } }, 4000); }
    }, 1000);
    return () => { clearInterval(iv); removeEventListener('pointerdown', act, true); removeEventListener('keydown', act, true); if (off) off(); };
  }
  const stickHint = side => () => { const s = FLY.s; if (!s) return null; const el = (side === 'L' ? s.L : s.Rs).el; el.classList.add('hint'); return () => el.classList.remove('hint'); };
  let wrong = 0, hints = [];
  const clearHints = () => { hints.forEach(K.haloOff); hints = []; wrong = 0; };

  // ---------- 小圖示 ----------
  const ICON = {
    up: '<svg viewBox="0 0 40 40"><path d="M20 34V8M9 18L20 7l11 11" fill="none" stroke="#3C9BE0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    down: '<svg viewBox="0 0 40 40"><path d="M20 6v26M9 22l11 11 11-11" fill="none" stroke="#3C9BE0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    same: '<svg viewBox="0 0 40 40"><path d="M7 21h26" stroke="#5D5550" stroke-width="5" stroke-linecap="round"/><circle cx="8" cy="15" r="5" fill="#F05A3C"/><circle cx="32" cy="15" r="5" fill="#3C9BE0"/><path d="M14 30h12" stroke="#5D5550" stroke-width="4" stroke-linecap="round"/></svg>',
    spin: '<svg viewBox="0 0 40 40"><path d="M31 13a13 13 0 1 0 2 11" fill="none" stroke="#F05A3C" stroke-width="5" stroke-linecap="round"/><path d="M26 6l8 7-10 3z" fill="#F05A3C"/></svg>',
    fan: '<svg viewBox="0 0 40 40"><g fill="#fff"><ellipse cx="11" cy="20" rx="10" ry="4.5"/><ellipse cx="29" cy="20" rx="10" ry="4.5"/></g><circle cx="20" cy="20" r="4" fill="#fff"/></svg>',
    sw: '<svg viewBox="0 0 40 40"><rect x="4" y="12" width="32" height="16" rx="8" fill="#3C9BE0"/><circle cx="27" cy="20" r="6" fill="#fff"/><path d="M11 16v8" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>',
    power: '<svg viewBox="0 0 40 40"><path d="M14 11a12 12 0 1 0 12 0" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M20 5v14" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>',
    cam: '<svg viewBox="0 0 40 40"><rect x="4" y="11" width="32" height="22" rx="6" fill="#fff"/><path d="M13 11l3-5h8l3 5" fill="#fff"/><circle cx="20" cy="22" r="7" fill="#F05A3C"/><circle cx="20" cy="22" r="3.5" fill="#fff"/></svg>',
    cw: '<svg viewBox="0 0 40 40"><path d="M20 6a14 14 0 1 1-13.3 9.6" fill="none" stroke="#F05A3C" stroke-width="5" stroke-linecap="round"/><path d="M1 19l6-9 6 9z" fill="#F05A3C"/></svg>',
    ccw: '<svg viewBox="0 0 40 40" style="transform:scaleX(-1)"><path d="M20 6a14 14 0 1 1-13.3 9.6" fill="none" stroke="#3C9BE0" stroke-width="5" stroke-linecap="round"/><path d="M1 19l6-9 6 9z" fill="#3C9BE0"/></svg>',
  };

  // ---------- 場景 ----------
  const setBg = c => { K.scene.background.setHex(c); if (K.scene.fog) K.scene.fog.color.setHex(c); };
  const SC = 1.5, SC2 = 1.25;                    // 工作檯上的空拍機放大
  const Y = sc => .04 + DR.GROUND * sc;            // 空拍機停在桌上時，中心的高度
  // 間距放大（2026-12-05 家長：東西太近、沒有空間）：零件彼此離遠一點、鏡頭也跟著拉開，東西本身不變大。手機直的比較窄，放大少一點。
  const GAP = () => (PT() ? 1.15 : 1.3);
  const wide = pts => { const g = GAP(); pts.forEach(p => { p.x *= g; p.z *= g; }); return pts; };
  function bench() { setBg(BG); const b = DR.bench(); b.scale.set(1.35, 1, 1.35); K.add(b, 0, 0, 0); return b; }
  function town() {
    setBg(SKY);
    const t = DR.town(); K.add(t, 0, 0, 0);
    const U = t.userData, bl = U.blades.children[0];
    K.on((dt, tt) => { bl.rotation.z += dt * 1.1; U.ducks.position.y = .08 + Math.sin(tt * 2) * .03; U.ducks.rotation.y = Math.sin(tt * .6) * .15; });
    return t;
  }
  function mkDrone(has, sc = 1) {
    const dr = DR.drone(has);
    const w = W(dr, 170, 8); w.scale.setScalar(sc);
    const D = dr.userData.D;
    K.on((dt, t) => D.update(dt, t));
    return { w, dr, D };
  }
  // 停在空中輕輕晃
  const bob = D => K.on((dt, t) => { D.tilt.position.y = Math.sin(t * 2.2) * .05; });

  // ---------- 一關的骨架 ----------
  async function chapter(n, build) {
    if (!K.mount()) return;
    FLY.stop(); hudOff();
    K.level();
    const c = { n, k: s => 'c' + n + '.' + s };
    await build(c);
    K.inputs({}); aid = null; winStep = null;
    if (FLY.s) FLY.setAxes({ L: null, R: null });   // 收起搖桿，鏡頭繼續跟著，不跳
    hudOff();
    await say(c.k('end'));
    // 給家長的講解先收成一顆小按鈕，按了才展開（2026-12-05 家長：整段攤開會擋住遊戲畫面）
    await K.card('<details class="dr-par"><summary><b>' + Z('ui.parent') + '</b><i aria-hidden="true"></i></summary><div>' + Z('p' + n) + '</div></details>');
  }
  // 猜猜看：兩個大按鈕（鍵 1、2）
  async function guess(q, opts, right) {
    const bs = opts.map((o, i) => K.btn({ key: String(i + 1), icon: ICON[o.icon], label: o.label }));
    say(q);
    aid = () => ({ kb: [String(right + 1)], ptr: { tap: ctr(bs[right]) } });
    winStep = () => bs[right].click();
    const i = await G.waitAction(bs.map((b, k) => ({ el: b, keys: [String(k + 1)] })));
    aid = null; winStep = null;
    sfx('tap'); bs[i].classList.add('on');
    await sleep(FAST ? 30 : 450);
    K.clearBtns();
    return i;
  }
  // 點一個 3D 東西（或按數字鍵）：ok(i) 回傳 true＝可以選；回傳選到的
  function pickOne(objs, keys, ok, { hint = 'g.no1', dy = .3, max = 80 } = {}) {
    return new Promise(res => {
      const good = () => objs.map((_, i) => i).filter(ok);
      const pick = i => {
        if (i < 0 || !objs[i]) return;
        if (ok(i)) { offK(); res(i); return; }
        K.poke(objs[i].userData.j || objs[i], -.35); sfx('no'); wrong++;
        say(wrong >= 2 ? 'g.no2' : hint);
        if (wrong === 2) good().forEach(g => hints.push(K.halo(objs[g], 1.4)));
        if (wrong >= 3) { offK(); res(good()[0]); }
      };
      K.inputs({ up(p) { if (!p.cancel) pick(K.nearest(p, objs, { max, at: o => K.pos(o).add(V(0, dy, 0)) })); } });
      const offK = K.keys((k, dn) => { const i = keys.indexOf(k); if (dn && i >= 0) { pick(i); return true; } return false; });
      winStep = () => { offK(); res(good()[0]); };
      aid = () => { const g = good()[0]; return g == null ? null : { kb: [keys[g]], ptr: { tap: scr(objs[g], dy) } }; };
    });
  }

  // ---------- 飛行關的畫面元件：拍照鈕、取景框、相簿、電量條 ----------
  const album = [];
  let hud = null;
  function hudOn({ shot = null, bat = false } = {}) {
    hudOff();
    const box = document.createElement('div'); box.className = 'dr-hud';
    box.innerHTML = '<div class="dr-album"></div>' +
      (shot ? '<div class="dr-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div><button class="dr-shot" type="button" aria-label="拍照"><span class="dr-si">' + ICON.cam + '</span><span class="dr-sl">' + Z('ui.photo') + '</span><kbd class="kc">P</kbd></button>' : '') +
      (bat ? '<div class="dr-bat" aria-hidden="true"><i class="dr-bi"><b></b></i></div>' : '');
    K.ov.appendChild(box);
    hud = { box, alb: box.querySelector('.dr-album'), btn: box.querySelector('.dr-shot'), bar: box.querySelector('.dr-bi b'), batEl: box.querySelector('.dr-bat') };
    album.slice(-6).forEach(u => addThumb(u, false));
    if (shot) {
      hud.btn.addEventListener('pointerdown', e => { e.preventDefault(); G.unlockAudio(); shot(); });
      const offK = K.keys((k, dn, rep) => { if (k === 'p') { if (dn && !rep) shot(); return true; } return false; });
      hud.offK = offK;
    }
    return hud;
  }
  function hudOff() { if (!hud) return; if (hud.offK) hud.offK(); hud.box.remove(); hud = null; }
  function setBat(v) {
    if (!hud || !hud.bar) return;
    hud.bar.style.width = Math.round(v * 100) + '%';
    hud.batEl.classList.toggle('mid', v < .6 && v >= .3); hud.batEl.classList.toggle('low', v < .3);
  }
  function addThumb(u, pop = true) {
    if (!hud) return;
    const im = document.createElement('img'); im.alt = ''; if (u) im.src = u; if (pop) im.className = 'new';
    hud.alb.appendChild(im);
    while (hud.alb.children.length > 6) hud.alb.firstChild.remove();
  }
  // 喀嚓：白光一閃，用空拍機的相機拍一張，拍立得跳出來再飛進相簿
  let shooting = false;
  async function takePhoto(o) {
    if (shooting) return '';
    shooting = true;
    sfx('pop');
    const fl = document.createElement('div'); fl.className = 'dr-flash'; K.ov.appendChild(fl); setTimeout(() => fl.remove(), 450);
    const url = await FLY.snap(o);
    album.push(url); if (album.length > 12) album.shift();
    if (hud) {
      const p = document.createElement('div'); p.className = 'dr-pola'; p.innerHTML = '<img alt="">'; if (url) p.firstChild.src = url; hud.box.appendChild(p);
      await sleep(FAST ? 30 : 1100);
      if (hud && p.isConnected) {
        const a = hud.alb.getBoundingClientRect(), b = p.getBoundingClientRect();
        p.style.transform = 'translate(' + (a.left + 30 + Math.min(5, hud.alb.children.length) * 52 - b.left - b.width) + 'px,' + (a.top + 22 - b.top - b.height) + 'px) scale(.18)';
        p.classList.add('go');
        await sleep(FAST ? 30 : 450);
      }
      p.remove(); addThumb(url);
    }
    shooting = false;
    return url;
  }
  // 自動試玩：往某一點移動（右搖桿）、轉身（左搖桿左右）
  function moveTo(to) {
    const s = FLY.s, dx = to.x - s.p.x, dz = to.z - s.p.z;
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    const fd = dx * fx + dz * fz, rd = dx * rx + dz * rz, m = Math.hypot(fd, rd) || 1;
    const ms = Math.round(clamp(m * 170, 120, 800));
    return { kb: { hold: Math.abs(fd) >= Math.abs(rd) ? (fd > 0 ? 'up' : 'down') : (rd > 0 ? 'right' : 'left'), ms }, ptr: { hold: stickPt('R', rd / m, fd / m), ms } };
  }
  function turnBy(turn) {
    const ms = Math.round(clamp(Math.abs(turn) * 180 / Math.PI * 9, 100, 900));
    return { kb: { hold: turn > 0 ? 'a' : 'd', ms }, ptr: { hold: stickPt('L', turn > 0 ? -1 : 1, 0), ms } };
  }
  const liftUp = (ms = 500) => ({ kb: { hold: 'w', ms }, ptr: { hold: stickPt('L', 0, 1), ms } });
  const dropDown = (ms = 600) => ({ kb: { hold: 's', ms }, ptr: { hold: stickPt('L', 0, -1), ms } });

  // ========== 1 機身和馬達：把四個馬達拖到手臂的尾巴 ==========
  const ch1 = () => chapter(1, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({ motors: false, props: false, bat: false, fc: false, cam: false }, SC);
    K.add(w, 0, Y(SC), -.8);
    const tips = D.slots.map(p => { const g = new T.Group(); g.position.copy(p); D.tilt.add(g); return g; });
    const HOME = (pt ? [[-2.7, 3.5], [-.9, 3.9], [.9, 3.9], [2.7, 3.5]] : [[-4.7, -.8], [-4.3, 2.2], [4.3, 2.2], [4.7, -.8]]).map(([x, z]) => [x * GAP(), z * GAP()]);
    const LM = 1.9;
    const ms = HOME.map(([x, z]) => { const m = W(DR.looseMotor(), 180, 8); m.scale.setScalar(LM); K.add(m, x, .04 + .15 * LM, z); m.userData.home = m.position.clone(); return m; });
    K.frameTo(wide(pt ? [V(-3.3, 0, 4.4), V(3.3, 0, 4.4), V(-2.4, 1, -3.2), V(2.4, 1, -3.2)] : [V(-5.4, 0, 3), V(5.4, 0, 3), V(-4.4, 1, -3.4), V(4.4, 1, -3.4)]), { elev: 46, elevPt: 52 }, true);
    for (const k of ['s1', 's2', 's3']) await say(c.k(k));
    const TIPY = K.pos(tips[0]).y;
    const free = [true, true, true, true], done = [false, false, false, false];
    const th = tips.map(o => K.halo(o, 1.2));
    say(c.k('task'));
    const firstFree = () => free.indexOf(true), firstMotor = () => done.indexOf(false);
    const offC = coach(c.k('task'), () => { const i = firstMotor(), k = firstFree(); return i >= 0 && k >= 0 ? K.hand(ms[i], 'drag', tips[k]) : null; });
    let n = 0, held = -1, want = null, d0 = null, sel = -1, selH = null;
    K.on(dt => { if (held >= 0 && want) ms[held].position.lerp(want, 1 - Math.pow(.0009, dt)); });
    const unselect = () => { sel = -1; if (selH) { K.haloOff(selH); selH = null; } };
    await new Promise(res => {
      const goHome = i => { const m = ms[i], from = m.position.clone(); K.tween(.3, t => { m.position.lerpVectors(from, m.userData.home, K.ease(t)); m.position.y += Math.sin(t * Math.PI) * .3; }).then(() => { K.poke(m.userData.j, .3); }); };
      const install = async (i, k) => {
        done[i] = true; free[k] = false; K.haloOff(th[k]); clearHints();
        const m = ms[i], from = m.position.clone(), to = K.pos(tips[k]);
        await K.tween(.3, t => { m.position.lerpVectors(from, to, K.ease(t)); m.position.y += Math.sin(t * Math.PI) * .4; m.scale.setScalar(LM + (SC - LM) * t); });
        m.visible = false; D.motors[k].visible = true; K.poke(w.userData.j, .25); sfx('bump'); note(n + 2);
        n++;
        if (n === 1) say(c.k('mid'));
        if (n >= 4) setTimeout(res, FAST ? 30 : 400);
      };
      const tipAt = p => K.nearest(p, tips.map((o, k) => (free[k] ? o : null)), { max: 110 });
      K.inputs({
        down(p) { const i = K.nearest(p, ms.map((m, k) => (done[k] ? null : m)), { max: 80 }); d0 = { p, i, moved: false }; if (i >= 0) K.poke(ms[i].userData.j, .2); },
        move(p) {
          if (!d0 || d0.i < 0) return;
          if (!d0.moved && Math.hypot(p.x - d0.p.x, p.y - d0.p.y) > 10) { d0.moved = true; held = d0.i; unselect(); sfx('tap'); }
          if (held >= 0) { const g = K.ground(p, TIPY); if (g) want = g; }
        },
        up(p) {
          const d = d0; d0 = null;
          if (!d) return;
          if (held >= 0) { const i = held; held = -1; want = null; const k = tipAt(p); if (k >= 0) install(i, k); else goHome(i); return; }
          if (d.i >= 0) { const same = sel === d.i; unselect(); if (!same) { sel = d.i; selH = K.halo(ms[d.i], 1.1); sfx('tap'); } return; }
          if (sel >= 0) { const k = tipAt(p); if (k >= 0) { const i = sel; unselect(); install(i, k); } }
        },
      });
      K.keys((k, dn) => { if (dn && (k === 'space' || k === 'enter')) { const i = firstMotor(), t = firstFree(); if (i >= 0 && t >= 0 && !ms[i].userData.busy) { ms[i].userData.busy = true; install(i, t); } return true; } return false; });
      winStep = () => { for (let i = 0; i < 4; i++) if (!done[i]) install(i, firstFree()); };
      aid = () => { const i = firstMotor(), k = firstFree(); return i >= 0 && k >= 0 && held < 0 ? { kb: ['space'], ptr: { drag: [scr(ms[i]), scr(tips[k])] } } : null; };
    });
    offC(); aid = null; sfx('ok');
  });

  // ========== 2 兩種螺旋槳：點同顏色的馬達 ==========
  const ch2 = () => chapter(2, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({ props: false, bat: false, fc: false, cam: false }, SC);
    K.add(w, 0, Y(SC), -.8);
    K.frameTo(wide(pt ? [V(-3, 0, 4.6), V(3, 0, 4.6), V(-2.4, 1, -3.2), V(2.4, 1, -3.2)] : [V(-4.6, 0, 4), V(4.6, 0, 4), V(-4, 1, -3.4), V(4, 1, -3.4)]), { elev: 46, elevPt: 52, top: 46 }, true);
    await say(c.k('s1')); await say(c.k('s2'));
    const caps = D.motors.map((m, i) => K.cap(m, String(i + 1), .55));
    const has = [false, false, false, false];
    const order = shuffle(['red', 'red', 'blue', 'blue']);
    say(c.k('task'));
    for (const color of order) {
      const pr = W(DR.looseProp(color), 200, 8); pr.scale.setScalar(SC); K.add(pr, 0, .5, (pt ? 3.6 : 3.2) * GAP()); pr.rotation.x = .7;
      const tg = K.tag(pr, color === 'red' ? ICON.cw : ICON.ccw, .5);
      K.poke(pr.userData.j, .5); sfx('pop');
      const okI = i => !has[i] && DR.PCOL[i] === color;
      const offC = coach(c.k('task'), () => { const g = [0, 1, 2, 3].find(okI); return K.hand(D.motors[g], 'tap'); });
      const i = await pickOne(D.motors, '1234', okI, { dy: .2 });
      offC(); clearHints(); K.inputs({}); aid = null; winStep = null; K.capOff(tg);
      has[i] = true; K.capOff(caps[i]);
      const from = pr.position.clone(), to = K.pos(D.props[i]);
      await K.tween(.45, t => { pr.position.lerpVectors(from, to, K.ease(t)); pr.position.y += Math.sin(t * Math.PI) * 1.2; pr.rotation.y = t * 3; pr.rotation.x = .7 * (1 - t); });
      pr.visible = false; D.props[i].visible = true; K.poke(w.userData.j, .25); sfx('bump'); note(has.filter(Boolean).length + 2);
    }
    sfx('ok');
    // 慢慢轉給孩子看：紅色兩片像時鐘、藍色兩片反過來；一樣顏色的在斜對面
    D.spin = [.22, .22, .22, .22];
    const look = say(c.k('look'));
    let hl = [0, 2].map(i => K.halo(D.motors[i], 1.5, 0xF05A3C));
    await K.wait(1.8);
    hl.forEach(K.haloOff); hl = [1, 3].map(i => K.halo(D.motors[i], 1.5, 0x3C9BE0));
    await K.wait(1.8);
    await look;
    hl.forEach(K.haloOff);
  });

  // ========== 3 電池、小電腦、相機：連連看 ==========
  const ch3 = () => chapter(3, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({ bat: false, fc: false, cam: false }, SC2);
    K.add(w, 0, Y(SC2), (pt ? -5.4 : -4.4) * GAP());
    await say(c.k('s1'));
    const sp = (pt ? 2.2 : 2.6) * GAP(), BIGS = [1.7, 1.7, 2.6];
    const mk = [DR.looseBat, DR.looseFc, DR.looseCam];
    const left = mk.map((f, i) => { const g = W(f(), 170, 8); g.scale.setScalar(BIGS[i]); K.add(g, (i - 1) * sp, .25, (pt ? 3.2 : 2.9) * GAP()); K.tag(g, Z(['p.bat', 'p.fc', 'p.cam'][i]), -.25); return g; });
    const ord = shuffle([0, 1, 2]);
    const RF = [DR.bolt, DR.bulb, DR.eye], RL = ['j.power', 'j.think', 'j.photo'];
    const right = ord.map((r, j) => { const g = W(RF[r](), 170, 8); g.scale.setScalar(r === 2 ? 1.7 : 1.15); K.add(g, (j - 1) * sp, 1.1, (pt ? -.6 : -.2) * GAP()); K.tag(g, Z(RL[r]), j === 1 ? -1.75 : -1.25); return g; });
    K.frameTo(wide(pt ? [V(-3, 0, 4.4), V(3, 0, 4.4), V(-2.4, 1.4, -7.4), V(2.4, 1.4, -7.4)] : [V(-4.4, 0, 4), V(4.4, 0, 4), V(-3.6, 1.4, -6.4), V(3.6, 1.4, -6.4)]), { elev: 40, elevPt: 50 }, true);
    say(c.k('task'));
    const truth = [0, 1, 2].map(i => ord.indexOf(i)), miss = [0, 0, 0];
    const offC = coach(c.k('task'), () => { const m = K.match.cur; const i = m ? m.done.findIndex(d => !d) : -1; return i >= 0 ? K.hand(left[i], 'drag', right[truth[i]]) : null; });
    winStep = () => { const m = K.match.cur; if (m) m.done.forEach((d, i) => { if (!d) m.link(i, truth[i]); }); };
    aid = () => { const m = K.match.cur; const i = m ? m.done.findIndex(d => !d) : -1; return i >= 0 ? { kb: ['abc'[i], 'jkl'[truth[i]]], ptr: { drag: [scr(left[i], .5), scr(right[truth[i]], .3)] } } : null; };
    await K.match({
      left, right, truth, lk: 'abc', rk: 'jkl', at: o => K.pos(o).add(V(0, .4, 0)),
      onRight: async i => { sfx('ok'); clearHints(); await say(['c3.bat', 'c3.fc', 'c3.cam'][i]); },
      onWrong: async i => { miss[i]++; sfx('no'); say(miss[i] >= 2 ? 'g.no2' : 'g.no1'); if (miss[i] === 2) hints.push(K.halo(right[truth[i]], 2)); },
    });
    offC(); aid = null; winStep = null;
    // 三樣零件飛進機身
    K.lv.traverse(o => { if (o.isMesh && o.geometry && o.geometry.type === 'TubeGeometry') o.visible = false; });
    const slot = [D.bat, D.fc, D.cam];
    for (let i = 0; i < 3; i++) {
      const g = left[i], from = g.position.clone(), to = K.pos(slot[i]);
      await K.tween(.5, t => { g.position.lerpVectors(from, to, K.ease(t)); g.position.y += Math.sin(t * Math.PI) * 1.4; g.scale.setScalar(BIGS[i] + (SC2 - BIGS[i]) * t); });
      g.visible = false; slot[i].visible = true; K.poke(w.userData.j, .3); sfx('bump');
    }
    right.forEach(g => { g.visible = false; });
    K.ov.querySelectorAll('.k3-tag').forEach(e => e.remove());
    K.frameTo(wide(pt ? [V(-2.6, 0, -2.6), V(2.6, 0, -2.6), V(-2.4, 1.4, -7.4), V(2.4, 1.4, -7.4)] : [V(-3.6, 0, -2.2), V(3.6, 0, -2.2), V(-3.4, 1.4, -6.6), V(3.4, 1.4, -6.6)]), { elev: 30, elevPt: 34 });
    D.power(true); sfx('chord');
    await say(c.k('on'));
  });

  // ========== 4 往下吹的風（實驗）：猜，再按住 ==========
  const ch4 = () => chapter(4, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({}, SC2); D.power(true);
    const y0 = Y(SC2); K.add(w, 0, y0, 0);
    // 紙片：一圈放在桌上
    const ps = DR.papers(10).map((m, i) => { const a = i / 10 * Math.PI * 2 + .3, r = (2.5 + (i % 3) * .4) * GAP(); m.userData.a = a; m.userData.r = r; m.rotation.y = a * 1.7; K.add(m, Math.cos(a) * r, .06, Math.sin(a) * r); return m; });
    const air = K.dots(20, .07, K.clay(0xBFE3F2)); K.lv.add(air);
    K.frameTo(wide(pt ? [V(-3.3, 0, 3.6), V(3.3, 0, 3.6), V(-3.3, 0, -3.4), V(3.3, 3.6, -1)] : [V(-4.6, 0, 3.4), V(4.6, 0, 3.4), V(-4.6, 0, -3.4), V(4.6, 3.8, -1)]), { elev: 26, elevPt: 30 }, true);
    await say(c.k('s1'));
    const g = await guess(c.k('guess'), [{ icon: 'up', label: 'g.up' }, { icon: 'down', label: 'g.down' }], 1);
    const hb = K.btn({ key: '␣', icon: ICON.fan, label: 'ui.spin', cls: 'hot' });
    say(c.k('task'));
    const offC = coach(c.k('task'), () => K.hand(w, 'hold'));
    let p = 0, down = false, finger = false, lifted = false, slow = false, blow = 0, tt = 0;
    listen(hb, 'pointerdown', e => { e.preventDefault(); down = true; });
    listen(window, 'pointerup', () => { down = false; finger = false; }); listen(window, 'pointercancel', () => { down = false; finger = false; });
    K.inputs({ down(q) { if (K.nearest(q, [w], { max: 170 }) >= 0) finger = true; }, up() { finger = false; } });
    K.keys((k, dn) => { if (k === 'space') { down = dn; return true; } return false; });
    const on = () => down || finger;
    K.on(dt => {
      tt += dt;
      hb.classList.toggle('on', on());
      if (!lifted) p = on() ? Math.min(1, p + dt * (FAST ? 2 : .32)) : Math.max(0, p - dt * .35);
      D.spin = [0, 1, 2, 3].map(() => p * 1.25);
      if (!slow && p > .35 && !lifted) { slow = true; say(c.k('slow')); }
      const wind = p > .3 ? (p - .3) / .7 : 0;
      blow = lifted ? Math.min(2.2, blow + dt * 2.2) : Math.max(blow, wind * .35);
      ps.forEach((m, i) => { const r = m.userData.r + blow + Math.sin(tt * 9 + i) * .05 * wind; m.position.set(Math.cos(m.userData.a) * r, .06 + Math.max(0, Math.sin(tt * 11 + i * 2)) * .06 * wind, Math.sin(m.userData.a) * r); m.rotation.z = Math.sin(tt * 10 + i) * .25 * wind; });
      // 往下吹的風：從螺旋槳往下，碰到桌面再往外
      air.userData.P.forEach((q, i) => {
        const k = i % 4, ph = (tt * (.6 + p) + i / 20 * 3) % 1, src = K.pos(D.props[k]);
        const out = V(src.x - w.position.x, 0, src.z - w.position.z).normalize();
        q.life = p > .15 ? 1 : 0; q.s = 1 - ph * .5;
        if (ph < .6) q.p.set(src.x, src.y - .15 - (src.y - .12) * (ph / .6), src.z);
        else q.p.set(src.x + out.x * (ph - .6) * 6, .12, src.z + out.z * (ph - .6) * 6);
      });
      air.userData.sync();
    });
    winStep = () => { p = 1; };
    aid = () => (!lifted && p < 1 ? { kb: { hold: 'space', ms: 900 }, ptr: { hold: ctr(hb), ms: 900 } } : null);
    await new Promise(res => { const iv = setInterval(() => { if (p >= 1) { clearInterval(iv); res(); } }, 50); });
    lifted = true; aid = null; sfx('ok');
    await K.tween(1.2, t => { w.position.y = y0 + K.ease(t) * 1.8; });
    bob(D);
    await say(c.k('fly'));
    await say(c.k('res'));
    await say(g === 1 ? 'g.yes' : 'g.no');
    await say(c.k('why'));
    if (on()) {        // 還按著：請孩子放開手看看；已經放開了就直接降下來
      say(c.k('let'));
      winStep = () => { down = finger = false; };
      await new Promise(res => { const iv = setInterval(() => { if (!on()) { clearInterval(iv); res(); } }, 50); });
    }
    winStep = null;
    offC(); K.clearBtns();
    const dn = say(c.k('down'));
    await K.tween(1.6, t => { w.position.y = y0 + (1 - K.ease(t)) * 1.8; p = 1 - t * .9; });
    lifted = false; down = finger = false; D.tilt.position.y = 0;
    K.poke(w.userData.j, .3); sfx('land');
    await K.tween(.6, t => { p = .1 * (1 - t); });
    p = 0;
    await dn;
  });

  // ========== 5 為什麼不會轉圈圈（實驗）：猜，再點開關 ==========
  const ch5 = () => chapter(5, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({}, SC2); D.power(true); D.spin = [1.25, 1.25, 1.25, 1.25];
    K.add(w, 0, Y(SC2) + 1.6, 0); bob(D);
    K.frameTo(wide(pt ? [V(-2.8, 0, 3), V(2.8, 0, 3), V(-2.8, 1.6, -3), V(2.8, 3.6, -1.2)] : [V(-4, 0, 3), V(4, 0, 3), V(-4, 1.6, -3), V(4, 3.8, -1.2)]), { elev: 22, elevPt: 26 }, true);
    let yv = 0, want = 0;
    K.on(dt => { yv += (want - yv) * Math.min(1, dt * (want ? 1.2 : 1.6)); w.rotation.y += yv * dt; });
    await say(c.k('s1'));
    const g = await guess(c.k('guess'), [{ icon: 'same', label: 'g.same' }, { icon: 'spin', label: 'g.spin' }], 1);
    const flip = async (all) => {
      const sw = K.btn({ key: '␣', icon: ICON.sw, label: 'ui.switch' });
      aid = () => ({ kb: ['space'], ptr: { tap: ctr(sw) } });
      winStep = () => sw.click();
      const offC = coach(all ? c.k('task') : c.k('task2'), () => K.hand(w, 'tap'));
      await G.waitAction([{ el: sw, keys: ['space', 'enter'] }]);
      offC(); aid = null; winStep = null; K.clearBtns();
      sfx('pop'); K.poke(w.userData.j, .35);
      [1, 3].forEach(i => D.setProp(i, all ? 'red' : 'blue'));
    };
    say(c.k('task'));
    await flip(true);
    want = 2.6;
    await K.wait(FAST ? .05 : 1.2);
    await say(c.k('spin'));
    await say(g === 1 ? 'g.yes' : 'g.no');
    await say(c.k('why'));
    say(c.k('task2'));
    await flip(false);
    want = 0;
    await new Promise(res => { const iv = setInterval(() => { if (Math.abs(yv) < .08 || FAST) { clearInterval(iv); res(); } }, 60); });
    sfx('ok');
    await say(c.k('ok'));
  });

  // ========== 6 斜一邊就飛過去：點兩個要轉快的馬達 ==========
  const ch6 = () => chapter(6, async c => {
    bench();
    const pt = PT();
    const { w, D } = mkDrone({}, SC2); D.power(true);
    const base = 1.1; D.spin = [base, base, base, base];
    const yH = Y(SC2) + 1.3; K.add(w, 0, yH, 0); bob(D);
    const fl = W(DR.flag('red'), 160, 8); K.add(fl, 0, .04, -4.6 * GAP());
    K.frameTo(wide(pt ? [V(-2.4, 0, 2.6), V(4.3, 0, 2.6), V(-2.4, 2.8, -5.2), V(4.3, 2.8, -5.2)] : [V(-4, 0, 3), V(5.6, 0, 3), V(-4, 2.6, -5.2), V(5.6, 2.6, -5.2)]), { elev: 34, elevPt: 40, top: 40 }, true);
    await say(c.k('s1')); await say(c.k('s2'));
    const caps = D.motors.map((m, i) => K.cap(m, String(i + 1), .55));
    async function round(need, taskKey, tiltAxis, dir) {
      say(taskKey);
      const chosen = new Set(), hl = [];
      const okI = i => need.includes(i) && !chosen.has(i);
      while (chosen.size < 2) {
        const offC = coach(taskKey, () => { const g = need.find(okI); return K.hand(D.motors[g], 'tap'); });
        const i = await pickOne(D.motors, '1234', okI, { hint: c.k('hint'), dy: .2, max: 70 });
        offC(); K.inputs({}); aid = null; winStep = null;
        chosen.add(i); D.spin[i] = 1.7; hl.push(K.halo(D.motors[i], 1.3, 0xF2A33A)); K.poke(w.userData.j, .2); sfx('tap'); note(chosen.size + 3);
      }
      clearHints();
      // 抬高那一邊 → 身體斜一邊 → 往那邊飛
      sfx('ok');
      await K.tween(.45, t => { D.tilt.rotation[tiltAxis] = -.32 * K.ease(t); });
      const from = w.position.clone(), to = from.clone().add(dir);
      await K.tween(1.4, t => { w.position.lerpVectors(from, to, K.ease(t)); });
      hl.forEach(K.haloOff);
      D.spin = [base, base, base, base];
      await K.tween(.4, t => { D.tilt.rotation[tiltAxis] = -.32 * (1 - t); });
      K.poke(fl.userData.j, .4); sfx('win');
    }
    await round([2, 3], c.k('task'), 'x', V(0, 0, pt ? -2.2 : -2.6));
    await say(c.k('go'));
    // 旗子跑到右邊，空拍機回到中間
    const f0 = fl.position.clone(), f1 = V(pt ? 3 : 4, .04, 0), d0 = w.position.clone(), d1 = V(0, yH, 0);
    sfx('pop');
    await K.tween(.9, t => { fl.position.lerpVectors(f0, f1, K.ease(t)); fl.position.y += Math.sin(t * Math.PI) * 1.2; w.position.lerpVectors(d0, d1, K.ease(t)); });
    K.poke(fl.userData.j, .4);
    await round([0, 3], c.k('task2'), 'z', V(pt ? 1.4 : 2.2, 0, 0));
    await say(c.k('go2'));
    await say(c.k('pc'));
  });

  // ========== 7 遙控器：上升和下降（左搖桿上下） ==========
  const ch7 = () => chapter(7, async c => {
    const tw = town();
    const pt = PT();
    const { w, dr, D } = mkDrone({}, 1); K.add(w, 0, DR.GROUND, 0);
    const rc = W(DR.remote(), 160, 8); rc.scale.setScalar(1.1); K.add(rc, 0, .36, 3.4 * GAP());
    const RM = rc.userData.j.children[0], RU = RM.userData;
    K.frameTo(wide(pt ? [V(-2.4, 0, 5.2), V(2.4, 0, 5.2), V(-2.2, 1.6, -1.8), V(2.2, 1.6, -1.8)] : [V(-3.4, 0, 5), V(3.4, 0, 5), V(-3, 1.6, -1.8), V(3, 1.6, -1.8)]), { elev: 30, elevPt: 36 }, true);
    await say(c.k('s1'));
    // 按住電源鈕，讓遙控器和空拍機連起來（電波小點點）
    const hb = K.btn({ key: '␣', icon: ICON.power, label: 'ui.power', cls: 'hot' });
    const radio = K.dots(10, .1, K.clay(0xF2A33A)); K.lv.add(radio);
    say(c.k('pair'));
    let pr = 0, down = false, finger = false, tt = 0;
    const offC = coach(c.k('pair'), () => K.hand(RU.btn, 'hold'));
    listen(hb, 'pointerdown', e => { e.preventDefault(); down = true; });
    listen(window, 'pointerup', () => { down = false; finger = false; }); listen(window, 'pointercancel', () => { down = false; finger = false; });
    K.inputs({ down(q) { if (K.nearest(q, [rc], { max: 150 }) >= 0) finger = true; }, up() { finger = false; } });
    const offK = K.keys((k, dn) => { if (k === 'space') { down = dn; return true; } return false; });
    await new Promise(res => {
      const ant = RM.localToWorld(RU.ant.clone());
      K.on(dt => {
        if (pr >= 1) return;
        tt += dt;
        const on = down || finger; hb.classList.toggle('on', on);
        pr = on ? Math.min(1, pr + dt / (FAST ? .3 : 1.2)) : Math.max(0, pr - dt * .8);
        const to = K.pos(w).add(V(0, .3, 0));
        radio.userData.P.forEach((q, i) => { const k = (tt * 1.4 + i / 10) % 1; q.life = on ? 1 : 0; q.s = .6 + pr * .6; q.p.lerpVectors(ant, to, k); q.p.y += Math.sin(k * Math.PI) * 1.2; });
        radio.userData.sync();
        if (pr >= 1) res();
      });
      winStep = () => { pr = 1; res(); };
      aid = () => (pr < 1 ? { kb: { hold: 'space', ms: FAST ? 700 : 1600 }, ptr: { hold: ctr(hb), ms: FAST ? 700 : 1600 } } : null);
    });
    offC(); offK(); aid = null; winStep = null; K.clearBtns(); K.inputs({});
    radio.visible = false;
    sfx('chord'); D.power(true); K.poke(w.userData.j, .3);
    await say(c.k('paired'));
    K.tween(.5, t => { rc.scale.setScalar(1.1 * (1 - t)); }).then(() => { rc.visible = false; });
    await say(c.k('s2'));
    // 起飛：左搖桿只有上下
    const ring = DR.hoop('gold', 2.1); ring.rotation.x = Math.PI / 2; K.add(ring, 0, 3.2, 0);
    FLY.start({ obj: w, drone: dr, axes: { L: 'y' }, world: tw });
    say(c.k('task'));
    let ph = 'up', still = 0;
    const offC2 = coach(() => (ph === 'down' ? c.k('task2') : ph === 'up' ? c.k('task') : null), stickHint('L'));
    await new Promise(res => {
      K.on(dt => {
        const s = FLY.s; if (!s) return;
        if (ph === 'up' && s.p.y >= 3.05) { ph = 'hold'; still = 0; sfx('ok'); K.tween(.3, t => { ring.scale.setScalar(1 + Math.sin(t * Math.PI) * .15); }); say(c.k('hover')); }
        else if (ph === 'hold') {
          if (Math.abs(s.in.ly) < .05) still += dt; else still = 0;
          if (s.p.y < 2.4) { ph = 'up'; say(c.k('task')); }
          else if (still >= (FAST ? .4 : 2)) {
            ph = 'say';
            (async () => { sfx('ok'); await say(c.k('good')); K.tween(.4, t => { ring.scale.setScalar(1 - t); }).then(() => { ring.visible = false; }); ph = 'down'; say(c.k('task2')); })();
          }
        } else if (ph === 'down' && s.landed && s.motor <= 0) { ph = 'done'; res(); }
      });
      winStep = () => { const s = FLY.s; s.p.y = DR.GROUND; s.landed = true; s.motor = 0; ring.visible = false; ph = 'done'; res(); };
      aid = () => (ph === 'up' ? liftUp(500) : ph === 'down' && !FLY.s.landed ? dropDown(700) : null);
    });
    offC2(); aid = null; winStep = null;
    sfx('win');
    await say(c.k('land'));
  });

  // ========== 8 前後左右（右搖桿）：飛過三個圈圈 ==========
  const ch8 = () => chapter(8, async c => {
    const tw = town();
    const { w, dr, D } = mkDrone({}, 1); D.power(true); K.add(w, 0, DR.GROUND, 0);
    const RS = tw.userData.rings, H = 2.6;
    const rings = RS.map(([x, z], i) => { const [px, pz] = i ? RS[i - 1] : [0, 0]; const r = DR.hoop('red', 2); r.rotation.y = Math.atan2(x - px, z - pz); K.add(r, x, H, z); return r; });
    FLY.start({ obj: w, drone: dr, axes: {}, world: tw });
    await say(c.k('s1')); await say(c.k('s2'));
    await say(c.k('up'));
    await FLY.rise(H); FLY.s.lockY = H;
    FLY.setAxes({ R: 'xy' });          // 飛到空中以後才出現右搖桿
    say(c.k('task'));
    let i = 0;
    const ringAt = k => V(RS[k][0], H, RS[k][1]);
    FLY.guide(ringAt(0));
    const offC = coach(c.k('task'), stickHint('R'));
    await new Promise(res => {
      const pass = () => {
        const r = rings[i]; r.material = DR.mat('bat'); K.tween(.35, t => { r.scale.setScalar(1 + Math.sin(t * Math.PI) * .2); });
        sfx('ok'); note(i + 4);
        say('c8.r' + (i + 1));
        i++;
        if (i >= 3) { FLY.guide(null); res(); } else FLY.guide(ringAt(i));
      };
      K.on(() => { const s = FLY.s; if (!s || i >= 3) return; if (Math.hypot(s.p.x - RS[i][0], s.p.z - RS[i][1]) < 1.1 && Math.abs(s.p.y - H) < 1) pass(); });
      winStep = () => { while (i < 3) { FLY.s.p.set(RS[i][0], H, RS[i][1]); pass(); } };
      aid = () => (i < 3 ? moveTo(ringAt(i)) : null);
    });
    offC(); aid = null; winStep = null;
    await sleep(FAST ? 30 : 1500);
  });

  // ========== 9 原地轉身拍照（左搖桿左右＋拍照） ==========
  const ch9 = () => chapter(9, async c => {
    const tw = town();
    const SP = tw.userData.spot, H = 3.4;   // 高過房子屋頂，拍風車才不會被擋住
    const { w, dr, D } = mkDrone({}, 1); D.power(true); K.add(w, 0, H, 0);
    FLY.start({ obj: w, drone: dr, axes: { L: 'x' }, world: tw, lockY: H });
    // 第三個數字＝照片要對準的高度。小鎮間距拉開以後目標變遠，拍照改用拉近的鏡頭（fov 小＝拉近）
    const TG = [['c9.mill', SP.mill, 3.6, 34], ['c9.tree', SP.tree, 2.2, 34], ['c9.duck', SP.pond, .4, 24]].map(([k, [x, z], h, fov]) => ({ k, at: V(x, 0, z), zoom: { fov, at: V(x, h, z) } }));
    let ti = -1, busy = false, done = null, hl = null;
    const shoot = async () => {
      if (busy || ti < 0 || ti >= TG.length) return;
      const a = FLY.aim(TG[ti].at);
      if (a.ang >= 20) { sfx('no'); say('c9.miss'); return; }
      busy = true;
      await takePhoto(TG[ti].zoom);
      sfx('ok'); note(ti + 4);
      await say('c9.snap');
      busy = false;
      if (done) done();
    };
    hudOn({ shot: () => shoot() });
    await say(c.k('s1')); await say(c.k('s2'));
    const offC = coach(() => (ti >= 0 && ti < TG.length ? TG[ti].k : null), stickHint('L'));
    for (ti = 0; ti < TG.length; ti++) {
      const t = TG[ti];
      if (hl) K.haloOff(hl);
      hl = K.halo(t.at.clone().setY(.2), 3.2);
      FLY.guide(t.at);
      say(t.k);
      aid = () => { if (busy || !FLY.s) return null; const a = FLY.aim(t.at); return a.ang < 12 ? { kb: ['p'], ptr: { tap: ctr(hud.btn) } } : turnBy(a.turn); };
      winStep = () => { const a = FLY.aim(t.at); FLY.s.yaw += a.turn; shoot(); };
      await new Promise(res => { done = res; });
      done = null;
    }
    offC(); aid = null; winStep = null;
    if (hl) K.haloOff(hl);
    FLY.guide(null);
  });

  // ========== 10 兩手一起出任務 ==========
  const ch10 = () => chapter(10, async c => {
    const tw = town();
    const SP = tw.userData.spot;
    const { w, dr, D } = mkDrone({}, 1); D.power(true); K.add(w, 0, DR.GROUND, 0);
    FLY.start({ obj: w, drone: dr, axes: { L: 'xy', R: 'xy' }, world: tw });
    const LT = V(SP.light[0], 0, SP.light[1]), PIC = SP.picnic;
    let ph = 'intro', bat = 1, lastPpl = -1e9, busy = false, padH = null, wp = 0, finish = null;
    const shoot = async () => {
      if (busy || !FLY.s) return;
      const a = FLY.aim(LT);
      if (ph === 'go' && a.ang < 22 && a.dist < 8) {
        busy = true; ph = 'snap';
        await takePhoto(); sfx('ok');
        await say(c.k('snap'));
        bat = .25; setBat(bat); sfx('no');
        FLY.guide(V(0, 0, 0)); padH = K.halo(V(0, .15, 0), 3.4);
        ph = 'home'; busy = false;
        say(c.k('low'));
        return;
      }
      if (ph === 'go' && a.dist < 8) { sfx('no'); say('c9.miss'); return; }
      busy = true; await takePhoto(); busy = false;     // 其他照片也放進相簿
    };
    hudOn({ shot: () => shoot(), bat: true }); setBat(1);
    await say(c.k('s1')); await say(c.k('s2'));
    ph = 'go';
    say(c.k('task'));
    FLY.guide(LT);
    const offC = coach(() => (ph === 'go' ? c.k('task') : ph === 'home' ? c.k('low') : null), stickHint('L'));
    await new Promise(res => {
      finish = res;
      K.on(dt => {
        const s = FLY.s; if (!s) return;
        if (ph === 'go' && !s.landed) { bat = Math.max(.45, bat - dt * .012); setBat(bat); }
        const now = performance.now();
        if (Math.hypot(s.p.x - PIC[0], s.p.z - PIC[1]) < 2.6 && s.p.y < 6 && now - lastPpl > 10000) { lastPpl = now; say(c.k('people')); }
        if (ph === 'home' && s.landed && s.motor <= 0 && Math.hypot(s.p.x, s.p.z) < 1.8) { ph = 'done'; finish(); }
      });
      winStep = () => {
        const s = FLY.s;
        if (ph === 'go') { s.p.set(LT.x + 4, 3.5, LT.z + 4); s.landed = false; s.yaw = FLY.aim(LT).turn + s.yaw; shoot(); return; }
        if (ph === 'home') { s.p.set(0, DR.GROUND, 0); s.landed = true; s.motor = 0; }
      };
      const WP = [V(-1 * DR.TS, 0, -9.5 * DR.TS)], HP = [V(0, 0, -7 * DR.TS), V(0, 0, 0)];
      let hp = 0;
      aid = () => {
        const s = FLY.s; if (!s || busy) return null;
        if (ph === 'go') {
          const a = FLY.aim(LT);
          if (s.p.y < 3.3 && a.dist > 7) return liftUp(500);
          if (wp < WP.length) { if (Math.hypot(s.p.x - WP[wp].x, s.p.z - WP[wp].z) < 1.2) wp++; else return moveTo(WP[wp]); }
          if (a.dist > 6.5) return moveTo(LT);
          if (a.ang > 12) return turnBy(a.turn);
          return { kb: ['p'], ptr: { tap: ctr(hud.btn) } };
        }
        if (ph === 'home') {
          const to = HP[Math.min(hp, HP.length - 1)];
          const d = Math.hypot(s.p.x - to.x, s.p.z - to.z);
          if (hp < HP.length - 1) { if (d < 1.4) hp++; return moveTo(to); }
          if (d > .9) return moveTo(to);
          if (!s.landed) return dropDown(700);
        }
        return null;
      };
    });
    offC(); aid = null; winStep = null;
    if (padH) K.haloOff(padH);
    FLY.guide(null);
    sfx('win');
    await say(c.k('land'));
  });

  // ---------- 結尾：總結三句，之後自由飛 ----------
  async function finale() {
    if (!K.mount()) { stage.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; await say('sum.1'); return; }
    FLY.stop(); hudOff(); cleanup();
    K.level();
    const tw = town();
    const { w, dr, D } = mkDrone({}, 1); D.power(true); K.add(w, 0, DR.GROUND, 0);
    K.frameTo(wide([V(-3.4, 0, 3.4), V(3.4, 0, 3.4), V(-3, 2, -2.6), V(3, 2, -2.6)]), { elev: 24, elevPt: 28 }, true);
    let tt = 0;
    const spin = K.on(dt => { tt += dt; w.rotation.y = Math.sin(tt * .8) * .5; D.spin = [.5, .5, .5, .5]; });
    const cd = document.createElement('div'); cd.className = 'k3-card'; cd.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; K.ov.appendChild(cd);
    sfx('win');
    for (const k of ['sum.1', 'sum.2', 'sum.3']) await say(k);
    cd.remove(); spin(); w.rotation.y = 0;
    FLY.start({ obj: w, drone: dr, axes: { L: 'xy', R: 'xy' }, world: tw });
    hudOn({ shot: () => { takePhoto(); } });
    await say('fin.free');
  }

  const wrapCh = f => async () => { aid = null; winStep = null; wrong = 0; hints = []; cleanup(); await f(); cleanup(); aid = null; winStep = null; };
  G.run({
    saveKey: 'drone-game-v1', stamp: '空拍',
    heroArt: '<svg viewBox="0 0 100 100"><g stroke="#5D5550" stroke-width="5" stroke-linecap="round"><path d="M24 34L76 66M76 34L24 66"/></g><ellipse cx="50" cy="50" rx="17" ry="13" fill="#F7C948"/><circle cx="50" cy="61" r="5" fill="#3B3430"/><g><ellipse cx="24" cy="34" rx="15" ry="4.5" fill="#F05A3C"/><ellipse cx="76" cy="34" rx="15" ry="4.5" fill="#3C9BE0"/><ellipse cx="76" cy="66" rx="15" ry="4.5" fill="#F05A3C"/><ellipse cx="24" cy="66" rx="15" ry="4.5" fill="#3C9BE0"/></g><rect x="44" y="40" width="12" height="7" rx="2" fill="#8B6FD6"/></svg>',
    chapters: [ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9, ch10].map(wrapCh), finale,
  });
  window.__dr = { win: () => { if (winStep) winStep(); }, aid: () => { try { return aid ? aid() : null; } catch (e) { return null; } } };
})();
