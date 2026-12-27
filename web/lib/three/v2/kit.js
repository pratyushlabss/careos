// Ported from the MyCareOS v2 design. Types are in the .d.ts file beside this one.
// Shared 3D parts: the stage (renderer, light, draw loop, clean-up) and the lab-ware every scene is built from.
// Framework-free. In Next.js: create a scene inside useEffect and call dispose() on unmount.
import * as THREE from 'three';
export { THREE };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const CAPS = { purple: 0x5b3a8c, gold: 0xd99a1c, grey: 0x7d7a8c };
export const FONT = '"Anek Latin Variable","Anek Latin",system-ui,sans-serif';

// A photo-studio environment: tall soft boxes give glass its long clean highlights.
function studio(renderer) {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(), junk = [box];
  const put = (hex, power, x, y, z, w, h, d, side = THREE.FrontSide) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(power), side }); const o = new THREE.Mesh(box, m); o.position.set(x, y, z); o.scale.set(w, h, d); s.add(o); junk.push(m); };
  put(0xb9a8d6, .62, 0, 0, 0, 30, 20, 30, THREE.BackSide);
  put(0xffffff, 9, -11, 3, 5, .4, 11, 3); put(0xffffff, 6, 11, 3, 3, .4, 11, 5);
  put(0xffffff, 5, 0, 9.4, 0, 12, .3, 9); put(0xe7dbff, 3, 0, 2, -14, 14, 7, .3);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, .025); pm.dispose(); junk.forEach(j => j.dispose());
  return rt;
}

/** onFrame(dt, seconds) moves things and returns true while something is still moving. */
export function createStage(host, { background = '#d8c7f1', fov = 28, reduced = false, shadow = 6 } = {}) {
  const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.localClippingEnabled = true;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  renderer.domElement.setAttribute('aria-hidden', 'true'); host.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, .1, 100);
  scene.background = new THREE.Color(background);
  const env = studio(renderer); scene.environment = env.texture; scene.environmentIntensity = .85;
  const sun = new THREE.DirectionalLight(0xfff6ee, 2.1); sun.position.set(5, 10, 6.5); sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); sun.shadow.radius = 7; sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: 28 });
  const rim = new THREE.DirectionalLight(0xc9a8ff, 1.1); rim.position.set(-6, 4, -7); scene.add(sun, sun.target, rim);

  const aim = new THREE.Vector3(); let gx = 0, gy = 0; let raf = 0, before = 0, visible = true, dead = false; const off = [];
  const st = {
    THREE, host, scene, camera, renderer, small, reduced, sun, W: 1, H: 1, onFrame: () => false, onSize: null, px: 0, py: 0, moving: false, stopped: false,
    wake() { if (!raf && visible && !dead && !st.stopped && !document.hidden) raf = requestAnimationFrame(tick); },
    /** Aim the camera, shifted a little by the pointer so near and far things separate. */
    look(x, y, z) { aim.set(x, y, z); camera.lookAt(aim); const d = camera.position.distanceTo(aim); camera.translateX(st.px * d * .085); camera.translateY(-st.py * d * .05); camera.lookAt(aim); camera.updateMatrixWorld(); },
    /** Camera distance that fits a w by h box. */
    fit(w, h) { const half = Math.tan(camera.fov * Math.PI / 360); return Math.max(w / (2 * half * camera.aspect), h / (2 * half)); },
    floor(y = 0) { const f = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: 0x3a2160, opacity: .26 })); f.position.y = y; f.receiveShadow = true; scene.add(f); return f; },
    on(target, type, fn, opt) { target.addEventListener(type, fn, opt); off.push(() => target.removeEventListener(type, fn, opt)); },
    /** Screen position of a world point, for DOM labels. */
    place(node, v, dx = '-50%', dy = '-100%') { v.project(camera); node.style.transform = `translate(${dx},${dy}) translate(${((v.x + 1) / 2 * st.W).toFixed(1)}px,${((1 - v.y) / 2 * st.H).toFixed(1)}px)`; },
    /** A tap or click (not a drag) on one of the objects. */
    tap(objects, fn) { let d = null; const ray = new THREE.Raycaster(), p = new THREE.Vector2(); st.on(host, 'pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons) return; const r = renderer.domElement.getBoundingClientRect(); p.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(p, camera); host.style.cursor = ray.intersectObjects(objects, false).length ? 'pointer' : ''; }); st.on(host, 'pointerdown', e => { d = [e.clientX, e.clientY]; }); st.on(host, 'pointerup', e => { if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 7 || e.target.closest('button')) return; const r = renderer.domElement.getBoundingClientRect(); p.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(p, camera); const hit = ray.intersectObjects(objects, false)[0]; if (hit) fn(objects.indexOf(hit.object)); }); },
    /** For tests: advance n frames without waiting, then draw once. */
    step(n = 60, dt = .033) { st.stopped = true; for (let i = 0; i < n; i++) st.onFrame(dt, (st.clock = (st.clock || 0) + dt)); renderer.render(scene, camera); },
    dispose() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off.forEach(f => f());
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { m.map?.dispose(); m.dispose(); }); });
      env.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
  function tick(t) { raf = 0; if (!visible || dead || st.stopped) return; const dt = Math.min(.05, (t - before) / 1000 || .016); before = t; const g = 1 - Math.exp(-dt * 4); st.px = mix(st.px, gx, g); st.py = mix(st.py, gy, g); st.moving = Math.abs(st.px - gx) + Math.abs(st.py - gy) > .004; const more = st.onFrame(dt, t / 1000); renderer.render(scene, camera); if (more) st.wake(); }
  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h || dead) return; st.W = w; st.H = h; renderer.setSize(w, h, false); camera.aspect = w / h; st.onSize?.(); camera.updateProjectionMatrix(); if (st.stopped) st.step(1, 0); else { st.onFrame(0, before / 1000); renderer.render(scene, camera); st.wake(); } });
  const io = new IntersectionObserver(es => { visible = es.at(-1).isIntersecting; if (visible) st.wake(); });
  if (!reduced && matchMedia('(hover: hover)').matches) { st.on(host, 'pointermove', e => { if (e.pointerType !== 'mouse') return; const r = host.getBoundingClientRect(); gx = (e.clientX - r.left) / r.width * 2 - 1; gy = (e.clientY - r.top) / r.height * 2 - 1; st.wake(); }); st.on(host, 'pointerleave', () => { gx = gy = 0; st.wake(); }); }
  ro.observe(host); io.observe(host); st.on(document, 'visibilitychange', () => st.wake());
  return st;
}

