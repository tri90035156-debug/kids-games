// 《大火箭怎麼做》（2026-12-05 新遊戲；設計書 設計.md）：做一枚兩節式的大火箭，再用三個實驗看懂「為什麼這樣設計」。
// 共用引擎 engine.js，3D 用 kit3d.js，模型和關卡工具在 rocket3d.js（RK、RK.kit）。七關手勢：
// 1 拖三節身體，從大到小疊起來  2 點九個圈圈裝引擎，再點火  3 猜，點杯子蓋蠟燭，再按住裝滿燃料和氧氣
// 4 猜，按住吹氣球再放手  5 選燃料裝多少，看飛多高  6 猜，兩枚火箭比賽，點分開  7 連連看（腳、小翅膀、罩子→工作）
// 測試：?ch=N&fast=1、?fin=1；console：__rk.win()、__rk.aid()、__k.meshes()。
(() => {
  'use strict';
  const { stage, Z, say, sleep, shuffle, FAST } = G;
  const K = K3, { T } = K;
  const BG = 0xF7F0E4, SKY = 0xDCEBF0;
  K.init({ bg: BG, ground: 0xF3E8D6 });
  const H = RK.kit('__rk');
  const { st, V, W, PT, clamp, sfx, note, scr, ctr, NOOP, setBg, chapter, guess, coach } = H;

  const ICON = {
    fire: '<svg viewBox="0 0 40 40"><path d="M20 3c2 8 11 11 11 21a11 11 0 0 1-22 0c0-5 3-7 4-11 2 3 3 4 5 4 1-5 0-9 2-14z" fill="#fff"/></svg>',
    burn: '<svg viewBox="0 0 40 40"><rect x="15" y="20" width="10" height="16" rx="2" fill="#E8DCC8" stroke="#5D5550" stroke-width="2"/><path d="M20 4c1 5 6 6 6 11a6 6 0 0 1-12 0c0-5 5-6 6-11z" fill="#F2A33A"/></svg>',
    out: '<svg viewBox="0 0 40 40"><rect x="15" y="20" width="10" height="16" rx="2" fill="#E8DCC8" stroke="#5D5550" stroke-width="2"/><path d="M20 19v-4" stroke="#3B3430" stroke-width="2.5" stroke-linecap="round"/><path d="M20 12c-4-2 4-4 0-7" fill="none" stroke="#8E8A84" stroke-width="2.5" stroke-linecap="round"/></svg>',
    up: '<svg viewBox="0 0 40 40"><path d="M20 34V8M9 18L20 7l11 11" fill="none" stroke="#F05A3C" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    down: '<svg viewBox="0 0 40 40"><path d="M20 6v26M9 22l11 11 11-11" fill="none" stroke="#3C9BE0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    fill: '<svg viewBox="0 0 40 40"><rect x="10" y="5" width="20" height="30" rx="6" fill="none" stroke="#fff" stroke-width="4"/><rect x="13" y="18" width="14" height="14" rx="3" fill="#fff"/></svg>',
    blow: '<svg viewBox="0 0 40 40"><ellipse cx="20" cy="16" rx="12" ry="14" fill="#fff"/><path d="M20 30l-4 6h8z" fill="#fff"/></svg>',
    sep: '<svg viewBox="0 0 40 40"><rect x="13" y="3" width="14" height="13" rx="4" fill="#F05A3C"/><rect x="13" y="24" width="14" height="13" rx="4" fill="#8E8A84"/><path d="M6 20h28" stroke="#3B3430" stroke-width="3" stroke-dasharray="4 4" stroke-linecap="round"/></svg>',
    go: '<svg viewBox="0 0 40 40"><path d="M20 3c7 6 8 15 6 24H14c-2-9-1-18 6-24z" fill="#fff"/><path d="M14 22l-6 8 6-2zM26 22l6 8-6-2z" fill="#fff"/><path d="M17 30l3 8 3-8z" fill="#F7C948"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M6 18a4 4 0 0 1 .5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z" fill="#fff" stroke="#8E8A84" stroke-width="1.5"/></svg>',
    tank: k => '<svg viewBox="0 0 40 40"><rect x="11" y="4" width="18" height="32" rx="6" fill="#fff" stroke="#5D5550" stroke-width="3"/><rect x="14" y="' + (33 - 26 * k) + '" width="12" height="' + (26 * k) + '" rx="3" fill="#F2A33A"/></svg>',
    rk: c => '<svg viewBox="0 0 40 40"><path d="M20 2c5 4 6 8 6 12v22H14V14c0-4 1-8 6-12z" fill="#fff" stroke="#5D5550" stroke-width="2.5"/><rect x="14" y="16" width="12" height="5" fill="' + c + '"/></svg>',
  };
  const mkRocket = (has, stripe, sc = 1) => { const rk = RK.rocket(has, stripe), w = W(rk, 170, 9); w.scale.setScalar(sc); const D = rk.userData.D; K.on((dt, t) => D.update(dt, t)); return { w, rk, D }; };
  // 點一個 3D 東西或按空白鍵
  function tapObj(obj, taskKey, { max = 130, dy = 0 } = {}) {
    return new Promise(res => {
      const offC = coach(taskKey, () => K.hand(obj, 'tap'));
      const done = () => { offK(); offC(); K.inputs({}); st.aid = null; st.win = null; res(); };
      K.inputs({ up(p) { if (!p.cancel && K.nearest(p, [obj], { max, at: o => K.pos(o).add(V(0, dy, 0)) }) >= 0) done(); } });
      const offK = K.keys((k, dn) => { if (dn && (k === 'space' || k === 'enter')) { done(); return true; } return false; });
      st.win = done;
      st.aid = () => ({ kb: ['space'], ptr: { tap: scr(obj, dy) } });
    });
  }

  // ========== 1 長長的身體：把三節從大到小疊起來 ==========
  const ch1 = () => chapter(1, async c => {
    setBg(BG); K.add(RK.floor(13), 0, 0, 0);
    const pt = PT(), ry = RK.MOUNT - RK.EB;
    K.add(RK.one(RK.boxG(2.2, RK.MOUNT, 2.2), 'gray'), 0, RK.MOUNT / 2, 0);
    const { w: rw, D } = mkRocket({ body1: false, inter: false, s2: false, eng: false, legs: false, fins: false, fair: false });
    K.add(rw, 0, ry, 0);
    const defs = [['s1', 'body1', RK.EB + RK.H1 / 2, RK.H1], ['inter', 'inter', RK.EB + RK.H1 + RK.HI / 2, RK.HI], ['s2', 's2', RK.Y2 + RK.H2 / 2, RK.H2]];
    const HOME = pt ? [[-2.1, 0], [2, 2.2], [2.1, -.2]] : [[-3.6, 0], [2.8, 2.2], [3.6, -.2]];
    const ps = defs.map(([kind, , , h], i) => { const m = W(RK.part(kind), 170, 8); K.add(m, HOME[i][0], h / 2, HOME[i][1]); m.userData.home = m.position.clone(); return m; });
    const slots = defs.map(([, , y]) => { const g = new T.Group(); K.add(g, 0, ry + y, 0); return g; });
    const X = pt ? 2.9 : 4.6;
    K.frameTo([V(-X, 0, 1.2), V(X, 0, 1.2), V(0, 7.2, 0)], { elev: 12, elevPt: 14 }, true);
    await say(c.k('s1')); await say(c.k('s2'));
    say(c.k('task'));
    let n = 0, held = -1, want = null, d0 = null, sel = -1, selH = null, busy = false, hl = K.halo(slots[0], 2.4);
    const offC = coach(c.k('task'), () => (n < 3 ? K.hand(ps[n], 'drag', slots[n]) : null));
    K.on(dt => { if (held >= 0 && want) ps[held].position.lerp(want, 1 - Math.pow(.0009, dt)); });
    const unselect = () => { sel = -1; if (selH) { K.haloOff(selH); selH = null; } };
    const onCol = p => Math.abs(p.x - K.sp(slots[0]).x) < 95;
    await new Promise(res => {
      const goHome = i => { const m = ps[i], from = m.position.clone(); K.tween(.3, t => { m.position.lerpVectors(from, m.userData.home, K.ease(t)); m.position.y += Math.sin(t * Math.PI) * .3; }).then(() => K.poke(m.userData.j, .3)); };
      const install = async i => {
        if (busy || i < 0 || i >= 3) return;
        if (i !== n) { goHome(i); K.poke(ps[i].userData.j, -.3); sfx('no'); say(c.k('order')); return; }
        busy = true; K.haloOff(hl);
        const m = ps[i], from = m.position.clone(), to = K.pos(slots[i]);
        await K.tween(.4, t => { m.position.lerpVectors(from, to, K.ease(t)); m.position.y += Math.sin(t * Math.PI) * .5; });
        m.visible = false; D.show(defs[i][1]); K.poke(rw.userData.j, .25); sfx('bump'); note(n + 2);
        n++; busy = false;
        if (n === 1) say(c.k('mid'));
        if (n >= 3) setTimeout(res, FAST ? 30 : 400); else hl = K.halo(slots[n], 2.2);
      };
      K.inputs({
        down(p) { const i = K.nearest(p, ps.map((m, k) => (k < n ? null : m)), { max: 110 }); d0 = { p, i, moved: false }; if (i >= 0) K.poke(ps[i].userData.j, .2); },
        move(p) {
          if (!d0 || d0.i < 0 || busy) return;
          if (!d0.moved && Math.hypot(p.x - d0.p.x, p.y - d0.p.y) > 10) { d0.moved = true; held = d0.i; unselect(); sfx('tap'); }
          if (held >= 0) { const g = H.onZ(p, 0); if (g) { g.y = Math.max(g.y, .4); want = g; } }
        },
        up(p) {
          const d = d0; d0 = null;
          if (!d) return;
          if (held >= 0) { const i = held; held = -1; want = null; if (onCol(p)) install(i); else goHome(i); return; }
          if (d.i >= 0) { const same = sel === d.i; unselect(); if (!same) { sel = d.i; selH = K.halo(ps[d.i], 1.6); sfx('tap'); } return; }
          if (sel >= 0 && onCol(p)) { const i = sel; unselect(); install(i); }
        },
      });
      K.keys((k, dn) => { if (dn && (k === 'space' || k === 'enter')) { install(n); return true; } return false; });
      st.win = async () => { while (n < 3) { await install(n); await sleep(20); } };
      st.aid = () => (n < 3 && !busy && held < 0 ? { kb: ['space'], ptr: { drag: [scr(ps[n]), scr(slots[n])] } } : null);
    });
    offC(); st.aid = null; st.win = null; K.inputs({}); sfx('ok');
    await say(c.k('up'));
    // 站遠一點：旁邊冒出小人、小車、小房子
    const cr = W(RK.crowd(), 160, 8); K.add(cr, pt ? 1.9 : 3.2, 0, 2.2); cr.scale.setScalar(.01);
    const X2 = pt ? 3.6 : 5.6;
    K.frameTo([V(-X2, 0, 3.4), V(X2, 0, 3.4), V(0, 7.8, 0)], { elev: 8, elevPt: 10 });
    sfx('pop');
    await K.tween(.5, t => cr.scale.setScalar(Math.max(.01, K.outBack(t))));
    await say(c.k('big'));
  });

  // ========== 2 九個引擎：點九個圈圈，再點火 ==========
  const ch2 = () => chapter(2, async c => {
    setBg(BG); K.add(RK.floor(13), 0, 0, 0);
    const pt = PT();
    const base = RK.engineBase(), bw = W(base, 160, 9), U = base.userData;
    K.add(bw, 0, 3.1, 0); bw.rotation.x = -.14;
    K.frameTo([V(-2.7, .5, .6), V(2.7, .5, .6), V(-2.7, 5.6, 0), V(2.7, 5.6, 0), V(0, .3, pt ? 3.4 : 2.6)], { elev: 10, elevPt: 14 }, true);
    await say(c.k('s1')); await say(c.k('s2'));
    const free = U.slots.map(() => true), hs = U.slots.map(s => K.halo(s, 1.1));
    const loose = W(RK.bell(), 190, 8); loose.rotation.x = -1.1; K.add(loose, 0, .7, 3);
    say(c.k('task'));
    const firstFree = () => free.indexOf(true);
    const offC = coach(c.k('task'), () => (firstFree() >= 0 ? K.hand(U.slots[firstFree()], 'tap') : null));
    for (let n = 0; n < 9; n++) {
      loose.visible = true; loose.position.set(0, .7, 3); loose.scale.setScalar(1); K.poke(loose.userData.j, .4); if (n) sfx('pop');
      const i = await new Promise(res => {
        const fin = k => { offK(); K.inputs({}); st.aid = null; st.win = null; res(k); };
        K.inputs({ up(p) { if (p.cancel) return; const k = K.nearest(p, U.slots.map((s, j) => (free[j] ? s : null)), { max: 62 }); if (k >= 0) fin(k); } });
        const offK = K.keys((k, dn) => { if (dn && (k === 'space' || k === 'enter')) { fin(firstFree()); return true; } return false; });
        st.win = () => fin(firstFree());
        st.aid = () => ({ kb: ['space'], ptr: { tap: scr(U.slots[firstFree()]) } });
      });
      free[i] = false; K.haloOff(hs[i]);
      const from = loose.position.clone(), to = K.pos(U.slots[i]);
      await K.tween(.3, t => { loose.position.lerpVectors(from, to, K.ease(t)); loose.position.z += Math.sin(t * Math.PI) * 1; });
      loose.visible = false; U.bells[i].visible = true; K.poke(bw.userData.j, .2); sfx('bump'); note(n % 8);
      if (n === 4) say(c.k('half'));
    }
    offC(); sfx('ok');
    say(c.k('fire'));
    await H.tapBtn({ icon: ICON.fire, label: 'ui.fire', cls: 'hot' }, c.k('fire'));
    let p = 0;
    K.on((dt, t) => { U.bells.forEach((b, i) => { const f = b.userData.f; f.visible = p > .02; f.scale.set(.6 + .4 * p, p * (1 + .12 * Math.sin(t * 37 + i)), .6 + .4 * p); }); if (p > .3) bw.position.x = Math.sin(t * 60) * .02 * p; });
    sfx('whoosh');
    K.tween(.8, t => { p = t; });
    await say(c.k('wow'));
    await K.tween(.6, t => { p = 1 - t; });
    bw.position.x = 0;
  });

  // ========== 3 燃料和氧氣（實驗）：猜，點杯子，再按住裝滿 ==========
  const ch3 = () => chapter(3, async c => {
    setBg(BG); K.add(RK.table(), 0, 0, 0);
    const pt = PT();
    const cd = W(RK.candle(), 160, 8); cd.scale.setScalar(1.4); K.add(cd, 0, .04, 0);
    const cp = W(RK.cup(), 160, 8); cp.scale.setScalar(1.4); K.add(cp, 0, 3.6, 0);
    const fl = cd.userData.j.children[0].userData.flame;
    let fk = 1;
    K.on((dt, t) => { fl.visible = fk > .03; fl.scale.set(fk * (1 + .08 * Math.sin(t * 23)), fk * (1 + .14 * Math.sin(t * 17)), fk); });
    const X = pt ? 2 : 3;
    K.frameTo([V(-X, 0, 1), V(X, 0, 1), V(0, 6.4, 0)], { elev: 12, elevPt: 14 }, true);
    await say(c.k('s1'));
    const g = await guess(c.k('guess'), [{ icon: ICON.burn, label: 'g.burn' }, { icon: ICON.out, label: 'g.out' }], 1);
    say(c.k('task'));
    await tapObj(cp, c.k('task'), { dy: 1.3 });
    sfx('tap');
    await K.tween(.7, t => { cp.position.y = 3.6 - 3.56 * K.ease(t); });
    K.poke(cp.userData.j, .2); sfx('bump');
    await K.tween(FAST ? .05 : 2.8, t => { fk = 1 - t; });
    await say(c.k('out'));
    await say(g === 1 ? 'g.yes' : 'g.no');
    await say(c.k('why'));
    await say(c.k('space'));
    // 換成看得到裡面的火箭：兩個大桶子
    await K.tween(.4, t => { const s = 1.4 * (1 - t) + .01; cd.scale.setScalar(s); cp.scale.setScalar(s); });
    cd.visible = cp.visible = false;
    const ct = W(RK.cutaway(), 160, 8), U = ct.userData.j.children[0].userData; K.add(ct, 0, .04, 0);
    K.frameTo([V(-X - .6, 0, 1), V(X + .6, 0, 1), V(0, U.top + .3, 0)], { elev: 10, elevPt: 12 });
    sfx('pop');
    await K.tween(.5, t => ct.scale.setScalar(Math.max(.01, K.outBack(t))));
    K.tag(U.mid[0], Z('ui.fuel'), 0); K.tag(U.mid[1], Z('ui.oxy'), 0);
    const frost = K.dots(14, .08, RK.lit(0xFFFFFF, .85)); K.lv.add(frost);
    let told = false, tt = 0;
    say(c.k('task2'));
    await H.hold({ icon: ICON.fill, label: 'ui.fill' }, {
      obj: ct, secs: 3.4, coachKey: c.k('task2'),
      tick(p, on, dt) {
        tt += dt;
        U.set(0, clamp(p * 1.6, 0, 1)); U.set(1, clamp((p - .36) * 1.6, 0, 1));
        if (!told && p > .55) { told = true; say(c.k('cold')); }
        frost.userData.P.forEach((q, i) => { const k = (tt * .35 + i / 14) % 1, a = i * 2.4; q.life = p > .45 ? 1 : 0; q.s = 1 - k * .6; q.p.set(Math.cos(a) * (1.15 + k * .3), 5.2 - k * 2.4, Math.sin(a) * (1.15 + k * .3)); });
        frost.userData.sync();
      },
    });
    sfx('ok'); K.poke(ct.userData.j, .25);
    await say(c.k('full'));
  });

  // ========== 4 往下噴，往上飛（實驗）：猜，按住吹氣球，再放手 ==========
  const ch4 = () => chapter(4, async c => {
    setBg(BG); K.add(RK.table(), 0, 0, 0);
    const pt = PT();
    K.add(RK.one(RK.boxG(.36, .12, .36), 'gray'), 0, .08, 0);
    const bl = W(RK.balloon('red'), 140, 6); K.add(bl, 0, .14, 0);
    const X = pt ? 2 : 3;
    K.frameTo([V(-X, 0, 1), V(X, 0, 1), V(0, 6.4, 0)], { elev: 8, elevPt: 10 }, true);
    await say(c.k('s1'));
    const g = await guess(c.k('guess'), [{ icon: ICON.up, label: 'g.up' }, { icon: ICON.down, label: 'g.fall' }], 0);
    say(c.k('task'));
    const pr = H.press({ icon: ICON.blow, label: 'ui.blow' }, bl, 150);
    const offC = coach(c.k('task'), () => K.hand(bl, 'hold'));
    const air = K.dots(16, .09, K.clay(0xBFE3F2)); K.lv.add(air);
    let p = 0, mode = 'fill', was = false, y = 0, t = 0, tt = 0;
    await new Promise(res => {
      K.on(dt => {
        tt += dt;
        const on = pr.on();
        if (mode === 'fill') {
          if (on) { p = Math.min(1, p + dt / (FAST ? .3 : 2.2)); was = true; }
          else if (was) { was = false; t = 0; if (p >= .6) { mode = 'fly'; sfx('whoosh'); } else if (p > .08) { mode = 'hop'; sfx('pop'); say(c.k('small')); } else p = 0; }
        } else if (mode === 'hop') { t += dt; y = Math.sin(Math.min(1, t / .9) * Math.PI) * 1.3; p = Math.max(0, p - dt * .7); if (t >= .9) { mode = 'fill'; y = 0; p = 0; } }
        else if (mode === 'fly') { t += dt; y += dt * (2 + t * 5); p = Math.max(.15, p - dt * .3); if (y > 12) { mode = 'done'; res(); } }
        const moving = mode === 'hop' || mode === 'fly';
        bl.position.set(moving ? Math.sin(tt * 9) * .18 : 0, .14 + y, 0); bl.scale.setScalar(1.2 + p * 1.7);
        air.userData.P.forEach((q, i) => { const k = (tt * 2.2 + i / 16) % 1; q.life = moving ? 1 : 0; q.s = 1 - k * .7; q.p.set(bl.position.x + Math.sin(i * 2.4) * k * .7, bl.position.y - k * 2.6, Math.cos(i * 2.4) * k * .7); });
        air.userData.sync();
      });
      st.win = () => { p = 1; was = true; pr.release(); };
      st.aid = () => (mode === 'fill' ? { kb: { hold: 'space', ms: FAST ? 500 : 1800 }, ptr: { hold: ctr(pr.btn), ms: FAST ? 500 : 1800 } } : null);
    });
    offC(); pr.off(); st.aid = null; st.win = null; sfx('ok');
    await say(c.k('fly'));
    await say(g === 0 ? 'g.yes' : 'g.no');
    await say(c.k('why'));
    await say(c.k('rocket'));
  });

  // ========== 5 為什麼這麼大（實驗）：選燃料裝多少，看飛多高 ==========
  const ch5 = () => chapter(5, async c => {
    setBg(SKY); H.fog(120, 200);
    const pt = PT(), PEAK = [5.6, 10.5, 16.5];
    K.lv.add(RK.backdrop([[-8, 0xEAF3EE], [2, 0xCFE6F2], [8, 0x8FC3E0], [13, 0x3C6FB0], [18, 0x1E2447], [44, 0x14172E]]));
    K.add(RK.floor(30, 'grass'), 0, 0, 0);
    K.add(RK.one(RK.boxG(1, .2, 1), 'gray'), 0, .1, 0);
    const cl = RK.clouds([[-4, 4.4, -4, 1], [3.6, 5.2, -5, 1.2], [7.5, 4, -3, .8], [-8, 5.6, -6, 1.1], [1, 6.2, -7, 1]]); cl.userData.noShadow = true; K.lv.add(cl);
    K.lv.add(RK.stars(140, [-34, 34, 14, 42, -12]));
    const { w: rw, D } = mkRocket({ legs: false, fins: false }, 'red', .32);
    K.add(rw, 0, .2, 0);
    K.frameTo([V(-3, 0, 0), V(3, 0, 0), V(0, 4, 0)], { elev: 4 }, true);
    H.follow({ at: () => V(0, rw.position.y + 1.6, 0), off: V(0, .4, pt ? 10.5 : 8.5), k: .01 }, true);
    const ga = H.gauge('alt', [[.27, ICON.cloud], [.8, Z('ui.space'), 'line']]);
    K.on(() => ga.set((rw.position.y - .2) / PEAK[2]));
    await say(c.k('s1'));
    const tried = [false, false, false];
    let first = true;
    for (;;) {
      const bs = [0, 1, 2].map(i => { const b = K.btn({ key: String(i + 1), icon: ICON.tank([.2, .5, 1][i]), label: 'f.' + (i + 1) }); if (tried[i]) { b.disabled = true; b.style.opacity = .35; } return b; });
      say(c.k(first ? 'task' : 'again')); first = false;
      st.aid = () => ({ kb: ['3'], ptr: { tap: ctr(bs[2]) } });
      st.win = () => bs[2].click();
      const offC = coach(c.k('task'));
      const i = await G.waitAction(bs.map((b, k) => (tried[k] ? null : { el: b, keys: [String(k + 1)] })));
      offC(); st.aid = null; st.win = null; tried[i] = true; sfx('tap'); K.clearBtns();
      // 發射
      const pk = PEAK[i], up = [2, 3.2, 4.4][i];
      sfx('whoosh'); D.fire(1, 1);
      await K.tween(up, t => { rw.position.y = .2 + pk * (1 - Math.pow(1 - t, 2)); if (i < 2 && t > .78) D.fire(1, 0); });
      if (i === 2) { sfx('win'); K.on((dt, t) => { rw.position.y = .2 + pk + Math.sin(t * 1.4) * .12; }); D.fire(1, .35); await say(c.k('r3')); break; }
      const line = say(c.k('r' + (i + 1)));
      await K.tween(up * .8, t => { rw.position.y = .2 + pk * (1 - t * t); rw.rotation.z = Math.sin(t * Math.PI) * .35; });
      rw.rotation.z = 0; K.poke(rw.userData.j, .4); sfx('land');
      await line;
    }
    await say(c.k('why'));
  });

  // ========== 6 為什麼要分兩節（實驗）：猜，兩枚火箭比賽，點分開 ==========
  const ch6 = () => chapter(6, async c => {
    setBg(0x1E2447); H.fog(120, 200);
    const pt = PT(), X = pt ? 1.3 : 2.1;
    K.lv.add(RK.backdrop([[-40, 0x34467A], [40, 0x14172E]]));
    const blue = mkRocket({ legs: false, fins: false }, 'blue', .58), red = mkRocket({ legs: false, fins: false }, 'red', .58);
    blue.D.inter.material = RK.mat('white');
    K.add(blue.w, -X, -2.4, 0); K.add(red.w, X, -2.4, 0);
    const W2 = pt ? 2.5 : 4.4;
    K.frameTo([V(-W2, -3.2, 0), V(W2, -3.2, 0), V(-W2, 6.2, 0), V(W2, 6.2, 0)], { elev: 2 }, true);
    const dust = K.dots(26, .05, RK.lit(0xFFF6DC)); K.lv.add(dust);
    let spd = 0, tt = 0;
    dust.userData.P.forEach((q, i) => { q.life = 1; q.p.set((Math.sin(i * 12.9) * 43758.5 % 1) * 9, (i / 26) * 14 - 6, -1.5 - (i % 3)); });
    K.on(dt => { tt += dt; dust.userData.P.forEach(q => { q.p.y -= dt * spd; if (q.p.y < -6) q.p.y += 14; }); dust.userData.sync(); });
    await say(c.k('s1'));
    const g = await guess(c.k('guess'), [{ icon: ICON.rk('#3C9BE0'), label: 'g.one' }, { icon: ICON.rk('#F05A3C'), label: 'g.two' }], 1);
    sfx('whoosh'); blue.D.fire(1, 1); red.D.fire(1, 1);
    K.tween(1, t => { spd = 5 * t; });
    await say(c.k('go'));
    await K.wait(.8);
    red.D.fire(1, 0); sfx('pop');
    K.tween(1.2, t => { red.w.position.y = -2.4 - .5 * K.ease(t); });
    say(c.k('task'));
    await H.tapBtn({ icon: ICON.sep, label: 'ui.sep' }, c.k('task'));
    // 分開：空桶子往後掉，第二節點火衝到前面
    const s1 = red.D.s1; K.lv.attach(s1);
    const p0 = s1.position.clone();
    K.tween(2.2, t => { s1.position.y = p0.y - 9 * t * t; s1.position.x = p0.x + 1.2 * t; s1.rotation.z = -t * 1.4; }).then(() => { s1.visible = false; });
    red.D.fire(2, 1); sfx('whoosh');
    const y0 = red.w.position.y;
    K.tween(2.4, t => { red.w.position.y = y0 + (1.6 - y0) * K.ease(t); });
    await say(c.k('fast'));
    blue.D.fire(1, .55);
    K.tween(2, t => { blue.w.position.y = -2.4 - 1 * K.ease(t); });
    await say(c.k('slow'));
    await say(g === 1 ? 'g.yes' : 'g.no');
    await say(c.k('why'));
    await say(c.k('back'));
  });

  // ========== 7 腳、小翅膀和罩子：連連看 ==========
  const ch7 = () => chapter(7, async c => {
    setBg(BG); K.add(RK.floor(15), 0, 0, 0);
    const pt = PT(), RZ = pt ? -5.4 : -4.6, RS = .62;
    const { w: rw, D } = mkRocket({ legs: false, fins: false, fair: false }, 'red', RS);
    K.add(rw, 0, 0, RZ);
    await say(c.k('s1'));
    const sp = pt ? 2.1 : 2.7, BIG = [1.15, 2.4, .85], DY = [-1.15, -.75, -1.1];
    const left = ['leg', 'fin', 'fair'].map((k, i) => { const g = W(RK.part(k), 170, 8); g.scale.setScalar(BIG[i]); K.add(g, (i - 1) * sp, 1.15, pt ? 3.4 : 3); K.tag(g, Z('p.' + k), DY[i]); return g; });
    const ord = shuffle([0, 1, 2]);
    const RF = [RK.icoStand, RK.icoSteer, RK.icoGuard], RL = ['j.stand', 'j.steer', 'j.guard'];
    const right = ord.map((r, j) => { const g = W(RF[r](), 170, 8); g.scale.setScalar(1.5); K.add(g, (j - 1) * sp, .9, pt ? -.8 : -.4); K.tag(g, Z(RL[r]), j === 1 ? -1.75 : -1); return g; });
    const X = pt ? 3 : 4.2;
    K.frameTo([V(-X, 0, 4.6), V(X, 0, 4.6), V(-2, 4.6, RZ), V(2, 4.6, RZ)], { elev: 36, elevPt: 46 }, true);
    say(c.k('task'));
    const truth = [0, 1, 2].map(i => ord.indexOf(i)), miss = [0, 0, 0];
    let hints = [];
    const offC = coach(c.k('task'), () => { const m = K.match.cur; const i = m ? m.done.findIndex(d => !d) : -1; return i >= 0 ? K.hand(left[i], 'drag', right[truth[i]]) : null; });
    st.win = () => { const m = K.match.cur; if (m) m.done.forEach((d, i) => { if (!d) m.link(i, truth[i]); }); };
    st.aid = () => { const m = K.match.cur; const i = m ? m.done.findIndex(d => !d) : -1; return i >= 0 ? { kb: ['abc'[i], 'jkl'[truth[i]]], ptr: { drag: [scr(left[i], 0), scr(right[truth[i]], .3)] } } : null; };
    await K.match({
      left, right, truth, lk: 'abc', rk: 'jkl', at: o => K.pos(o).add(V(0, .2, 0)),
      onRight: async i => { sfx('ok'); hints.forEach(K.haloOff); hints = []; await say(['c7.leg', 'c7.fin', 'c7.fair'][i]); },
      onWrong: async i => { miss[i]++; sfx('no'); say(miss[i] >= 2 ? 'g.no2' : 'g.no1'); if (miss[i] === 2) hints.push(K.halo(right[truth[i]], 2)); },
    });
    offC(); st.aid = null; st.win = null;
    // 三樣零件飛到火箭上
    K.lv.traverse(o => { if (o.isMesh && o.geometry && o.geometry.type === 'TubeGeometry') o.visible = false; });
    K.ov.querySelectorAll('.k3-tag').forEach(e => e.remove());
    right.forEach(g => { g.visible = false; });
    K.frameTo([V(-2.6, 0, RZ + 2), V(2.6, 0, RZ + 2), V(0, 6, RZ)], { elev: 12, elevPt: 14 });
    const st5 = RK.stack(5); st5.visible = false; D.pay.add(st5);
    const goal = [() => K.pos(D.legs[0]), () => K.pos(D.fins[0]), () => K.pos(D.pay).add(V(0, .6, 0))], part = ['legs', 'fins', 'fair'];
    for (let i = 0; i < 3; i++) {
      if (i === 2) { st5.visible = true; sfx('pop'); await K.wait(.5); }
      const g = left[i], from = g.position.clone(), to = goal[i]();
      await K.tween(.55, t => { g.position.lerpVectors(from, to, K.ease(t)); g.position.y += Math.sin(t * Math.PI) * 1.4; g.scale.setScalar(BIG[i] + (RS - BIG[i]) * t); });
      g.visible = false; D.show(part[i]); K.poke(rw.userData.j, .3); sfx('bump'); note(i + 3);
    }
    sfx('chord');
    await say(c.k('on'));
  });

  // ---------- 結尾：總結三句，再去發射 ----------
  async function finale() {
    if (!K.mount()) { stage.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; await say('sum.1'); return; }
    H.follow(null); H.clearUi(); H.cleanup(); H.fog(60, 140);
    K.level();
    setBg(SKY); K.add(RK.site(), 0, 0, 0);
    const { w: rw, D } = mkRocket({}, 'red', 1); D.pay.add(RK.stack(5));
    K.add(rw, 0, RK.MOUNT, 0);
    const pt = PT();
    K.frameTo(pt ? [V(-3, 0, 3), V(3.4, 0, 3), V(0, 10, 0)] : [V(-5, 0, 3), V(7, 0, 3), V(0, 10, 0)], { elev: 7, elevPt: 9 }, true);
    const cd = document.createElement('div'); cd.className = 'k3-card'; cd.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; K.ov.appendChild(cd);
    sfx('win');
    for (const k of ['sum.1', 'sum.2', 'sum.3']) await say(k);
    cd.remove();
    const b = K.btn({ icon: ICON.go, label: 'ui.launch', cls: 'hot' });
    b.addEventListener('click', () => { location.href = '../rocket-launch/'; });
    await say('fin.free');
  }

  G.run({
    saveKey: 'rocket-build-v1', stamp: '火箭',
    heroArt: '<svg viewBox="0 0 100 100"><path d="M50 6c13 10 16 22 16 34v38H34V40c0-12 3-24 16-34z" fill="#FFF8EE" stroke="#5D5550" stroke-width="4"/><rect x="34" y="50" width="32" height="9" fill="#3B3430"/><rect x="34" y="38" width="32" height="6" fill="#F05A3C"/><path d="M34 62L20 84l14-6zM66 62l14 22-14-6z" fill="#5D5550"/><path d="M40 78h20l-4 8H44z" fill="#8E8A84"/><path d="M44 86l6 12 6-12z" fill="#F2A33A"/></svg>',
    chapters: [ch1, ch2, ch3, ch4, ch5, ch6, ch7].map(H.wrapCh), finale,
  });
})();
