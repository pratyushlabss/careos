// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Share: separate results come together on one page. The seal turns over to show whether the link is on or off.
import { THREE, createStage, paint, sheet, capGeometry, mix, ease, clamp, FONT, purple, plate } from './kit.js';
const PW = 2.7, PH = 3.5, HOME = [[-2.5, 3.1, .5, .4], [2.45, 3.35, .3, -.35], [-2.75, 1.95, .9, .55], [2.7, 2.2, .8, -.5], [-2.3, .85, .7, .4]];

/** set({ rows:[{name,text}], joined, on }) */
export function create(host, { name = '', line = '', background = '#e6dbf6', reduced = false }) {
  const st = createStage(host, { background, reduced }), { scene, camera } = st; st.floor(0);
  const page = sheet(PW, PH, paint(810, 1050, (k, w) => { k.fillStyle = '#3a2160'; k.fillRect(0, 0, w, 200); k.fillStyle = '#fff'; k.font = `700 72px ${FONT}`; k.fillText(name, 56, 100, w - 112); k.fillStyle = '#d8c7f1'; k.font = `500 44px ${FONT}`; k.fillText(line, 56, 160, w - 112); }, () => st.wake()), { r: .07, thick: .06 }); page.position.set(0, 2.05, 0); page.rotation.x = -.05; scene.add(page);
  const foot = new THREE.Mesh(plate(3.1, 1.2, .18), purple()); foot.castShadow = foot.receiveShadow = true; foot.position.y = .02; scene.add(foot);
  const slips = HOME.map(() => { const map = paint(720, 124, () => {}), s = sheet(2.4, .41, map, { thick: .05, r: .08 }); s.map = map; scene.add(s); return s; });
  // Four lab reports fan out behind the page like an open book, then close into it.
  const back = paint(405, 525, (k, w, h) => { k.fillStyle = '#f5f1fb'; k.fillRect(0, 0, w, h); k.fillStyle = '#8f6fc4'; k.fillRect(0, 0, w, 60); k.fillStyle = '#d8c7f1'; for (let i = 0; i < 7; i++) k.fillRect(34, 104 + i * 54, i % 3 ? w - 68 : w * .55, 18); });
  const fan = [0, 1, 2, 3].map(() => { const f = sheet(PW * .96, PH * .96, back, { r: .07, thick: .03, color: 0xf5f1fb }); scene.add(f); return f; });
  const seal = new THREE.Group(), coin = new THREE.Mesh(capGeometry(1).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x8a8798, roughness: .35, clearcoat: .7 })); coin.scale.z = .3; coin.position.z = -.08; coin.castShadow = true;
  const print = (word, on) => new THREE.Mesh(new THREE.CircleGeometry(.5, 48), new THREE.MeshStandardMaterial({ transparent: true, roughness: .5, map: paint(300, 300, k => { k.strokeStyle = k.fillStyle = '#fff'; k.lineWidth = 6; k.beginPath(); k.arc(150, 150, 136, 0, 7); k.stroke(); k.lineWidth = 20; k.lineCap = k.lineJoin = 'round'; k.beginPath(); if (on) { k.moveTo(104, 112); k.lineTo(138, 144); k.lineTo(200, 78); } else { k.moveTo(108, 112); k.lineTo(192, 112); } k.stroke(); k.textAlign = 'center'; k.font = `700 74px ${FONT}`; k.fillText(word, 150, 232); }, () => st.wake()) }));
  const front = print('On', true), rear = print('Off', false); front.position.z = .125; rear.position.z = -.115; rear.rotation.y = Math.PI; seal.add(coin, front, rear); scene.add(seal);
  let j = 0, o = 0, joined = false, on = false, n = 4, first = true; const grey = new THREE.Color(0x716d82), green = new THREE.Color(0x156c3f);
  st.onFrame = (dt, now) => {
    const J = joined ? 1 : 0, O = on ? 1 : 0; j = reduced ? J : j + clamp(J - j, -dt / 1.2, dt / 1.8); if (!on || j > .85) o = reduced ? O : o + clamp(O - o, -dt / .7, dt / .8);
    const D = st.fit(mix(7.9, 5, ease(j)), mix(4.7, 4.3, ease(j))); camera.position.set(D * .1, 2.1 + D * .1, D); st.look(mix(0, .15, j), 2.02, 0);
    fan.forEach((f, i) => { const u = ease(j * 1.3 - i * .08), s = (i - 1.5) / 1.5; f.position.set(mix(s * .95, 0, u), 2.05 + mix(.18 - Math.abs(s) * .12, 0, u), -.14 - i * .09); f.rotation.set(-.05, mix(s * -.25, 0, u), mix(-s * .3, 0, u)); });
    slips.forEach((s, i) => { s.visible = i < n; const u = ease((j - i * .08) / .62), h = HOME[i], bob = reduced ? 0 : Math.sin(now * 1.1 + i * 1.7) * .05 * (1 - u); s.position.set(mix(h[0] * (camera.aspect < 1.4 ? .9 : 1), 0, u), mix(h[1], 2.05 + .8 - i * .43, u) + bob, mix(h[2], .06 + Math.max(0, .8 - i * .43) * -.05, u) + Math.sin(u * Math.PI) * .9); s.rotation.set(-.05 * u + Math.sin(u * Math.PI) * .5, mix(h[3], 0, u), 0); s.scale.setScalar(mix(.92, 1, u)); });
    const hop = Math.sin(clamp(o) * Math.PI); seal.position.set(1.55, .84 + hop * .25, .3 + hop * .7); seal.rotation.set(0, mix(Math.PI, 0, ease(o)), -.14); coin.material.color.copy(grey).lerp(green, ease(o));
    return !reduced && (st.moving || j !== J || o !== O || !joined);
  };
    return { set(m) { n = Math.min(5, m.rows.length); m.rows.slice(0, 5).forEach((r, i) => slips[i].map.repaint((k, w) => { k.fillStyle = '#1d1530'; k.font = `600 48px ${FONT}`; k.fillText(r.name, 24, 78, 440); k.textAlign = 'right'; k.font = `700 48px ${FONT}`; k.fillText(r.text, w - 24, 78); k.textAlign = 'left'; })); joined = m.joined; on = m.on; if (first) { j = joined ? 1 : 0; o = on ? 1 : 0; first = false; } st.wake(); if (st.stopped) st.step(120); }, dispose: st.dispose };
}
