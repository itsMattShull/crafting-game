# Exploration caches, Shovel (Dust Basin)

Pipeline: `art/tools/cache_common.py` (shared kit) + one script per cache. Run headless, never in the live Blender session:
`blender -b --factory-startup --python art/tools/cache_crate.py -- a|b|c`, `cache_locker.py`, `cache_seedbox.py`, `cache_mound.py`, `cache_warden.py`, `cache_strongbox.py`.
Each writes `art/export/cache_<id>.glb` and stills / mp4 into `art/previews/caches/`. `CACHE_EXPORT_ONLY=1` skips previews, `CACHE_FAST=1` renders small.
`art/tools/cache_contact_sheet.py` builds the contact sheet, `glb_report.py` prints nodes/extras/clips/tris of a glb, `cache_verify.py` re-imports a glb and renders it.

## Conventions (all caches)

- glTF Y-up. Origin = ground contact, centred. **Front faces +Z** (the player walks up to the +Z side); hinges are at the back (-Z).
- One glb each, one shared aged atlas (colour / ORM / normal, 1024 px JPEG) for all baked nodes; emissive nodes keep a flat emissive material.
- Root node `cache_<id>` carries glTF extras: `cache_type`, `interact_point` ([x, y, z], root-local, glTF Y-up: where the prompt/raycast should aim), `open_clip` (= `"open"`), plus extras per cache.
- Children of the root are the switchable / animated nodes (pivot at the hinge). The node's rest transform is the **closed** pose.
- Clips (24 fps, glTF animations): `open` (all caches), `pose_closed`, `pose_open` (2-key clips that hold a pose; `dust_mound` also `pose_dug`), `dig` (`dust_mound` only, 3 s).
  The exporter holds one extra frame after the last key (an `open` of 1.3 s reads 1.333 s).

| glb                     | tris | nodes                                          | clips               | notes                                                                                                                                           |
| ----------------------- | ---- | ---------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `cache_salvage_crate_a` | 3.9k | body, lid, hasp                                | open 1.3 s          | ochre-painted tool chest, hasp hangs from the lid and keeps hanging when it opens                                                               |
| `cache_salvage_crate_b` | 4.4k | body, lid, latch                               | open 1.3 s          | bleached-wood farm crate, swivel latch bar, rope handles                                                                                        |
| `cache_salvage_crate_c` | 3.4k | body, lid, latch_l, latch_r                    | open 1.3 s          | bone ration box, two over-centre latches                                                                                                        |
| `cache_field_locker`    | 4.1k | body, door, latch                              | open 1.5 s          | dented tall locker; door hinged left                                                                                                            |
| `cache_seed_box`        | 5.4k | body, lid, latch_l, latch_r, **seedbox_light** | open 1.35 s         | `seedbox_light` is emissive amber (exported lit, strength 1.8): set `emissiveIntensity` 0 for "off"                                             |
| `cache_dust_mound`      | 2.8k | collar, lid, **sand**, sand_spill              | dig 3 s, open 1.4 s | `dig` sinks the `sand` node (scale Z + moves below the surface, end state fully buried). Then play `open`. Hide `sand` after `dig` if you like. |
| `cache_warden_cache`    | 6.1k | body, lid, hasp, bolt, note                    | open 1.8 s          | rare one: ring + sprout mark, brass keyed lock, hanging tag, paper note in the slot (`note` and `hasp` hang under gravity while the lid lifts)  |
| `cache_annex_strongbox` | 4.3k | body, door, wheel, bolts, **strongbox_light**  | open 2.0 s          | annex palette; wheel turns, bolts retract, door swings; `strongbox_light` green emissive                                                        |

(Exact tri counts are in `glb_report.py` output / the contact sheet.)

## Shovel

- `art/export/gear_shovel.glb` (2.3k tris, one 1024 atlas). Nodes `fp_hold` > `shovel_swing` > `shovel_tool`. Clips: `fp_draw_holster` (same frames as the other tools) and `shovel_dig` (3.0 s loop at 24 fps: tilt back, plunge, scoop, lift and toss, return; animates `shovel_swing`).
  Root extras: `tool: "shovel"`, `grip_point`, `blade_tip`, `dig_clip`, `arm_pose`, `arm_dig`.
- Tool space is the other tools' (Blender +Y forward / glTF -Z, origin near the palm); the shaft is raked 35 deg, blade forward and up, concave side toward the player. Use the same first-person placement as the Reclaimer/Grapple (`rig_fp_view` off = (0.25, 0.46, -0.13), tool_rot (-6, -14, 8)).
- `art/export/gear_fp_arm.glb` gained `arm_grip_shovel` (static grip on the canvas-wrapped shaft) and `arm_dig_shovel` (the same 3 s loop, 73 frames; hand and fingers ride the shovel, forearm / upper arm re-solved with a 2-bone IK so the shoulder stays put). Play `arm_dig_shovel` and `shovel_dig` together from the same start time. Existing clips untouched (mesh data identical, 5290-vertex glove).
- Source: `art/tools/gear_shovel.py` (model + previews), `art/tools/char_rig.py` (`shovel_pose`, `dig_matrix`, `arm_follow`, `export_arm`), `art/tools/char_arm_export.py` (headless arm export).

## Sounds (src/audio/library.ts, category Interaction)

`dig` (0.55 s seamless loop), `dig-stroke` (0.95 s one-shot), `pry` (1.15 s), `cache-open` (1.17 s). Render: `npx tsx tools/render-audio.ts out --only dig,dig-stroke,pry,cache-open`; measure: `python tools/analyze_audio.py out sheet.png dig dig-stroke pry cache-open`.
