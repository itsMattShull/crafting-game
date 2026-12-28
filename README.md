# Regrowth

A Planet Crafter-style survival/terraforming game for the browser, themed around rewilding a collapsed Earth. Built with TypeScript, Vite, three.js and Rapier.

**[▶ Play Regrowth in your browser](https://itsmattshull.github.io/crafting-game/)** (desktop Chrome, Edge or Firefox with a mouse and keyboard; saves stay in your browser)

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run lint && npm test
```

Phase 0 spike: click to play, WASD + Shift + Space. Drag **World restoration** to preview the world healing and **Time of day** for day/night.

**Build mode (B):** pick a piece with 1-7 (dome, large module, corridor, junction, corner, greenhouse, airlock). Aim near an open doorway and the ghost snaps port-to-port (R cycles which doorway of the new piece joins); aim at open ground for free placement (R rotates). Left click places, right click removes. Pieces are walkable inside.

Debug URL params: `?t=0.5` (restoration), `?time=18` (hour), `?freeze=1` (stop the clock), `?seed=7`, `?cam=x,y,z,yawDeg,pitchDeg`, `?build=1&piece=room`, `?ao=0` (disable ambient occlusion), `?hud=0`, `?quality=low|medium|high`, `?perf=2` (detailed overlay), `?bench=1` (run the preset benchmark), `?base=x,z` (move the starter base, e.g. onto a slope).

## Playing

New World starts in Vault Nine, bay 7 (Dust Basin). Walk out through the airlock (the Vault is always breathable; sealed rooms you build are too). The amber Lantern 330 m south is the first landmark; the Pumphouse, Bone Orchard and Launch Platform are further out. **E** opens salvage crates, lockers and seed boxes (and doors); buried mounds need the Shovel (**2**, **1** for the empty hand). **Q** construction menu, **Tab** backpack, **Esc** pause/settings/save/quit. Restoration grows while machines work. `?debug=1` brings back the restoration and time sliders, `?rich=1` starts with the old generous inventory.

Landmark models live in `public/models/landmarks` (Blender exports with textures shrunk by `tools/shrink_glb_textures.py`; the Vault exit was opened with `tools/patch_vault_exit.py`). Layout and pads: `src/sim/landmark-data.ts`. Caches: `src/sim/caches.ts`.

The Lantern (outside and inside) is built by `art/tools/lm_lantern.py`; run `tools/pack_glb.mjs` and then `MAX_SIZE=2048 python tools/shrink_glb_textures.py` on its two exports. The Pumphouse's doorway and windows were opened in the shipped model with `tools/patch_pumphouse.mjs` (run it again after any re-export). In landmark models, meshes named `col_*` are invisible collision and names containing `treads` are not solid. The Launch Platform's control booth alone is rebuilt by `art/tools/lm_booth.py` (shrink at the default size), then put into the shipped model with `node tools/splice_node.mjs public/models/landmarks/lm_launch_platform.glb <lm_booth.glb> lp_booth`.

## Architecture

- `src/sim/` is the game simulation. Pure TypeScript and plain data: no three.js, DOM or physics imports (enforced by ESLint and a test). State is JSON-serializable and mutated through commands, stepped at a fixed 60 Hz. This is what lets phases 2 and 3 (cloud saves, authoritative server) reuse it.
- `src/sim/build.ts` holds the modular building rules: pieces are box shells with doorway ports; snapping, overlap checks and collision boxes are pure data shared by renderer, physics and (later) the server.
- `src/render/` turns sim state into three.js objects: chunked terrain, instanced vegetation, buildings, water, sky/fog/lighting with a day/night cycle, and post-processing (GTAO, bloom, tone mapping, grade).
- `src/physics/` is Rapier: streamed trimesh terrain colliders and a kinematic character controller.
- `src/main.ts` wires them together.

The look is driven by one value, `terraform` (0 ruined, 1 restored), which controls sky, fog, sun, terrain colouring, vegetation, bloom and grading. It becomes the 4 meters (Air, Water, Soil, Life) later.

## Machines

39 machine models (power, water, industry, life, terraforming) live in `public/models/machines`. They are built from the Blender exports by `node tools/build-machines.mjs [path/to/art/export]`, which copies the GLBs, shrinks their embedded 2048 px AO maps with `tools/shrink_glb_textures.py` (Python + Pillow; geometry stays Meshopt-compressed and untouched) and regenerates `src/sim/machine-data.gen.ts` (footprints from model bounds, animation clips, mist nozzle points). Re-run it whenever the art changes.

- **Build mode, Tab** switches between buildings and machines. `[` `]` or the wheel pick a machine, `-` `=` pick the level of Grass Spreader / Flower Bloomer / Storage, R rotates. Footprint = the model's ground bounding box; machines collide, keep props out from under them and refuse overlaps and ground that varies by more than 1 m.
- **Aim at a machine:** `T` pause/resume its work animation, `U` / `J` level up/down, right click (build mode) removes. Storage, Battery and Solar Cell Array are static by design.
- **Grow Cell:** `E` or a left click opens its screen, where you pick the crop (each has its own seed). It grows through three stage models (stock seedlings are hidden while a crop is planted), shows food when ripe, and `E` harvests it. Debug: `?grow=20` speeds up growth.
- **Grass Spreader / Flower Bloomer** drive `GroundCover` (radius and flower tiers per level) and emit mist from the exported nozzle points, which ride on the spinning head. Grass nozzle points were not exported, so `build-machines.mjs` derives them from `_grass_machine()` in `art/tools/kit_machines.py`.
- **Performance:** each model's primitives are merged into one draw call per node (vertex-colour material plus the baked AO map). Quality presets set machine draw distance (70/110/160 m), animation distance (25/45/70 m) and mist density; machines beyond 70 m drop out of the shadow pass.
- Debug: `?machines=grass_2,x,z,rot;grow_cell,x,z,0` places machines at startup, `?build=1&tab=machines&machine=flower` opens the machine palette.

## Building on slopes

Each piece levels a rectangular pad of ground under itself (`padOf` in `src/sim/build.ts`): the terrain is cut or filled to the floor height and blends back to the natural ground over a few metres, so doors meet the ground instead of a tall wall. Terrain meshes and physics colliders under a changed pad are rebuilt on the spot, and removing the piece restores the natural ground. Sites needing more than 3.5 m of cut or fill are refused (the ghost goes red). Pads are derived from the structure list, never stored, so saves stay "seed + changes".

## Performance

- **Quality presets** (`src/render/quality.ts`): Low / Medium / High, chosen in the HUD, with `Q` to cycle, or `?quality=`. They scale render resolution, shadow map (off / 1024 / 2048), AO samples (off / 6 / 12), bloom, SMAA, sky-reflection size and refresh rate, vegetation density and distance, terrain radius, and the number of real lamps. New players start on Medium, and the choice is remembered in localStorage. Settings also has a frame rate cap (30, 60 or uncapped, `src/render/framecap.ts`).
- **Overlay**: The FPS counter is always shown in the top left; `F3` toggles the compact and detailed stats under it. Details show frame time with the worst 1%, draw calls, triangles, JS render-submit time and, in browsers with `EXT_disjoint_timer_query_webgl2` (desktop Chrome usually), GPU milliseconds for each post-processing pass plus the main scene.
- **Benchmark**: press `F4`. It runs each preset for about 6 s from where the camera is, then shows a report. Press Esc and click the box to copy it. Browsers cap frame rate at the display refresh, so ~60 (or 144) on every preset means you are at the cap; the GPU ms line still shows the headroom.

## Deploy (GitHub Pages)

The live game is at https://itsmattshull.github.io/crafting-game/. `.github/workflows/pages.yml` builds it with `BASE_PATH=/crafting-game/` and publishes it on every push to `main` (it can also be run by hand from the Actions tab). Asset URLs must be built from `import.meta.env.BASE_URL`, never a leading `/`, so they work under that sub-path.

## Deploy (Cloudflare Pages)

`wrangler.toml` points Pages at `dist/`. Either connect the repo in the Cloudflare dashboard (build command `npm run build`, output `dist`), or add repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and `.github/workflows/preview.yml` deploys every PR as a preview.

## Sound

All audio is synthesized in code (`src/audio/`), with no recorded assets: `dsp.ts` is the toolkit, `library.ts` defines every sound (ambience per stage and time of day, interaction, footsteps, grapple, vehicles, UI, regrowth moments, music). Audition them with `npm run dev` then open `/sound-lab.html`, or render WAVs with `npx tsx tools/render-audio.ts out/`.

Music is soft solo piano built from real sampled piano (Salamander Grand Piano, CC BY 3.0, see `assets/samples/salamander/LICENSE.md`; credit it in the game). Because it needs the samples, the music is pre-rendered to `public/audio/music/*.mp3` with `npm run audio:music` (needs ffmpeg).
