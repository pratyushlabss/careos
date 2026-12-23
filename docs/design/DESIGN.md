# MyCareOS design guide

> **Version 3 update:** `docs/claude/MASTER-PROMPT.md` wins if anything here disagrees with it. New screens, tabs, dark mode and button states are listed there, with images in `v3/`.

Figma file: https://www.figma.com/design/8VPq4FNEJqOVO7w1REXld1
Pages: Style and components, Phone screens, Desktop. Images of every screen are in this folder.
For appearance, this guide replaces the "Look" paragraph in docs/BUILD.md. Data, routes and safety rules still come from BUILD.md.

## Figma frame links
Prefix each with https://www.figma.com/design/8VPq4FNEJqOVO7w1REXld1?node-id=
Read one only when the image is not clear enough: Figma's free plan allows about 20 reads a month.

| Screen | node-id | Route |
|---|---|---|
| Style and components | 2-45 | |
| Marketing page (desktop) | 5-166 | / |
| Welcome (phone) | 3-77 | / |
| Home (phone / desktop) | 3-111 / 5-339 | /home |
| Upload | 3-240 | /upload |
| Check report | 3-290 | /upload, review step |
| Result | 3-333 | /report?id= |
| Trends | 3-368 | /trends |
| Timeline | 4-272 | /timeline |
| Ask | 4-346 | /ask |
| Alerts and medicines | 4-401 | /alerts |
| Share | 4-467 | /share |
| Doctor page | 4-535 | /shared#token |
| Waking server, no results yet | 4-610, 4-655 | states for every data screen |

The "More" menu is the last phone frame in part 2.

## Type (Anek Latin)
Display 64/66 bold, Display phone 40/42 bold, Heading 1 28/34 semibold, Heading 2 20/26 semibold, Value 24/28 semibold, Body 16/24, Small 14/20 medium, Nav 13/16 medium.

## Layout
Spacing 4, 8, 12, 16, 20, 24, 32, 48, 64. Phone: 16 px side margin and bottom navigation. From 900 px: 248 px side navigation. Marketing content is 1240 px wide.

## Components
- **RangeBar**: grey track, green normal zone, amber borderline zone, round marker with a white ring. Calculate zones and marker from the real range; the Figma positions are examples. Leave out the amber zone when the test has no borderline band. `role="img"` with a label such as "HbA1c 6.2%, borderline, normal up to 5.6%".
- **MarkerRow**: tube, name, value, RangeBar, StatusLabel, note. The whole row opens the result.
- **StatusLabel**: tick In range, triangle Borderline, octagon Out of range. Always icon and words.
- **Tube**: purple cap for HbA1c and blood count, gold for chemistry, grey for glucose. Decorative: `aria-hidden`.
- **Button**: Primary, Secondary, On colour. At least 48 px tall, one primary button per area.
- **Field**: label above, help below. Needs fix uses the amber border and says what to do.
- Focus: 3 px `primary` outline with a 2 px gap; on dark areas use `lavender` (`focus-on-colour` utility). Hover and pressed come from the Figma Button set 2:222 (see figma-notes.md): hover primary-deep or tint, pressed adds lavender or the inner shadow token. Disabled: `line` background, `muted` text, with the reason written beside it.
- The most serious alert is always first.

## Marketing page
Message: see how your health is changing. Main button: Open the demo. The tube picture starts at 4.6%, so keep the value on every tube. Never add invented reviews, user numbers or medical claims. Title: "MyCareOS: lab reports explained". Description: "Upload lab reports, see how each result changes over time, and share one clear page with your doctor."

## Notes
The images were taken just before `good` was darkened to #156c3f for text contrast. Use tokens.css for exact colours.
The Welcome and Marketing pages are the same route: phone layout below 900 px, desktop layout above.

## Version 2: 3D website (replaces the version 1 marketing page)
- Working reference: `docs/prototype/`. Run `python -m http.server 5500 --directory docs/prototype` and open http://localhost:5500. Copy its layout, wording and behaviour.
- Figma: page "Website v2, 3D" (node-id 7-74, 7-103, 7-127). Images: `marketing-v2.png` and `3d/`.
- `tubes.js` is the 3D scene and needs no framework. Copy it to `web/lib/tubes.js`, run `npm install three@0.187.0`, and call it in a client component:

```tsx
"use client";
useEffect(() => {
  let scene: any, off = false;
  import("@/lib/tubes").then(({ createTubes }) => { if (!off) { scene = createTubes(ref.current, { dates, reduced }); scene.set(marker); } })
    .catch(() => setFlat(true)); // show the flat version when 3D is not available
  return () => { off = true; scene?.dispose(); };
}, []);
```

- The tubes are a chart: liquid height is the result and the green shelf is the normal limit. Never use them as decoration with unlabelled levels. Always give the same values as text for screen readers.
- Load the 3D only on the marketing page, and on Trends if wanted. Keep the rest of the app fast.
- The demo's answers in `app.js` are fixed rules for the prototype. The real app uses the API in BUILD.md.
