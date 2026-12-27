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

## The MyCareOS v2 scenes

Ported from the "MyCareOS v2" prototype into `web/lib/three/v2/` (`kit.js` holds the shared materials).

| component | used on | what it shows |
| --- | --- | --- |
| `HeroTubes` | marketing page | four tubes against the normal limit; tap one to look closer |
| `BodyScene` | Results, marketing "Try it" | a figure used as a menu for up to four body areas |
| `LayersScene` | Trends | up to four tests, each measured against its own limit |
| `RingScene` | Timeline | records on a ring, one card at a time |
| `ScanScene` | Check your report | the report being read into tubes; the last one waits for a doubtful value |
| `ShareScene` | Share | the one-page summary, with an on or off seal |
| `ScoreScene` | Diabetes risk score | the points stacked to 100 in a glass column, with rings at 30 and 60 |

All but `HeroTubes` and `ScoreScene` live in `Scenes.tsx`. Each needs a `text` prop: the same facts in words for screen readers.
If the browser drops the 3D drawing (a lost WebGL context), the flat version comes back.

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

## Lower level

- `Scene3D.tsx`: `useScene3D(create, { enabled, onTheme, rebuildKey })`, `Scene3DFrame`, `canUse3D()`.
- `lib/three/shared.ts`: glass, cap, steel, rack, light and environment settings, used by the dumbbell.
- `lib/three/dumbbell.ts`, `plates.ts`: the dumbbell and its plate sizes.
