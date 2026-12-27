/* eslint-disable */
// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Add report: a lab report is scanned, each row lifts off and settles into its tube. A row with no unit waits.
import { THREE, createStage, makeTube, plate, purple, greenGlass, glassMaterial, paint, sheet, clamp, mix, ease, CAPS, FONT } from './kit.js';
const X = [.75, 1.95, 3.15, 4.35], SW = 2.7, SH = 3.5, ROW = [.5, -.02, -.54, -1.06], RUN = 5.4;

/** set({ rows:[{name,text,level,limit,cap}], play, fixed }); onDone() runs when the scan has finished. */
export function create(host, { lab = 'Lab report', line = '', background = '#e6dbf6', reduced = false, onDone }) {
  const st = createStage(host, { background, reduced }), { scene, camera } = st; st.floor(0);
  let wait = 3; /* the row that waits for help: the last one shown */ let rows = [], p = 0, q = 0, playing = false, fixed = false, done = false, hold = 0;
  const report = paint(810, 1050, (k, w) => {
    k.fillStyle = '#5b3a8c'; k.fillRect(0, 0, w, 26); k.fillStyle = '#1d1530'; k.font = `700 74px ${FONT}`; k.fillText(lab, 60, 130, w - 120); k.font = `500 40px ${FONT}`; k.fillStyle = '#5a5170'; k.fillText(line, 60, 192, w - 120);
    k.fillStyle = '#dad3e6'; k.fillRect(60, 232, w - 120, 4); k.strokeStyle = '#c9bfda'; k.lineWidth = 3; k.setLineDash([12, 10]); for (const r of ROW) k.strokeRect(62, (SH / 2 - r) / SH * 1050 - 62, w - 124, 124); k.setLineDash([]);
  }, () => st.wake());
  const paper = sheet(SW, SH, report, { r: .06 }), holder = new THREE.Group(); holder.position.set(-2.55, 2.02, 0); holder.rotation.set(-.06, .36, 0); holder.add(paper); scene.add(holder);
  const foot = new THREE.Mesh(plate(2.9, 1.1, .16), purple()); foot.position.set(-2.55, .02, 0); foot.rotation.y = .36; foot.castShadow = foot.receiveShadow = true; scene.add(foot);
  const beam = new THREE.Group(), bar = new THREE.Mesh(new THREE.BoxGeometry(SW + .3, .05, .09), new THREE.MeshBasicMaterial({ color: 0x8b5cf0 }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(SW, .8), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: paint(8, 128, (k, w, h) => { const g = k.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(139,92,240,0)'); g.addColorStop(1, 'rgba(139,92,240,.5)'); k.fillStyle = g; k.fillRect(0, 0, w, h); }) })); glow.position.set(0, .4, -.03); beam.add(bar, glow); beam.position.z = .1; holder.add(beam);
  const base = new THREE.Mesh(plate(5, 1.5, .2), purple()); base.position.set(2.55, .02, 0); base.castShadow = base.receiveShadow = true; scene.add(base);
  const glass = glassMaterial(st.small), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion();
  const tubes = X.map(x => { const t = makeTube(st, { r: .38, h: 2.5, glass, cap: new THREE.MeshPhysicalMaterial({ color: CAPS.purple, roughness: .4, clearcoat: .4 }) }); t.group.position.set(x, .22, 0); scene.add(t.group);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.43, .035, 10, 48).rotateX(Math.PI / 2), greenGlass()); ring.renderOrder = 3; t.group.add(ring); t.ring = ring; return t; });
  const chips = X.map((_, i) => { const map = paint(640, 128, () => {}); const c = sheet(2.34, .46, map, { thick: .07, r: .1 }); c.map = map; scene.add(c); return c; });
  function face(i) { const r = rows[i], held = i === wait && !fixed; chips[i].body.material.color.set(held ? 0xfbebd0 : 0xffffff); chips[i].map.repaint((k, w, h) => { if (!r) return; k.fillStyle = '#1d1530'; k.font = `600 50px ${FONT}`; k.fillText(r.name.replace(' cholesterol', ''), 28, 82, 330); k.textAlign = 'right'; k.font = `700 54px ${FONT}`; if (held) k.fillStyle = '#8f5300'; k.fillText(held ? `${r.text.split(' ')[0]} ?` : r.text, w - 28, 82); k.textAlign = 'left'; }); }
  const level = r => .5 + clamp(r) * 1.55;
  function pose(time) {
    const sweep = ease(p / .46); beam.position.y = mix(SH / 2 - .1, -SH / 2 + .1, sweep); beam.visible = p > .005 && p < .5; holder.updateMatrixWorld();
    chips.forEach((c, i) => {
      const at = .46 * clamp((SH / 2 - ROW[i]) / SH) * .95, u = clamp((p - at) / .42), last = i === wait, lift = ease(u / .28), fly = ease((u - .2) / .8), into = last ? ease(q / .55) : ease((u - .72) / .28);
      A.set(0, ROW[i], .03 + lift * .5); holder.localToWorld(A); C.set(X[i] - (last ? .32 : 0), last ? 3.75 : 3.45, .1); B.copy(A).lerp(C, fly); B.y += Math.sin(fly * Math.PI) * .7; B.z += Math.sin(fly * Math.PI) * .6;
      if (last && u >= 1 && !reduced && q === 0) B.y += Math.sin(time * 2) * .06;
      P.set(X[i], 2.4, 0); c.position.copy(B).lerp(P, into); c.quaternion.copy(holder.getWorldQuaternion(Q0)).slerp(Q1.identity(), fly);
      const size = mix(1, last ? .85 : .5, fly) * mix(1, .12, into); c.scale.setScalar(Math.max(.001, into >= 1 ? .001 : size)); c.visible = into < 1;
      const f = last ? ease((q - .5) / .4) : ease((p - at - .4) / .14), t = tubes[i], r = rows[i]; t.group.visible = !!r; if (!r) { c.visible = false; return; }
      t.fill(mix(.1, level(r.level), f)); t.ring.position.y = level(r.limit); t.lid.visible = f > .3; t.lid.position.y = 2.5 - .21 + (1 - ease((f - .3) / .7)) * 1.1;
    });
  }
  let view = [1.6, 4, 14, .55, 2.02]; st.onSize = () => { const tall = camera.aspect < 1.25; foot.visible = !tall; holder.position.set(tall ? 2.55 : -2.55, tall ? 5.15 : 2.02, tall ? -1 : 0); holder.rotation.set(tall ? .04 : -.06, tall ? 0 : .36, 0);
    if (tall) { const D = st.fit(5.5, 7.5); view = [2.55, 3.4 + D * .08, D, 2.55, 3.4]; return; } const D = st.fit(9.9, 5.3); view = [.55 + D * .1, 2 + D * .16, D, .55, 2.02]; };
  const lamp = new THREE.PointLight(0x9a6bff, 0, 5, 1.6); lamp.position.z = .7; beam.add(lamp);
  st.onFrame = (dt, now) => {
    camera.position.set(...view.slice(0, 3)); st.look(view[3], view[4], 0); lamp.intensity = beam.visible ? 9 : 0;
    if (playing) { p = reduced ? 1 : Math.min(1, p + dt / RUN); if (p === 1) { hold += dt; if (!done && (hold > .5 || reduced)) { done = true; playing = false; onDone?.(); } } }
    const goal = fixed ? 1 : 0; q = reduced ? goal : q + clamp(goal - q, -dt * 1.6, dt / 1.5); pose(now);
    return !reduced && (st.moving || playing || q !== goal || (p === 1 && q === 0));
  };
  return {
    set(m) { rows = m.rows.slice(0, 4); wait = Math.max(0, rows.length - 1); const was = fixed; fixed = m.fixed; rows.forEach((r, i) => { tubes[i].lid.material.color.set(CAPS[r.cap]); face(i); }); if (m.idle) { p = q = hold = 0; playing = done = false; st.wake(); if (st.stopped) st.step(1, 0); return; } if (m.play && !playing && !done) { p = 0; hold = 0; playing = true; } if (!m.play) { if (!done && p < 1) { p = 1; q = fixed ? 1 : 0; } playing = false; done = true; } st.wake(); if (st.stopped) st.step(1, 0); },
    seek(a, b = 0) { playing = false; p = a; q = b; fixed = b > 0; face(wait); st.stopped = true; pose(0); st.renderer.render(scene, camera); }, dispose: st.dispose,
  };
}
