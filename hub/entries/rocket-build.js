/* 首頁入口：大火箭怎麼做（2026-12-05 新遊戲，遊戲本體在 lab/rocket-build/）。
   3D 小物件＝一枚站在發射台上的兩節黏土火箭，第二節和罩子輕輕浮起來再接回去，看得出它是一節一節接起來的。 */
HUB.register({
  dir: 'lab/rocket-build', name: '大火箭怎麼做', zy: ['ㄉㄚˋ', 'ㄏㄨㄛˇ', 'ㄐㄧㄢˋ', 'ㄗㄣˇ', '˙ㄇㄜ', 'ㄗㄨㄛˋ'], sub: '引擎、燃料，為什麼這樣設計',
  acc: '#F05A3C',
  icon: `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M24 4c5 4 7 9 7 14v8H17v-8c0-5 2-10 7-14z" class="f" fill="#FFF8EE"/><path d="M17 30h14v10H17z"/><path d="M19 40l-2 5M29 40l2 5M24 40v5"/></svg>`,
  build({ THREE, mat }) {
    const g = new THREE.Group();
    const white = mat(0xFFF8EE), dark = mat(0x3B3430), red = mat(0xF05A3C), gray = mat(0x8E8A84), pad = mat(0xE6DFD3);
    const add = (geo, m, y, p = g) => { const o = new THREE.Mesh(geo, m); o.position.y = y; p.add(o); return o; };
    add(new THREE.CylinderGeometry(.6, .6, .06, 28), pad, .03);
    add(new THREE.CylinderGeometry(.1, .2, .12, 14), gray, .12);
    add(new THREE.CylinderGeometry(.2, .2, .9, 20), white, .63);
    add(new THREE.CylinderGeometry(.205, .205, .08, 20), red, .95);
    add(new THREE.CylinderGeometry(.205, .205, .1, 20), dark, 1.13);
    const up = new THREE.Group(); g.add(up);
    add(new THREE.CylinderGeometry(.2, .2, .34, 20), white, 1.35, up);
    const nose = add(new THREE.SphereGeometry(.26, 20, 14), white, 1.72, up); nose.scale.set(1, 1.5, 1);
    g.userData.anim = (t, e) => { up.position.y = Math.max(0, Math.sin(t * 1.2)) * (.22 + e * .2); up.rotation.y = t * .4; };
    return g;
  },
});
