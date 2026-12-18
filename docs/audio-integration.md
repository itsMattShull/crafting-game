# Audio integration

- `import { audio } from './audio/engine'` is the single engine. Sounds are rendered in a worker (or decoded from `public/audio/music`) and cached.
- `audio.play(id, { pos?, volume?, rate?, jitter? })` fires a one-shot (3D placed if `pos` is given). Ids are in `src/audio/library.ts`. Calls before the first click are skipped safely.
- `audio.sustain(id, on, { volume?, rate? })` holds a looping sound (a library def with `loop: true`) while `on` is true; call it every frame. It fades in and out and glides volume and pitch, e.g. the Reclaimer buzz rises a touch as a pull completes.
- Any `<button>`, `select`, `.slot` or `[data-sfx]` click plays `ui-click` automatically (`data-sfx="none"` opts out, `data-sfx="ui-notify"` picks another).
- Pause: `audio.setPaused(true)` (or `window.dispatchEvent(new CustomEvent('game-pause', { detail: { paused: true } }))`). World sounds and music stop (music resumes where it left off); UI clicks still work.
- Volumes: `src/settings.ts` (`master`, `music`, `sfx`) is followed live.
- `GameAudio` (`src/audio/game-audio.ts`) does footsteps, landing and the ambience bed from game state each frame; music is started by its constructor.
