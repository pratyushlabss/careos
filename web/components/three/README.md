# 3D components

Plain Three.js scenes in `web/lib/three/`, wrapped for React here. All are client components.

Every component:
- shows its flat version first (server render, no JavaScript, while loading), and keeps it when
  Settings > 3D is off, WebGL is missing, the device is slow (2 or fewer CPU cores, 2 GB or less memory,
  or Save-Data on), or the scene fails to load;
- loads three.js only after first paint, through a dynamic `import()`, so it stays in a lazy chunk;
- always renders the same values as screen-reader text;
- takes colours from the tokens (`--color-lavender`, `--color-ground` ...) and follows light and dark;
- draws only when something changes or moves, never off screen or in a hidden tab, and disposes on unmount;
- does nothing by itself with reduced motion (system setting or Settings switch).

**Never use any of them on Urgent help, Emergency card or Symptoms.**

## `TubeRack3D` — marketing page story, Trends "See in 3D"

```tsx
<TubeRack3D
  tubes={[{ value: 5.5, date: "Dec 2024" }, { value: 5.6, date: "Dec 2025" }, { value: 5.9, date: "Jun 2026" }, { value: 6.2, date: "Dec 2026" }]}
  limit={5.6} limitLabel="Normal up to 5.6%" unit="%" decimals={1} cap="purple" flag="above"
  className="h-[70svh]"
/>
```

| prop | type | notes |
| --- | --- | --- |
| `tubes` | `{ value: number; date: string }[]` | optional when `marker` + `dates` are given;  oldest first; `date` is "Mon YYYY". The 3D rack (tubes.js) always has 4 tubes, so it is used only with 4 (last 4 taken if more); fewer shows the flat rack. |
| `marker` | `TubeMarker` | the exact object tubes.js `set()` takes (`{values, show, limit, min, max, cap, limitText, status}`, as in docs/prototype/app.js); overrides limit, limitLabel, min, max, status and tag text |
| `dates` | `string[4]` | label texts "Mon YYYY", used with `marker` |
| `min` / `max` | `number` | liquid scale; default worked out from values and limit |
| `status` | `(v) => 'in' \| 'bo' \| 'out'` | tag colour (plain / amber / red); default: past the limit is out |
| `limit` | `number` | the real normal limit (green shelf) |
| `limitLabel` | `string` | text on the shelf tag, e.g. "Normal up to 5.6%" |
| `unit` | `string` | for the text list; tags show "%" only for percent units |
| `decimals` | `number` | default 1 |
| `cap` | `'purple' \| 'gold' \| 'grey'` | default purple |
| `flag` | `'above' \| 'below'` | which side of the limit is out of range; default above |
| `background` | `string` | CSS colour; default the `--color-lavender` token |
| `interactive` | `boolean` | drag and arrow keys to turn; default true |
| `view` | `number` | camera, continuous 0..2 (0 overview, 1 straight on, 2 turned); drive it from scroll like app.js `onScroll` |
| `className` | `string` | give it a height (default `min-h-[360px]`) |

Prototype style (marketing story):

```tsx
<TubeRack3D marker={{ values, show, limit, min, max, cap, limitText, status }} dates={DATES} flag={low ? "below" : "above"} unit="%" view={p} />
```

When focused, the left and right arrow keys turn the rack (`turn(±0.3)`); its accessible name lists the values.

Note: tubes.js (unchanged prototype) frames the rack for a full-width stage: wider than 900 px it shifts
the rack to the right to leave room for text on the left; narrower, it moves it down. Size the box to match.

## `Dumbbell3D` — Workout

```tsx
<Dumbbell3D weightKg={8} />
```

| prop | type | notes |
| --- | --- | --- |
| `weightKg` | `number` | plates follow `lib/three/plates.ts`: handle 1 kg, (weight − 1) / 2 a side in 10/5/2.5/1.25/0.5 kg plates |
| `background` | `string` | default `--color-lavender` |
| `showWeight` | `boolean` | also print the weight under it (it is always in the screen-reader text) |
| `className` | `string` | default box `aspect-[16/9] w-full rounded-card bg-lavender` |

Drag (or arrow keys) to turn; it settles back. `DumbbellFlat` is exported for places that never want 3D.

## `DayTubes3D` — desktop Today only

Phones use the flat `DayTubeWeek` from `components/health/DayTube.tsx` (battery). Choose by width in the page,
e.g. render `DayTubes3D` inside `hidden lg:block` and `DayTubeWeek` inside `lg:hidden`. Note that the hidden
one still mounts; to avoid loading 3D on phones at all, pick the component with a `matchMedia` check.

```tsx
<DayTubes3D days={[{ label: "Mon", steps: 4, filled: 4 }, …, { label: "Wed", steps: 3, filled: 2, current: true }, …]} className="h-[150px]" />
```

| prop | type | notes |
| --- | --- | --- |
| `days` | `{ label: string; steps: 3 \| 4; filled: number; current?: boolean }[]` | 7 days; one step per thing logged (check-in, movement, sleep, medicines; 3 steps if no medicine due). Shows logging, not health. |
| `className` | `string` | default `min-h-[132px]` |

## Lower level

- `Scene3D.tsx`: `useScene3D(create, { enabled, onTheme, rebuildKey })`, `Scene3DFrame`, `canUse3D()`.
- `lib/three/tubes.js`: copied unchanged from `docs/prototype/tubes.js`; types in `tubes.d.ts`.
- `lib/three/shared.ts`: glass, cap, steel, rack, light and environment settings copied from tubes.js.
- `lib/three/dumbbell.ts`, `lib/three/dayTubes.ts`: the other two scenes.
- `lib/three/flatTubes.js` + `TubeRack.tsx`: the flat SVG rack (fallback; also used directly by the marketing page).
