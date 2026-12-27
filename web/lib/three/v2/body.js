/* eslint-disable */
// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Home: a figure linked to a stack of glass layers, one per body area. Each result is a pin on its own range.
// The figure is only a menu; status shows on the pins and in the list.
import { THREE, createStage, purple, plate, mix, ease, clamp, paint, FONT } from './kit.js';
const SPOT = { Thyroid: [.02, 3.5, .2], Heart: [.2, 2.98, .47], Liver: [-.22, 2.62, .42], Diabetes: [.02, 2.36, .47], Blood: [1.03, 2.32, .2], Kidneys: [-.2, 2.02, .42], Inflammation: [-1.03, 2.32, .2], 'Salts and minerals': [-.3, 1.05, .26], Vitamins: [.3, 1.05, .26] };
/** Areas the figure can point at. */
export const BODY_AREAS = Object.keys(SPOT);
const TONE = { in: 0x1c8a50, bo: 0xc27a10, out: 0xc23127 }, PW = 4.1, PD = 1.9, GAP = 1.2;

/** labels: one DOM label per area, in the order of names. onPick(name) runs when a point or a layer is tapped. */
export function create(host, { names, labels, background = '#e6dbf6', reduced = false, onPick }) {
  const STACK = Object.keys(SPOT).filter(n => names.includes(n)); // top of the body first
  const st = createStage(host, { background, reduced, shadow: 6 }), { scene, camera } = st; st.floor(0);
  const fig = new THREE.Group(), figBase = new THREE.Group(); figBase.add(fig); scene.add(figBase);
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xa98bd9, roughness: .3, clearcoat: .9, clearcoatRoughness: .2, sheen: .6, sheenColor: 0xffffff, iridescence: .35, iridescenceIOR: 1.25 });
  const add = (g, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, skin); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; fig.add(o); return o; };
  const turn = (pts, n = 40) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(a => new THREE.Vector2(...a))).getPoints(48).map(p => new THREE.Vector2(Math.max(0, p.x), p.y)), n);
  add(new THREE.SphereGeometry(.4, 40, 30), 0, 4.12).scale.set(.92, 1.16, .98); add(new THREE.CylinderGeometry(.14, .19, .4, 28), 0, 3.6);
  add(turn([[0, 1.56], [.26, 1.6], [.47, 1.8], [.5, 2.05], [.44, 2.4], [.55, 2.8], [.67, 3.12], [.55, 3.35], [.25, 3.47], [0, 3.5]])).scale.z = .66;
  const limb = (a, b, r0, r1) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B); const o = add(turn([[0, -r1], [r1 * .8, -r1 * .6], [r1, 0], [mix(r1, r0, .55), L * .5], [r0, L], [r0 * .8, L + r0 * .6], [0, L + r0]], 28)); o.position.copy(B); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), A.sub(B).normalize()); };
  for (const s of [-1, 1]) { limb([s * .74, 3.14, 0], [s * 1, 2.36, .02], .17, .13); limb([s * 1, 2.34, .02], [s * 1.12, 1.62, .16], .13, .095); limb([s * .24, 1.8, 0], [s * .3, .98, .02], .25, .165); limb([s * .3, .98, .02], [s * .32, .26, -.02], .165, .1); }
  [[1.32, .1, .05], [1.1, .1, .15]].forEach(([r, h, y]) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r + .04, h, 64), purple()); o.position.y = y; o.castShadow = o.receiveShadow = true; figBase.add(o); });
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.2, .018, 8, 90).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); halo.position.y = .12; figBase.add(halo);

  const hits = [], hitName = [], ghost = new THREE.MeshBasicMaterial();
  const hot = (g, n, parent) => { const h = new THREE.Mesh(g, ghost); h.visible = false; parent.add(h); hits.push(h); hitName.push(n); return h; };
  const dots = names.map(n => { const g = new THREE.Group(); g.position.set(...SPOT[n]); const dot = new THREE.Mesh(new THREE.SphereGeometry(.09, 28, 20), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .2, clearcoat: 1 })), ring = new THREE.Mesh(new THREE.TorusGeometry(.165, .026, 12, 48), new THREE.MeshPhysicalMaterial({ color: 0x3a2160, roughness: .3, clearcoat: 1 })); g.add(dot, ring); hot(new THREE.SphereGeometry(.34, 10, 8), n, g); fig.add(g); return { g, dot, ring, k: 0 }; });

  const stack = new THREE.Group(); scene.add(stack);
  const layers = names.map(n => {
    const g = new THREE.Group(), slab = new THREE.Mesh(plate(PW, PD, .09, [], 0, .22), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .62, roughness: .18, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })); slab.castShadow = true; slab.renderOrder = 1; g.add(slab);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry, 40), new THREE.LineBasicMaterial({ color: 0x8f6fc4, transparent: true, opacity: .5 })); g.add(edge);
    hot(new THREE.BoxGeometry(PW, .3, PD), n, g); stack.add(g); return { g, slab, edge, k: 0, a: 1, pins: [], kids: new THREE.Group() };
  });
  layers.forEach(l => l.g.add(l.kids));
  const strip = (x0, x1, z, color, h = .02) => { const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(.02, x1 - x0), h, .2), new THREE.MeshPhysicalMaterial({ color, roughness: .35, clearcoat: .6, transparent: true })); m.position.set((x0 + x1) / 2, .12, z); m.renderOrder = 2; return m; };
  function build(rows) {
    layers.forEach((l, i) => {
      l.kids.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); l.kids.clear(); l.pins = [];
      const mine = rows.filter(r => r.area === names[i]), X = t => mix(-PW / 2 + 1.62, PW / 2 - .28, clamp(t));
      if (!mine.length) { const t = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, map: paint(780, 120, k => { k.fillStyle = '#5a5170'; k.font = `600 62px ${FONT}`; k.textAlign = 'center'; k.fillText('No results yet', 390, 80); }, () => st.wake()) })); t.position.y = .13; t.renderOrder = 3; l.kids.add(t); }
      mine.forEach((r, j) => {
        const z = (j - (mine.length - 1) / 2) * .82 + .12; l.kids.add(strip(X(0), X(1), z, 0xcfc3e2), strip(X(r.from), X(r.to), z, 0x86cfa4, .035)); if (r.edge) l.kids.add(strip(X(r.to), X(r.edge), z, 0xf0c67e, .035));
        const pin = new THREE.Group(), tone = new THREE.MeshPhysicalMaterial({ color: TONE[r.status], roughness: .2, clearcoat: 1 }), stem = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, .24, 14), tone), ball = new THREE.Mesh(new THREE.SphereGeometry(.13, 28, 20), tone); stem.position.y = .24; ball.position.y = .4; stem.castShadow = ball.castShadow = true; pin.add(stem, ball); pin.position.set(X(r.at), 0, z);
        const text = new THREE.Mesh(new THREE.PlaneGeometry(1.75, .27).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, map: paint(700, 108, k => { k.fillStyle = '#1d1530'; k.font = `700 70px ${FONT}`; k.fillText(r.name, 4, 74, 690); }, () => st.wake()) })); text.position.set(-PW / 2 + 1.05, .125, z); text.renderOrder = 3;
        l.kids.add(pin, text); l.pins.push({ pin, status: r.status, s: 0 });
      });
    });
  }
  const links = names.map(() => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x5b3a8c, roughness: .4, transparent: true, opacity: .5 })); scene.add(m); return m; });
  let sel = -1, only = '', key = '', tall = false, drag = null, pull = 0, age = 0, dirty = true; const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), white = new THREE.Color(0xffffff), dark = new THREE.Color(0x3a2160);
  st.onSize = () => { tall = camera.aspect < 1.25; dirty = true; figBase.position.set(tall ? 0 : -3.1, tall ? 5.1 : 0, tall ? -1.2 : 0); figBase.scale.setScalar(tall ? .82 : 1); stack.position.set(tall ? 0 : 1.7, tall ? .55 : .95, 0); };
  st.onFrame = (dt, now) => {
    const e = reduced ? 1 : 1 - Math.exp(-dt * 5); let busy = !!drag || st.moving; age += dt; if (!drag) pull = mix(pull, 0, reduced ? 1 : 1 - Math.exp(-dt * 2)); busy ||= Math.abs(pull) > .002;
    const D = tall ? st.fit(5.3, 10.2) : st.fit(10.3, 6), el = tall ? .3 : .3; camera.position.set(0, (tall ? 4.5 : 2.35) + Math.sin(el) * D, Math.cos(el) * D); st.look(0, tall ? 4.5 : 2.45, 0);
    fig.rotation.y = .1 + pull; stack.rotation.set(.34, -.34 + pull * .5, 0, 'XYZ');
    layers.forEach((l, i) => {
      const on = i === sel ? 1 : 0, dim = sel < 0 || on ? 1 : .32, open = reduced ? 1 : ease((age - .1 - i * .06) / .9), slot = STACK.length - 1 - STACK.indexOf(names[i]); l.k = mix(l.k, on, e); l.a = mix(l.a, dim, e); busy ||= Math.abs(l.k - on) > .003 || Math.abs(l.a - dim) > .003 || open < 1;
      l.g.position.set(l.k * .35, slot * GAP * open + l.k * .12, (1.5 - slot) * .34 + l.k * .5) /* stepped like a staircase, so every pin stays in view */; l.slab.material.opacity = mix(.12, .66, l.a) + l.k * .2; l.slab.castShadow = l.a > .6; l.edge.material.color.set(on ? 0x3a2160 : 0x8f6fc4); l.edge.material.opacity = .15 + l.a * .4;
      l.kids.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = l.a; } });
      l.pins.forEach(p => { const s = !only || (only === 'in') === (p.status === 'in') ? 1 : .001; p.s = mix(p.s, s * open, e); busy ||= Math.abs(p.s - s) > .003; p.pin.scale.setScalar(Math.max(.001, p.s)); });
    });
    figBase.updateMatrixWorld(); stack.updateMatrixWorld();
    dots.forEach((p, i) => { p.k = mix(p.k, i === sel ? 1 : 0, e); p.g.scale.setScalar(1 + p.k * .5); p.dot.material.color.copy(white).lerp(dark, p.k); p.ring.material.color.copy(dark).lerp(white, p.k); p.ring.lookAt(camera.position); });
    if (busy || dirty) links.forEach((m, i) => { dots[i].g.getWorldPosition(a); b.set(-PW / 2 + .06, .05, tall ? 0 : PD / 2 - .3); layers[i].g.localToWorld(b); const bend = tall ? [new THREE.Vector3(a.x - 2.1 + i * .12, a.y - .3, .6), new THREE.Vector3(b.x - .5, b.y + .8, b.z)] : [new THREE.Vector3(a.x + .7, a.y + .15, 1), new THREE.Vector3(b.x - .8, b.y, b.z + .2)]; m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(a.clone(), ...bend, b.clone()), 40, .018 + dots[i].k * .014, 8); m.material.opacity = sel < 0 ? .5 : i === sel ? 1 : .12; });
    dirty = false; labels.forEach((l, i) => { v.set(PW / 2 - .1, .3, -PD / 2 + .15); layers[i].g.localToWorld(v); st.place(l, v, tall ? '-72%' : '-62%', tall ? '-150%' : '-100%'); l.style.opacity = layers[i].a < .6 ? .55 : 1; });
    return busy && !reduced;
  };
  st.on(host, 'pointerdown', e => { drag = { x: e.clientX, y: pull }; }); st.on(window, 'pointermove', e => { if (drag) { pull = clamp(drag.y + (e.clientX - drag.x) / 200, -.8, .8); st.wake(); } }); for (const k of ['pointerup', 'pointercancel']) st.on(window, k, () => { if (drag) { drag = null; st.wake(); } });
  st.tap(hits, i => onPick?.(hitName[i]));
  return { set(m) { sel = names.indexOf(m.area); only = m.only; const k = JSON.stringify(m.rows); if (k !== key) { key = k; build(m.rows); } dirty = true; st.wake(); if (st.stopped) st.step(50); }, dispose: st.dispose };
}
