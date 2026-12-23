/**
 * tubes.js: the MyCareOS tube rack.
 *
 * Each tube is one lab report. The blood level is the result, the green shelf is the normal limit,
 * and blood above the shelf means the result is over it. Drawn as SVG from real numbers, with a
 * pseudo-3D "yaw" so the marketing story can turn the rack: 0 = straight on (Figma 7:103),
 * 0.35 = overview (7:74), 1 = turned, last tube nearest (7:127).
 *
 * NOTE: docs/prototype/tubes.js was not in the repository when the website was built, so this file was
 * written from the Figma frames. If the original turns up, replace this file with it and keep the
 * exported names (rackSvg, animateRack) or update components/TubeRack.tsx.
 *
 * Colours come only from design tokens (CSS variables), so the rack follows docs/design/tokens.css.
 * No framework: rackSvg() returns an SVG string; animateRack() tweens the yaw on an element.
 */

/** @typedef {{ value: number, month: string, year: string }} TubeDatum */
/** @typedef {{ tubes: TubeDatum[], limit: number, limitLabel?: string, unit?: string, yaw?: number, decimals?: number, title?: string, flag?: "above" | "below" }} RackOptions */

const W = 640;
const H = 560;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const v = (name) => `var(--color-${name})`;

/** Deterministic barcode bars for a label, so the same tube always looks the same. */
function barcode(seed, x, y, w, h) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  let out = "";
  let cx = x;
  while (cx < x + w - 2) {
    s = (s * 1103515245 + 12345) >>> 0;
    const bw = 1 + (s % 3);
    out += `<rect x="${cx.toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" style="fill:${v("ink")}"/>`;
    cx += bw + 1 + ((s >> 4) % 3);
  }
  return out;
}

/**
 * @param {RackOptions} opts
 * @returns {string} an SVG document fragment
 */
