# Regrowth

A Planet Crafter-style rewilding game in the browser: TypeScript, Vite, three.js, Rapier.

## Commands

Run these with the Bash tool so RTK can condense the output.

- `npx vitest run` tests, `npx tsc --noEmit` types, `npm run lint` lint
- `npm run dev` (port 5173), `npm run build`
- Format check: `npx prettier --check --end-of-line auto <changed files>`. Without that flag, a Windows checkout reports files that differ only by CRLF.

## Code map

Most source files open with a header comment saying what they do. Find a feature by grepping `src/` for its in-game name.

- `src/sim/` game rules as plain data. No three.js or DOM (lint enforces it). `world.ts` holds state and commands; also `recipes.ts`, `build.ts`, `machine-defs.ts`, `*-terrain.ts`.
- `src/render/` three.js, one file per feature. `src/ui/` DOM HUD and menus. `src/audio/` synthesized sound.
- `src/flight/` the Ark flight. `src/physics/` Rapier. `src/save/store.ts` saves.
- `src/main.ts` wires it all. Sections start with `// ---- name ----`: quality presets, build mode, HUD and backpack, death, grapple, hand tools, Reclaimer, saving, water, warm-up.
- `tests/` one file per feature. `art/tools/` Blender scripts; README.md covers the model pipeline.

## Big files: grep first, then read only the lines needed

`src/main.ts` (4300 lines), `src/audio/library.ts` (2400), `src/ui/ui.css` (2100), `src/sim/world.ts` (1600). Never read or hand-edit `src/sim/machine-data.gen.ts` (generated). Skip `package-lock.json`, `public/`, `dist/` and `docs/screenshots/`.

## Keeping token use down

- Change files with targeted edits. Do not rewrite a whole file or paste one into a reply; show only changed lines.
- Do not re-read a range you already have.
- Keep replies short: result first, no recap. Short replies never mean skipping tests, lint or a check in the browser.
- RTK condenses command output. If something you need is cut off, run the `rtk recall <id>` it prints, or `rtk bypass <command>` for raw output.

## Compact instructions

Keep the task, the user's decisions and standing rules, files changed, branch and PR, failing checks and the next step. Drop file contents and command output.
