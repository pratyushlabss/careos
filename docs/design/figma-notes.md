# Figma notes: MyCareOS UI design

Source: https://www.figma.com/design/8VPq4FNEJqOVO7w1REXld1 (file key `8VPq4FNEJqOVO7w1REXld1`).
Read once, written here so frames are not read twice. If Figma and this file differ, Figma wins.

## Style and components (2:45)

Intro: "Lavender comes from the cap of the blood tube used for HbA1c. The range bar is the one signature element: use it wherever a result appears."

### Colour variables

| Token | Hex |
|---|---|
| ink | #1D1530 |
| muted | #5A5170 |
| line | #DAD3E6 |
| ground | #FFFFFF |
| tint | #F5F1FB |
| lavender | #D8C7F1 |
| primary | #5B3A8C |
| primary-deep | #3A2160 |
| good | #156C3F |
| good-tint | #DDF2E5 |
| good-zone | #9BD5B3 |
| warn | #8F5300 |
| warn-tint | #FBEBD0 |
| warn-zone | #F0C67E |
| bad | #B3261E |
| bad-tint | #FBE3E1 |
| cap-gold | #D99A1C |
| cap-grey | #8A8798 |

Note: Figma's good (#156C3F) and warn (#8F5300) are slightly darker than BUILD.md (#1a7f4b, #9a5b00). Figma wins.

### Spacing variables
4, 8, 12, 16, 20, 48 (`--space-N`). Radius: 6 (swatches, status label), 12 (buttons, fields, nav pill), 5 (range track).

### Type (Anek Latin)

| Style | Weight | Size / line |
|---|---|---|
| Display phone | Bold 700 | 40 / 42 |
| Heading 1 | SemiBold 600 | 28 / 34 |
| Heading 2 | SemiBold 600 | 20 / 26 |
| Value | SemiBold 600 | 24 / 28 |
| Body | Regular 400 | 16 / 24 |
| Body strong | SemiBold 600 | 16 / 24 |
| Small | Medium 500 | 14 / 20 |
| Nav | Medium 500 | 13 / 16 |

### Icons (24 px, 2 px stroke, round caps/joins, stroke #1D1530)
home, upload, trends, ask, more, check, alert, high, next, back, calendar, pill, share, file, camera, lock, out-of-range (octagon, stroke bad).
Downloaded to `web/public/icons/*.svg`; path data inlined in `web/components/Icon.tsx` with `currentColor`.

### Components

- **Tube** (2:196) 16x28. Liquid: bad colour, 10x12 at (3,14), bottom radius 5. Glass outline: 1.25 px ink, 10x19 at (3,7), bottom radius 5. Cap: 14x7 at (1,1), radius 2. Caps: lavender = primary (HbA1c, blood count), gold = cap-gold (chemistry), grey = cap-grey (glucose).
- **Status label** (2:212) padding 4/8, gap 4, radius 6. Icon 16 px + Small text. In range: good-tint bg, good text, check icon. Borderline: warn-tint, warn, alert (triangle). Out of range: bad-tint, bad, high (arrow) in component; Home screen uses out-of-range octagon icon. "Status in words and an icon. Never use colour alone."
- **Button** (2:222) padding 12/20, radius 12, gap 8, Body strong. Primary: primary bg, white text. Secondary: white bg, 1.5 px primary border, primary text. On colour: ink bg, white text. "One primary button per screen. Minimum 48 px tall."
- **Range bar** (2:246) 20 px tall. Track: line colour, 10 px, radius 5, full width. Good zone: good-zone colour (example 28%–64%). Warn zone: warn-zone (example 64%–82%), only when borderline band exists. Dot: 20 px circle r 8.5, fill = status colour (bad / good / warn), 3 px white stroke. "Announce value, range and status to screen readers."
- **Marker row** (2:326) 328 wide, padding 16 top/bottom, gap 12. Top row: tube + name (Body strong, flex 1) + value (Value). Then range bar full width. Bottom row gap 8: status label + note (Small, muted). Rows separated by 1 px line.
- **Field** (2:339) gap 4. Label Small ink. Input: padding 12, radius 12, 1 px muted border, Body. Help: Small muted. Needs fix: 2 px warn border, help text in warn.
- **Bottom navigation** (2:450) 360x72, white, top border line, padding 8 top / 12 bottom / 8 sides. Five equal items: icon 24 + Nav label, gap 4, radius 12. Active: tint bg, primary label/icon. Inactive: muted label.