export function rackSvg(opts) {
  const tubes = opts.tubes || [];
  const n = Math.max(tubes.length, 1);
  const yaw = Math.max(0, Math.min(1, opts.yaw ?? 0));
  const decimals = opts.decimals ?? 1;
  const values = tubes.map((t) => t.value);
  const lo = Math.min(...values, opts.limit);
  const hi = Math.max(...values, opts.limit);
  const span = Math.max(hi - lo, Math.abs(hi) * 0.05 || 1);
  const vmin = lo - span * 2.5;
  const vmax = hi + span * 0.8;

  // Layout per tube: nearer tubes (higher index when turned) are bigger, lower and wider spaced.
  const layout = tubes.map((t, i) => {
    const f = n === 1 ? 0 : i / (n - 1);
    const k = 0.86 + yaw * 0.34 * f + (1 - yaw) * 0.06 * f;
    const gap = 128 - yaw * 34;
    const x = 64 + i * gap + yaw * f * f * 60;
    const base = 448 + yaw * 70 * f - (1 - yaw) * 0 - yaw * 30;
    return { t, i, k, x, base };
  });

  const glassTop = (L) => L.base - 330 * L.k;
  const glassBottom = (L) => L.base;
  const levelY = (L, val) => {
    const frac = Math.max(0.04, Math.min(0.96, (val - vmin) / (vmax - vmin)));
    return glassBottom(L) - frac * (glassBottom(L) - glassTop(L));
  };

  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="rack-title" style="width:100%;height:auto;display:block;overflow:visible">`;
  s += `<title id="rack-title">${esc(opts.title || "Test results drawn as blood tubes")}</title>`;

  // Shadow and base
  const first = layout[0];
  const last = layout[layout.length - 1] || first;
  if (first) {
    const x0 = first.x - 30;
    const x1 = last.x + 86 * last.k + 34;
    const y0 = first.base + 6;
    const y1 = last.base + 6;
    const depth = 26 + yaw * 30;
    s += `<ellipse cx="${(x0 + x1) / 2}" cy="${(y0 + y1) / 2 + depth + 30}" rx="${(x1 - x0) / 1.8}" ry="${22 + yaw * 10}" style="fill:${v("primary-deep")};opacity:.14"/>`;
    s += `<polygon points="${x0},${y0} ${x1},${y1} ${x1 + yaw * 18},${y1 + depth} ${x0 - yaw * 4},${y0 + depth}" style="fill:${v("primary")}"/>`;
    s += `<polygon points="${x0 - yaw * 4},${y0 + depth} ${x1 + yaw * 18},${y1 + depth} ${x1 + yaw * 18},${y1 + depth + 14} ${x0 - yaw * 4},${y0 + depth + 14}" style="fill:${v("primary-deep")}"/>`;
    // Posts
    s += `<rect x="${x0 + 8}" y="${glassTop(first) - 20}" width="6" height="${y0 - glassTop(first) + 24}" rx="3" style="fill:${v("cap-grey")};opacity:.75"/>`;
    s += `<rect x="${x1 - 14}" y="${glassTop(last) - 40}" width="7" height="${y1 - glassTop(last) + 48}" rx="3.5" style="fill:${v("cap-grey")};opacity:.75"/>`;
  }

  // Tubes, back to front
  for (const L of layout) {
    const { t, k, x } = L;
    const w = 86 * k;
    const top = glassTop(L);
    const bottom = glassBottom(L);
    const r = w / 2;
    const level = levelY(L, t.value);
    const over = opts.flag === "below" ? t.value < opts.limit : t.value > opts.limit;
    const id = `tube-${L.i}`;
    s += `<g>`;
    s += `<clipPath id="${id}-clip"><path d="M${x},${top} H${x + w} V${bottom - r} A${r},${r} 0 0 1 ${x},${bottom - r} Z"/></clipPath>`;
    // Glass body
    s += `<path d="M${x},${top} H${x + w} V${bottom - r} A${r},${r} 0 0 1 ${x},${bottom - r} Z" style="fill:${v("ground")};fill-opacity:.42;stroke:${v("primary")};stroke-opacity:.35;stroke-width:2"/>`;
    // Blood
    s += `<g clip-path="url(#${id}-clip)">`;
    s += `<rect x="${x}" y="${level}" width="${w}" height="${bottom - level + 2}" style="fill:${v("bad")}"/>`;
    s += `<rect x="${x + w * 0.62}" y="${level}" width="${w * 0.38}" height="${bottom - level + 2}" style="fill:${v("ink")};opacity:.18"/>`;
    s += `<ellipse cx="${x + r}" cy="${level}" rx="${r}" ry="${7 * k}" style="fill:${v("bad")};filter:brightness(1.25)"/>`;
    // Label
    const ly = top + (bottom - top) * 0.47;
    const lh = (bottom - top) * 0.36;
    s += `<rect x="${x}" y="${ly}" width="${w}" height="${lh}" style="fill:${v("ground")}"/>`;
    s += `<rect x="${x}" y="${ly}" width="${w}" height="${5 * k}" style="fill:${v("primary")}"/>`;
    s += `<text x="${x + r}" y="${ly + lh * 0.28}" text-anchor="middle" style="fill:${v("ink")};font:700 ${(19 * k).toFixed(1)}px var(--font-sans)">${esc(t.month)}</text>`;
    s += `<text x="${x + r}" y="${ly + lh * 0.46}" text-anchor="middle" style="fill:${v("ink")};font:500 ${(13 * k).toFixed(1)}px var(--font-sans)">${esc(t.year)}</text>`;
    s += barcode(`${t.month}${t.year}`, x + w * 0.2, ly + lh * 0.6, w * 0.6, lh * 0.22);
    // Highlight
    s += `<rect x="${x + w * 0.14}" y="${top + 18 * k}" width="${6 * k}" height="${(bottom - top) * 0.36}" rx="${3 * k}" style="fill:${v("ground")};opacity:.55"/>`;
    s += `</g>`;
    // Cap
    const capH = 58 * k;
    const capW = w + 22 * k;
    const cx = x - 11 * k;
    s += `<rect x="${cx}" y="${top - capH + 8 * k}" width="${capW}" height="${capH}" rx="${8 * k}" style="fill:${v("primary")}"/>`;
    for (let g = 1; g < 9; g++) {
      s += `<rect x="${cx + (capW / 9) * g - 1}" y="${top - capH + 22 * k}" width="2" height="${capH - 22 * k}" style="fill:${v("primary-deep")};opacity:.35"/>`;
    }
    s += `<ellipse cx="${cx + capW / 2}" cy="${top - capH + 10 * k}" rx="${capW / 2}" ry="${11 * k}" style="fill:${v("primary")};filter:brightness(1.18)"/>`;
    s += `<ellipse cx="${cx + capW / 2}" cy="${top - capH + 10 * k}" rx="${capW / 2.5}" ry="${7 * k}" style="fill:${v("primary-deep")};opacity:.25"/>`;
    // Value tag
    const tagY = top - capH - 14 * k;
    const label = `${t.value.toFixed(decimals)}${opts.unit === "%" ? "%" : ""}`;
    if (over) {
      const tw = 66 * k;
      s += `<rect x="${x + r - tw / 2}" y="${tagY - 26 * k}" width="${tw}" height="${34 * k}" rx="${6 * k}" style="fill:${v("warn")}"/>`;
      s += `<text x="${x + r}" y="${tagY - 3 * k}" text-anchor="middle" style="fill:${v("ground")};font:600 ${(20 * k).toFixed(1)}px var(--font-sans)">${esc(label)}</text>`;
    } else {
      s += `<text x="${x + r}" y="${tagY - 3 * k}" text-anchor="middle" style="fill:${v("ink")};font:600 ${(20 * k).toFixed(1)}px var(--font-sans)">${esc(label)}</text>`;
    }
    s += `</g>`;
  }

  // Normal-limit shelf: a translucent green plane through every tube at the limit.
  if (first) {
    const a = levelY(first, opts.limit);
    const b = levelY(last, opts.limit);
    const x0 = first.x - 34;
    const x1 = last.x + 86 * last.k + 34;
    const thick = 30 + yaw * 10;
    s += `<polygon points="${x0},${a - thick / 2} ${x1},${b - thick / 2} ${x1},${b + thick / 2} ${x0},${a + thick / 2}" style="fill:${v("good-zone")};opacity:.72"/>`;
    s += `<line x1="${x0}" y1="${a + thick / 2}" x2="${x1}" y2="${b + thick / 2}" style="stroke:${v("good")};stroke-opacity:.45;stroke-width:3"/>`;
    const u = opts.unit === "%" ? "%" : ` ${opts.unit || ""}`;
    const text = opts.limitLabel || (opts.flag === "below" ? `Normal from ${opts.limit}${u}` : `Normal up to ${opts.limit}${u}`);
    const tw = text.length * 7.4 + 18;
    s += `<rect x="${x0}" y="${a - thick / 2 - 32}" width="${tw}" height="26" rx="6" style="fill:${v("good")}"/>`;
    s += `<text x="${x0 + 9}" y="${a - thick / 2 - 14}" style="fill:${v("ground")};font:500 13px var(--font-sans)">${esc(text)}</text>`;
  }

  s += `</svg>`;
  return s;
}

/**
 * Tween the rack from one yaw to another, re-drawing into `el`.
 * Respects prefers-reduced-motion by jumping straight to the end.
 * @param {HTMLElement} el
 * @param {RackOptions} opts
 * @param {number} from
 * @param {number} to
 * @param {number} [ms]
 * @returns {() => void} cancel
 */
export function animateRack(el, opts, from, to, ms = 650) {
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || from === to) {
    el.innerHTML = rackSvg({ ...opts, yaw: to });
    return () => {};
  }
  let raf = 0;
  const start = performance.now();
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const step = (now) => {
    const p = Math.min(1, (now - start) / ms);
    el.innerHTML = rackSvg({ ...opts, yaw: from + (to - from) * ease(p) });
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
