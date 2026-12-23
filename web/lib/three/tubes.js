// A rack of blood tubes that is also a chart. Liquid height = the result. Green shelf = the normal limit.
// Framework-free: in Next.js, call createTubes(element, options) inside useEffect and dispose() on unmount.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const X = [-2.4, -0.8, 0.8, 2.4], H = 4, R = 0.5;
const CAPS = { purple: 0x5b3a8c, gold: 0xd99a1c, grey: 0x7d7a8c };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;

function lathe(r, h) {
  const pts = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI / 2; pts.push(new THREE.Vector2(r * Math.sin(a), r - r * Math.cos(a))); }
  pts.push(new THREE.Vector2(r, h));
  return new THREE.LatheGeometry(pts, 48);
}
function capGeometry() {
  const s = new THREE.Shape(), n = 40;
  for (let i = 0; i <= n * 4; i++) { const a = (i / (n * 4)) * Math.PI * 2, r = i % 4 < 2 ? 0.6 : 0.565; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  return new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 3 }).rotateX(-Math.PI / 2);
}
function plate(w, d, t, holes) {
  const s = new THREE.Shape(), r = 0.3, x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + d - r).quadraticCurveTo(x + w, y + d, x + w - r, y + d).lineTo(x + r, y + d).quadraticCurveTo(x, y + d, x, y + d - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  if (holes) for (const h of X) { const p = new THREE.Path(); p.absarc(h, 0, 0.55, 0, Math.PI * 2); s.holes.push(p); }
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 32 }).rotateX(-Math.PI / 2);
}

