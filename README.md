# Regrowth

A Planet Crafter-style survival/terraforming game for the browser, themed around rewilding a collapsed Earth. Built with TypeScript, Vite, three.js and Rapier.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run lint && npm test
```

Phase 0 spike: click to play, WASD + Shift + Space, and drag the **World restoration** slider to preview the world healing.
Debug URL params: `?t=0.5` (restoration), `?seed=7`, `?cam=x,y,z,yawDeg,pitchDeg`, `?hud=0`.

## Architecture

- `src/sim/` is the game simulation. Pure TypeScript and plain data: no three.js, DOM or physics imports (enforced by ESLint and a test). State is JSON-serializable and mutated through commands, stepped at a fixed 60 Hz. This is what lets phases 2 and 3 (cloud saves, authoritative server) reuse it.
- `src/render/` turns sim state into three.js objects: chunked terrain, instanced vegetation, sky/fog/lighting, post-processing.
- `src/physics/` is Rapier: streamed trimesh terrain colliders and a kinematic character controller.
- `src/main.ts` wires them together.

The look is driven by one value, `terraform` (0 ruined, 1 restored), which controls sky, fog, sun, terrain colouring, vegetation, bloom and grading. It becomes the 4 meters (Air, Water, Soil, Life) later.

## Deploy (Cloudflare Pages)

`wrangler.toml` points Pages at `dist/`. Either connect the repo in the Cloudflare dashboard (build command `npm run build`, output `dist`), or add repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and `.github/workflows/preview.yml` deploys every PR as a preview.
