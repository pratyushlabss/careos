/**
 * Materials, lights and helpers shared by the dumbbell and the day tubes, so they look like the same
 * set as the blood tube rack. Every value is copied from tubes.js (docs/prototype/tubes.js), which is
 * kept unchanged; if tubes.js changes, update the numbers here to match.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export const CAPS = { purple: 0x5b3a8c, gold: 0xd99a1c, grey: 0x7d7a8c } as const;
export const RACK_DEEP = 0x3a2160;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Phones and touch screens get the cheaper glass and pixel ratio, as in tubes.js. */
export const isSmallScreen = () => matchMedia("(max-width: 760px), (pointer: coarse)").matches;

/** Renderer with tubes.js settings. The canvas fills `el` (which must be position: relative). */
export function makeRenderer(el: HTMLElement, { shadows = true } = {}) {
  const small = isSmallScreen();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadows;
  renderer.localClippingEnabled = true;
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  el.prepend(renderer.domElement);
  return { renderer, small };
}

/** Room environment at 0.75 and the key light from tubes.js. Returns a dispose for the environment map. */
export function addLights(renderer: THREE.WebGLRenderer, scene: THREE.Scene, { shadows = true } = {}) {
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;
  pm.dispose();
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(5, 10, 6);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 6;
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
  }
  scene.add(sun);
  return { sun, dispose: () => env.dispose() };
}

/** The soft purple floor shadow from tubes.js. */
export function shadowFloor(y: number) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: RACK_DEEP, opacity: 0.28 }),
  );
  floor.position.y = y;
  floor.receiveShadow = true;
  return floor;
}

export const steelMaterial = () =>
  new THREE.MeshStandardMaterial({ color: 0xe9e4f2, metalness: 1, roughness: 0.25 });

export const capMaterial = (color: number = CAPS.purple) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.35 });

export const rackMaterial = () =>
  new THREE.MeshPhysicalMaterial({ color: RACK_DEEP, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 });

/** Transmission glass on large screens, cheap transparent glass on phones (tubes.js). */
export const glassMaterial = (small: boolean) =>
  small
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.13, roughness: 0.03, clearcoat: 1, depthWrite: false })
    : new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 0.12, ior: 1.3, roughness: 0.02, clearcoat: 1, specularIntensity: 1 });

/** Tube body with a round bottom, from tubes.js. */
export function lathe(r: number, h: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = ((i / 14) * Math.PI) / 2;
    pts.push(new THREE.Vector2(r * Math.sin(a), r - r * Math.cos(a)));
  }
  pts.push(new THREE.Vector2(r, h));
  return new THREE.LatheGeometry(pts, 48);
}

/** Ridged screw cap from tubes.js (radius 0.6, height 0.55). Scale it for other sizes. */
export function capGeometry() {
  const s = new THREE.Shape();
  const n = 40;
  for (let i = 0; i <= n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2;
    const r = i % 4 < 2 ? 0.6 : 0.565;
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 3 }).rotateX(-Math.PI / 2);
}

/** Reads a design token, e.g. cssColour("--color-lavender"), so scenes follow light and dark. */
export function cssColour(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** Frees every geometry, material and texture under `root`. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    ([] as THREE.Material[]).concat((m.material as THREE.Material | THREE.Material[]) || []).forEach((mat) => {
      (mat as THREE.MeshStandardMaterial).map?.dispose();
      mat.dispose();
    });
  });
}

/**
 * On-demand drawing: call wake() when something changes. Stops when off screen or the tab is hidden.
 * `frame(dt, now)` returns true while it still has motion to finish.
 */
export function renderLoop(el: HTMLElement, frame: (dt: number, now: number) => boolean) {
  let raf = 0;
  let last = 0;
  let onScreen = true;
  let alive = true;
  const shown = () => alive && onScreen && document.visibilityState !== "hidden";
  const tick = (now: number) => {
    raf = 0;
    if (!shown()) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (frame(dt, now)) wake();
  };
  function wake() {
    if (!raf && shown()) raf = requestAnimationFrame(tick);
  }
  const io = new IntersectionObserver((es) => {
    onScreen = es[0].isIntersecting;
    if (onScreen) wake();
  });
  io.observe(el);
  const vis = () => {
    if (document.visibilityState === "visible") {
      last = 0;
      wake();
    }
  };
  document.addEventListener("visibilitychange", vis);
  return {
    wake,
    stop() {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    },
  };
}
