# Regrowth

A Planet Crafter-style survival/terraforming game for the browser, themed around rewilding a collapsed Earth. Built with TypeScript, Vite, three.js and Rapier.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run lint && npm test
```

Phase 0 spike: click to play, WASD + Shift + Space. Drag **World restoration** to preview the world healing and **Time of day** for day/night.

**Build mode (B):** pick a piece with 1-7 (dome, large module, corridor, junction, corner, greenhouse, airlock). Aim near an open doorway and the ghost snaps port-to-port (R cycles which doorway of the new piece joins); aim at open ground for free placement (R rotates). Left click places, right click removes. Pieces are walkable inside.

Debug URL params: `?t=0.5` (restoration), `?time=18` (hour), `?freeze=1` (stop the clock), `?seed=7`, `?cam=x,y,z,yawDeg,pitchDeg`, `?build=1&piece=room`, `?ao=0` (disable ambient occlusion), `?hud=0`.

## Architecture

- `src/sim/` is the game simulation. Pure TypeScript and plain data: no three.js, DOM or physics imports (enforced by ESLint and a test). State is JSON-serializable and mutated through commands, stepped at a fixed 60 Hz. This is what lets phases 2 and 3 (cloud saves, authoritative server) reuse it.
- `src/sim/build.ts` holds the modular building rules: pieces are box shells with doorway ports; snapping, overlap checks and collision boxes are pure data shared by renderer, physics and (later) the server.
- `src/render/` turns sim state into three.js objects: chunked terrain, instanced vegetation, buildings, water, sky/fog/lighting with a day/night cycle, and post-processing (GTAO, bloom, tone mapping, grade).
- `src/physics/` is Rapier: streamed trimesh terrain colliders and a kinematic character controller.
- `src/main.ts` wires them together.

The look is driven by one value, `terraform` (0 ruined, 1 restored), which controls sky, fog, sun, terrain colouring, vegetation, bloom and grading. It becomes the 4 meters (Air, Water, Soil, Life) later.

## Deploy (Cloudflare Pages)

`wrangler.toml` points Pages at `dist/`. Either connect the repo in the Cloudflare dashboard (build command `npm run build`, output `dist`), or add repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and `.github/workflows/preview.yml` deploys every PR as a preview.

## Sound

All audio is synthesized in code (`src/audio/`), with no recorded assets: `dsp.ts` is the toolkit, `library.ts` defines every sound (ambience per stage and time of day, interaction, footsteps, grapple, vehicles, UI, regrowth moments, music). Audition them with `npm run dev` then open `/sound-lab.html`, or render WAVs with `npx tsx tools/render-audio.ts out/`.

Music is soft solo piano built from real sampled piano (Salamander Grand Piano, CC BY 3.0, see `assets/samples/salamander/LICENSE.md`; credit it in the game). Because it needs the samples, the music is pre-rendered to `public/audio/music/*.mp3` with `npm run audio:music` (needs ffmpeg).
