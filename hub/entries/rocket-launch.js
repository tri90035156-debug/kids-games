/* 首頁入口：大火箭出發（2026-12-05 新遊戲，遊戲本體在 lab/rocket-launch/）。
   3D 小物件＝一枚噴著火的黏土火箭斜斜往上飛，上下輕輕晃，火焰一閃一閃。 */
HUB.register({
  dir: 'lab/rocket-launch', name: '大火箭出發', zy: ['ㄉㄚˋ', 'ㄏㄨㄛˇ', 'ㄐㄧㄢˋ', 'ㄔㄨ', 'ㄈㄚ'], sub: '發射、放衛星、飛回來降落',
  acc: '#3C6FB0',
  icon: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(35 24 24)"><path d="M24 5c5 4 7 9 7 14v13H17V19c0-5 2-10 7-14z" class="f" fill="#FFF8EE"/><path d="M20 32l4 11 4-11" class="f" fill="#F2A33A"/></g><circle cx="9" cy="10" r="1.4" fill="currentColor"/><circle cx="40" cy="38" r="1.4" fill="currentColor"/></svg>`,
  build({ THREE, mat }) {
    const g = new THREE.Group();
    const white = mat(0xFFF8EE), dark = mat(0x3B3430), red = mat(0xF05A3C), pad = mat(0x7FB8DC);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, .06, 28), pad); base.position.y = .03; g.add(base);
    const r = new THREE.Group(); r.position.y = 1.05; r.rotation.z = -.5; g.add(r);
    const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; r.add(o); return o; };
    add(new THREE.CylinderGeometry(.2, .2, 1, 20), white, 0);
    add(new THREE.CylinderGeometry(.205, .205, .1, 20), dark, .2);
    add(new THREE.CylinderGeometry(.205, .205, .07, 20), red, -.1);
    const nose = add(new THREE.SphereGeometry(.24, 20, 14), white, .62); nose.scale.set(1, 1.5, 1);
    const fl = add(new THREE.ConeGeometry(.17, .7, 14), new THREE.MeshBasicMaterial({ color: 0xF2A33A }), -.85); fl.rotation.x = Math.PI;
    g.userData.anim = (t, e) => { r.position.y = 1.05 + Math.sin(t * 2) * .08 * (1 + e); fl.scale.y = 1 + Math.sin(t * 30) * .15 + e * .5; };
    return g;
  },
});