## Screens

Screenshots of every frame are saved in `docs/design/frames/<node-id>.png`. Phone frames are 360 wide with 16 px side margins; desktop frames 1440 wide.

Common phone layout: page title Heading 1 at top (padding 16, ~29 px from top), content gap 24 between sections, section heading Heading 2, list rows separated by 1 px line, bottom nav 72 px. Back arrow (icon/back) left of H1 on detail screens.

### Marketing story (7:74, 7:103, 7:127) 1440x810, lavender (#D8C7F1) ground
- Top bar: "MyCareOS" wordmark (primary-deep, Heading 2) at x 148; Secondary button "Open the demo" at right.
- Left message column x 148, width 440. Display headline (≈64/66 desktop, bold ink).
- Story 1 "See how your health is changing" / "Upload your lab reports. MyCareOS lines up every result, shows what moved, and explains it in plain words." / On colour (ink) button "Open the demo". Rack tilted (slight 3D yaw).
- Story 2 "The green shelf is the normal limit" (Heading ≈40) / "Each tube is one report. For HbA1c, blood above the shelf means the result is over the normal limit of 5.6%." Rack seen straight on.
- Story 3 "HbA1c passed the limit in June" / "It went from 5.5% to 6.2% in two years and is now borderline. This is not a diagnosis, so talk to your doctor." / ink button "See it in the app". Rack rotated strongly (perspective, last tube nearest).
- Rack: 4 tubes (Dec 2024 5.5%, Dec 2025 5.6%, Jun 2026 5.9%, Dec 2026 6.2%), lavender caps (primary), glass with label (month bold + year + barcode), red blood fill height ∝ value, translucent green "normal limit shelf" plane across all tubes, tag "Normal up to 5.6%" (good bg, white text, radius 6). Value tags above each tube: plain ink text when normal, warn bg + white text when over limit. Purple base (primary / primary-deep sides), silver posts at both ends, soft shadow ellipse.
- Test chips bottom right: HbA1c (selected: primary bg white text), LDL cholesterol, Haemoglobin, Fasting glucose (white bg, radius 8, 44 tall, padding 14).

### Welcome (3:77) phone 360x800, lavender ground
Wordmark "MyCareOS"; rack front view; Display "See how your health is changing"; Body "Upload your lab reports. MyCareOS lines up every result and explains it in plain words."; full-width On colour button "Open the demo"; full-width Secondary "Sign in" (white bg); Small "The demo uses a made-up patient. MyCareOS explains results. It does not diagnose."

### Home phone (3:111) 360x1002
Header: H1 "Asha's results" + tint pill button "Switch" (64x44, primary text). Alert card warn-tint radius 12 padding 16: alert icon + Body strong "Haemoglobin is low" + Small "HbA1c is also rising. Contact your doctor about both." Sections (Heading 2): Diabetes (HbA1c 6.2% borderline "Up 0.3 since June", Fasting glucose 96 mg/dL in range grey cap "Little change"), Heart (LDL 118 mg/dL gold cap in range "Down 9 since June"), Blood count (Haemoglobin 11.4 g/dL out of range "Lab range 12.0 to 15.0"). Bottom nav Home active.