export function createTubes(el, { dates, reduced = false, background = '#d8c7f1' }) {
  const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.localClippingEnabled = true;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  el.prepend(renderer.domElement);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  scene.background = new THREE.Color(background);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = env.texture; scene.environmentIntensity = 0.75; pm.dispose();
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(5, 10, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 }); scene.add(sun);

  const rack = new THREE.Group(); scene.add(rack);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x3a2160, opacity: 0.28 }));
  floor.position.y = -0.36; floor.receiveShadow = true; scene.add(floor);

  const add = (g, m, x = 0, y = 0, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); o.castShadow = shadow; rack.add(o); return o; };
  const wood = new THREE.MeshPhysicalMaterial({ color: 0x3a2160, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  add(plate(7.3, 2, 0.24, false), wood, 0, -0.32).receiveShadow = true;
  const steel = new THREE.MeshStandardMaterial({ color: 0xe9e4f2, metalness: 1, roughness: 0.25 });
  for (const x of [-3.42, 3.42]) add(new THREE.CylinderGeometry(0.055, 0.055, 4.1, 20), steel, x, 1.95);
  const shelf = add(plate(7.3, 2, 0.09, true), new THREE.MeshPhysicalMaterial({ color: 0x35b374, transparent: true, opacity: 0.62, roughness: 0.12, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }), 0, 2);
  shelf.renderOrder = 3;

  const glass = small
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, roughness: 0.03, clearcoat: 1, depthWrite: false })
    : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 0.12, ior: 1.3, roughness: 0.02, clearcoat: 1, specularIntensity: 1 });
  const cap = new THREE.MeshPhysicalMaterial({ color: CAPS.purple, roughness: 0.42, clearcoat: 0.35 });
  const gTube = lathe(R, H), gLiquid = lathe(0.42, H - 0.1), gCap = capGeometry(), gTop = new THREE.CircleGeometry(0.42, 48).rotateX(-Math.PI / 2);
  const gLabel = new THREE.CylinderGeometry(0.512, 0.512, 1.15, 40, 1, true, -0.95, 1.9);

  const tubes = X.map((x, i) => {
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1);
    const liquid = add(gLiquid, new THREE.MeshPhysicalMaterial({ color: 0x9c1219, roughness: 0.3, clearcoat: 0.6, clippingPlanes: [clip], side: THREE.DoubleSide }), x, 0.07, false);
    const top = new THREE.Mesh(gTop, new THREE.MeshPhysicalMaterial({ color: 0xc4262c, roughness: 0.18, clearcoat: 1 })); scene.add(top);
    const g = add(gTube, glass, x, 0, false); g.renderOrder = 2;
    add(gCap, cap, x, H - 0.28);
    const c = document.createElement('canvas'); c.width = 480; c.height = 552; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const paint = () => { const k = c.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, 480, 552); k.fillStyle = '#5b3a8c'; k.fillRect(0, 0, 480, 26); k.fillStyle = '#1d1530'; k.font = '700 104px "Anek Latin Variable","Anek Latin",sans-serif'; k.textAlign = 'center'; const [m, y] = dates[i].split(' '); k.fillText(m, 240, 168); k.font = '600 82px "Anek Latin Variable","Anek Latin",sans-serif'; k.fillText(y, 240, 258); let px = 90, seed = 7 + i * 13; while (px < 388) { seed = (seed * 73 + 41) % 97; const w = 4 + seed % 11; k.fillRect(px, 330, w, 150); px += w + 5 + seed % 7; } t.needsUpdate = true; };
    paint(); document.fonts?.load('700 40px "Anek Latin"').then(paint).catch(() => {});
    add(gLabel, new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide }), x, 1.05, false).renderOrder = 4;
    const tag = document.createElement('div'); tag.className = 'tag'; tag.setAttribute('aria-hidden', 'true'); el.append(tag);
    return { x, clip, top, tag, liquid, level: 0.6, goal: 0.6 };
  });
  const limit = document.createElement('div'); limit.className = 'tag limit'; limit.setAttribute('aria-hidden', 'true'); el.append(limit);

  let W = 1, Hh = 1, view = 0, shown = 0, yaw = 0, yawGoal = 0, drag = null, tilt = 0, tiltV = 0, lastYaw = 0, shelfGoal = 2, visible = true, raf = 0, last = 0, layout = 'wide';
  const capGoal = new THREE.Color(CAPS.purple), v = new THREE.Vector3(), target = new THREE.Vector3();
  const VIEWS = [{ az: 0.42, el: 0.24, d: 1, x: 0, y: 1.95 }, { az: 0, el: 0.06, d: 0.94, x: 0, y: 2 }, { az: 0.98, el: 0.17, d: 0.74, x: 0.9, y: 2.15 }];

  function size() {
    W = el.clientWidth || 1; Hh = el.clientHeight || 1; layout = W > 900 ? 'wide' : 'tall';
    renderer.setSize(W, Hh, false); camera.aspect = W / Hh;
    if (layout === 'wide') camera.setViewOffset(W, Hh, -W * 0.2, 0, W, Hh); else camera.setViewOffset(W, Hh, 0, Hh * 0.2, W, Hh);
    camera.updateProjectionMatrix(); wake();
  }
  function place(node, x, y, z) { v.set(x, y, z).applyMatrix4(rack.matrixWorld).project(camera); node.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * Hh).toFixed(1)}px)`; }
  function frame(now) {
    raf = 0; if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 5);
    shown = mix(shown, view, ease); if (!drag) yawGoal *= reduced ? 0 : Math.exp(-dt * 1.2);
    yaw = mix(yaw, yawGoal, reduced ? 1 : 1 - Math.exp(-dt * 10));
    rack.rotation.y = yaw + (reduced ? 0 : Math.sin(now / 2600) * 0.045 * (1 - clamp(shown, 0, 1) * 0.8)); rack.updateMatrixWorld();
    const spin = (rack.rotation.y - lastYaw) / dt; lastYaw = rack.rotation.y;
    if (!reduced) { tiltV += (clamp(spin * 0.12, -0.25, 0.25) - tilt) * 60 * dt; tiltV *= Math.exp(-dt * 3.5); tilt = clamp(tilt + tiltV * dt, -0.22, 0.22); }
    const i = clamp(Math.floor(shown), 0, 1), f = clamp(shown - i, 0, 1), s = f * f * (3 - 2 * f), a = VIEWS[i], b = VIEWS[i + 1];
    const [az, elv, d, tx, ty] = ['az', 'el', 'd', 'x', 'y'].map(k => mix(a[k], b[k], s));
    const half = Math.tan(camera.fov * Math.PI / 360), fw = layout === 'wide' ? 0.54 : 0.94, fh = layout === 'wide' ? 0.8 : 0.5;
    const D = Math.max(8 / (2 * half * camera.aspect * fw), 5.6 / (2 * half * fh)) * d;
    target.set(tx, ty, 0); camera.position.set(tx + Math.sin(az) * Math.cos(elv) * D, ty + Math.sin(elv) * D, Math.cos(az) * Math.cos(elv) * D); camera.lookAt(target); camera.updateMatrixWorld();
    shelf.position.y = mix(shelf.position.y, shelfGoal, ease); cap.color.lerp(capGoal, ease);
    let busy = !reduced;
    for (const t of tubes) {
      t.level = mix(t.level, t.goal, reduced ? 1 : 1 - Math.exp(-dt * 3.2));
      t.liquid.getWorldPosition(v); const wx = v.x, wz = v.z, k = Math.tan(tilt), n = Math.hypot(k, 1);
      t.clip.normal.set(k / n, -1 / n, 0); t.clip.constant = (t.level - k * wx) / n;
      t.top.position.set(wx, t.level, wz); t.top.rotation.z = Math.atan(k); t.top.scale.x = Math.hypot(1, k);
      place(t.tag, t.x, H + 0.5, 0);
    }
    place(limit, -3.6, shelf.position.y + 0.12, 1); limit.style.transform = limit.style.transform.replace('-50%', '0%');
    limit.style.opacity = tubes.length && shown < 1.4 ? 1 : 0;
    renderer.render(scene, camera); if (busy) wake();
  }
  function wake() { if (!raf && visible) raf = requestAnimationFrame(frame); }

  const ro = new ResizeObserver(size); ro.observe(el);
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) wake(); }); io.observe(el);
  const down = e => { if (e.button) return; drag = { x: e.clientX, y: yawGoal }; el.classList.add('held'); };
  const move = e => { if (drag) { yawGoal = clamp(drag.y + (e.clientX - drag.x) / 260, -1.1, 1.1); wake(); } };
  const up = () => { drag = null; el.classList.remove('held'); };
  el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);

  return {
    /** m: {values[], show(v), limit, min, max, cap, limitText, status(v) -> 'in' | 'bo' | 'out'} */
    set(m) {
      const y = val => 1.35 + clamp((val - m.min) / (m.max - m.min), 0, 1) * 2.15;
      tubes.forEach((t, i) => { t.goal = y(m.values[i]); t.tag.textContent = m.show(m.values[i]); t.tag.dataset.status = m.status(m.values[i]); });
      shelfGoal = y(m.limit); capGoal.set(CAPS[m.cap]); limit.textContent = m.limitText; wake();
    },
    view(n) { view = clamp(n, 0, 2); wake(); },
    turn(n) { yawGoal = clamp(yawGoal + n, -1.1, 1.1); wake(); },
    dispose() { cancelAnimationFrame(raf); visible = false; ro.disconnect(); io.disconnect(); el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { m.map?.dispose(); m.dispose(); }); }); env.dispose(); renderer.dispose(); renderer.domElement.remove(); el.querySelectorAll('.tag').forEach(n => n.remove()); },
  };
}