export function lathe(r, h) { const pts = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; pts.push(new THREE.Vector2(r * Math.sin(a), r - r * Math.cos(a))); } pts.push(new THREE.Vector2(r, h)); return new THREE.LatheGeometry(pts, 48); }
export function capGeometry(k = 1) { const s = new THREE.Shape(), n = 40; for (let i = 0; i <= n * 4; i++) { const a = i / (n * 4) * Math.PI * 2, r = (i % 4 < 2 ? .6 : .565) * k; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: .55 * k, bevelSize: .03 * k, bevelThickness: .05 * k, bevelSegments: 3 }).rotateX(-Math.PI / 2); }
function rounded(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; return s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y); }
/** A flat rack plate lying on the ground plane, with round holes at the given x positions. */
export function plate(w, d, t, holes = [], hole = .55, r = .3) { const s = rounded(w, d, r); for (const h of holes) { const p = new THREE.Path(); p.absarc(h, 0, hole, 0, Math.PI * 2); s.holes.push(p); } return new THREE.ExtrudeGeometry(s, { depth: t, bevelSize: .02, bevelThickness: .02, bevelSegments: 2, curveSegments: 32 }).rotateX(-Math.PI / 2); }
/** A canvas texture that repaints once the web font arrives. */
export function paint(w, h, draw, after) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const go = () => { const k = c.getContext('2d'); k.clearRect(0, 0, w, h); k.textBaseline = 'alphabetic'; draw(k, w, h); t.needsUpdate = true; }; t.repaint = d => { if (d) draw = d; go(); }; go(); document.fonts?.load('700 40px "Anek Latin Variable"').then(() => { go(); after?.(); }).catch(() => {}); return t; }
/** A sheet of card with a printed face. */
export function sheet(w, h, map, { thick = .05, r = .08, color = 0xffffff, rough = .6 } = {}) { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(w, h, r), { depth: thick, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 }), new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: .15 })); body.position.z = -thick; body.castShadow = body.receiveShadow = true; const face = new THREE.Mesh(new THREE.PlaneGeometry(w - .03, h - .03), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: rough })); face.position.z = .016; face.receiveShadow = true; g.add(body, face); g.body = body; g.face = face; return g; }
export const glassMaterial = small => small
  ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .16, roughness: .03, clearcoat: 1, depthWrite: false })
  : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: .16, ior: 1.32, roughness: .015, clearcoat: 1, specularIntensity: 1 });
export const purple = () => new THREE.MeshPhysicalMaterial({ color: 0x3a2160, roughness: .34, clearcoat: .6, clearcoatRoughness: .25 });
export const greenGlass = () => new THREE.MeshPhysicalMaterial({ color: 0x2fae70, transparent: true, opacity: .6, roughness: .12, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });

/** One blood tube. fill(y) sets the liquid surface in the tube's own height. */
export function makeTube(st, { r = .5, h = 4, cap, glass }) {
  const g = new THREE.Group(), k = r / .5, inner = r * .85, clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const liquid = new THREE.Mesh(lathe(inner, h - .1), new THREE.MeshPhysicalMaterial({ color: 0x8e0f17, roughness: .22, clearcoat: .8, clippingPlanes: [clip], side: THREE.DoubleSide })); liquid.position.y = .07 * k;
  const top = new THREE.Mesh(new THREE.CircleGeometry(inner, 48).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xbd2128, roughness: .14, clearcoat: 1 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(inner - .012 * k, .022 * k, 8, 48).rotateX(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xa3161e, roughness: .15, clearcoat: 1 }));
  const wall = new THREE.Mesh(lathe(r, h), glass); wall.renderOrder = 2;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(r, .022 * k, 8, 48).rotateX(Math.PI / 2), glass); lip.position.y = h;
  const lid = new THREE.Mesh(capGeometry(k), cap); lid.position.y = h - .28 * k; lid.castShadow = true;
  const cast = new THREE.Mesh(new THREE.CylinderGeometry(inner, inner * .8, 1, 20), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); cast.castShadow = true;
  g.add(liquid, top, ring, wall, lip, lid, cast);
  const v = new THREE.Vector3();
  return { group: g, lid, liquid, top, h, r, wall,
    /** slope tilts the surface when the rack is moving. */
    fill(y, slope = 0) { const on = y > inner * .9; liquid.visible = top.visible = ring.visible = cast.visible = on; g.updateWorldMatrix(true, false); g.getWorldPosition(v); const s = g.getWorldScale(new THREE.Vector3()).y, n = Math.hypot(slope, 1); clip.normal.set(slope / n, -1 / n, 0); clip.constant = (v.y + y * s - slope * v.x) / n; for (const o of [top, ring]) { o.position.y = y; o.rotation.z = Math.atan(slope); } cast.scale.y = Math.max(.01, y - .1); cast.position.y = y / 2; } };
}