### Home desktop (5:339) 1440x909
Side nav 248 wide, tint bg: wordmark; items with icons: Home (active: primary bg, white text, radius 12), Add a report, Trends, Timeline, Ask, Alerts and medicines, Share. Main padding ~48: H1 "Asha's results" + Secondary "Switch person" + Primary "Add a report". Alert banner full width (warn-tint): "Haemoglobin is low, and HbA1c is rising. Contact your doctor about both." Two columns: left markers grouped; right "HbA1c passed the normal range in June" / "It went from 5.6% to 6.2% in a year." chart with shaded "Normal range" band (good-tint), line primary, dots coloured by status, last value label; then "Medicines today" list (Vitamin D3, 1000 IU / After breakfast / Primary "Mark taken"; Iron, 60 mg / Taken at 8:10 / status "Taken"); footer "MyCareOS explains results. It does not diagnose."

### Upload (3:240)
H1 "Add a report"; Body "Take a photo or choose a PDF. You check every value before it is saved."; Card "Take a photo" / "Lay the page flat in good light" (lavender bg, radius 12, camera icon, next chevron, ~88 tall); Card "Choose a file" / "PDF, JPG or PNG, up to 8 MB" (white, 1 px ink border); lock icon + Small muted "Photos are read by Groq, or NVIDIA as backup. PDFs with text stay on our server."; Secondary "Type results in myself". Nav Upload active.

### Check report (3:290)
Back + H1 "Check your report"; Body strong "City Lab, 15 December 2026"; muted "We read 4 tests. 1 needs your help." Issue card warn-tint radius 12 padding 16: H2 "Vitamin D has no unit", Field Value "24" help "Printed as "Vit D (25-OH)"", Field Unit (Needs fix) "Choose a unit" help "Look beside the value, often ng/mL". H2 "Ready to save": rows name (Body strong) + "Printed as "…"" (Small muted) + value right (Body strong). Primary "Confirm results", Secondary "Add a missing test". No bottom nav.

### Result (3:333)
Back + H1 "HbA1c". Tint card radius 12 padding 16: value Display-ish (≈36 bold), range bar, status. Sections H2 + Body: "What it measures", "Why it is borderline" (rule), "Since last time", "What to ask your doctor". Primary "See the trend", Secondary "Open the original report", Small muted footer disclaimer.

### Trends (3:368)
H1 "Trends"; chips (selected primary bg white; others tint bg primary text, radius 12, 44 tall): HbA1c, LDL, Vitamin D, More. H2 "Rising since December 2025" + Body summary. Line chart: y gridlines (line colour), normal band good-tint with label "Normal range" (good), line primary 2 px, dots primary w/ white stroke, out-of-limit dots warn, last value label bold. H2 "All results": rows date / value bold / status label.

### Timeline (4:272)
H1 "Timeline"; month headings H2; rows icon (file/calendar/pill, primary) + title Body strong + Small muted subtitle + next chevron; Secondary "Add a visit or note". Nav: More active.

### Ask (4:346)
H1 "Ask about your results"; question bubble (primary bg, white Body strong, radius 12, right/full width); answer Body; Small muted "From your reports"; source chips tint bg radius 12 (file icon + "City Lab, 15 Dec 2026" + chevron); H3 Body strong "You could also ask"; suggestion buttons (white, 1 px muted border, radius 12, Body); Field label "Your question" placeholder "Type a question"; Small muted "In an emergency call 112 (India) or 000 (Australia)".

### Alerts and medicines (4:401)
H1; alert cards: urgent/attention bad-tint with bad alert icon ("Haemoglobin is low" / "11.4 g/dL, below the lab range of 12.0. Contact your doctor."), warn-tint ("Thyroid test (TSH) is overdue" / "It was due on 15 December."). H2 "Medicines today" rows (Primary "Mark taken" or status "Taken"). H2 "Heart rate and blood pressure": two stats Value + Small muted ("104 bpm" "Higher than your usual"; "122/79" "Usual for you"). Secondary "Add a reading". Nav More active.

