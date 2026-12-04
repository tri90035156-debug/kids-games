// 《空拍機小飛手》的飛行：遙控器兩支搖桿（畫面上＋鍵盤）、飛行手感、跟在後面的鏡頭、空拍機相機拍照。
// Mode 2：左搖桿上下＝升降、左右＝原地轉身；右搖桿＝前後左右。鍵盤：W S A D＝左搖桿，方向鍵＝右搖桿，P＝拍照。
// 放開搖桿＝停在空中（定高定點）。往前飛時機身往前斜、後面的馬達轉快（看得到原理）。
// FLY.start({ obj, drone, axes:{L:'y'|'x'|'xy'|null, R:'xy'|null}, lockY, world, onTick }) → s；FLY.stop()。
window.FLY = (() => {
  'use strict';
  const T = THREE, K = K3;
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const GROUND = DR.GROUND, VMAX = 3.4, VUP = 2.3, YAWR = 1.5;
  let s = null;

  // ---------- 搖桿（畫面上） ----------
  const ARW = {
    up: '<path d="M50 6 L60 20 H40Z"/>', down: '<path d="M50 94 L60 80 H40Z"/>', left: '<path d="M6 50 L20 40 V60Z"/>', right: '<path d="M94 50 L80 40 V60Z"/>',
  };
  function stickEl(side) {
    const el = document.createElement('div'); el.className = 'dr-stick ' + side;
    el.innerHTML = '<div class="dr-base"><svg class="dr-arw" viewBox="0 0 100 100" aria-hidden="true"></svg><i class="dr-thumb"></i></div><div class="dr-keys"></div>';
    const base = el.querySelector('.dr-base'), thumb = el.querySelector('.dr-thumb');
    const st = { el, base, thumb, x: 0, y: 0, id: null, ax: '' };
    const setP = ev => {
      const r = base.getBoundingClientRect(), R = r.width / 2;
      let x = (ev.clientX - r.left - R) / (R * .62), y = -(ev.clientY - r.top - R) / (R * .62);
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      x = Math.abs(x) < .12 ? 0 : x; y = Math.abs(y) < .12 ? 0 : y;
      // 推一點點也會動：有推就至少 4 成力（孩子常按在圓心附近，原本幾乎不動）
      const n = Math.hypot(x, y); if (n > 0 && n < 1) { const k = (.4 + .6 * n) / n; x *= k; y *= k; }
      st.x = x; st.y = y;
    };
    base.addEventListener('pointerdown', ev => { ev.preventDefault(); G.unlockAudio(); st.id = ev.pointerId; try { base.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } setP(ev); el.classList.add('on'); if (s) s.touched = performance.now(); });
    base.addEventListener('pointermove', ev => { if (ev.pointerId === st.id) setP(ev); });
    const up = ev => { if (ev.pointerId !== st.id) return; st.id = null; st.x = 0; st.y = 0; el.classList.remove('on'); };
    base.addEventListener('pointerup', up); base.addEventListener('pointercancel', up);
    return st;
  }
  function paintAxes(st, ax, keys) {
    st.ax = ax || '';
    st.el.hidden = !ax;
    st.base.querySelector('.dr-arw').innerHTML = (ax.includes('y') ? ARW.up + ARW.down : '') + (ax.includes('x') ? ARW.left + ARW.right : '');
    st.el.querySelector('.dr-keys').innerHTML = keys.map(k => '<kbd class="kc">' + k + '</kbd>').join('');
  }

  // ---------- 開始飛 ----------
  function start(o) {
    stop();
    const D = o.drone.userData.D;
    s = {
      obj: o.obj, D, p: o.obj.position, v: V(), yaw: o.obj.rotation.y, yawV: 0, camYaw: o.obj.rotation.y,
      axes: Object.assign({ L: null, R: null }, o.axes || {}), lockY: o.lockY != null ? o.lockY : null, auto: null,
      landed: o.obj.position.y <= GROUND + .02, motor: o.obj.position.y <= GROUND + .02 ? 0 : 1, idle: 0,
      R: o.world ? o.world.userData.R - 1.6 : 15, obstacles: o.world ? o.world.userData.obstacles : [],
      key: { w: 0, s: 0, a: 0, d: 0, up: 0, down: 0, left: 0, right: 0 }, ks: { lx: 0, ly: 0, rx: 0, ry: 0 },
      in: { lx: 0, ly: 0, rx: 0, ry: 0 }, onTick: o.onTick || null, cp: null, cl: null, snapQ: null, bumpT: 0, touched: 0,
      guide: null, guideTo: null, t: 0,
    };
    const box = document.createElement('div'); box.className = 'dr-sticks';
    s.L = stickEl('L'); s.Rs = stickEl('R'); box.append(s.L.el, s.Rs.el); K.ov.appendChild(box); s.box = box;
    setAxes(s.axes);
    s.offK = K.keys((k, dn) => {
      if (k in s.key) { s.key[k] = dn ? 1 : 0; if (dn) s.touched = performance.now(); return true; }
      return false;
    });
    s.offF = K.v.on(tick);
    return s;
  }
  function setAxes(ax) {
    Object.assign(s.axes, ax);
    const L = s.axes.L || '';
    paintAxes(s.L, L, (L.includes('y') ? ['W', 'S'] : []).concat(L.includes('x') ? ['A', 'D'] : []));
    paintAxes(s.Rs, s.axes.R || '', ['↑', '↓', '←', '→']);
  }
  function stop() {
    if (!s) return;
    if (s.offF) s.offF(); if (s.offK) s.offK();
    quiet();
    if (s.box) s.box.remove();
    if (s.guide && s.guide.parent) s.guide.parent.remove(s.guide);
    s = null;
  }

  // ---------- 每一畫面（在 kit3d 的鏡頭之後執行，所以鏡頭聽這裡的） ----------
  const f = V(), r = V(), tmp = V(), tmp2 = V();
  function tick(dt, t) {
    if (!s) return;
    s.t += dt;
    const k = s.key, ks = s.ks, ax = s.axes;
    // 鍵盤也慢慢推到底（像手指推搖桿）
    const ramp = (cur, want) => cur + clamp(want - cur, -dt * 5, dt * 5);
    ks.ly = ramp(ks.ly, k.w - k.s); ks.lx = ramp(ks.lx, k.d - k.a); ks.ry = ramp(ks.ry, k.up - k.down); ks.rx = ramp(ks.rx, k.right - k.left);
    const L = ax.L || '', Rr = ax.R || '';
    const inp = s.in;
    inp.ly = L.includes('y') ? clamp(s.L.y + ks.ly, -1, 1) : 0;
    inp.lx = L.includes('x') ? clamp(s.L.x + ks.lx, -1, 1) : 0;
    inp.ry = Rr.includes('y') ? clamp(s.Rs.y + ks.ry, -1, 1) : 0;
    inp.rx = Rr.includes('x') ? clamp(s.Rs.x + ks.rx, -1, 1) : 0;
    // 畫面上的搖桿頭跟著動（按鍵盤也看得到搖桿怎麼推）
    [[s.L, inp.lx, inp.ly], [s.Rs, inp.rx, inp.ry]].forEach(([st, x, y]) => { st.thumb.style.transform = 'translate(' + (x * 72).toFixed(1) + '%,' + (-y * 72).toFixed(1) + '%)'; st.el.classList.toggle('push', Math.hypot(x, y) > .15); });

    const p = s.p, v = s.v;
    // 馬達：停在地上、沒有推油門一秒＝慢慢停；一推油門就先轉起來
    let thr = inp.ly;
    if (s.auto) thr = clamp((s.auto.y - p.y) * 1.6, -1, 1);
    else if (s.lockY != null) thr = clamp((s.lockY - p.y) * 1.6, -1, 1);
    if (s.landed) {
      if (thr > .15) { s.motor = Math.min(1, s.motor + dt * 3); s.idle = 0; }
      else { s.idle += dt; if (s.idle > .6) s.motor = Math.max(0, s.motor - dt * 1.2); }
    } else s.motor = 1;
    const canLift = s.motor >= 1;
    // 速度：推多少飛多快，有一點慣性；放開＝停住
    const yawWant = -inp.lx * YAWR;
    s.yawV += (yawWant - s.yawV) * Math.min(1, dt * 6);
    if (!s.landed) s.yaw = wrapA(s.yaw + s.yawV * dt);
    f.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw)); r.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    tmp.copy(f).multiplyScalar(inp.ry * VMAX).addScaledVector(r, inp.rx * VMAX);
    if (s.landed) tmp.set(0, 0, 0);
    const kh = Math.min(1, dt * 2.6);
    v.x += (tmp.x - v.x) * kh; v.z += (tmp.z - v.z) * kh;
    const vyWant = canLift ? thr * VUP : 0;
    v.y += (vyWant - v.y) * Math.min(1, dt * 4);
    p.addScaledVector(v, dt);
    // 地面
    if (p.y <= GROUND) {
      if (!s.landed && v.y < -.3) { G.sfx('land'); if (s.obj.userData.j) K.poke(s.obj.userData.j, .3); }
      p.y = GROUND; if (v.y < 0) v.y = 0;
      if (!s.landed) { s.landed = true; s.idle = 0; }
    } else if (p.y > GROUND + .03) s.landed = false;
    if (p.y > 9) { p.y = 9; v.y = Math.min(0, v.y); }
    // 邊界：輕輕推回來
    const d0 = Math.hypot(p.x, p.z);
    if (d0 > s.R) { p.x *= s.R / d0; p.z *= s.R / d0; const n = tmp2.set(p.x, 0, p.z).normalize(); const dv = v.x * n.x + v.z * n.z; if (dv > 0) { v.x -= n.x * dv * 1.6; v.z -= n.z * dv * 1.6; } bump(); }
    // 樹、房子、風車、燈塔：軟軟彈開
    for (const ob of s.obstacles) {
      if (p.y > ob.h + .35) continue;
      const dx = p.x - ob.x, dz = p.z - ob.z, dd = Math.hypot(dx, dz), need = ob.r + .75;
      if (dd < need && dd > .001) {
        const nx = dx / dd, nz = dz / dd; p.x = ob.x + nx * need; p.z = ob.z + nz * need;
        const dv = v.x * nx + v.z * nz; if (dv < 0) { v.x -= nx * dv * 1.7; v.z -= nz * dv * 1.7; }
        bump();
      }
    }
    s.obj.rotation.y = s.yaw;
    // 機身傾斜：往前飛＝機頭往下、往右飛＝右邊往下
    const fv = v.x * f.x + v.z * f.z, rv = v.x * r.x + v.z * r.z;
    const tl = s.D.tilt;
    tl.rotation.x += (-fv / VMAX * .34 - tl.rotation.x) * Math.min(1, dt * 8);
    tl.rotation.z += (-rv / VMAX * .34 - tl.rotation.z) * Math.min(1, dt * 8);
    // 停在空中的時候輕輕晃
    if (!s.landed) s.D.tilt.position.y = Math.sin(t * 2.2) * .04; else s.D.tilt.position.y = 0;
    // 四個馬達的轉速：基本＋油門；往前飛後面的快、往右飛左邊的快、往右轉藍色的快
    const base = s.motor * (1 + thr * .25), fn = fv / VMAX, rn = rv / VMAX, yn = -s.yawV / YAWR;
    DR.TIP.forEach((tp, i) => { s.D.spin[i] = Math.max(0, base + (s.motor ? (.32 * fn * Math.sign(tp.z) - .32 * rn * Math.sign(tp.x) + .3 * yn * (s.D.dir[i] > 0 ? 1 : -1)) : 0)); });
    hum(s.motor * (1 + Math.abs(thr) * .15 + Math.hypot(fn, rn) * .1));
    // 指路箭頭
    if (s.guide) {
      const to = s.guideTo;
      s.guide.visible = !!to && !s.snapQ;
      if (to) {
        const dx = to.x - p.x, dz = to.z - p.z, dd = Math.hypot(dx, dz);
        s.guide.visible = s.guide.visible && dd > 2.2;
        s.guide.position.set(p.x + dx / dd * 1.5, p.y + .9, p.z + dz / dd * 1.5);
        s.guide.rotation.set(0, Math.atan2(-dx, -dz), 0);
        s.guide.scale.setScalar(1 + Math.sin(t * 5) * .08);
      }
    }
    if (s.onTick) s.onTick(s, dt);
    camera(dt);
  }
  function bump() { const now = performance.now(); if (now - s.bumpT > 400) { s.bumpT = now; G.sfx('bump'); if (s.obj.userData.j) K.poke(s.obj.userData.j, -.25); } }

  // 很低很小的嗡嗡（正弦），轉越快音越高一點
  let AC = null, osc = null, gain = null;
  function hum(level) {
    if (!G.S.sound) level = 0;
    try {
      if (!AC) { if (level <= 0) return; AC = new (window.AudioContext || window.webkitAudioContext)(); osc = AC.createOscillator(); gain = AC.createGain(); osc.type = 'sine'; osc.frequency.value = 110; gain.gain.value = 0; osc.connect(gain).connect(AC.destination); osc.start(); }
      const t = AC.currentTime;
      gain.gain.setTargetAtTime(level > 0 ? .018 * Math.min(1.4, level) : 0, t, .15);
      osc.frequency.setTargetAtTime(96 + level * 36, t, .2);
    } catch (e) { /* 沒有 WebAudio 就算了 */ }
  }
  function quiet() { hum(0); }

  // ---------- 鏡頭：跟在空拍機後面，跟著它轉身 ----------
  function camera(dt) {
    const cam = K.cam, pt = K.portrait();
    const fov = pt ? 60 : 46;
    if (s.snapQ) { photoPose(); return; }
    if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.aspect = K.v.w / Math.max(1, K.v.h); cam.updateProjectionMatrix(); }
    s.camYaw = wrapA(s.camYaw + wrapA(s.yaw - s.camYaw) * Math.min(1, dt * 2.4));
    const back = pt ? 7.2 : 7, up = pt ? 4 : 3.6;
    const cf = tmp.set(-Math.sin(s.camYaw), 0, -Math.cos(s.camYaw));
    const want = tmp2.copy(s.p).addScaledVector(cf, -back); want.y = Math.max(1.4, s.p.y + up - Math.min(1.2, (s.p.y - GROUND) * .25));
    const look = V().copy(s.p).addScaledVector(cf, 2.4); look.y = s.p.y - (pt ? .2 : .9);   // 橫的畫面：空拍機往上一點，不被拍照鈕擋住
    // 第一次：從現在的鏡頭位置慢慢轉過來（不跳）
    if (!s.cp) { s.cp = cam.position.clone(); s.cl = cam.position.clone().add(cam.getWorldDirection(V()).multiplyScalar(cam.position.distanceTo(look))); }
    const kc = Math.min(1, dt * (s.t < 1.2 ? 2.5 : 6));
    s.cp.lerp(want, kc); s.cl.lerp(look, kc);
    cam.position.copy(s.cp); cam.lookAt(s.cl); cam.updateMatrixWorld();
    const sun = K.scene.children.find(o => o.isDirectionalLight);
    if (sun) { sun.target.position.copy(s.p).setY(0); sun.position.copy(s.p).setY(0).add(tmp.set(-6, 14, 8)); }
  }
  // 拍照：這一畫面改用空拍機前面的相機看出去，畫完馬上存成圖片
  function photoPose() {
    const cam = K.cam, q = s.snapQ; s.snapQ = null;
    const cp = s.D.cam.getWorldPosition(V());
    const fw = V(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
    cam.position.copy(cp).addScaledVector(fw, .25);
    // o.fov＝拉近鏡頭（遠的東西拍大一點）；o.at＝要拍的東西，鏡頭上下對準它的高度（左右還是照機頭的方向）
    const o = s.snapO || {}; s.snapO = null;
    const fov0 = cam.fov; cam.fov = o.fov || 62; cam.aspect = K.v.w / Math.max(1, K.v.h); cam.updateProjectionMatrix();
    if (o.at) { const d = Math.max(2, Math.hypot(o.at.x - cp.x, o.at.z - cp.z)); cam.lookAt(V().copy(cp).addScaledVector(fw, d).setY(o.at.y)); }
    else cam.lookAt(V().copy(cp).addScaledVector(fw, 10).add(V(0, -1.6, 0)));
    cam.updateMatrixWorld();
    const was = s.D.root.visible; s.D.root.visible = false;
    if (s.guide) s.guide.visible = false;
    const canvas = K.v.el.querySelector('canvas');
    queueMicrotask(() => { let url = ''; try { url = canvas.toDataURL('image/jpeg', .82); } catch (e) { /* ignore */ } cam.fov = fov0; cam.updateProjectionMatrix(); if (s) s.D.root.visible = was; q(url); });
  }
  const snap = o => new Promise(res => { if (!s) { res(''); return; } s.snapO = o || null; s.snapQ = res; });
  // 目標在相機前面嗎：回傳 { ang（度）, dist }
  function aim(to) {
    const dx = to.x - s.p.x, dz = to.z - s.p.z;
    const want = Math.atan2(-dx, -dz);
    return { ang: Math.abs(wrapA(want - s.yaw)) * 180 / Math.PI, dist: Math.hypot(dx, dz), turn: wrapA(want - s.yaw) };
  }
  // 自動升到某個高度（「先幫你飛到空中」）
  function rise(y) {
    return new Promise(res => {
      s.auto = { y }; s.landed = false;
      const iv = setInterval(() => { if (!s) { clearInterval(iv); res(); return; } if (Math.abs(s.p.y - y) < .08) { s.auto = null; clearInterval(iv); res(); } }, 50);
    });
  }
  function guide(to) {
    if (!s.guide) { s.guide = DR.arrow(); K.lv.add(s.guide); }
    s.guideTo = to;
  }
  return { start, stop, setAxes, snap, aim, rise, guide, quiet, get s() { return s; } };
})();
