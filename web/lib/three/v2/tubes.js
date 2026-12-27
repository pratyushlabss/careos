// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Hero: a rack of blood tubes that is also a chart. Liquid height = the result. Green shelf = the normal limit.
import { THREE, createStage, makeTube, plate, purple, greenGlass, glassMaterial, paint, clamp, mix, ease, CAPS, FONT } from './kit.js';
const X = [-2.4, -.8, .8, 2.4], H = 4;
const VIEWS = [{ az: .42, el: .22, d: 1, x: 0, y: 1.95 }, { az: 0, el: .05, d: .94, x: 0, y: 2 }, { az: .98, el: .17, d: .8, x: .8, y: 2.15 }];

/** tags: four buttons the scene keeps above the tubes. onPick(i) runs when a tube is tapped. */
export function create(host, { dates, tags, limitTag, background = '#d8c7f1', reduced = false, onPick }) {
  const st = createStage(host, { background, reduced }), { scene, camera } = st, rack = new THREE.Group(); scene.add(rack); st.floor(-.36);
  const mesh = (g, m, x = 0, y = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); o.castShadow = true; rack.add(o); return o; };
  mesh(plate(7.3, 2, .24), purple(), 0, -.32).receiveShadow = true;
  const steel = new THREE.MeshStandardMaterial({ color: 0xe9e4f2, metalness: 1, roughness: .2 });
  for (const x of [-3.42, 3.42]) { mesh(new THREE.CylinderGeometry(.055, .055, 4.1, 24), steel, x, 1.95); mesh(new THREE.SphereGeometry(.1, 20, 14), steel, x, 4.02); }
  const shelf = mesh(plate(7.3, 2, .09, X), greenGlass(), 0, 2); shelf.renderOrder = 3;
  const collars = [-3.42, 3.42].map(x => mesh(new THREE.CylinderGeometry(.12, .12, .2, 24), steel, x, 2));
  const glass = glassMaterial(st.small), cap = new THREE.MeshPhysicalMaterial({ color: CAPS.purple, roughness: .4, clearcoat: .4 });
  const gLabel = new THREE.CylinderGeometry(.512, .512, 1.15, 40, 1, true, -.95, 1.9), hits = [];
  const tubes = X.map((x, i) => {
    const t = makeTube(st, { cap, glass }); t.group.position.x = x; rack.add(t.group);
    const map = paint(480, 552, k => { k.fillStyle = '#fff'; k.fillRect(0, 0, 480, 552); k.fillStyle = '#5b3a8c'; k.fillRect(0, 0, 480, 26); k.fillStyle = '#1d1530'; k.textAlign = 'center'; const [m, y] = dates[i].split(' '); k.font = `700 112px ${FONT}`; k.fillText(m, 240, 168); k.font = `600 88px ${FONT}`; k.fillText(y, 240, 262); let px = 90, seed = 7 + i * 13; while (px < 388) { seed = (seed * 73 + 41) % 97; const w = 4 + seed % 11; k.fillRect(px, 330, w, 150); px += w + 5 + seed % 7; } }, () => st.wake());
    const label = new THREE.Mesh(gLabel, new THREE.MeshStandardMaterial({ map, roughness: .7, side: THREE.DoubleSide })); label.position.y = 1.05; label.renderOrder = 4; t.group.add(label);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(.72, .72, 5.4, 10), new THREE.MeshBasicMaterial()); hit.visible = false; hit.position.y = 2.4; t.group.add(hit); hits.push(hit);
    return Object.assign(t, { x, level: reduced ? 2 : .5, goal: 2, lift: 0 });
  });
  // Older paper reports float far behind the rack, soft and out of focus: the tubes are made from them.
  const paper = paint(96, 128, k => { k.fillStyle = '#fff'; k.fillRect(0, 0, 96, 128); k.fillStyle = '#a98bd9'; k.fillRect(0, 0, 96, 14); k.fillStyle = '#cfc3e2'; for (let i = 0; i < 7; i++) k.fillRect(12, 30 + i * 13, i % 3 ? 70 : 46, 5); });
  const far = [[-3.9, 4.6, -5.5, .5, 1], [4.6, 3.3, -4.2, -.45, .9], [1.2, 5.9, -8, .2, 1.25], [6.4, 6, -9, -.3, 1.3], [-1.4, 2.2, -7, -.25, 1.1]].slice(0, st.small ? 3 : 5).map(([x, y, z, r, s]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.8), new THREE.MeshBasicMaterial({ map: paper, transparent: true, opacity: .42, side: THREE.DoubleSide, depthWrite: false })); m.position.set(x, y, z); m.rotation.set(-.12, r, r * .3); m.scale.setScalar(s); m.renderOrder = -1; scene.add(m); return { m, x, y, r }; });
  let view = 0, shown = 0, yaw = 0, yawGoal = 0, drag = null, tilt = 0, tiltV = 0, lastYaw = 0, shelfGoal = 2, focus = -1, near = 0, fx = 0, wide = true, age = 0;
  const capGoal = new THREE.Color(CAPS.purple), v = new THREE.Vector3();
  st.onSize = () => { wide = st.W >= 900; if (wide) camera.setViewOffset(st.W, st.H, -st.W * .2, 0, st.W, st.H); else camera.setViewOffset(st.W, st.H, 0, st.H * .2, st.W, st.H); };
  st.onFrame = (dt, now) => {
    const e = reduced ? 1 : 1 - Math.exp(-dt * 5); age += dt;
    shown = mix(shown, view, e); near = mix(near, focus < 0 ? 0 : 1, reduced ? 1 : 1 - Math.exp(-dt * 4)); if (focus >= 0) fx = mix(fx, X[focus], near < .05 ? 1 : e);
    if (!drag) yawGoal *= reduced ? 0 : Math.exp(-dt * 1.2);
    yaw = mix(yaw, yawGoal, reduced ? 1 : 1 - Math.exp(-dt * 10));
    rack.rotation.y = yaw + (reduced ? 0 : Math.sin(now / 2.6) * .045 * (1 - clamp(shown) * .8) * (1 - near)); rack.updateMatrixWorld();
    const spin = dt ? (rack.rotation.y - lastYaw) / dt : 0; lastYaw = rack.rotation.y;
    if (!reduced) { tiltV += (clamp(spin * .12, -.25, .25) - tilt) * 60 * dt; tiltV *= Math.exp(-dt * 3.5); tilt = clamp(tilt + tiltV * dt, -.22, .22); }
    const i = clamp(Math.floor(shown), 0, 1), s = ease(shown - i), a = VIEWS[i], b = VIEWS[i + 1], n = ease(near);
    let [az, el, d, tx, ty] = ['az', 'el', 'd', 'x', 'y'].map(k => mix(a[k], b[k], s)); if (!wide && shown > 1) { az *= mix(1, .7, s); d *= mix(1, 1.1, s); }
    az = mix(az, fx * .09, n); el = mix(el, .1, n); d = mix(d, wide ? .92 : 1, n); tx = mix(tx, fx * .08, n); ty = mix(ty, wide ? 2 : 2.35, n);
    const D = Math.max(st.fit(8 / (wide ? .54 : .94), 0), st.fit(0, 5.6 / (wide ? .8 : .5))) * d;
    camera.position.set(tx + Math.sin(az) * Math.cos(el) * D, ty + Math.sin(el) * D, Math.cos(az) * Math.cos(el) * D); st.look(tx, ty, 0);
    shelf.position.y = mix(shelf.position.y, shelfGoal, e); collars.forEach(c => { c.position.y = shelf.position.y + .04; }); cap.color.lerp(capGoal, e);
    tubes.forEach((t, j) => {
      if (age > .25 + j * .16 || reduced) t.level = mix(t.level, t.goal, reduced ? 1 : 1 - Math.exp(-dt * 2.8));
      t.lift = mix(t.lift, focus >= 0 && focus !== j ? 12 : 0, reduced ? 1 : 1 - Math.exp(-dt * 3.4)); /* the others leave the rack; the chosen tube stays level with the shelf */ t.group.position.y = t.lift; t.group.visible = t.lift < 9; t.fill(t.level, Math.tan(tilt));
      v.set(t.x, H + .5, 0).applyMatrix4(rack.matrixWorld); st.place(tags[j], v);
    });
    v.set(-3.6, shelf.position.y + .12, 1).applyMatrix4(rack.matrixWorld); st.place(limitTag, v, '0%'); limitTag.style.opacity = shown < 1.4 || focus >= 0 ? 1 : 0;
    far.forEach((f, j) => { f.m.position.y = f.y + (reduced ? 0 : Math.sin(now * .35 + j * 1.9) * .16); f.m.rotation.y = f.r + (reduced ? 0 : Math.sin(now * .22 + j) * .12); });
    return !reduced;
  };
  st.on(host, 'pointerdown', e => { if (e.button || e.target.closest('button,a')) return; drag = { x: e.clientX, y: yawGoal }; host.classList.add('held'); });
  st.on(window, 'pointermove', e => { if (drag) { yawGoal = clamp(drag.y + (e.clientX - drag.x) / 260, -1.1, 1.1); st.wake(); } });
  for (const k of ['pointerup', 'pointercancel']) st.on(window, k, () => { drag = null; host.classList.remove('held'); });
  st.tap(hits, i => onPick?.(i));
  return {
    set(m) { const y = q => 1.35 + clamp((q - m.min) / (m.max - m.min)) * 2.15; tubes.forEach((t, i) => { t.goal = y(m.values[i]); }); shelfGoal = y(m.limit); capGoal.set(CAPS[m.cap]); if (!reduced) tiltV += 1.1; /* the blood sways when levels change */ st.wake(); },
    view(n) { view = clamp(n, 0, 2); st.wake(); }, focus(i) { focus = i ?? -1; st.wake(); },
    turn(n) { yawGoal = clamp(yawGoal + n, -1.1, 1.1); st.wake(); }, dispose: st.dispose,
  };
}
