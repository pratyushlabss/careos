/* eslint-disable */
// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Timeline: records stand in a ring on a polished floor. Turning the ring moves you through time.
import { THREE, createStage, paint, sheet, mix, clamp, ease, FONT } from './kit.js';
const TINT = { report: '#5b3a8c', visit: '#1d1530', medicine: '#8a4f00', note: '#156c3f' }, KIND = { report: 'Lab report', visit: 'Visit', medicine: 'Medicine', note: 'Note' }, R = 6.2, STEP = .6;

/** items: [{type,date,title,lines}] newest first. onPick(i) gives the item's own index. */
export function create(host, { items, background = '#e6dbf6', reduced = false, onPick }) {
  const st = createStage(host, { background, reduced, shadow: 8 }), { scene, camera } = st; scene.fog = new THREE.Fog(background, 9, 24);
  const real = new THREE.Group(), mirror = new THREE.Group(); mirror.scale.y = -1; scene.add(mirror, real);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: background, transparent: true, opacity: .8, roughness: .3, clearcoat: .3, envMapIntensity: .25 })); floor.position.y = -.001; floor.renderOrder = 1; scene.add(floor); st.floor(.004).renderOrder = 2;
  for (const [r, w] of [[R + 1.2, .03], [R - 1.4, .018]]) { const o = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 140).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8f6fc4, roughness: .3 })); o.position.set(0, .02, -R); o.scale.y = .4; scene.add(o); }
  const hits = [], cards = items.map(it => {
    const map = paint(900, 640, (k, w, h) => {
      k.fillStyle = '#fff'; k.fillRect(0, 0, w, h); k.fillStyle = TINT[it.type]; k.fillRect(0, 0, w, 138); k.fillStyle = '#fff'; k.font = `600 60px ${FONT}`; k.fillText(KIND[it.type], 50, 92);
      k.beginPath(); k.arc(w - 82, 69, 32, 0, 7); k.fill(); k.strokeStyle = TINT[it.type]; k.lineWidth = 7; k.lineCap = k.lineJoin = 'round'; k.beginPath(); const x = w - 82; if (it.type === 'report') { k.moveTo(x - 13, 58); k.lineTo(x + 13, 58); k.moveTo(x - 13, 70); k.lineTo(x + 13, 70); k.moveTo(x - 13, 82); k.lineTo(x + 3, 82); } else if (it.type === 'visit') { k.arc(x, 62, 8, 0, 7); k.moveTo(x - 14, 86); k.quadraticCurveTo(x, 70, x + 14, 86); } else { k.moveTo(x, 54); k.lineTo(x, 84); k.moveTo(x - 15, 69); k.lineTo(x + 15, 69); } k.stroke();
      k.fillStyle = '#1d1530'; k.font = `700 104px ${FONT}`; k.fillText(it.date, 50, 270); k.font = `600 56px ${FONT}`; k.fillStyle = '#5b3a8c'; k.fillText(it.title, 50, 352, w - 100);
      k.font = `500 46px ${FONT}`; it.lines.forEach((l, i) => { const y = 432 + i * 58; k.fillStyle = '#5a5170'; k.textAlign = 'left'; k.fillText(l[0], 50, y, l[1] ? w - 340 : w - 100); if (l[1]) { k.fillStyle = '#1d1530'; k.textAlign = 'right'; k.fillText(l[1], w - 50, y); } k.textAlign = 'left'; });
    }, () => st.wake());
    const make = () => { const c = sheet(3.2, 2.28, map, { r: .12, thick: .08, rough: .38 }); const back = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2), new THREE.MeshStandardMaterial({ color: TINT[it.type], roughness: .5 })); back.rotation.y = Math.PI; back.position.z = -.1; c.add(back); return c; };
    const c = make(), m = make(); m.traverse(o => { o.castShadow = o.receiveShadow = false; }); real.add(c); mirror.add(m); hits.push(c.face); return { c, m, s: reduced ? 1 : 0, slot: 0 };
  });
  let sel = 0, list = items.map((_, i) => i), at = 0, drag = null, spin = reduced ? 0 : 1.6, tall = false;
  st.onSize = () => { tall = camera.aspect < 1.4; };
  st.onFrame = dt => {
    const e = reduced ? 1 : 1 - Math.exp(-dt * 4.2), goal = Math.max(0, list.indexOf(sel)); let busy = st.moving; at = mix(at, goal, e); spin = mix(spin, 0, reduced ? 1 : 1 - Math.exp(-dt * 2.4)); if (Math.abs(at - goal) < .001) at = goal; busy ||= at !== goal || spin > .003;
    cards.forEach((q, i) => {
      const n = list.indexOf(i), on = n < 0 ? 0 : 1; if (on) q.slot = q.s < .02 ? n : mix(q.slot, n, e); q.s = mix(q.s, on, e); busy ||= Math.abs(q.s - on) > .003 || (on && Math.abs(q.slot - n) > .002);
      const an = (q.slot - at) * STEP + spin, near = 1 - clamp(Math.abs(q.slot - at)), show = q.s * clamp((2.9 - Math.abs(an)) / .4), r = R + near * .55;
      for (const o of [q.c, q.m]) { o.position.set(Math.sin(an) * r, 1.42 + Math.max(0, an) * .16 + near * .12, Math.cos(an) * r - R); o.rotation.set(-.03 * near, an * .92, 0); o.scale.setScalar(Math.max(.001, show * (1 + near * .06))); o.visible = show > .01; }
    });
    const D = st.fit(tall ? 4.5 : 9, tall ? 4.2 : 4); const lean = (1 - 2 * at / Math.max(1, list.length - 1)) * (list.length > 1 ? (tall ? .1 : 1.7) : 0); camera.position.set(lean * .8, 2.3, D + .3); st.look(lean, 1.4, 0); return busy && !reduced;
  };
  st.on(host, 'pointerdown', e => { drag = { x: e.clientX, i: Math.max(0, list.indexOf(sel)) }; }); st.on(window, 'pointermove', e => { if (!drag || !list.length) return; const n = clamp(drag.i + Math.round((drag.x - e.clientX) / 90), 0, list.length - 1); if (list[n] !== sel) { sel = list[n]; drag.moved = true; st.wake(); } });
  for (const k of ['pointerup', 'pointercancel']) st.on(window, k, () => { if (drag?.moved) onPick?.(sel); drag = null; });
  st.tap(hits, i => { if (cards[i].s > .5) onPick?.(i); });
  return { set(m) { sel = m.sel; list = m.list; st.wake(); if (st.stopped) st.step(80); }, dispose: st.dispose };
}
