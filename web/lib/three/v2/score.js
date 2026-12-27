// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Risk score: four blocks stack up inside a glass column. Rings mark where the published score calls risk moderate and high.
import { THREE, createStage, purple, mix } from './kit.js';
const H = .042, COLORS = [0x5b3a8c, 0x8f6fc4, 0xc98a12, 0x5670b5], EDGE = 6;
const RINGS = [[30, 'Moderate from\u00a030', 0xb06a08, '#8a4f00'], [60, 'High from\u00a060', 0xb3261e, '#b3261e']];

/** set({ parts:[{name,points}] }), at most four, from the bottom up. */
export function create(host, { background = '#e6dbf6', reduced = false }) {
  const st = createStage(host, { background, reduced, shadow: 5 }), { scene, camera } = st; st.floor(0);
  const rig = new THREE.Group(); scene.add(rig);
  const tag = css => { const l = document.createElement('span'); l.className = 'mc-lab'; Object.assign(l.style, { opacity: 0, ...css }); host.append(l); return l; };
  [[1.5, .12, .06], [1.28, .1, .17]].forEach(([r, h, y]) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r + .04, h, 72), purple()); o.position.y = y; o.castShadow = o.receiveShadow = true; rig.add(o); });
  const Y0 = .23, glass = new THREE.Mesh(new THREE.CylinderGeometry(.98, .98, 100 * H, 64, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .2, roughness: .05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })); glass.position.y = Y0 + 50 * H; glass.renderOrder = 4; rig.add(glass);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(.98, .02, 8, 72).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .1, clearcoat: 1 })); lip.position.y = Y0 + 100 * H; rig.add(lip);
  // The ring names are page text, not painted cards, so they stay readable on a small phone.
  const rings = RINGS.map(([at, text, hex, css]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.03, .028, 10, 80).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: hex, roughness: .3, clearcoat: 1 })); ring.position.y = Y0 + at * H; rig.add(ring);
    const l = tag({ background: css, color: '#fff', textAlign: 'center' }); l.textContent = text; return { l, y: Y0 + at * H };
  });
  const parts = COLORS.map(c => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.84, .84, 1, 64), new THREE.MeshPhysicalMaterial({ color: c, roughness: .22, clearcoat: 1, clearcoatRoughness: .15 })); m.castShadow = true; m.visible = false; rig.add(m); return { m, h: 0, goal: 0, l: tag({ paddingLeft: '14px', background: `linear-gradient(90deg, #${c.toString(16)} 6px, #fff 6px)` }) }; });
  const v = new THREE.Vector3(), at = (x, y) => { v.set(x, y, .3).project(camera); return [(v.x + 1) / 2 * st.W, (1 - v.y) / 2 * st.H]; };
  const put = (l, x, y) => { l.style.transform = `translate(${x.toFixed(1)}px,${(y - l.offsetHeight / 2).toFixed(1)}px)`; };
  st.onFrame = dt => {
    const e = reduced ? 1 : 1 - Math.exp(-dt * 5); let y = Y0, busy = st.moving; const D = st.fit(6.2, 5.2); camera.position.set(0, 2.3 + D * .2, D); st.look(.1, 2.3, 0);
    const show = [];
    parts.forEach(p => { p.h = mix(p.h, p.goal, e); if (Math.abs(p.h - p.goal) > .02) busy = true; else p.h = p.goal; const h = p.h * H; p.m.visible = p.h > .3; p.m.scale.y = Math.max(.001, h - .03); p.m.position.y = y + h / 2; const on = p.h > 4; p.l.style.opacity = on ? 1 : 0; if (on) { const [x, py] = at(1.12, y + h / 2); show.push({ l: p.l, x, want: py, y: py, h: p.l.offsetHeight + 4 }); } y += h; });
    // Names of thin blocks are pushed apart, then moved back as a group so each stays near its own block.
    show.forEach((s, i) => { const b = show[i - 1]; if (b) s.y = Math.min(s.y, b.y - (s.h + b.h) / 2); });
    const back = show.length ? show.reduce((a, s) => a + s.want - s.y, 0) / show.length : 0;
    show.forEach(s => put(s.l, Math.min(s.x, st.W - EDGE - s.l.offsetWidth), s.y + back));
    const slim = st.W < 420; rings.forEach(r => { Object.assign(r.l.style, slim ? { width: 'min-content', whiteSpace: 'normal' } : { width: '', whiteSpace: '' }); const [x, py] = at(-1.2, r.y); r.l.style.opacity = 1; put(r.l, Math.max(EDGE, x - r.l.offsetWidth), py); });
    return busy && !reduced;
  };
  return { set(m) { parts.forEach((p, i) => { const n = m.parts[i]; p.goal = n?.points ?? 0; if (n) p.l.textContent = `${n.name} ${n.points}`; }); st.wake(); if (st.stopped) st.step(60); }, dispose() { [...rings, ...parts].forEach(o => o.l.remove()); st.dispose(); } };
}
