/**
 * Which plates a dumbbell of a given weight carries. Pure (no three.js), so the flat drawing can use it
 * without loading the 3D chunk. The handle counts as 1 kg; each side carries (weight - 1) / 2 kg in
 * plates of 10, 5, 2.5, 1.25 and 0.5 kg, largest first, up to 6 a side. Under 0.5 kg a side is not drawn.
 * This is a picture of the weight, not a loading plan; the weight is always shown as text.
 */
export const HANDLE_KG = 1;
export const MAX_PER_SIDE = 6;

/** [kg, radius, thickness] in scene units. */
export type Plate = readonly [kg: number, radius: number, thickness: number];

export const PLATES: readonly Plate[] = [
  [10, 1.05, 0.3],
  [5, 0.9, 0.24],
  [2.5, 0.74, 0.19],
  [1.25, 0.6, 0.15],
  [0.5, 0.5, 0.11],
];

export function platesFor(weightKg: number): Plate[] {
  let left = Math.max(0, (Math.min(125, Math.max(0, weightKg || 0)) - HANDLE_KG) / 2);
  const out: Plate[] = [];
  for (const p of PLATES) {
    while (left + 1e-6 >= p[0] && out.length < MAX_PER_SIDE) {
      out.push(p);
      left -= p[0];
    }
  }
  return out;
}
