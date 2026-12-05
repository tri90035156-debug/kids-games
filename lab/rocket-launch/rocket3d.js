// 《大火箭怎麼做》《大火箭出發》共用（2026-12-05，兩個資料夾各一份一模一樣的複本，改了要同步、md5 比對）。kit3d.js 之後載入。
// RK＝黏土模型（兩節式可回收火箭：第一節＋九個引擎＋腳＋格子小翅膀、黑色圈圈、第二節、兩片罩子、一疊扁扁的衛星）、
//      發射場、海上的船、地球、實驗道具（蠟燭、杯子、氣球、看得到裡面的燃料桶）。外觀是自己的黏土造型，沒有任何公司的標誌。
// RK.kit(hook)＝兩款遊戲共用的關卡工具：一關的骨架、猜猜看、按住、點按鈕、左右＋噴火按鈕、跟拍鏡頭、漸層天空、畫面鋪滿整頁。
// 火箭座標：y 往上，底（引擎噴口）在 y=0；腳打開時整枚要墊高 LEGDROP。
window.RK = (() => {
  'use strict';
  const T = THREE, K = K3;
  const { Z, say, sleep, FAST } = G;
  const C = {
    white: 0xFFF8EE, dark: 0x3B3430, gray: 0x8E8A84, lgray: 0xCFC9BF, red: 0xF05A3C, blue: 0x3C9BE0, gold: 0xF2A33A, amber: 0xF7C948,
    panel: 0x2F5FA8, lox: 0xBFE3F2, grass: 0xA9C4A3, leaf: 0x8DB487, pad: 0xE6DFD3, wood: 0xD9B27A, wood2: 0xB98E5A, water: 0x7FB8DC,
    sea: 0x5FA3CF, land: 0x8DB487, skin: 0xF6CDA8, roof: 0xF05A3C, cloud: 0xFFFFFF, deck: 0x4A4541,
  };
  const MAT = {};
  const mat = k => MAT[k] || (MAT[k] = K.clay(C[k] != null ? C[k] : k));
  const lit = (c, o = 1) => new T.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o >= 1, fog: false });
  const Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), P = new T.Vector3();
  const pc = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => [geo, new T.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz))];
  function merge(list) {
    const parts = list.map(([g, m]) => { const n = g.index ? g.toNonIndexed() : g.clone(); n.applyMatrix4(m); return n; });
    const out = new T.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(a => {
      const sz = a === 'uv' ? 2 : 3, len = parts.reduce((s, p) => s + p.attributes[a].count * sz, 0), arr = new Float32Array(len);
      let o = 0; parts.forEach(p => { arr.set(p.attributes[a].array, o); o += p.attributes[a].count * sz; });
      out.setAttribute(a, new T.BufferAttribute(arr, sz));
    });
    parts.forEach(p => p.dispose());
    return out;
  }
  const mm = (list, m) => { const x = new T.Mesh(merge(list), typeof m === 'string' ? mat(m) : m); x.castShadow = x.receiveShadow = true; return x; };
  const one = (geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
  const sph = (r, s = 18) => new T.SphereGeometry(r, s, Math.max(10, Math.round(s * .7)));
  const cylG = (rt, rb, h, s = 24, open = false) => new T.CylinderGeometry(rt, rb, h, s, 1, open);
  const boxG = (w, h, d) => new T.BoxGeometry(w, h, d);
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  // ---------- 火箭 ----------
  const R = .65, EB = .3, H1 = 4.4, HI = .5, H2 = 1.6, HF = 2.2, RF = .82;
  const Y2 = EB + H1 + HI, TOP = Y2 + H2 + HF, LEGDROP = .37;
  // 九個引擎的位置（中間 1 個、外圈 8 個），r＝外圈半徑
  const ring9 = r => [[0, 0]].concat(Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * Math.PI * 2) * r, Math.sin(i / 8 * Math.PI * 2) * r]));
  // 火焰：外橘內黃兩個圓錐，尖端朝下，原點在噴口
  function flame(r, len) {
    const g = new T.Group();
    const a = new T.Mesh(new T.ConeGeometry(r, len, 14, 1, true), lit(0xF2853A, .9)); a.rotation.x = Math.PI; a.position.y = -len / 2;
    const b = new T.Mesh(new T.ConeGeometry(r * .55, len * .7, 12, 1, true), lit(0xFFE28A, .95)); b.rotation.x = Math.PI; b.position.y = -len * .35;
    [a, b].forEach(m => { m.userData.noShadow = true; m.material.side = T.DoubleSide; });
    g.add(a, b); g.visible = false;
    return g;
  }
  // 三節身體（原點在各自的底）
  function body1G(stripe = 'red') {
    const g = new T.Group();
    g.add(one(cylG(R, R, H1, 28), 'white', 0, H1 / 2), one(cylG(R + .012, R + .012, .3, 28), stripe, 0, H1 - .55), one(cylG(R + .014, R + .014, .34, 28), 'dark', 0, .17));
    return g;
  }
  const interG = () => one(cylG(R + .005, R + .005, HI, 28), 'dark', 0, HI / 2);
  function body2G(stripe = 'red') {
    const g = new T.Group();
    g.add(one(cylG(R, R, H2, 28), 'white', 0, H2 / 2), one(cylG(R + .012, R + .012, .16, 28), stripe, 0, H2 - .3));
    return g;
  }
  // 罩子的一半（side：-1 左、1 右），原點在罩子底的中心
  const FAIR = [[R, 0], [RF, .32], [RF, 1.25], [RF * .9, 1.6], [RF * .68, 1.9], [RF * .38, 2.1], [0, HF]].map(([x, y]) => new T.Vector2(x, y));
  function fairHalf(side) {
    const m = K.clay(C.white); m.side = T.DoubleSide;
    const g = new T.Group();
    g.add(one(new T.LatheGeometry(FAIR, 14, side > 0 ? 0 : Math.PI, Math.PI), m));
    const c = new T.Group(); c.position.set(side * .5, 1, 0); g.add(c); g.userData.c = c;
    return g;
  }
  function legMesh() { return mm([pc(boxG(.15, 1.7, .22), .075, .85, 0), pc(boxG(.3, .09, .34), .1, 1.68, 0)], 'dark'); }
  function finMesh() { return mm([pc(boxG(.55, .07, .5), .275, 0, 0), pc(boxG(.45, .09, .06), .28, 0, .13), pc(boxG(.45, .09, .06), .28, 0, -.13), pc(boxG(.06, .09, .46), .2, 0, 0), pc(boxG(.06, .09, .46), .4, 0, 0)], 'gray'); }
  const bellsG = () => mm(ring9(.42).map(([x, z]) => pc(cylG(.07, .14, EB, 12), x, EB / 2, z)), 'gray');
  // has：哪些零件一開始就有（預設全部都有）。stripe：色帶顏色（'red'｜'blue'）
  function rocket(has = {}, stripe = 'red') {
    const h = Object.assign({ body1: true, inter: true, eng: true, legs: true, fins: true, s2: true, fair: true }, has);
    const root = new T.Group(), s1 = new T.Group(), s2 = new T.Group();
    root.add(s1, s2); s2.position.y = Y2;
    const body1 = body1G(stripe); body1.position.y = EB; body1.visible = h.body1;
    const inter = interG(); inter.position.y = EB + H1; inter.visible = h.inter;
    const eng = bellsG(); eng.visible = h.eng;
    s1.add(body1, inter, eng);
    const legs = [0, 1, 2, 3].map(i => { const yaw = new T.Group(); yaw.rotation.y = i * Math.PI / 2 + Math.PI / 4; const pv = new T.Group(); pv.position.set(R + .03, EB + .15, 0); pv.add(legMesh()); yaw.add(pv); yaw.visible = h.legs; s1.add(yaw); return pv; });
    const fins = [0, 1, 2, 3].map(i => { const yaw = new T.Group(); yaw.rotation.y = i * Math.PI / 2; const pv = new T.Group(); pv.position.set(R + .02, EB + H1 + HI - .14, 0); pv.add(finMesh()); yaw.add(pv); yaw.visible = h.fins; s1.add(yaw); return pv; });
    const f1 = flame(R * .8, 2.6); s1.add(f1);
    const body2 = body2G(stripe); body2.visible = h.s2;
    const bell2 = one(cylG(.12, .3, .4, 14), 'gray', 0, -.2); bell2.visible = h.s2;
    const f2 = flame(.3, 1.3); f2.position.y = -.4;
    const pay = new T.Group(); pay.position.y = H2;
    const fairL = fairHalf(-1), fairR = fairHalf(1); fairL.position.y = fairR.position.y = H2; fairL.visible = fairR.visible = h.fair;
    s2.add(body2, bell2, f2, pay, fairL, fairR);
    const D = {
      root, s1, s2, body1, inter, eng, body2, bell2, legs, fins, pay, fairL, fairR, f1, f2, p1: 0, p2: 0,
      setLegs(k) { legs.forEach(p => { p.rotation.z = -k * 2.05; }); D.legK = k; },
      setFins(k) { fins.forEach(p => { p.rotation.z = -(1 - k) * Math.PI / 2 * .97; }); D.finK = k; },
      show(part, on = true) { if (part === 'legs') legs.forEach(p => { p.parent.visible = on; }); else if (part === 'fins') fins.forEach(p => { p.parent.visible = on; }); else if (part === 'fair') fairL.visible = fairR.visible = on; else if (part === 's2') body2.visible = bell2.visible = on; else D[part].visible = on; },
      fire(stage, p) { if (stage === 1) D.p1 = p; else D.p2 = p; },
      update(dt, t) {
        [[f1, D.p1], [f2, D.p2]].forEach(([f, p]) => { f.visible = p > .02; if (f.visible) { const w = .55 + .45 * p; f.scale.set(w, p * (1 + .1 * Math.sin(t * 41) + .06 * Math.sin(t * 67)), w); } });
      },
    };
    D.setLegs(0); D.setFins(0);
    root.userData.D = D;
    return root;
  }
  // 散裝零件（給連連看、拖曳用），原點在中間
  function part(kind, stripe = 'red') {
    const g = new T.Group();
    if (kind === 's1') { const b = body1G(stripe); b.position.y = -H1 / 2; g.add(b); }
    else if (kind === 'inter') { const b = interG(); b.position.y = -HI / 2; g.add(b); }
    else if (kind === 's2') { const b = body2G(stripe); b.position.y = -H2 / 2; g.add(b); }
    else if (kind === 'leg') { const m = legMesh(); m.position.set(-.08, -.85, 0); g.add(m); }
    else if (kind === 'fin') { const m = finMesh(); m.position.x = -.275; m.rotation.x = Math.PI / 2; g.add(m); }
    else if (kind === 'fair') { [-1, 1].forEach(s => { const f = fairHalf(s); f.position.y = -HF / 2; g.add(f); }); }
    return g;
  }
  // 扁扁的衛星：一塊薄板＋左右兩片長長的太陽能板（收著的時候看不到），open(k) 打開
  function flatSat() {
    const g = new T.Group();
    g.add(mm([pc(boxG(.95, .11, .7))], 'lgray'), one(boxG(.3, .03, .3), 'gold', -.2, .06, .1));
    const pvs = [-1, 1].map(s => { const pv = new T.Group(); pv.position.set(0, 0, s * .35); pv.add(one(boxG(.6, .03, 1.7), 'panel', 0, 0, s * .85)); pv.visible = false; g.add(pv); return pv; });
    g.userData.open = k => pvs.forEach(pv => { pv.visible = k > .01; pv.scale.z = Math.max(.01, k); });
    return g;
  }
  // 一疊衛星，放在火箭的 pay 上
  function stack(n = 5) { const g = new T.Group(); const sats = Array.from({ length: n }, (_, i) => { const s = flatSat(); s.position.y = .12 + i * .17; g.add(s); return s; }); g.userData.sats = sats; return g; }

  // ---------- 第 2 關的大屁股：九個引擎的位置 ----------
  function engineBase() {
    const g = new T.Group();
    g.add(mm([pc(cylG(2.3, 2.3, .7, 36), 0, 0, -.35, Math.PI / 2)], 'white'), mm([pc(cylG(2.12, 2.12, .08, 36), 0, 0, .03, Math.PI / 2)], 'dark'));
    const pos = ring9(1.45);
    g.add(mm(pos.map(([x, y]) => pc(new T.TorusGeometry(.4, .05, 8, 22), x, y, .08)), 'gray'));
    const slots = pos.map(([x, y]) => { const s = new T.Group(); s.position.set(x, y, .1); g.add(s); return s; });
    const bells = slots.map(s => { const b = bell(); b.visible = false; s.add(b); return b; });
    g.userData = { slots, bells };
    return g;
  }
  // 一個引擎（噴口朝 +z），userData.f＝火焰
  function bell() {
    const g = new T.Group();
    g.add(mm([pc(cylG(.4, .2, .8, 20), 0, 0, .4, Math.PI / 2), pc(cylG(.24, .24, .16, 16), 0, 0, .05, Math.PI / 2)], 'gray'), mm([pc(cylG(.415, .39, .1, 20), 0, 0, .74, Math.PI / 2)], 'red'));
    const f = flame(.34, 1.5); f.rotation.x = -Math.PI / 2; f.position.z = .8; g.add(f);
    g.userData.f = f;
    return g;
  }

  // ---------- 實驗道具 ----------
  function candle() {
    const g = new T.Group();
    g.add(one(cylG(.24, .24, .8, 20), 'white', 0, .4), one(cylG(.5, .55, .1, 24), 'gold', 0, .05), one(cylG(.025, .025, .16, 6), 'dark', 0, .86));
    const f = new T.Mesh(sph(.16, 14), lit(0xF2A33A)); f.scale.set(1, 1.7, 1); f.position.y = 1.14; f.userData.noShadow = true;
    const f2 = new T.Mesh(sph(.08, 10), lit(0xFFE9A8)); f2.scale.set(1, 1.6, 1); f2.position.y = 1.08; f2.userData.noShadow = true;
    const fl = new T.Group(); fl.add(f, f2); g.add(fl);
    g.userData.flame = fl;
    return g;
  }
  // 倒扣的玻璃杯（原點在杯口，也就是下面）
  function cup() {
    const g = new T.Group(), gl = K.glass(0xE6F4FA, .32); gl.side = T.DoubleSide;
    const a = new T.Mesh(cylG(.6, .72, 1.9, 28, true), gl); a.position.y = .95;
    const b = new T.Mesh(cylG(.6, .6, .06, 28), gl); b.position.y = 1.9;
    [a, b].forEach(m => { m.userData.noShadow = true; });
    g.add(a, b);
    return g;
  }
  function balloon(color = 'red') {
    const g = new T.Group();
    const b = one(sph(.5, 22), color, 0, .68); b.scale.set(1, 1.2, 1);
    g.add(b, one(new T.ConeGeometry(.1, .16, 10), color, 0, .06));
    return g;
  }
  // 看得到裡面的火箭：下面一桶燃料（琥珀色）、上面一桶氧氣（淡藍色），set(i, k) 設高度
  function cutaway() {
    const g = new T.Group(), gl = K.glass(0xE6F4FA, .28), RR = 1, HH = 2.2;
    const shell = new T.Mesh(cylG(RR, RR, HH * 2 + .5, 30, true), gl); shell.position.y = .5 + HH + .25; shell.userData.noShadow = true;
    g.add(shell, one(cylG(RR + .02, RR + .02, .12, 30), 'dark', 0, .5 + HH + .25), one(cylG(RR + .02, RR + .02, .5, 30), 'dark', 0, .25),
      one(new T.ConeGeometry(RR, 1.3, 30), 'white', 0, .5 + HH * 2 + .5 + .65), mm(ring9(.6).map(([x, z]) => pc(cylG(.1, .2, .36, 12), x, -.14, z)), 'gray'));
    const liq = [['gold', .52], ['lox', .5 + HH + .33]].map(([c, y0]) => { const m = one(cylG(RR - .08, RR - .08, 1, 26), c, 0, y0); m.userData.y0 = y0; m.userData.noShadow = true; m.castShadow = false; return m; });
    liq.forEach(m => g.add(m));
    const mid = [0, 1].map(i => { const o = new T.Group(); o.position.set(RR + .1, liq[i].userData.y0 + HH * .45, 0); g.add(o); return o; });
    g.userData = { set(i, k) { const m = liq[i], h = Math.max(.01, k) * (HH - .2); m.scale.y = h; m.position.y = m.userData.y0 + h / 2; m.visible = k > .01; }, mid, top: .5 + HH * 2 + 1.8 };
    g.userData.set(0, 0); g.userData.set(1, 0);
    return g;
  }

  // ---------- 小圖示（連連看右邊）----------
  const icoStand = () => { const g = new T.Group(); g.add(one(cylG(.62, .62, .12, 28), 'pad', 0, .06), mm([pc(boxG(.9, .04, .14), 0, .14, 0, 0, Math.PI / 4), pc(boxG(.9, .04, .14), 0, .14, 0, 0, -Math.PI / 4)], 'gold')); return g; };
  const icoSteer = () => { const g = new T.Group(); g.add(mm([pc(new T.TorusGeometry(.42, .09, 10, 20, Math.PI * 1.4), 0, .5, 0), pc(new T.ConeGeometry(.2, .36, 12), .44, .42, 0, 0, 0, Math.PI)], 'blue')); return g; };
  const icoGuard = () => { const g = new T.Group(); g.add(one(new T.SphereGeometry(.6, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), 'red', 0, .1), one(boxG(.42, .1, .32), 'lgray', 0, .2, 0)); return g; };

  // ---------- 場景 ----------
  function floor(r = 9, color = 'pad') { const g = new T.Group(); g.add(one(cylG(r, r, .2, 48), color, 0, -.1)); return g; }
  function table() { const g = new T.Group(); g.add(one(cylG(5.4, 5.4, .3, 48), 'wood', 0, -.15), one(cylG(5.1, 5.1, .04, 48), 'white', 0, .02)); return g; }
  // 小人、小車、小房子（看得出火箭有多大）。一種顏色合成一個 mesh。
  function crowd() {
    const g = new T.Group();
    const ppl = [[0, 0, 'blue'], [.34, .2, 'red'], [-.3, .3, 'gold']];
    ppl.forEach(([x, z, c]) => g.add(mm([pc(cylG(.07, .09, .2, 10), x, .1, z), pc(sph(.07, 10), x, .2, z)], c)));
    g.add(mm(ppl.map(([x, z]) => pc(sph(.07, 10), x, .31, z)), 'skin'));
    g.add(mm([pc(boxG(1.1, .42, .46), 1.4, .32, .1)], 'amber'), mm([pc(cylG(.11, .11, .5, 12), 1.05, .11, .1, Math.PI / 2), pc(cylG(.11, .11, .5, 12), 1.75, .11, .1, Math.PI / 2), pc(boxG(.9, .16, .48), 1.4, .4, .1)], 'dark'));
    g.add(mm([pc(boxG(1.1, .8, .9), -1.7, .4, -.2)], 'white'), mm([pc(new T.ConeGeometry(.95, .5, 4), -1.7, 1.05, -.2, 0, Math.PI / 4)], 'roof'));
    return g;
  }
  const MOUNT = .5;
  // 發射場：草地、水泥地、發射台、旁邊的高架子、遠遠的小人小車。火箭放在 (0, MOUNT, 0)。
  function site() {
    const g = new T.Group();
    g.add(one(cylG(46, 46, .2, 56), 'grass', 0, -.1), one(cylG(5.2, 5.2, .06, 40), 'pad', 0, .03));
    g.add(mm([pc(boxG(2.4, MOUNT, 2.4), 0, MOUNT / 2, 0), pc(boxG(.5, 9.4, .5), -1.9, 4.7, -.4), pc(boxG(1.3, .16, .3), -1.3, 6.4, -.4), pc(boxG(1.3, .16, .3), -1.3, 3, -.4), pc(boxG(.9, .3, .9), -1.9, .15, -.4)], 'gray'));
    g.add(one(sph(.14, 10), 'red', -1.9, 9.5, -.4));
    const cr = crowd(); cr.position.set(4.2, 0, 2.6); g.add(cr);
    g.add(mm([[-9, -7], [-12, 2], [10, -9], [13, -2], [-6, -12], [7, -13]].map(([x, z]) => pc(sph(1, 14), x, 1.3, z, 0, 0, 0, 1, 1.25, 1)), 'leaf'),
      mm([[-9, -7], [-12, 2], [10, -9], [13, -2], [-6, -12], [7, -13]].map(([x, z]) => pc(cylG(.16, .2, .8, 8), x, .4, z)), 'wood2'));
    g.userData = { crowd: cr };
    return g;
  }
  // 海和船（船的甲板在 y=DECK，中心在原點）
  const DECK = .5;
  function ship() {
    const g = new T.Group();
    const sea = one(cylG(70, 70, .2, 56), 'sea', 0, -.1); sea.userData.noShadow = true; sea.castShadow = false;
    g.add(sea, one(boxG(5.4, DECK, 3.2), 'deck', 0, DECK / 2 - .02),
      mm([pc(new T.TorusGeometry(1.25, .07, 8, 36), 0, DECK + .01, 0, Math.PI / 2), pc(boxG(1.6, .03, .16), 0, DECK + .01, 0, 0, Math.PI / 4), pc(boxG(1.6, .03, .16), 0, DECK + .01, 0, 0, -Math.PI / 4)], 'amber'));
    return g;
  }
  function earth(r = 5) {
    const g = new T.Group(), rnd = K.S3.rng ? K.S3.rng(11) : Math.random;
    g.add(one(sph(r, 40), 'sea'));
    const blob = (n, s, c, lift) => mm(Array.from({ length: n }, () => { const u = rnd() * 2 - 1, th = rnd() * 6.283, q = Math.sqrt(1 - u * u), k = r * lift, w = r * s * (.6 + rnd() * .8); return pc(sph(1, 10), q * Math.cos(th) * k, u * k, q * Math.sin(th) * k, 0, 0, 0, w, w, w); }), c);
    g.add(blob(16, .2, 'land', .9), blob(12, .11, 'cloud', .97));
    return g;
  }
  function clouds(list) { return new T.Mesh(merge(list.reduce((a, [x, y, z, s]) => a.concat([pc(sph(1, 12), x, y, z, 0, 0, 0, s * 1.5, s * .7, s), pc(sph(1, 12), x + s, y - s * .1, z, 0, 0, 0, s, s * .5, s * .8), pc(sph(1, 12), x - s, y - s * .1, z, 0, 0, 0, s * .9, s * .5, s * .8)]), [])), lit(0xFFFFFF, .92)); }
  function stars(n, box) {
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([box[0] + Math.random() * (box[1] - box[0]), box[2] + Math.random() * (box[3] - box[2]), box[4] + Math.random() * ((box[5] != null ? box[5] : box[4]) - box[4])], i * 3);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
    return new T.Points(g, new T.PointsMaterial({ color: 0xFFF6DC, size: 2.2, sizeAttenuation: false, fog: false }));
  }
  // 漸層的天空板子（放在後面）：stops＝[[y, 顏色], …] 由低到高
  function backdrop(stops, z = -14, w = 400) {
    const y0 = stops[0][0], y1 = stops[stops.length - 1][0], rows = 40;
    const geo = new T.PlaneGeometry(w, y1 - y0, 1, rows), col = new Float32Array(geo.attributes.position.count * 3), c = new T.Color(), a = new T.Color(), b = new T.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i) + (y0 + y1) / 2;
      let k = 0; while (k < stops.length - 2 && y > stops[k + 1][0]) k++;
      const t = Math.max(0, Math.min(1, (y - stops[k][0]) / (stops[k + 1][0] - stops[k][0])));
      c.copy(a.setHex(stops[k][1])).lerp(b.setHex(stops[k + 1][1]), t); col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, fog: false })); m.position.set(0, (y0 + y1) / 2, z); m.userData.noShadow = true;
    return m;
  }

  // ====================================================================================
  // 關卡工具（兩款遊戲共用）
  // ====================================================================================
  function kit(hook) {
    const st = { aid: null, win: null };
    const W = (o, k = 150, d = 7) => K.wrap(o, k, d);
    const PT = () => K.portrait();
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const sfx = n => G.sfx(n), note = i => G.note && G.note(i);
    let offs = [];
    const listen = (t, ev, f, o) => { t.addEventListener(ev, f, o); offs.push(() => t.removeEventListener(ev, f, o)); };
    const cleanup = () => { offs.forEach(f => f()); offs = []; };
    const scr = (o, dy = 0) => { const q = K.sp(K.pos(o).add(V(0, dy, 0))), r = K.v.el.getBoundingClientRect(); return { x: Math.round(r.left + q.x), y: Math.round(r.top + q.y) }; };
    const ctr = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; };
    const NOOP = { kb: [], ptr: {} };
    const sun = K.scene.children.find(o => o.isDirectionalLight);
    const setBg = c => { K.scene.background.setHex(c); if (K.scene.fog) K.scene.fog.color.setHex(c); };
    const fog = (n = 40, f = 90) => { if (K.scene.fog) { K.scene.fog.near = n; K.scene.fog.far = f; } };

    // 畫面鋪滿整頁（跟空拍機一樣）：畫的那一下把鏡頭往外延伸，畫完還原
    (function bleed() {
      const sc = K.scene; if (!K.ok || !sc) return;
      const sz = new T.Vector2();
      sc.onBeforeRender = (r, s, cam, rt) => {
        const el = K.v.el;
        if (rt || cam !== K.cam || !el.isConnected) return;
        const c = r.domElement, w = c.clientWidth, h = c.clientHeight, b = el.getBoundingClientRect();
        if (!w || !h || !b.width || !b.height) return;
        r.getSize(sz);
        if (sz.x !== w || sz.y !== h) r.setSize(w, h, false);
        r.setViewport(0, 0, w, h);
        const cr = c.getBoundingClientRect();
        cam.setViewOffset(b.width, b.height, cr.left - b.left, cr.top - b.top, w, h);
      };
      sc.onAfterRender = (r, s, cam) => { if (cam.view && cam.view.enabled) cam.clearViewOffset(); };
    })();

    // 跟拍鏡頭：follow({ at: () => Vector3, off: Vector3, lookUp }) 之後鏡頭跟著 at；follow(null) 交還給 kit3d
    let fol = null; const cp = V(), cl = V();
    function follow(o, snap = false) {
      if (o && (!fol || snap)) { if (snap) { cl.copy(o.at()); cp.copy(cl).add(o.off); } else { cp.copy(K.cam.position); cl.copy(o.at()); } }
      fol = o;
    }
    if (K.ok) K.v.on(dt => {
      if (!fol) return;
      const t = fol.at(), k = 1 - Math.pow(fol.k || .02, dt);
      cp.lerp(P.copy(t).add(fol.off), k); cl.lerp(t, k);
      K.cam.position.copy(cp); K.cam.lookAt(cl); K.cam.updateMatrixWorld();
      if (sun) { sun.target.position.copy(cl); sun.position.copy(cl).add(P.set(-6, 14, 8)); }
    });

    // 15 秒沒動作＝重講要做的事＋示範
    function coach(goal, demo) {
      let last = performance.now(), off = null;
      const act = () => { last = performance.now(); if (off) { off(); off = null; } };
      addEventListener('pointerdown', act, true); addEventListener('keydown', act, true);
      const iv = setInterval(() => {
        if (performance.now() - last < 15000) return;
        last = performance.now();
        const g = typeof goal === 'function' ? goal() : goal;
        if (g) say(g);
        if (demo) { if (off) off(); off = demo(); setTimeout(() => { if (off) { off(); off = null; } }, 4000); }
      }, 1000);
      return () => { clearInterval(iv); removeEventListener('pointerdown', act, true); removeEventListener('keydown', act, true); if (off) off(); };
    }
    // 自己的畫面元件都加 class rk-ui，換關時一起拿掉
    function ui(cls, html = '') { const el = document.createElement('div'); el.className = 'rk-ui ' + cls; el.innerHTML = html; K.ov.appendChild(el); return el; }
    const clearUi = () => K.ov.querySelectorAll('.rk-ui').forEach(e => e.remove());

    // 一關的骨架：build 做完 → 結論 → 給家長小卡
    async function chapter(n, build) {
      if (!K.mount()) return;
      follow(null); clearUi(); fog(); cleanup();
      K.level();
      const c = { n, k: s => 'c' + n + '.' + s };
      await build(c);
      K.inputs({}); st.aid = null; st.win = null; K.clearBtns();
      K.ov.querySelectorAll('.rk-ui.rk-ctl').forEach(e => e.remove());
      await say(c.k('end'));
      await K.card('<b>' + Z('ui.parent') + '：</b>' + Z('p' + n));
    }
    // 猜猜看：大按鈕（鍵 1、2、3）；right＝正確答案（只給自動試玩用，猜錯不罰）
    async function guess(q, opts, right) {
      const bs = opts.map((o, i) => K.btn({ key: String(i + 1), icon: o.icon, label: o.label }));
      say(q);
      st.aid = () => ({ kb: [String(right + 1)], ptr: { tap: ctr(bs[right]) } });
      st.win = () => bs[right].click();
      const i = await G.waitAction(bs.map((b, k) => ({ el: b, keys: [String(k + 1)] })));
      st.aid = null; st.win = null;
      sfx('tap'); bs[i].classList.add('on');
      await sleep(FAST ? 30 : 450);
      K.clearBtns();
      return i;
    }
    // 點一個按鈕（或空白鍵）
    async function tapBtn(o, coachKey = null) {
      const b = K.btn(Object.assign({ key: '␣' }, o));
      st.aid = () => ({ kb: ['space'], ptr: { tap: ctr(b) } });
      st.win = () => b.click();
      const offC = coachKey ? coach(coachKey) : null;
      await G.waitAction([{ el: b, keys: ['space', 'enter'] }]);
      if (offC) offC(); st.aid = null; st.win = null; K.clearBtns(); sfx('pop');
    }
    // 按住的按鈕（或空白鍵，或按住 3D 東西）：回傳 { on(), btn, off() }
    function press(o, obj = null, max = 150) {
      const b = K.btn(Object.assign({ key: '␣', cls: 'hot' }, o));
      let down = false, finger = false;
      listen(b, 'pointerdown', e => { e.preventDefault(); G.unlockAudio(); down = true; });
      const up = () => { down = false; finger = false; };
      listen(window, 'pointerup', up); listen(window, 'pointercancel', up);
      if (obj) K.inputs({ down(q) { if (K.nearest(q, [obj], { max }) >= 0) finger = true; }, up() { finger = false; } });
      const offK = K.keys((k, dn) => { if (k === 'space') { down = dn; return true; } return false; });
      K.on(() => b.classList.toggle('on', down || finger));
      return { btn: b, on: () => down || finger, off() { offK(); K.clearBtns(); if (obj) K.inputs({}); }, release() { down = finger = false; } };
    }
    // 按住直到裝滿：tick(p, on, dt) 每一格呼叫；回傳 Promise
    async function hold(o, { obj = null, secs = 3, decay = .3, tick = null, coachKey = null } = {}) {
      const pr = press(o, obj);
      const offC = coachKey ? coach(coachKey, obj ? () => K.hand(obj, 'hold') : null) : null;
      let p = 0, done = false;
      await new Promise(res => {
        K.on(dt => {
          if (done) return;
          p = pr.on() ? Math.min(1, p + dt / (FAST ? .35 : secs)) : Math.max(0, p - dt * decay);
          if (tick) tick(p, pr.on(), dt);
          if (p >= 1) { done = true; res(); }
        });
        st.win = () => { p = 1; };
        st.aid = () => (done ? null : { kb: { hold: 'space', ms: 800 }, ptr: { hold: ctr(pr.btn), ms: 800 } });
      });
      if (offC) offC(); st.aid = null; st.win = null; pr.off();
    }
    // 左右箭頭＋噴火：回傳 { x: -1/0/1, fire, L, R, F, off() }
    const ARW = '<svg viewBox="0 0 40 40"><path d="M26 7L12 20l14 13" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const FIRE = '<svg viewBox="0 0 40 40"><path d="M20 3c2 8 11 11 11 21a11 11 0 0 1-22 0c0-5 3-7 4-11 2 3 3 4 5 4 1-5 0-9 2-14z" fill="#fff"/><path d="M20 20c1 4 5 5 5 9a5 5 0 0 1-10 0c0-4 4-5 5-9z" fill="#F2A33A"/></svg>';
    function pad({ fire = false, fireLabel = 'ui.jet' } = {}) {
      const el = ui('rk-ctl', '<div class="rk-lr"><button type="button" class="rk-b l" aria-label="往左">' + ARW + '<kbd class="kc">←</kbd></button><button type="button" class="rk-b r" aria-label="往右">' + ARW + '<kbd class="kc">→</kbd></button></div>' +
        (fire ? '<button type="button" class="rk-b f" aria-label="噴火">' + FIRE + '<span class="rk-fl">' + Z(fireLabel) + '</span><kbd class="kc">␣</kbd></button>' : ''));
      const L = el.querySelector('.l'), Rb = el.querySelector('.r'), F = el.querySelector('.f');
      const s = { l: false, r: false, f: false, kl: false, kr: false, kf: false };
      const bind = (b, k) => { if (!b) return; b.addEventListener('pointerdown', e => { e.preventDefault(); G.unlockAudio(); s[k] = true; try { b.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } });['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => b.addEventListener(ev, () => { s[k] = false; })); };
      bind(L, 'l'); bind(Rb, 'r'); bind(F, 'f');
      const offK = K.keys((k, dn) => { if (k === 'left' || k === 'a') { s.kl = dn; return true; } if (k === 'right' || k === 'd') { s.kr = dn; return true; } if (fire && (k === 'space' || k === 'up' || k === 'w')) { s.kf = dn; return true; } return false; });
      const api = { el, L, R: Rb, F, off() { offK(); el.remove(); } };
      Object.defineProperty(api, 'x', { get: () => ((s.r || s.kr) ? 1 : 0) - ((s.l || s.kl) ? 1 : 0) });
      Object.defineProperty(api, 'fire', { get: () => s.f || s.kf });
      K.on(() => { L.classList.toggle('on', s.l || s.kl); Rb.classList.toggle('on', s.r || s.kr); if (F) F.classList.toggle('on', s.f || s.kf); });
      return api;
    }
    // 旁邊的直條（高度、速度、裝了多少）：marks＝[[0～1, 圖示 html], …]；set(k)
    function gauge(cls, marks = []) {
      const el = ui('rk-gauge ' + cls, '<i class="rk-gb"><b></b></i>' + marks.map(([k, h, c]) => '<span class="rk-gm ' + (c || '') + '" style="bottom:' + (k * 100) + '%">' + h + '</span>').join('') + '<em class="rk-gd"></em>');
      const bar = el.querySelector('b'), dot = el.querySelector('.rk-gd');
      return { el, set(k) { k = clamp(k, 0, 1); bar.style.height = (k * 100) + '%'; dot.style.bottom = (k * 100) + '%'; } };
    }
    // 滑鼠／手指的那一點，打到「面向鏡頭、z 固定」的平面上
    const rc = new T.Raycaster(), pl = new T.Plane(V(0, 0, 1), 0);
    function onZ(p, z = 0) { rc.setFromCamera(new T.Vector2(p.x / K.v.w * 2 - 1, -(p.y / K.v.h) * 2 + 1), K.cam); pl.constant = -z; const hit = V(); return rc.ray.intersectPlane(pl, hit) ? hit : null; }

    const wrapCh = f => async () => { st.aid = null; st.win = null; cleanup(); await f(); cleanup(); st.aid = null; st.win = null; };
    window[hook] = { win: () => { if (st.win) st.win(); }, aid: () => { try { return st.aid ? st.aid() : null; } catch (e) { return null; } } };
    return { st, V, W, PT, clamp, sfx, note, listen, cleanup, scr, ctr, NOOP, setBg, fog, follow, coach, ui, clearUi, chapter, guess, tapBtn, press, hold, pad, gauge, onZ, wrapCh };
  }

  return {
    C, mat, lit, mm, one, pc, merge, sph, cylG, boxG, R, EB, H1, HI, H2, HF, RF, Y2, TOP, LEGDROP, MOUNT, DECK,
    rocket, part, flatSat, stack, engineBase, bell, flame, candle, cup, balloon, cutaway, icoStand, icoSteer, icoGuard,
    floor, table, crowd, site, ship, earth, clouds, stars, backdrop, kit,
  };
})();
