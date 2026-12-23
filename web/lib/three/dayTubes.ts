/**
 * Day tubes for the week panel on desktop Today: 7 small tubes, one step of liquid for each thing
 * logged that day (check-in, movement, sleep, medicines; 3 steps when no medicine is due).
 * They show logging, not health: one colour, no red, nothing marked for a missed day.
 *
 * Liquid rises when something is logged (snaps with reduced motion). Draws only when something changes
 * and never off screen or in a hidden tab. Glass, caps and lights come from shared.ts (tubes.js values).
 * Day names are HTML (aria-hidden); the React wrapper gives the full text for screen readers.
 */
import * as THREE from "three";
import {
  RACK_DEEP,
  addLights,
  capGeometry,
  capMaterial,
  clamp,
  disposeTree,
  glassMaterial,
  lathe,
  makeRenderer,
  mix,
  renderLoop,
} from "./shared";

export interface DayTubeDay {
  label: string;
  steps: 3 | 4 | number;
  filled: number;
  current?: boolean;
}

export interface DayTubesHandle {
  set(days: DayTubeDay[]): void;
  /** background: the panel colour; card: the "today" card colour. */
  setColours(background: string, card: string): void;
  dispose(): void;
}

const N = 7;
const GAP = 1.5;
const H = 3.2;
const R = 0.42;
const BOTTOM = 0.07;
const FULL = H - 0.5;

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r)
    .quadraticCurveTo(x + w, y + h, x + w - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r)
    .lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 12);
}

export function createDayTubes(
  el: HTMLElement,
  {
    days,
    reduced = false,
    background = "#d8c7f1",
    card = "#ffffff",
  }: { days: DayTubeDay[]; reduced?: boolean; background?: string; card?: string },
): DayTubesHandle {
  const { renderer, small } = makeRenderer(el, { shadows: false });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  scene.background = new THREE.Color(background);
  const lights = addLights(renderer, scene, { shadows: false });

  const glass = glassMaterial(small);
  const cap = capMaterial(RACK_DEEP);
  const capTop = capMaterial(0x5b3a8c);
  const gTube = lathe(R, H);
  const gLiquid = lathe(R - 0.08, H - 0.1);
  const gTop = new THREE.CircleGeometry(R - 0.08, 40).rotateX(-Math.PI / 2);
  const gCap = capGeometry().scale(0.8, 0.6, 0.8);
  const gCapTop = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 40);

  const cardMesh = new THREE.Mesh(
    roundedRect(1.36, H + 1.25, 0.22),
    new THREE.MeshBasicMaterial({ color: card, toneMapped: false }),
  );
  cardMesh.position.set(0, (H + 0.3 - 0.95) / 2, -0.7);
  cardMesh.visible = false;
  scene.add(cardMesh);

  const tubes = Array.from({ length: N }, (_, i) => {
    const x = (i - (N - 1) / 2) * GAP;
    const group = new THREE.Group();
    group.position.x = x;
    scene.add(group);
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), BOTTOM);
    const liquid = new THREE.Mesh(
      gLiquid,
      new THREE.MeshPhysicalMaterial({ color: 0x5b3a8c, roughness: 0.3, clearcoat: 0.6, clippingPlanes: [clip], side: THREE.DoubleSide }),
    );
    liquid.position.y = BOTTOM;
    group.add(liquid);
    const top = new THREE.Mesh(gTop, new THREE.MeshPhysicalMaterial({ color: 0x8a63c8, roughness: 0.18, clearcoat: 1 }));
    top.visible = false;
    group.add(top);
    const g = new THREE.Mesh(gTube, glass);
    g.renderOrder = 2;
    group.add(g);
    const c = new THREE.Mesh(gCap, cap);
    c.position.y = H - 0.2;
    group.add(c);
    const ct = new THREE.Mesh(gCapTop, capTop);
    ct.position.y = H - 0.2 + 0.36;
    group.add(ct);
    const tag = document.createElement("div");
    tag.className = "daylabel";
    tag.setAttribute("aria-hidden", "true");
    el.append(tag);
    return { x, group, clip, top, tag, level: BOTTOM, goal: BOTTOM };
  });

  let W = 1;
  let Hh = 1;
  const v = new THREE.Vector3();

  function size() {
    W = el.clientWidth || 1;
    Hh = el.clientHeight || 1;
    renderer.setSize(W, Hh, false);
    camera.aspect = W / Hh;
    camera.updateProjectionMatrix();
    loop.wake();
  }

  const loop = renderLoop(el, (dt) => {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const D = Math.max(11.2 / (2 * half * camera.aspect), (H + 2.1) / (2 * half));
    const ty = (H + 0.45 - 1.0) / 2;
    const elv = 0.1;
    camera.position.set(0, ty + Math.sin(elv) * D, Math.cos(elv) * D);
    camera.lookAt(0, ty, 0);
    camera.updateMatrixWorld();
    let busy = false;
    for (const t of tubes) {
      t.level = reduced ? t.goal : mix(t.level, t.goal, 1 - Math.exp(-dt * 3.2));
      if (Math.abs(t.level - t.goal) > 1e-3) busy = true;
      else t.level = t.goal;
      t.clip.constant = t.level;
      t.top.position.y = t.level;
      t.top.visible = t.level > BOTTOM + 0.12;
      v.set(t.x, -0.5, 0).project(camera);
      t.tag.style.transform = `translate(-50%,-50%) translate(${(((v.x + 1) / 2) * W).toFixed(1)}px,${(((1 - v.y) / 2) * Hh).toFixed(1)}px)`;
    }
    renderer.render(scene, camera);
    return busy;
  });

  function set(list: DayTubeDay[]) {
    cardMesh.visible = false;
    tubes.forEach((t, i) => {
      const d = list[i];
      t.group.visible = !!d;
      t.tag.style.display = d ? "" : "none";
      if (!d) return;
      const steps = Math.max(1, Math.round(d.steps) || 4);
      const n = clamp(Math.round(d.filled) || 0, 0, steps);
      t.goal = BOTTOM + ((FULL - BOTTOM) * n) / steps;
      t.tag.textContent = d.label;
      t.tag.dataset.current = d.current ? "true" : "false";
      if (d.current) {
        cardMesh.visible = true;
        cardMesh.position.x = t.x;
      }
    });
    loop.wake();
  }

  const ro = new ResizeObserver(size);
  ro.observe(el);
  set(days);
  size();

  return {
    set,
    setColours(bg, cardColour) {
      (scene.background as THREE.Color).set(bg);
      (cardMesh.material as THREE.MeshBasicMaterial).color.set(cardColour);
      loop.wake();
    },
    dispose() {
      loop.stop();
      ro.disconnect();
      disposeTree(scene);
      lights.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      tubes.forEach((t) => t.tag.remove());
    },
  };
}
