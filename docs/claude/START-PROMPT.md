Build the complete MyCareOS version 3 upgrade in this session.

READ FIRST: docs/claude/MASTER-PROMPT.md (the full brief, which wins if files disagree), docs/claude/PROGRESS.md, docs/claude/UI-ARCHITECTURE.md, docs/BUILD.md, docs/design/DESIGN.md. Check what is already built and continue from there. Do not redo finished work.

GOAL: turn MyCareOS from a blood-report app into a whole health system that helps people understand, track, exercise, recover, plan and save time, without acting as a doctor.

YOUR TEAM: use the agents in .claude/agents/.
- mycareos-designer: Figma, tokens, components, light and dark
- mycareos-backend: database, API, safety rules, tests
- mycareos-3d: blood tubes, dumbbell, day tubes
- mycareos-frontend: all screens, offline logging, browser tests
- mycareos-checker: independent review after each stage
You plan, hand out the work, merge and commit. Each agent edits only its own folders.

STAGE 1, FOUNDATION: git, tokens, dark mode, new tabs (Today, Results, Track, Ask, More), components with all states, component folders, UI-ARCHITECTURE.md updated.
STAGE 2, DATA: migration 002, guidance.py, all new routes and tests, generated types, matching sample data.
STAGE 3, 3D: real tube rack from docs/prototype/tubes.js on the marketing page and Trends, dumbbell on Workout, day tubes on desktop Today, flat fallbacks.
STAGE 4, CORE SCREENS: Today, Results, Report explained, Track, check-in, blood pressure week, symptoms, Urgent help, Emergency card, and the finished marketing page.
STAGE 5, HELP: workouts with readiness, goals, recovery, visit prep, check-ups, patterns, Ask with actions, Sunday review, search.
STAGE 6, CONNECT: imports, offline sync, family profiles, settings, export and delete for all new data.
STAGE 7, FINISH: every check in section 6, fix what the checker finds, README, and a 5-minute demo script for my viva.

FIGMA: file 8VPq4FNEJqOVO7w1REXld1, page "Health system v3". Use the images in docs/design/ first and read frames only when unclear. If a needed screen or state is missing, build it from existing components and list it in docs/design/figma-notes.md. Do not change my Figma file.

NEVER: diagnose, change medicines or doses, invent a rehab plan, set calorie targets, give an overall health score, or let AI or ML create an alert. Emergency signs open Urgent help first. Synthetic data only.

HOW TO WORK
- Go through all stages without asking me. Stop only for something that cannot be undone, costs money, or needs a password or key. Skip that part, note it and carry on.
- After each stage: run the checks, fix failures, commit, and update PROGRESS.md with done, not done and next step, so nothing is lost if the session ends.
- Save tokens: do not re-read files or frames you have notes on, keep messages short, and give agents only the sections they need.
- If you are running low, finish the current item, make sure the build passes, commit and update PROGRESS.md. A smaller working system is better than a big broken one.
- Never fake a result, skip a failing test or claim a check you did not run.

AT THE END: start the back end and the website, give me the address, and list what works, what is incomplete, and what I must do myself.
