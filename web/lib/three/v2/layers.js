/* eslint-disable */
// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Trends: every test is its own glass layer, standing against one shared green limit. Above the limit means outside normal.
import { THREE, createStage, plate, greenGlass, paint, mix, clamp, ease, FONT } from './kit.js';
const GAP = 1.05, UNIT = 1.75;

/** tests: [{key,name,color,rel:[4]}] where rel 1 is the limit. set({on:[keys], sel}). onPick(key). */
export function create(host, { tests, dates, background = '#e6dbf6', reduced = false, onPick }) {
  const X = dates.map((_, i) => dates.length > 1 ? -2.85 + i * 5.7 / (dates.length - 1) : 0), END = dates.length - 1;
  const st = createStage(host, { background, reduced, shadow: 7 }), { scene, camera } = st; st.floor(-.2);
  const rig = new THREE.Group(); scene.add(rig); const depth = tests.length * GAP, z0 = (tests.length - 1) * GAP / 2;
  const base = new THREE.Mesh(plate(7.4, depth + .9, .2, [], 0, .3), new THREE.MeshPhysicalMaterial({ color: 0xf6f1fd, roughness: .3, clearcoat: .7 })); base.position.y = -.2; base.castShadow = base.receiveShadow = true; rig.add(base);
  const limit = new THREE.Mesh(plate(7.1, depth + .3, .05, [], 0, .22), greenGlass()); limit.material.opacity = .15; limit.position.y = UNIT; limit.renderOrder = 5; rig.add(limit); const rim = new THREE.LineSegments(new THREE.EdgesGeometry(limit.geometry, 40), new THREE.LineBasicMaterial({ color: 0x156c3f })); limit.add(rim);
  for (const x of [-3.45, 3.45]) for (const z of [-depth / 2, depth / 2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, UNIT + .1, 14), new THREE.MeshStandardMaterial({ color: 0xe9e4f2, metalness: 1, roughness: .2 })); p.position.set(x, UNIT / 2, z); p.castShadow = true; rig.add(p); }
  dates.forEach((d, i) => { const t = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, map: paint(600, 128, k => { k.fillStyle = '#3a2160'; k.font = `600 84px ${FONT}`; k.textAlign = 'center'; k.fillText(d, 300, 92); }, () => st.wake()) })); t.position.set(X[i], .035, depth / 2 + .2); rig.add(t); });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.35, .3), new THREE.MeshBasicMaterial({ map: paint(540, 120, k => { k.fillStyle = '#156c3f'; k.fillRect(0, 0, 540, 120); k.fillStyle = '#fff'; k.font = `600 66px ${FONT}`; k.textAlign = 'center'; k.fillText('Normal limit', 270, 82); }, () => st.wake()) })); flag.position.set(-2.75, UNIT + .03, depth / 2 + .2); flag.renderOrder = 7; rig.add(flag);
  const hits = [], walls = tests.map((t, i) => {
    const g = new THREE.Group(); g.position.z = z0 - i * GAP; const curve = new THREE.CatmullRomCurve3(t.rel.map((r, j) => new THREE.Vector3(X[j], r * UNIT, 0)), false, 'centripetal'), pts = curve.getPoints(72), s = new THREE.Shape(); s.moveTo(X[0], 0); pts.forEach(p => s.lineTo(p.x, p.y)); s.lineTo(X[END], 0); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: .1, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }); geo.translate(0, 0, -.05); const wall = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: t.color, transparent: true, opacity: .4, roughness: .12, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })); wall.renderOrder = 2 + (tests.length - i) * -.1 + 1; g.add(wall);
    const solid = new THREE.MeshPhysicalMaterial({ color: t.color, roughness: .25, clearcoat: 1 }), line = new THREE.Mesh(new THREE.TubeGeometry(curve, 90, .055, 12), solid); line.castShadow = true; g.add(line); t.rel.forEach((r, j) => { const b = new THREE.Mesh(new THREE.SphereGeometry(.12, 24, 18), solid); b.position.set(X[j], r * UNIT, 0); b.castShadow = true; g.add(b); });
    const tag = document.createElement('span'); tag.className = 'mc-lab'; tag.textContent = t.name; tag.setAttribute('aria-hidden', 'true'); host.append(tag);
    rig.add(g); hits.push(wall); return { g, wall, tag, k: 0, up: reduced ? 1 : 0 };
  });
  let on = tests.map(t => t.key), sel = '', yaw = 0, drag = null, age = 0, tall = false; const v = new THREE.Vector3(); st.onSize = () => { tall = camera.aspect < 1.4; };
  st.onFrame = dt => {
    const e = reduced ? 1 : 1 - Math.exp(-dt * 4.5); let busy = !!drag || st.moving; age += dt; rig.rotation.y = -.36 + yaw; const D = st.fit(tall ? 8.3 : 10.6, tall ? 5 : 6); camera.position.set(0, 1.2 + D * .3, D * .96); st.look(tall ? 0 : .5, 1.15, 0); rig.updateMatrixWorld();
    walls.forEach((w, i) => { const show = on.includes(tests[i].key) ? 1 : 0, want = tests[i].key === sel ? 1 : 0; if (reduced || age > .15 + i * .14) w.up = mix(w.up, show, e); w.k = mix(w.k, want, e); busy ||= Math.abs(w.up - show) > .003 || Math.abs(w.k - want) > .003; w.g.scale.y = Math.max(.001, w.up); w.g.visible = w.up > .01; w.wall.material.opacity = mix(.34, .8, w.k);
      v.set(X[END] + .28, tests[i].rel[END] * UNIT, 0); w.g.localToWorld(v); v.project(camera); w.sx = (v.x + 1) / 2 * st.W; w.sy = (1 - v.y) / 2 * st.H; w.tag.style.opacity = w.up > .5 && (!tall || want) ? 1 : 0; w.tag.classList.toggle('on', !!want); });
    /* keep the name tags from covering each other */
    let y = -99; [...walls].filter(w => w.up > .5 && (!tall || w.k > .5)).sort((a, b) => a.sy - b.sy).forEach(w => { y = Math.max(w.sy, y + 30); w.tag.style.transform = `translate(${tall ? '-70%' : '0'},-50%) translate(${Math.min(w.sx, st.W - (tall ? 40 : 132)).toFixed(1)}px,${y.toFixed(1)}px)`; });
    return busy && !reduced;
  };
  st.on(host, 'pointerdown', e => { drag = { x: e.clientX, y: yaw }; }); st.on(window, 'pointermove', e => { if (drag) { yaw = clamp(drag.y + (e.clientX - drag.x) / 220, -.75, 1.1); st.wake(); } }); for (const k of ['pointerup', 'pointercancel']) st.on(window, k, () => { drag = null; });
  st.tap(hits, i => { if (walls[i].up > .5) onPick?.(tests[i].key); });
  return { set(m) { on = m.on; sel = m.sel; st.wake(); if (st.stopped) st.step(60); }, dispose() { walls.forEach(w => w.tag.remove()); st.dispose(); } };
}
