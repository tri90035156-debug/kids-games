/* 首頁入口：空拍機小飛手（2026-11-26 新遊戲，遊戲本體在 lab/drone-game/）。
   3D 小物件＝一台黃色黏土小空拍機，四片紅藍螺旋槳一直轉，飄在空中上下輕輕晃，底下一個小停機坪。 */
HUB.register({
  dir: 'lab/drone-game', name: '空拍機小飛手', zy: ['ㄎㄨㄥ', 'ㄆㄞ', 'ㄐㄧ', 'ㄒㄧㄠˇ', 'ㄈㄟ', 'ㄕㄡˇ'], sub: '組一台、懂原理、自己開',
  acc: '#EDB92E',
  icon: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13 13l22 22M35 13L13 35"/><rect x="18" y="19" width="12" height="10" rx="4" class="f" fill="#F7C948"/><ellipse cx="13" cy="13" rx="8" ry="3"/><ellipse cx="35" cy="13" rx="8" ry="3"/><ellipse cx="13" cy="35" rx="8" ry="3"/><ellipse cx="35" cy="35" rx="8" ry="3"/></svg>`,
  build({ THREE, mat }) {
    const g = new THREE.Group();
    const yellow = mat(0xF7C948), arm = mat(0x5D5550), dark = mat(0x3B3430), red = mat(0xF05A3C), blue = mat(0x3C9BE0), pad = mat(0xE6DFD3), purple = mat(0x8B6FD6);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .06, 28), pad); base.position.y = .03; g.add(base);
    const hH = [[-.16, 0, .06, .42], [.16, 0, .06, .42], [0, 0, .3, .06]].map(([x, z, w, d]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, .02, d), red); b.position.set(x, .07, z); g.add(b); return b; });
    const d = new THREE.Group(); d.position.y = 1; g.add(d);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.28, 20, 14), yellow); body.scale.set(1, .45, 1.25); d.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(.2, .07, .17), purple); top.position.y = .14; d.add(top);
    const cam = new THREE.Mesh(new THREE.SphereGeometry(.08, 12, 10), dark); cam.position.set(0, -.08, .34); d.add(cam);
    const L = .52 * Math.SQRT2 * 2;
    [Math.PI / 4, -Math.PI / 4].forEach(a => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, L, 10), arm); c.rotation.set(Math.PI / 2, 0, a); d.add(c); });
    const props = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z], i) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(.08, .09, .12, 12), dark); m.position.set(x * .52, .02, z * .52); d.add(m);
      const p = new THREE.Group(); p.position.set(x * .52, .1, z * .52); d.add(p);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(.6, .02, .09), i % 2 ? blue : red); p.add(bl);
      p.userData.dir = i % 2 ? 1 : -1;
      return p;
    });
    g.userData.anim = (t, e) => {
      d.position.y = 1 + Math.sin(t * 2) * .08 * (1 + e);
      d.rotation.z = Math.sin(t * 1.3) * .06;
      props.forEach((p, i) => { p.rotation.y = p.userData.dir * t * (10 + e * 14) + i; });
    };
    return g;
  },
});
