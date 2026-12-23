/**
 * The Workout dumbbell. Plates show the chosen weight (rule in plates.ts). The picture is a guide;
 * the weight itself is always shown as text by the React wrapper.
 *
 * Drag to turn; it settles back when let go. Draws only when something changes, never when off screen
 * or the tab is hidden. With reduced motion nothing animates by itself (plates and turn snap).
 * Materials and lights come from shared.ts (copied from tubes.js) so it matches the tube rack.
 */
import * as THREE from "three";
import {
  addLights,
  capMaterial,
  clamp,
  disposeTree,
  makeRenderer,
  mix,
  renderLoop,
  shadowFloor,
  steelMaterial,
} from "./shared";
import { platesFor } from "./plates";

export { platesFor };

export interface DumbbellHandle {
  set(weightKg: number): void;
  /** Turn by n radians (keyboard). It settles back like a drag. */
  turn(n: number): void;
  setBackground(css: string): void;
  dispose(): void;
}

/** Plate with rounded rims, axis along X, centred on the origin. */
function plateGeometry(r: number, t: number) {
  const b = Math.min(0.05, t / 3);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.17, -t / 2)];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - b + Math.sin(a) * b, -t / 2 + b - Math.cos(a) * b));
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, t / 2 - b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(0.17, t / 2));
  return new THREE.LatheGeometry(pts, 56).rotateZ(-Math.PI / 2);
}

const rod = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 32).rotateZ(Math.PI / 2);

export function createDumbbell(
  el: HTMLElement,
  { weightKg, reduced = false, background = "#d8c7f1" }: { weightKg: number; reduced?: boolean; background?: string },
): DumbbellHandle {
  const { renderer } = makeRenderer(el);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  scene.background = new THREE.Color(background);
  const lights = addLights(renderer, scene);
  scene.add(shadowFloor(0));

  const steel = steelMaterial();
  const plateMat = capMaterial();
  const turner = new THREE.Group();
  scene.add(turner);

  let bell = new THREE.Group();
  let maxR = 0.3;
  let lift = 0.3;
  let moving: { mesh: THREE.Mesh; goal: number }[] = [];

  function build(kg: number, animate: boolean) {
    turner.remove(bell);
    bell.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    bell = new THREE.Group();
    moving = [];
    const plates = platesFor(kg);
    const stack = plates.reduce((s, p) => s + p[2] + 0.01, 0);
    const grip = 1.7;
    const inner = grip / 2 + 0.05;
    const sleeve = Math.max(0.55, stack + 0.3);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.x = x;
      o.castShadow = true;
      bell.add(o);
      return o;
    };
    add(rod(0.12, grip), steel, 0);
    for (const s of [-1, 1]) {
      add(rod(0.16, sleeve), steel, s * (inner + sleeve / 2));
      add(rod(0.3, 0.1), steel, s * inner);
      let x = inner + 0.05;
      for (const [, r, t] of plates) {
        const goal = s * (x + t / 2);
        const m = add(plateGeometry(r, t), plateMat, animate ? goal + s * 0.9 : goal);
        if (animate) moving.push({ mesh: m, goal });
        x += t + 0.01;
      }
      const collar = add(rod(0.24, 0.16), steel, s * (x + 0.08));
      if (animate) {
        collar.position.x += s * 0.9;
        moving.push({ mesh: collar, goal: s * (x + 0.08) });
      }
    }
    maxR = plates.length ? plates[0][1] : 0.3;
    if (reduced || !animate) lift = maxR;
    turner.add(bell);
    loop.wake();
  }

  let W = 1;
  let H = 1;
  let yaw = 0;
  let yawGoal = 0;
  let drag: { x: number; y: number } | null = null;

  function size() {
    W = el.clientWidth || 1;
    H = el.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    loop.wake();
  }

  const loop = renderLoop(el, (dt) => {
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 8);
    if (!drag) yawGoal = reduced ? 0 : yawGoal * Math.exp(-dt * 2.2);
    yaw = reduced ? yawGoal : mix(yaw, yawGoal, 1 - Math.exp(-dt * 10));
    turner.rotation.y = yaw;
    lift = mix(lift, maxR, ease);
    turner.position.y = lift;
    let busy = !!drag || Math.abs(yawGoal) > 1e-3 || Math.abs(yaw - yawGoal) > 1e-3 || Math.abs(lift - maxR) > 1e-3;
    for (const p of moving) {
      p.mesh.position.x = mix(p.mesh.position.x, p.goal, ease);
      if (Math.abs(p.mesh.position.x - p.goal) > 1e-3) busy = true;
    }
    if (!busy) moving = [];
    // Fixed framing (about 6.6 x 2.9 units) so a heavier dumbbell looks bigger, not the same size.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const D = Math.max(6.6 / (2 * half * camera.aspect), 2.9 / (2 * half));
    const az = 0.32;
    const elv = 0.3;
    camera.position.set(Math.sin(az) * Math.cos(elv) * D, 0.85 + Math.sin(elv) * D, Math.cos(az) * Math.cos(elv) * D);
    camera.lookAt(0, 0.85, 0);
    renderer.render(scene, camera);
    return busy;
  });

  const ro = new ResizeObserver(size);
  ro.observe(el);
  const down = (e: PointerEvent) => {
    if (e.button) return;
    drag = { x: e.clientX, y: yawGoal };
    el.classList.add("held");
    loop.wake();
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    yawGoal = clamp(drag.y + (e.clientX - drag.x) / 200, -1.4, 1.4);
    loop.wake();
  };
  const up = () => {
    if (!drag) return;
    drag = null;
    el.classList.remove("held");
    loop.wake();
  };
  el.addEventListener("pointerdown", down);
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);

  let lastKg = weightKg;
  build(weightKg, false);
  size();

  return {
    set(kg) {
      if (kg === lastKg) return;
      lastKg = kg;
      build(kg, !reduced);
    },
    turn(n) {
      yawGoal = clamp(yawGoal + n, -1.4, 1.4);
      loop.wake();
    },
    setBackground(css) {
      (scene.background as THREE.Color).set(css);
      loop.wake();
    },
    dispose() {
      loop.stop();
      ro.disconnect();
      el.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      disposeTree(scene);
      lights.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
