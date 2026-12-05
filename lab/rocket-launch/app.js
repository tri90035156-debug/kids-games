// 《大火箭出發》（2026-12-05 新遊戲；設計書 設計.md）：把大火箭發射上去、放出一疊衛星，再讓第一節飛回海上的船降落。
// 共用引擎 engine.js，3D 用 kit3d.js，模型和關卡工具在 rocket3d.js（RK、RK.kit，跟《大火箭怎麼做》同一份）。六關手勢：
// 1 按住加燃料  2 點五下倒數，再按住點火  3 左右箭頭讓火箭轉彎，穿過三個圈圈  4 點分開，再把兩片罩子往兩邊拉開
// 5 點那一疊衛星放出去，再點每一個打開太陽能板  6 點小翅膀打開，再用箭頭對準船、按住噴火慢慢降落  結尾：一直練習降落
// 測試：?ch=N&fast=1、?fin=1；console：__rk.win()、__rk.aid()、__k.meshes()。
(() => {
  'use strict';
  const { stage, Z, say, sleep, FAST } = G;
  const K = K3, { T } = K;
  const BG = 0xF7F0E4, SKY = 0xDCEBF0, NIGHT = 0x14172E;
  K.init({ bg: BG, ground: 0xF3E8D6 });
  const H = RK.kit('__rk');
  const { st, V, W, PT, clamp, sfx, note, scr, ctr, NOOP, setBg, chapter, coach } = H;
  let epoch = 0;

  const ICON = {
    fire: '<svg viewBox="0 0 40 40"><path d="M20 3c2 8 11 11 11 21a11 11 0 0 1-22 0c0-5 3-7 4-11 2 3 3 4 5 4 1-5 0-9 2-14z" fill="#fff"/></svg>',
    fill: '<svg viewBox="0 0 40 40"><rect x="10" y="5" width="20" height="30" rx="6" fill="none" stroke="#fff" stroke-width="4"/><rect x="13" y="18" width="14" height="14" rx="3" fill="#fff"/></svg>',
    sep: '<svg viewBox="0 0 40 40"><rect x="13" y="3" width="14" height="13" rx="4" fill="#F05A3C"/><rect x="13" y="24" width="14" height="13" rx="4" fill="#8E8A84"/><path d="M6 20h28" stroke="#3B3430" stroke-width="3" stroke-dasharray="4 4" stroke-linecap="round"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7.2.8-5.4 4.8 1.6 7L12 17.6 5.6 21.2l1.6-7L1.8 9.4 9 8.6z" fill="#F2A33A"/></svg>',
    wt: '<svg viewBox="0 0 24 24"><path d="M7 9h10l3 12H4z" fill="#5D5550"/><circle cx="12" cy="6" r="3" fill="none" stroke="#5D5550" stroke-width="2.4"/></svg>',
  };
  const mkRocket = (has, stripe, sc = 1) => { const rk = RK.rocket(has, stripe), w = W(rk, 170, 9); w.scale.setScalar(sc); const D = rk.userData.D; K.on((dt, t) => D.update(dt, t)); return { w, rk, D }; };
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
  // 發射場＋站在發射台上的火箭
  function padScene() {
    setBg(SKY); H.fog(90, 190);
    const s = RK.site(); K.add(s, 0, 0, 0);
    const r = mkRocket({}, 'red', 1); r.D.pay.add(RK.stack(5));
    K.add(r.w, 0, RK.MOUNT, 0);
    const pt = PT();
    K.frameTo(pt ? [V(-3, 0, 3), V(3.4, 0, 3), V(0, 10, 0)] : [V(-5, 0, 3), V(7, 0, 3), V(0, 10, 0)], { elev: 7, elevPt: 9 }, true);
    return Object.assign(r, { site: s });
  }
  // 太空：深色背景、星星、下面一大顆地球
  function spaceScene() {
    setBg(NIGHT); H.fog(150, 220);
    K.lv.add(RK.backdrop([[-70, 0x2B3A6B], [70, 0x101326]], -30));
    K.lv.add(RK.stars(170, [-40, 40, -24, 30, -22, -14]));
    const e = RK.earth(32); e.position.set(0, -37, -8); e.traverse(m => { m.castShadow = m.receiveShadow = false; m.userData.noShadow = true; }); K.lv.add(e);
    K.on(dt => { e.rotation.z += dt * .01; });
    return e;
  }
  // 火箭外面冒的白煙（氧氣很冷）
  function frostOn(D) {
    const fr = K.dots(18, .09, RK.lit(0xFFFFFF, .85)); K.lv.add(fr);
    let tt = 0, on = 0;
    K.on(dt => { tt += dt; fr.userData.P.forEach((q, i) => { const k = (tt * .3 + i / 18) % 1, a = i * 2.4; q.life = on > .01 ? 1 : 0; q.s = (1 - k * .6) * on; q.p.set(Math.cos(a) * (.8 + k * .35), RK.MOUNT + 5.4 - k * 2.6 - (i % 3), Math.sin(a) * (.8 + k * .35)); }); fr.userData.sync(); });
    return k => { on = k; };
  }

  // ========== 1 加燃料：按住 ==========
  const ch1 = () => chapter(1, async c => {
    const { w: rw, D, site } = padScene();
    // 罩子先開著，看得到裡面那一疊衛星，講完再蓋起來
    D.fairL.position.x = -1.1; D.fairR.position.x = 1.1;
    await say(c.k('s1'));
    sfx('bump');
    await K.tween(.7, t => { D.fairL.position.x = -1.1 * (1 - K.ease(t)); D.fairR.position.x = 1.1 * (1 - K.ease(t)); });
    K.poke(rw.userData.j, .2);
    await say(c.k('s2'));
    const ga = H.gauge('fuel right'), frost = frostOn(D);
    let told = false;
    say(c.k('task'));
    await H.hold({ icon: ICON.fill, label: 'ui.fuel' }, { obj: D.inter, secs: 3.6, coachKey: c.k('task'), tick(p) { ga.set(p); frost(clamp((p - .4) * 2.5, 0, 1)); if (!told && p > .5) { told = true; say(c.k('half')); } } });
    sfx('ok'); K.poke(rw.userData.j, .2);
    const cr = site.userData.crowd, x0 = cr.position.x;
    K.tween(2.4, t => { cr.position.x = x0 + 14 * K.ease(t); });
    await say(c.k('full'));
  });

  // ========== 2 倒數，點火：點五下，再按住 ==========
  const ch2 = () => chapter(2, async c => {
    const { w: rw, D, site } = padScene();
    const pt = PT();
    site.userData.crowd.position.x += 14;
    frostOn(D)(1);
    await say(c.k('s1'));
    say(c.k('task'));
    const nb = H.ui('rk-num', '<button type="button">5<kbd class="kc">␣</kbd></button>'), btn = nb.firstChild;
    let n = 5;
    const offC = coach(c.k('task'));
    await new Promise(res => {
      const hit = () => {
        if (n <= 0) return;
        n--; sfx('beep'); K.poke(rw.userData.j, .1);
        if (n === 0) { res(); return; }
        btn.firstChild.textContent = String(n); btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      };
      btn.addEventListener('pointerdown', e => { e.preventDefault(); G.unlockAudio(); hit(); });
      K.keys((k, dn, rep) => { if (k === 'space' || k === 'enter') { if (dn && !rep) hit(); return true; } return false; });
      st.win = () => { while (n > 0) hit(); };
      st.aid = () => (n > 0 ? { kb: ['space'], ptr: { tap: ctr(btn) } } : null);
    });
    offC(); st.aid = null; st.win = null; nb.remove();
    // 點火：按住，推的力氣超過重量才起飛
    const ga = H.gauge('fuel right', [[.86, ICON.wt, 'line']]);
    const smoke = K.dots(22, .42, RK.lit(0xFFFFFF, .8)); K.lv.add(smoke);
    let pw = 0, tt = 0, warned = false, lifted = false;
    K.on(dt => {
      tt += dt;
      smoke.userData.P.forEach((q, i) => { const k = (tt * .5 + i / 22) % 1, a = i * 2.4; q.life = pw > .05 ? 1 : 0; q.s = (.5 + k) * Math.min(1, pw * 1.4); q.p.set(Math.cos(a) * (1 + k * 5), .4 + k * .8, Math.sin(a) * (1 + k * 5)); });
      smoke.userData.sync();
      if (!lifted) rw.position.x = Math.sin(tt * 55) * .025 * pw;
    });
    say(c.k('fire'));
    await H.hold({ icon: ICON.fire, label: 'ui.fire' }, {
      obj: D.inter, secs: 3, decay: .25, coachKey: c.k('fire'),
      tick(p, on) { pw = p; D.fire(1, p); ga.set(p * .9); if (!warned && !on && p > .2 && p < .9) { warned = true; say(c.k('hold')); } },
    });
    lifted = true; rw.position.x = 0; ga.set(1); sfx('whoosh');
    H.fog(150, 220);
    let vy = 0, go = true;
    H.follow({ at: () => V(0, rw.position.y + 4.6, 0), off: V(0, 1.2, pt ? 27 : 21), k: .12 });
    K.on(dt => { if (!go) return; vy = Math.min(7, vy + dt * 2.2); rw.position.y += vy * dt; });
    await say(c.k('lift'));
    await say(c.k('up'));
    ga.el.remove();
  });

  // ========== 3 轉彎：左右箭頭，穿過三個圈圈 ==========
  const ch3 = () => chapter(3, async c => {
    setBg(0x8FC3E0); H.fog(150, 220);
    const pt = PT(), SC = .42, RING = [[1.6, 8.5], [6, 15.5], [12.5, 20.5]];
    K.lv.add(RK.backdrop([[-14, 0xCFE6F2], [4, 0x8FC3E0], [12, 0x3C6FB0], [19, 0x1E2447], [70, 0x14172E]], -14));
    const cl = RK.clouds([[-5, 3, -5, 1.2], [4, 5, -6, 1.4], [9, 2.5, -4, 1], [-2, 7.5, -8, 1.2], [14, 6, -7, 1.3], [-9, 6, -6, 1]]); K.lv.add(cl);
    K.lv.add(RK.stars(170, [-30, 60, 16, 50, -12]));
    const { w: rw, D } = mkRocket({}, 'red', SC);
    K.add(rw, 0, 0, 0); D.fire(1, 1);
    const rings = RING.map(([x, y]) => { const m = RK.one(new T.TorusGeometry(1.7, .13, 10, 40), 'amber', x, y, 0); m.userData.noShadow = true; m.castShadow = false; K.lv.add(m); return m; });
    K.frameTo([V(-3, -1, 0), V(3, -1, 0), V(0, 6, 0)], { elev: 2 }, true);
    const p = V(0, 0, 0); let th = 0, run = false, idx = 0, cp = { x: 0, y: 0, th: 0 }, pad = null, busy = false;
    const head = () => V(Math.sin(th), Math.cos(th), 0);
    H.follow({ at: () => p.clone().addScaledVector(head(), 2.4), off: V(0, 0, pt ? 18 : 15), k: .03 }, true);
    const v = 3.1;
    let done = null;
    const pass = () => {
      const r = rings[idx]; r.material = RK.mat('red'); K.tween(.35, t => r.scale.setScalar(1 + Math.sin(t * Math.PI) * .25));
      sfx('ok'); note(idx + 4);
      cp = { x: RING[idx][0], y: RING[idx][1], th };
      idx++;
      if (idx >= 3) { if (done) done(); } else say(c.k('r' + idx));
    };
    const back = async () => {
      busy = true; sfx('no'); say(c.k('miss'));
      const a = p.clone(), th0 = th;
      await K.tween(.7, t => { p.set(K.lerp(a.x, cp.x, K.ease(t)), K.lerp(a.y, cp.y, K.ease(t)), 0); th = K.lerp(th0, cp.th, t); });
      busy = false;
    };
    K.on(dt => {
      dt = Math.min(dt, .05);
      if (run && !busy) {
        if (pad) th = clamp(th + pad.x * .85 * dt, -.3, 1.4);
        p.addScaledVector(head(), v * dt);
        if (idx < 3) {
          const [rx, ry] = RING[idx];
          if (Math.hypot(p.x + Math.sin(th) * 1.9 - rx, p.y + Math.cos(th) * 1.9 - ry) < 1.55) pass();
          else if (p.y > ry + 1.5 || p.x > rx + 3.4) back();
        }
      }
      rw.position.copy(p); rw.rotation.z = -th;
    });
    await say(c.k('s1')); await say(c.k('s2'));
    pad = H.pad({});
    say(c.k('task'));
    run = true;
    const offC = coach(c.k('task'), () => { pad.R.classList.add('hint'); return () => pad.R.classList.remove('hint'); });
    await new Promise(res => {
      done = res;
      st.win = () => { while (idx < 3) { p.set(RING[idx][0], RING[idx][1], 0); pass(); } };
      st.aid = () => {
        if (idx >= 3 || busy) return NOOP;
        const d = Math.atan2(RING[idx][0] - (p.x + Math.sin(th) * 1.9), RING[idx][1] - (p.y + Math.cos(th) * 1.9)) - th;
        if (Math.abs(d) < .06) return NOOP;
        const ms = Math.round(clamp(Math.abs(d) / .85 * 1000, 70, 420));
        return { kb: { hold: d > 0 ? 'right' : 'left', ms }, ptr: { hold: ctr(d > 0 ? pad.R : pad.L), ms } };
      };
    });
    offC(); st.aid = null; st.win = null; pad.off(); pad = null;
    await say(c.k('r3'));
  });

  // ========== 4 分開，打開罩子：點，再往兩邊拉 ==========
  const ch4 = () => chapter(4, async c => {
    spaceScene();
    const pt = PT(), SC = .6, th = pt ? .7 : 1.15, hd = V(Math.sin(th), Math.cos(th), 0);
    const { w: rw, D } = mkRocket({ legs: true, fins: true }, 'red', SC);
    D.pay.add(RK.stack(5));
    K.add(rw, pt ? -1.8 : -2.6, pt ? -2.7 : -1.5, 0); rw.rotation.z = -th;
    K.frameTo(pt ? [V(-2.9, -3.4, 0), V(2.9, -3.4, 0), V(0, 3.4, 0)] : [V(-4.6, -2.7, 0), V(4.6, -2.7, 0), V(0, 2.8, 0)], { elev: 2 }, true);
    let sput = true;
    K.on((dt, t) => { if (sput) D.fire(1, .45 + .3 * Math.sin(t * 9) + .2 * Math.sin(t * 23)); });
    await say(c.k('s1'));
    say(c.k('task'));
    await H.tapBtn({ icon: ICON.sep, label: 'ui.sep' }, c.k('task'));
    sput = false; D.fire(1, 0);
    const s1 = D.s1; K.lv.attach(s1);
    const a = s1.position.clone();
    K.tween(3, t => { s1.position.copy(a).addScaledVector(hd, -5.5 * t); s1.rotation.z -= .004; s1.scale.setScalar(SC * (1 - .5 * t)); }).then(() => { s1.visible = false; });
    D.fire(2, 1); sfx('whoosh');
    const r0 = rw.position.clone();
    K.tween(1.6, t => { rw.position.copy(r0).addScaledVector(hd, 1 * K.ease(t)); });
    await say(c.k('sep'));
    await say(c.k('s2'));
    // 把兩片罩子往兩邊拉開
    const halves = [D.fairL, D.fairR], open = [false, false];
    say(c.k('task2'));
    const nextI = () => open.indexOf(false);
    const farPt = i => halves[i].localToWorld(V((i ? 1 : -1) * 2.4, 1, 0));
    const offC = coach(c.k('task2'), () => (nextI() >= 0 ? K.hand(halves[nextI()].userData.c, 'drag', farPt(nextI())) : null));
    await new Promise(res => {
      const pull = i => {
        if (i < 0 || open[i]) return;
        open[i] = true; sfx('pop'); note(i + 4);
        const hf = halves[i], s = i ? 1 : -1;
        K.tween(1.6, t => { hf.position.x = s * 3.4 * K.ease(t); hf.rotation.z = -s * 1.1 * t; hf.position.y = RK.H2 - 1.5 * t * t; if (t > .7) hf.scale.setScalar(1 - (t - .7) / .3 * .99); }).then(() => { hf.visible = false; });
        if (open.every(Boolean)) setTimeout(res, FAST ? 30 : 900);
      };
      let d0 = null;
      const near = p => K.nearest(p, halves.map((hf, i) => (open[i] ? null : hf.userData.c)), { max: 110 });
      K.inputs({
        down(p) { d0 = { p, i: near(p) }; },
        move(p) { if (d0 && d0.i >= 0 && Math.hypot(p.x - d0.p.x, p.y - d0.p.y) > 26) { pull(d0.i); d0 = null; } },
        up(p) { if (d0 && d0.i >= 0 && !p.cancel) pull(d0.i); d0 = null; },
      });
      K.keys((k, dn, rep) => { if (k === 'space' || k === 'enter') { if (dn && !rep) pull(nextI()); return true; } return false; });
      st.win = () => { pull(0); pull(1); };
      st.aid = () => { const i = nextI(); return i < 0 ? null : { kb: ['space'], ptr: { drag: [scr(halves[i].userData.c), scr(farPt(i))] } }; };
    });
    offC(); st.aid = null; st.win = null; K.inputs({});
    sfx('ok');
    await say(c.k('open'));
  });

  // ========== 5 放出衛星：點那一疊，再點每一個 ==========
  const ch5 = () => chapter(5, async c => {
    const big = spaceScene();
    const pt = PT();
    const { w: rw, D } = mkRocket({ body1: false, inter: false, eng: false, legs: false, fins: false, fair: false }, 'red', 1);
    const stk = RK.stack(5); D.pay.add(stk);
    rw.rotation.z = -Math.PI / 2; K.add(rw, -7.4, .2, 0);
    D.fire(2, .8);
    K.frameTo(pt ? [V(-2.7, -2.8, 0), V(2.7, -2.8, 0), V(0, 3, 0)] : [V(-4.6, -2.6, 0), V(4.6, -2.6, 0), V(0, 2.8, 0)], { elev: 2 }, true);
    K.tween(.8, t => D.fire(2, .8 * (1 - t)));
    await say(c.k('s1')); await say(c.k('s2'));
    say(c.k('task'));
    await tapObj(stk, c.k('task'), { max: 130, dy: 0 });
    // 整疊放出去，慢慢散開、排成一排
    sfx('pop');
    const sats = stk.userData.sats, sp = pt ? 1.06 : 1.7, QT = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0));
    sats.forEach(s => K.lv.attach(s));
    const from = sats.map(s => ({ p: s.position.clone(), q: s.quaternion.clone() }));
    const r0 = rw.position.x;
    K.tween(2.6, t => { rw.position.x = r0 - 7 * K.ease(t); });
    await K.tween(2.4, t => { sats.forEach((s, i) => { const k = K.ease(clamp(t * 1.5 - i * .1, 0, 1)); s.position.lerpVectors(from[i].p, V((i - 2) * sp, 0, 0), k); s.quaternion.slerpQuaternions(from[i].q, QT, k); }); });
    rw.visible = false;
    await say(c.k('out'));
    // 點每一個衛星，打開太陽能板
    say(c.k('task2'));
    const open = sats.map(() => false);
    const nextI = () => open.indexOf(false);
    const offC = coach(c.k('task2'), () => (nextI() >= 0 ? K.hand(sats[nextI()], 'tap') : null));
    await new Promise(res => {
      const unfold = i => {
        if (i < 0 || open[i]) return;
        open[i] = true; sfx('tap'); note(open.filter(Boolean).length + 1);
        K.tween(.6, t => sats[i].userData.open(K.ease(t)));
        if (open.every(Boolean)) setTimeout(res, FAST ? 30 : 800);
      };
      K.inputs({ up(p) { if (!p.cancel) unfold(K.nearest(p, sats.map((s, i) => (open[i] ? null : s)), { max: 62 })); } });
      K.keys((k, dn, rep) => { if (k === 'space' || k === 'enter') { if (dn && !rep) unfold(nextI()); return true; } return false; });
      st.win = () => sats.forEach((s, i) => unfold(i));
      st.aid = () => (nextI() >= 0 ? { kb: ['space'], ptr: { tap: scr(sats[nextI()]) } } : null);
    });
    offC(); st.aid = null; st.win = null; K.inputs({});
    sfx('ok');
    await say(c.k('sun'));
    // 拉遠：一顆地球，衛星排成一列繞著它轉
    await K.tween(.6, t => { sats.forEach(s => s.scale.setScalar(1 - t * .99)); });
    sats.forEach(s => { s.visible = false; }); big.visible = false;
    const e = RK.earth(2.5); K.add(e, 0, -.2, 0); e.scale.setScalar(.01);
    const tilt = new T.Group(), spin = new T.Group(); tilt.rotation.set(.5, 0, .25); tilt.position.y = -.2; tilt.add(spin); K.lv.add(tilt);
    for (let i = 0; i < 5; i++) { const s = RK.flatSat(); s.userData.open(1); s.scale.setScalar(.3); const a = i * .26; s.position.set(Math.cos(a) * 3.5, 0, Math.sin(a) * 3.5); s.rotation.y = -a; spin.add(s); }
    K.shade(tilt);
    K.on(dt => { spin.rotation.y += dt * .7; e.rotation.y += dt * .08; });
    const R2 = pt ? 3.7 : 4.4;
    K.frameTo([V(-R2, -3.6, 0), V(R2, -3.6, 0), V(0, 3.4, 0)], { elev: 12 });
    sfx('chord');
    await K.tween(.6, t => e.scale.setScalar(Math.max(.01, K.outBack(t))));
    await say(c.k('orbit'));
  });

  // ---------- 降落（第 6 關和結尾共用）：左右箭頭對準船，按住噴火慢下來 ----------
  const SC6 = .6, GY = RK.DECK + RK.LEGDROP * SC6, VMAX = 4.4, VOK = 2.3;
  function seaScene() {
    setBg(0x8FC3E0); H.fog(150, 230);
    K.lv.add(RK.backdrop([[-12, 0x9CCBE4], [6, 0x8FC3E0], [15, 0x3C6FB0], [24, 0x1E2447], [70, 0x14172E]], -16));
    K.add(RK.ship(), 0, 0, 0);
    K.lv.add(RK.clouds([[-7, 8, -7, 1.3], [6, 10.5, -8, 1.5], [11, 6.5, -6, 1], [-12, 12, -9, 1.2]]));
    K.lv.add(RK.stars(120, [-30, 30, 20, 50, -14]));
    const b = mkRocket({ s2: false, fair: false }, 'red', SC6);
    b.D.setFins(0);
    return b;
  }
  function landGame({ w: bw, D }, startX, startY = 18) {
    const pt = PT(), ep = epoch;
    return new Promise(res => {
      const pad = H.pad({ fire: true }), spd = H.gauge('spd right');
      let x = startX, y = startY, vx = 0, vy = -2.4, legs = D.legK > .5, live = true, hold = 0;
      H.follow({ at: () => V(x * .5, Math.max(y + 1.2, 3.4), 0), off: V(0, .6, pt ? 18 : 13.5), k: .02 });
      const again = why => { say('c6.' + why); sfx('no'); K.poke(bw.userData.j, .5); y = Math.max(y, GY) + 9; vy = -.5; hold = .5; };
      const ok = () => { live = false; y = GY; D.fire(1, 0); bw.rotation.z = 0; bw.position.set(x, y, 0); K.poke(bw.userData.j, .35); sfx('land'); pad.off(); spd.el.remove(); st.aid = null; st.win = null; res(); };
      K.on(dt => {
        if (!live || ep !== epoch) return;
        dt = Math.min(dt, .05);
        if (hold > 0) { hold -= dt; D.fire(1, 0); bw.position.set(x, y, 0); return; }
        const f = pad.fire;
        vy = clamp(vy + (f ? 4.2 : -3) * dt, -VMAX, 1.4);
        vx += (pad.x * 2.6 - vx) * Math.min(1, dt * 4);
        x = clamp(x + vx * dt, -6, 6); y += vy * dt;
        D.fire(1, f ? 1 : 0);
        if (!legs && y < GY + 6) { legs = true; K.tween(.5, t => D.setLegs(K.ease(t))); sfx('pop'); say('c6.legs'); }
        pad.F.classList.toggle('hint', y - GY < 6.5 && -vy > VOK && !f);
        spd.set(-vy / VMAX);
        if (y <= GY) { if (Math.abs(x) > 1.75) again('off'); else if (-vy > VOK) again('fast'); else { ok(); return; } }
        bw.position.set(x, y, 0); bw.rotation.z = -vx * .07;
      });
      st.win = () => { x = 0; vy = 0; ok(); };
      st.aid = () => {
        if (!live || hold > 0) return NOOP;
        if (Math.abs(x) > .45) return { kb: { hold: x > 0 ? 'left' : 'right', ms: 200 }, ptr: { hold: ctr(x > 0 ? pad.L : pad.R), ms: 200 } };
        if (y - GY < 6 && vy < -1.4) return { kb: { hold: 'space', ms: 280 }, ptr: { hold: ctr(pad.F), ms: 280 } };
        return NOOP;
      };
    });
  }

  // ========== 6 第一節飛回來：點小翅膀，再降落 ==========
  const ch6 = () => chapter(6, async c => {
    const pt = PT(), b = seaScene(), { w: bw, D } = b;
    const x0 = pt ? 2 : 3.4;
    K.add(bw, x0, 23, 0); bw.rotation.z = 2.5;
    K.frameTo([V(-3, 18, 0), V(3, 18, 0), V(0, 25, 0)], { elev: 2 }, true);
    H.follow({ at: () => V(bw.position.x * .5, bw.position.y + 1, 0), off: V(0, .6, pt ? 18 : 13.5), k: .02 }, true);
    let drift = true;
    K.on(dt => { if (drift) bw.position.y -= dt * .35; });
    await say(c.k('s1'));
    // 翻身：冷氣小噴嘴噗噗兩下，引擎朝下
    const puff = K.dots(8, .14, RK.lit(0xFFFFFF, .8)); K.lv.add(puff);
    let pt0 = 0; K.on(dt => { pt0 += dt; const top = bw.localToWorld(V(0, RK.EB + RK.H1, 0)); puff.userData.P.forEach((q, i) => { const k = (pt0 * 1.6 + i / 8) % 1; q.life = pt0 < 1.7 ? 1 : 0; q.s = 1 - k; q.p.set(top.x + (i % 2 ? 1 : -1) * (.4 + k * 1.4), top.y + Math.sin(i) * .3, 0); }); puff.userData.sync(); });
    sfx('steam');
    const flip = K.tween(1.7, t => { bw.rotation.z = 2.5 * (1 - K.ease(t)); });
    await say(c.k('s2')); await flip;
    say(c.k('task'));
    await tapObj(bw, c.k('task'), { max: 150, dy: 1.6 });
    sfx('pop'); await K.tween(.5, t => D.setFins(K.ease(t)));
    K.poke(bw.userData.j, .2);
    await say(c.k('fin'));
    drift = false;
    say(c.k('task2'));
    const offC = coach(c.k('task2'));
    await landGame(b, bw.position.x, bw.position.y);
    offC(); sfx('win');
    await say(c.k('land'));
    await say(c.k('reuse'));
  });

  // ---------- 結尾：總結三句，之後可以一直練習降落 ----------
  async function finale() {
    if (!K.mount()) { stage.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; await say('sum.1'); return; }
    epoch++; const ep = epoch;
    H.follow(null); H.clearUi(); H.cleanup();
    K.level();
    const pt = PT(), b = seaScene(), { w: bw, D } = b;
    D.setLegs(1); D.setFins(1); K.add(bw, 0, GY, 0);
    K.frameTo([V(-3.4, 0, 0), V(3.4, 0, 0), V(0, 5, 0)], { elev: 6 }, true);
    const cd = document.createElement('div'); cd.className = 'k3-card'; cd.innerHTML = '<div class="chtitle">' + G.Zs('fin.title') + '</div>'; K.ov.appendChild(cd);
    sfx('win');
    for (const k of ['sum.1', 'sum.2', 'sum.3']) await say(k);
    cd.remove();
    if (ep !== epoch) return;
    const cnt = H.ui('rk-count', ICON.star + '<span>0</span>');
    let n = 0;
    (async () => {
      for (;;) {
        // 再飛上去，換一個位置掉下來
        const sx = (Math.random() < .5 ? -1 : 1) * (1.6 + Math.random() * (pt ? 1 : 2.4)), from = bw.position.clone();
        H.follow({ at: () => V(bw.position.x * .5, Math.max(bw.position.y + 1.2, 3.4), 0), off: V(0, .6, pt ? 18 : 13.5), k: .02 });
        sfx('whoosh'); D.fire(1, 1);
        await K.tween(2.4, t => { bw.position.set(K.lerp(from.x, sx, t), from.y + 17 * K.ease(t), 0); if (t > .3) D.setLegs(Math.max(0, 1 - (t - .3) * 3)); });
        if (ep !== epoch) return;
        D.fire(1, 0);
        await landGame(b, sx, bw.position.y);
        if (ep !== epoch) return;
        n++; cnt.querySelector('span').textContent = String(n); cnt.classList.remove('new'); void cnt.offsetWidth; cnt.classList.add('new');
        sfx('win'); note(n % 8);
        await K.wait(1.4);
        if (ep !== epoch) return;
      }
    })();
    await say('fin.free');
  }

  const wrap = f => H.wrapCh(async () => { epoch++; await f(); });
  G.run({
    saveKey: 'rocket-launch-v1', stamp: '發射',
    heroArt: '<svg viewBox="0 0 100 100"><circle cx="50" cy="118" r="52" fill="#7FB8DC"/><g transform="rotate(32 50 50)"><path d="M50 4c11 9 14 19 14 30v30H36V34c0-11 3-21 14-30z" fill="#FFF8EE" stroke="#5D5550" stroke-width="4"/><rect x="36" y="44" width="28" height="8" fill="#3B3430"/><rect x="36" y="33" width="28" height="5" fill="#F05A3C"/><path d="M42 64h16l-3 7H45z" fill="#8E8A84"/><path d="M44 71l6 16 6-16z" fill="#F2A33A"/></g><circle cx="16" cy="20" r="2" fill="#EDB92E"/><circle cx="84" cy="14" r="2.4" fill="#EDB92E"/><circle cx="90" cy="46" r="1.8" fill="#EDB92E"/></svg>',
    chapters: [ch1, ch2, ch3, ch4, ch5, ch6].map(wrap), finale,
  });
})();
