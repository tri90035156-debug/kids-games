// 《空拍機小飛手》的 3D 黏土模型（kit3d.js 之後載入）：空拍機（可以一個零件一個零件裝）、遙控器、工作檯、小鎮、圈圈、旗子、紙片。
// 同一畫面物件 ≤ 60：同一種顏色的靜態小東西合併成一個 mesh（merge）。
// 空拍機座標：機頭朝 -z；馬達 1 左前、2 右前、3 右後、4 左後（從上面看順時針）。斜對角 1、3 紅色（像時鐘一樣轉），2、4 藍色（反過來轉）。
window.DR = (() => {
  'use strict';
  const T = THREE, K = K3;
  const MAT = {};
  const C = {
    body: 0xF7C948, arm: 0x5D5550, motor: 0x3B3430, red: 0xF05A3C, blue: 0x3C9BE0, bat: 0x4CB05A, fc: 0x8B6FD6, cam: 0x3B3430,
    cream: 0xFFF8EE, wood: 0xD9B27A, wood2: 0xB98E5A, grass: 0xA9C4A3, leaf: 0x8DB487, path: 0xEEE2CC, pad: 0xE6DFD3,
    roof: 0xF05A3C, water: 0x8FC3E0, duck: 0xF7C948, beak: 0xF2A33A, skin: 0xF6CDA8, shirt: 0x6F9A72, gold: 0xF2A33A, paper: 0xFFF8EE,
  };
  function mat(k) {
    if (!MAT[k]) MAT[k] = K.clay(C[k] != null ? C[k] : k);
    return MAT[k];
  }
  // 發亮的小燈（不受光影響）
  const lit = c => new T.MeshBasicMaterial({ color: c });
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3(), P = new T.Vector3();
  // 一塊幾何＋擺放：[geo, matrix]
  function pc(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    return [geo, new T.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz))];
  }
  // 合併成一個幾何（position、normal、uv）
  function merge(list) {
    const parts = list.map(([g, m]) => { const n = g.index ? g.toNonIndexed() : g.clone(); n.applyMatrix4(m); return n; });
    const out = new T.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(a => {
      const sz = a === 'uv' ? 2 : 3;
      const len = parts.reduce((s, p) => s + p.attributes[a].count * sz, 0);
      const arr = new Float32Array(len); let o = 0;
      parts.forEach(p => { arr.set(p.attributes[a].array, o); o += p.attributes[a].count * sz; });
      out.setAttribute(a, new T.BufferAttribute(arr, sz));
    });
    parts.forEach(p => p.dispose());
    return out;
  }
  const mm = (list, m) => { const x = new T.Mesh(merge(list), m); x.castShadow = x.receiveShadow = true; return x; };
  const sph = (r, s = 18) => new T.SphereGeometry(r, s, Math.max(10, Math.round(s * .7)));
  const cylG = (rt, rb, h, s = 20) => new T.CylinderGeometry(rt, rb, h, s);
  const boxG = (w, h, d) => new T.BoxGeometry(w, h, d);

  // ---------- 空拍機 ----------
  const TIP = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new T.Vector3(x * 1.15, .05, z * 1.15));
  const GROUND = .53;            // 停在地上時，空拍機中心離地多高
  function propMesh(color) {
    const g = new T.Group();
    const blade = mm([pc(boxG(.68, .045, .19), .36, 0, 0, .22), pc(boxG(.68, .045, .19), -.36, 0, 0, -.22), pc(cylG(.07, .07, .1, 12))], mat(color));
    const disc = new T.Mesh(new T.CircleGeometry(.72, 28), new T.MeshBasicMaterial({ color: C[color], transparent: true, opacity: 0, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.visible = false; disc.userData.noShadow = true;
    g.add(blade, disc); g.userData = { blade, disc, color };
    return g;
  }
  function motorMesh(color) {
    const g = new T.Group();
    const m = new T.Mesh(cylG(.2, .22, .3), mat('motor')); m.castShadow = m.receiveShadow = true;
    const ring = new T.Mesh(cylG(.225, .225, .07), mat(color)); ring.position.y = .12; ring.castShadow = true;
    g.add(m, ring); g.userData = { ring };
    return g;
  }
  const PCOL = ['red', 'blue', 'red', 'blue'];
  function drone(o = {}) {
    const has = Object.assign({ motors: true, props: true, bat: true, fc: true, cam: true }, o);
    const root = new T.Group(), tilt = new T.Group(); root.add(tilt);
    const body = new T.Mesh(sph(.62, 24), mat('body')); body.scale.set(1, .42, 1.25); body.castShadow = body.receiveShadow = true;
    const L = 1.15 * Math.SQRT2 * 2;
    const arms = mm([pc(cylG(.085, .085, L, 12), 0, 0, 0, Math.PI / 2, 0, Math.PI / 4), pc(cylG(.085, .085, L, 12), 0, 0, 0, Math.PI / 2, 0, -Math.PI / 4)], mat('arm'));
    const skids = mm([pc(cylG(.05, .05, 1.2, 10), -.42, -.5, 0, Math.PI / 2), pc(cylG(.05, .05, 1.2, 10), .42, -.5, 0, Math.PI / 2),
      ...[[-.42, -.32], [.42, -.32], [-.42, .32], [.42, .32]].map(([x, z]) => pc(cylG(.04, .04, .36, 8), x * .8, -.34, z, 0, 0, x < 0 ? .35 : -.35))], mat('arm'));
    tilt.add(body, arms, skids);
    const motors = [], props = [], dir = [];
    TIP.forEach((p, i) => {
      const m = motorMesh(PCOL[i]); m.position.copy(p); tilt.add(m); motors.push(m); m.visible = has.motors;
      const pr = propMesh(PCOL[i]); pr.position.copy(p).add(new T.Vector3(0, .24, 0)); tilt.add(pr); props.push(pr); pr.visible = has.props; pr.rotation.y = i * .7;
      dir.push(PCOL[i] === 'red' ? -1 : 1);
    });
    const fc = new T.Group();
    const fcBox = new T.Mesh(boxG(.5, .16, .42), mat('fc')); fcBox.castShadow = true;
    const fcLed = new T.Mesh(sph(.06, 10), lit(0xFFF3C4)); fcLed.position.set(0, .1, -.12); fcLed.visible = false;
    fc.add(fcBox, fcLed); fc.position.set(0, .3, .05); tilt.add(fc); fc.visible = has.fc;
    const bat = new T.Mesh(boxG(.42, .2, .72), mat('bat')); bat.position.set(0, -.2, .18); bat.castShadow = true; tilt.add(bat); bat.visible = has.bat;
    const cam = new T.Group();
    const camBall = new T.Mesh(sph(.17, 16), mat('cam')); camBall.castShadow = true;
    const lens = new T.Mesh(cylG(.08, .08, .06, 14), new T.MeshPhysicalMaterial({ color: 0x8FDDE3, roughness: .2 })); lens.rotation.x = Math.PI / 2; lens.position.z = -.16;
    cam.add(camBall, lens); cam.position.set(0, -.2, -.74); tilt.add(cam); cam.visible = has.cam;
    const leds = [0, 1].map(i => { const l = new T.Mesh(sph(.06, 8), lit(0xFFE6A6)); l.position.copy(TIP[i]).add(new T.Vector3(0, -.2, 0)); l.visible = false; tilt.add(l); return l; });
    const D = { root, tilt, body, motors, props, dir, fc, fcLed, bat, cam, leds, spin: [0, 0, 0, 0], on: false, blink: 0, slots: TIP };
    D.setProp = (i, color) => {
      const p = props[i]; p.userData.color = color; p.userData.blade.material = mat(color); p.userData.disc.material.color.setHex(C[color]);
      dir[i] = color === 'red' ? -1 : 1;
    };
    D.power = on => { D.on = on; };
    D.update = (dt, t) => {
      props.forEach((p, i) => {
        const s = D.spin[i];
        p.rotation.y += dir[i] * s * 26 * dt;
        const d = p.userData.disc, show = s > .5;
        d.visible = show && p.visible; d.material.opacity = Math.min(.3, (s - .5) * .5);
        p.userData.blade.visible = s < 1.1;
      });
      const b = D.on && (Math.sin(t * 5) > -.2);
      D.fcLed.visible = D.on && fc.visible; leds.forEach(l => { l.visible = b; });
    };
    root.userData.D = D;
    return root;
  }
  // 裝零件用：單獨的馬達、螺旋槳、電池、小電腦、相機（拿在桌上、拖來拖去）
  function looseMotor() { const g = motorMesh('motor'); g.userData.ring.material = mat('arm'); return g; }
  function looseProp(color) { return propMesh(color); }
  function looseBat() { return new T.Mesh(boxG(.42, .2, .72), mat('bat')); }
  function looseFc() { const g = new T.Group(); g.add(new T.Mesh(boxG(.5, .16, .42), mat('fc'))); return g; }
  function looseCam() { const g = new T.Group(); g.add(new T.Mesh(sph(.17, 16), mat('cam'))); const l = new T.Mesh(cylG(.08, .08, .06, 14), new T.MeshPhysicalMaterial({ color: 0x8FDDE3, roughness: .2 })); l.rotation.x = Math.PI / 2; l.position.z = .16; g.add(l); return g; }

  // ---------- 連連看右邊的三個「工作」圖示 ----------
  function bolt() {   // 閃電＝給電
    const sh = new T.Shape(); [[.1, .9], [-.35, .05], [-.02, .05], [-.15, -.9], [.38, -.02], [.05, -.02], [.25, .9]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: .22, bevelEnabled: true, bevelThickness: .06, bevelSize: .05, bevelSegments: 2 }); g.center();
    const m = new T.Mesh(g, mat('gold')); m.castShadow = true; return m;
  }
  function bulb() {   // 燈泡＝想和決定
    return mm([pc(sph(.42, 18), 0, .18, 0), pc(cylG(.2, .22, .3, 14), 0, -.32, 0)], mat('fc'));
  }
  function eye() {    // 眼睛＝拍照、看
    const g = new T.Group();
    const w = new T.Mesh(sph(.45, 20), mat('cream')); w.scale.set(1, .72, .6); w.castShadow = true;
    const iris = new T.Mesh(sph(.22, 16), mat('blue')); iris.position.z = .2; iris.scale.z = .45;
    const p = new T.Mesh(sph(.11, 12), mat('cam')); p.position.z = .27; p.scale.z = .5;
    g.add(w, iris, p); return g;
  }

  // ---------- 遙控器 ----------
  function remote() {
    const g = new T.Group();
    const body = mm([pc(sph(1, 24), 0, 0, 0, 0, 0, 0, 1.5, .3, .78), pc(sph(.55, 16), -1.25, -.05, .38, 0, 0, 0, 1, .55, 1), pc(sph(.55, 16), 1.25, -.05, .38, 0, 0, 0, 1, .55, 1)], mat('cream'));
    const bases = mm([pc(cylG(.3, .3, .08, 18), -.72, .27, -.05), pc(cylG(.3, .3, .08, 18), .72, .27, -.05), pc(boxG(.12, .5, .05), -.95, .5, -.6, -.3, 0, .2), pc(boxG(.12, .5, .05), .95, .5, -.6, -.3, 0, -.2)], mat('motor'));
    const sticks = [-.72, .72].map(x => { const s = new T.Group(); s.position.set(x, .3, -.05); s.add(mm([pc(cylG(.06, .06, .3, 10), 0, .15, 0), pc(sph(.14, 14), 0, .32, 0)], mat('arm'))); g.add(s); return s; });
    const btn = new T.Mesh(cylG(.14, .14, .08, 16), mat('red')); btn.position.set(0, .3, .25); btn.castShadow = true;
    g.add(body, bases, btn);
    g.userData = { sticks, btn, ant: new T.Vector3(0, .8, -.6) };
    return g;
  }

  // ---------- 工作檯（1～6 關）：圓形木頭桌面＋米白桌布 ----------
  function bench() {
    const g = new T.Group();
    const top = new T.Mesh(cylG(7, 7, .5, 48), mat('wood')); top.position.y = -.25; top.receiveShadow = true;
    const cloth = new T.Mesh(cylG(6.6, 6.6, .04, 48), mat('cream')); cloth.position.y = .02; cloth.receiveShadow = true;
    g.add(top, cloth);
    return g;
  }
  // 紙片（第 4 關被風吹開）
  function papers(n = 10) {
    const cols = ['red', 'blue', 'gold', 'bat', 'fc'];
    return Array.from({ length: n }, (_, i) => { const m = new T.Mesh(boxG(.36, .02, .26), mat(cols[i % cols.length])); m.castShadow = true; return m; });
  }
  function flag(color = 'red') {
    const g = new T.Group();
    g.add(mm([pc(cylG(.05, .05, 2.2, 8), 0, 1.1, 0), pc(cylG(.28, .32, .12, 16), 0, .06, 0)], mat('wood2')));
    const sh = new T.Shape(); sh.moveTo(0, 0); sh.lineTo(.9, -.32); sh.lineTo(0, -.64); sh.closePath();
    const f = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: false }), mat(color)); f.position.set(.04, 2.15, 0); f.castShadow = true;
    g.add(f); g.userData.f = f;
    return g;
  }
  function hoop(color = 'red', r = 1.15) {
    const m = new T.Mesh(new T.TorusGeometry(r, .14, 12, 36), mat(color)); m.castShadow = true;
    return m;
  }
  // 指路的小箭頭（圓錐）
  function arrow() {
    const m = mm([pc(new T.ConeGeometry(.22, .5, 14), 0, 0, -.25, -Math.PI / 2), pc(cylG(.08, .08, .4, 10), 0, 0, .15, Math.PI / 2)], mat('red'));
    return m;
  }

  // ---------- 小鎮（7～10 關、自由飛）----------
  // TS：整個小鎮的間距放大（2026-12-05 家長：東西太近、沒有空間）。東西本身不變大，只是彼此離遠一點。
  const TS = 1.35, far = ([x, z]) => [x * TS, z * TS];
  const SPOT = Object.fromEntries(Object.entries({
    pad: [0, 0], house: [-3.8, -.4], mill: [-9, 1.5], tree: [8, -3], pond: [7.5, 4], picnic: [-4.5, -6.5], light: [-9, -12],
  }).map(([k, p]) => [k, far(p)]));
  const SMALL_TREES = [[-13, -4], [12, -9], [-6, 10], [4, 11], [-12, 7], [13, 7], [6.5, -13], [-2.5, -15.5], [-15, 2], [10.5, 9.5]].map(far)   // 最後一棵原本在 [1, 7.5]：鏡頭拉遠以後會擋在遙控器前面，移到旁邊;
  const RINGS = [[0, -5], [4, -9.5], [.5, -13.6]].map(far);
  function town() {
    const g = new T.Group();
    const R = 17 * TS;
    const ground = new T.Mesh(cylG(R, R, .6, 64), mat('grass')); ground.position.y = -.3; ground.receiveShadow = true;
    const rim = new T.Mesh(cylG(R + .5, R + .5, .7, 64), mat('wood2')); rim.position.y = -.42; rim.receiveShadow = true;
    g.add(ground, rim);
    // 小路：停機坪往燈塔、往風車、往池塘
    const seg = (a, b, w = 1) => { a = far(a); b = far(b); const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); return pc(boxG(w, .04, L), (a[0] + b[0]) / 2, .01, (a[1] + b[1]) / 2, 0, Math.atan2(dx, dz)); };
    g.add(mm([seg([0, 0], [-8.6, -3]), seg([-8.6, -3], [-8.6, -10.5]), seg([0, 0], [-8, 1.5]), seg([0, 0], [6.2, 3.4]), seg([0, 0], [7, -2.4])], mat('path')));
    // 停機坪＋H
    const pad = new T.Mesh(cylG(1.7, 1.7, .08, 36), mat('pad')); pad.position.y = .05; pad.receiveShadow = true;
    const H = mm([pc(boxG(.18, .03, 1.2), -.4, .1, 0), pc(boxG(.18, .03, 1.2), .4, .1, 0), pc(boxG(.8, .03, .18), 0, .1, 0)], mat('red'));
    g.add(pad, H);
    // 家
    const [hx, hz] = SPOT.house;
    const walls = new T.Mesh(boxG(2, 1.5, 1.8), mat('cream')); walls.position.set(hx, .75, hz); walls.castShadow = walls.receiveShadow = true;
    const roof = new T.Mesh(new T.ConeGeometry(1.75, 1.1, 4), mat('roof')); roof.position.set(hx, 2.05, hz); roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    const door = mm([pc(boxG(.5, .8, .06), hx + .3, .4, hz + .92), pc(boxG(.42, .42, .06), hx - .5, .95, hz + .92)], mat('wood2'));
    g.add(walls, roof, door);
    // 樹（樹幹合一個、樹冠合一個）；大樹比較大
    const trunks = [], crowns = [];
    SMALL_TREES.forEach(([x, z], i) => { const s = .85 + (i % 3) * .12; trunks.push(pc(cylG(.16, .2, 1, 10), x, .5 * s, z, 0, 0, 0, s, s, s)); crowns.push(pc(sph(.9, 16), x, 1.55 * s, z, 0, 0, 0, s, s * 1.05, s)); });
    const [tx, tz] = SPOT.tree;
    trunks.push(pc(cylG(.32, .42, 2.2, 12), tx, 1.1, tz)); crowns.push(pc(sph(1.55, 20), tx, 3, tz), pc(sph(1.05, 16), tx + 1.1, 2.5, tz + .3), pc(sph(1, 16), tx - 1, 2.6, tz - .2));
    g.add(mm(trunks, mat('wood2')), mm(crowns, mat('leaf')));
    // 風車：塔＋屋頂＋會轉的四片扇葉
    const [mx, mz] = SPOT.mill;
    const tower = new T.Mesh(cylG(.55, .9, 3.6, 16), mat('cream')); tower.position.set(mx, 1.8, mz); tower.castShadow = tower.receiveShadow = true;
    const cap = new T.Mesh(new T.ConeGeometry(.75, .8, 16), mat('roof')); cap.position.set(mx, 4, mz); cap.castShadow = true;
    const blades = new T.Group(); blades.position.set(mx + .75, 3.3, mz); blades.rotation.y = Math.PI / 2;
    blades.add(mm([0, 1, 2, 3].map(k => pc(boxG(.32, 1.7, .05), Math.cos(k * Math.PI / 2) * .9, Math.sin(k * Math.PI / 2) * .9, 0, 0, 0, k * Math.PI / 2 + Math.PI / 2)).concat([pc(cylG(.14, .14, .2, 10), 0, 0, 0, Math.PI / 2)]), mat('wood')));
    g.add(tower, cap, blades);
    // 池塘＋三隻小鴨
    const [px, pz] = SPOT.pond;
    const pond = new T.Mesh(cylG(2.3, 2.3, .06, 32), mat('water')); pond.position.set(px, .04, pz); pond.scale.z = .75; pond.receiveShadow = true;
    const ducks = new T.Group(); ducks.position.set(px, .08, pz);
    const DK = [[-.8, .2], [.4, -.4], [.9, .5]];
    ducks.add(mm(DK.flatMap(([x, z]) => [pc(sph(.3, 14), x, .2, z, 0, 0, 0, 1.2, .9, 1), pc(sph(.19, 12), x - .26, .5, z)]), mat('duck')), mm(DK.map(([x, z]) => pc(new T.ConeGeometry(.08, .2, 8), x - .46, .48, z, 0, 0, Math.PI / 2)), mat('beak')));
    g.add(pond, ducks);
    // 野餐墊＋兩個小人
    const [qx, qz] = SPOT.picnic;
    const mat0 = new T.Mesh(boxG(2.4, .04, 1.8), mat('red')); mat0.position.set(qx, .03, qz); mat0.receiveShadow = true;
    const ppl = [[-.5, 0], [.55, .1]];
    g.add(mat0, mm(ppl.map(([x, z]) => pc(sph(.32, 14), qx + x, .38, qz + z, 0, 0, 0, 1, 1.2, .9)), mat('shirt')), mm(ppl.map(([x, z]) => pc(sph(.3, 16), qx + x, .95, qz + z)), mat('skin')));
    // 燈塔：白塔＋紅條紋＋黃燈＋屋頂
    const [lx, lz] = SPOT.light;
    const lt = new T.Mesh(cylG(.65, 1, 5, 20), mat('cream')); lt.position.set(lx, 2.5, lz); lt.castShadow = lt.receiveShadow = true;
    const stripes = mm([pc(cylG(.93, .98, .6, 20), lx, 1.2, lz), pc(cylG(.76, .82, .6, 20), lx, 3.2, lz)], mat('red'));
    const lamp = new T.Mesh(cylG(.5, .5, .6, 16), lit(0xFFE6A6)); lamp.position.set(lx, 5.3, lz);
    const top = new T.Mesh(new T.ConeGeometry(.75, .7, 16), mat('red')); top.position.set(lx, 5.95, lz); top.castShadow = true;
    g.add(lt, stripes, lamp, top);
    // 撞到會彈開的東西：{x, z, r, h, o（果凍那個物件）}
    const obstacles = [
      { x: hx, z: hz, r: 1.5, h: 2.6 }, { x: mx, z: mz, r: 1, h: 4.4 }, { x: tx, z: tz, r: 1.9, h: 4.4 }, { x: lx, z: lz, r: 1.1, h: 6.3 },
      ...SMALL_TREES.map(([x, z]) => ({ x, z, r: 1, h: 2.6 })),
    ];
    g.userData = { R, obstacles, blades, ducks, spot: SPOT, rings: RINGS };
    return g;
  }
  return { TS, C, mat, merge, pc, mm, drone, looseMotor, looseProp, looseBat, looseFc, looseCam, bolt, bulb, eye, remote, bench, papers, flag, hoop, arrow, town, GROUND, TIP, PCOL };
})();