### Share (4:467)
H1 "Share with a doctor"; Body "Your doctor gets a one-page summary to read. They cannot change anything."; preview card (1 px ink border radius 12): "Asha Raman, 52" + rows with status labels. Field "Link works for" "7 days" help "Choose 1 to 30 days"; checkbox (primary filled, 24) "I agree to share this summary with anyone who has the link."; Primary "Create link"; Secondary "Download PDF"; "Active link" / "Opened once. Ends 27 December." + Secondary "Turn off".

### Doctor page (4:535) /shared
Header primary-deep bg, white: H2 "Asha Raman, female, 52" + Small "Shared by the patient. Read only until 30 December 2026." H2 "Needs attention" marker rows (Haemoglobin "Was 12.1 in June"; HbA1c "5.6, 5.9, 6.2 over a year"). H2 "Other results" table rows name / value bold / status. H2 "Medicines" Body. Primary "Download PDF". Small muted "Values were read from lab reports and confirmed by the patient. Check the original report before acting."

### More (5:100)
H1 "More"; rows icon (primary) + title + subtitle + chevron: Alerts and medicines ("2 alerts, 1 dose due today"), Timeline ("Reports, visits and medicines"), Share with a doctor ("1 active link"), Family profiles ("Asha and Raman"), Privacy and data ("Export or delete everything").

### Waking server (4:610)
H1 page title; tint card radius 12 padding 16: H2 "Waking the server" + Body "This can take about a minute. Your results will appear here." Skeleton bars (line colour, radius 8): 140x16, full x10, 90x16 repeated 4x.

### No results yet (4:655)
H1 "Your results"; lavender panel radius 12 (~190 tall) with large empty tube outline (white fill, ink stroke, primary cap); H1 "Add your first report"; Body "Your results will show here with their normal range. Trends start once a test has three results."; Primary full width "Add a report".

## Added in the A0 audit (2026-12-23)

Full effects, typography and prototype inventory: `docs/claude/PROGRESS.md`. Short version:

- **Variables:**
  - space/4, 8, 12, 16, 20, 24, 32, 48, 64
  - corner/small 6, control 12, panel 20
  - Colours in one Light mode
- **Styles:** no effect or paint styles. Text styles also include **Display 64/66** (desktop).
- **Component sets:** none, so there are no hover, pressed or disabled variants.
- **The only effects in the file are on the 3D rack:**
  - layer-blur shadow: primary-deep at 30%, blur ≈28 on desktop, 12.9 on phone
  - linear gradients on posts, glass, blood, label and caps
  - shelf opacity 0.58
- **Prototype transitions:**
  - push left/right, 250 ms ease-out (drill-in and back)
  - dissolve, 150 ms ease-out (tabs)
  - story frames loop with Smart Animate, 900 ms ease-in-out, after 3.5 s
- **`7:151` "How the 3D scene works":** "The website draws the real 3D scene live from tubes.js. Scrolling moves the camera from 1 to 3. Dragging turns the rack, and it settles back. With reduced motion on, nothing sways or eases. If 3D is not available, a flat version shows."
- **`5:166` Marketing page (desktop v1, 1440×2699):**
  - **Nav:** MyCareOS, How it works, Safety, For doctors, Sign in.
  - **Hero:** front-on rack with a green "Normal range, up to 5.6%" band; Open the demo / See how it works; "Free to try, with a made-up patient. No account needed."
  - **"From a lab page to a clear answer":** three cards (Add a report / Check every value / See what it means), each showing real UI.
  - **Band** (primary-deep): "AI explains. Rules alert. Doctors decide." with No guesses about your health / Every answer shows its source / Your data stays yours.
  - **"Walk in with one clear page":** phone Home and doctor-page previews, top radius 20.
  - **Closing:** "See three years of results on one page" + Open the demo.
  - **Footer:** disclaimer + "A student project at Guru Nanak College".
