# First-person viewmodel standard (the Warden's right arm)

One camera-anchored arm that every tool uses. A tool never positions the arm: the arm is posed in camera space, and the tool
is attached to the hand's grip socket. Read this before you touch a first-person pose, a held tool or an arm clip.

Source: `art/tools/fp_viewmodel.py` (all numbers and maths), `fp_rig.py` (mesh, armature, skin weights), `fp_anim.py` (clips),
`fp_build.py` (export), `fp_check.py` (checks), `fp_render.py` (review sheet), `fp_scene.py` (preview scene helpers).
Pose library cache: `art/tools/fp_hand_poses.json`. Output: `art/export/gear_fp_arm.glb`; previews in `art/previews/fp/`.

## 1. Coordinates

| Space                               | X     | Y       | Z                    | Origin  |
| ----------------------------------- | ----- | ------- | -------------------- | ------- |
| Camera space, Blender (all scripts) | right | forward | up                   | the eye |
| Camera space, glTF / three.js       | right | up      | back (-Z is forward) | the eye |

Conversion: `(x, y, z)_gltf = (x_b, z_b, -y_b)`. Units are metres, angles degrees.

Hand-local frame (finger maths only): origin at the wrist joint centre, +Y distal (toward the fingers), +Z palmar, +X radial
(thumb side). Right hand.

## 2. Body anchor and segment lengths

|                        | Blender camera space            | glTF camera space   |
| ---------------------- | ------------------------------- | ------------------- |
| Shoulder joint (fixed) | (0.19, -0.06, -0.24)            | (0.19, -0.24, 0.06) |
| Elbow pole (direction) | (0.80, -0.10, -1.0), normalised | (0.62, -0.78, 0.08) |

- Upper arm 0.29 m, forearm 0.26 m (elbow to wrist joint), hand 0.19 m (wrist to middle fingertip), adult proportions.
- The arm is solved with analytic 2-bone IK from the shoulder to the wrist target. The elbow bends down and out to the right,
  so the elbow and upper arm are always off-screen. Targets out of reach are clamped, never stretched.
- Forearm twist is measured from the elbow-hinge neutral (thumb up, palm facing the body). + is pronation (the palm turns down).
  The forearm bone keeps the neutral twist and `ar_forearm_twist` carries all of it, with the sleeve weights blended along the
  forearm, so the twist spreads over the forearm and the wrist never candy-wraps.

## 3. Hand placement: HOLD and REST (camera space)

The hand orientation always follows the forearm that the IK produced, plus a small natural wrist offset. A viewmodel pose is
`(wrist point, pronation, wrist extension, ulnar deviation)`.

| Pose                         | Wrist (Blender)          | Pronation | Ext | Ulnar | Result                                                                                  |
| ---------------------------- | ------------------------ | --------- | --- | ----- | --------------------------------------------------------------------------------------- |
| HOLD (every one-handed tool) | (0.2735, 0.339, -0.1735) | -12       | 10  | 15    | grip at NDC (0.57, -0.63) at 16:9, depth 0.41 m, elbow flexed 83 deg                    |
| REST (empty hand)            | (0.262, 0.292, -0.252)   | 55        | 12  | 8     | knuckles at the bottom-right edge, back of the hand toward the eye, elbow flexed 99 deg |

HOLD `ar_grip_R` in glTF camera space: position (0.239, -0.148, -0.409), rotation xyzw (0.159, -0.097, 0.238, 0.953) for the
pistol pose (the power poses differ by a few mm because the fist channel depends on the handle diameter).

Both were picked once with `solve_viewmodel_pose()` from screen-space targets and frozen in `fp_viewmodel.py`. Do not edit them
per tool. If the framing ever changes, change HOLD for all tools, rerun `fp_check.py` and the review renders.

## 4. Grip socket and the tool `grip` node

- The hand has a socket bone `ar_grip_R` at the centre of the closed-fist channel (the axis a handle passes through).
- Every tool glb has a node named `grip`, a direct child of the tool root (`fp_hold`), with the same axes:

| Axis                                                               | glTF | Blender (author the tool like this) |
| ------------------------------------------------------------------ | ---- | ----------------------------------- |
| Up the handle, toward the thumb / index end                        | +Y   | +Z                                  |
| Forward, out of the front of the fist (barrel / knuckle direction) | -Z   | +Y                                  |
| Out of the back of the hand                                        | +X   | +X                                  |

- Extras on `grip`: `grip_type` (`power_cyl` or `pistol`), `grip_diameter_mm`, `hand_pose` (library name), `aim_deg`,
  `standard`, `axes`.
- Runtime rule (three.js): `toolRoot.matrixWorld = gripR.matrixWorld * inverse(grip.matrix)`, where `grip.matrix` is the node's
  local matrix relative to the tool root. With the root parented to the arm: put the tool root under `ar_grip_R` and set its
  local matrix to `inverse(grip.matrix)`. Verified numerically on the exported files (0.005 mm, 0.0 deg).
- Aim tweak: a tool may rotate up to +-10 deg about the grip origin (`aim` in `TOOLS`, baked into the `grip` node on export).
  Tilting a round handle inside the fist makes the fingers clip, so power-grip tools keep it at 0.

## 5. Hand pose library (generated once)

`solve_library()` solves finger joints so the finger pads rest on the handle without penetrating it (capsule radii matched to
the glove surface), with a natural cascade (pinky curls most), anatomical limits and a thumb in opposition. Result cached in
`fp_hand_poses.json`; regenerate with `fp_build.py -- resolve`.

| Pose                                       | Use                                                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `power_cyl_28`, `_32`, `_36`, `_40`, `_44` | round handles. Start at the handle diameter and confirm with `fp_check.py` (a closed gloved fist squashes a few mm, so one size under can fit). The Shovel uses `power_cyl_36` on its 38 mm wrap. |
| `pistol`                                   | Warden pistol grips (42 x 34 mm section): middle, ring and pinky wrap, index on the standard trigger point (grip frame X -10, Y 42, Z 50 mm), thumb wrapped.                                      |
| `relaxed`                                  | empty hand (REST).                                                                                                                                                                                |
| `open`                                     | reaching (equip, interact).                                                                                                                                                                       |

Joint limits (deg): finger MCP -20..90, abduction -20..20, PIP 0..110, DIP -5..80; thumb radial abduction 5..70, palmar
abduction 0..75, opposition -10..70, MCP -10..60, IP -15..80.

## 6. Clips in `gear_fp_arm.glb` (30 fps, skinned, 20 joints)

| Clip                                                        | Length    | Notes                                                                                                                                                   |
| ----------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `arm_rest`                                                  | 4 s loop  | idle at REST, breathing sway 0.25 Hz                                                                                                                    |
| `arm_reach`                                                 | static    | open hand, raised from REST                                                                                                                             |
| `arm_hold_shovel`, `arm_hold_reclaimer`, `arm_hold_grapple` | 4 s loops | HOLD + the tool's hand pose, small sway                                                                                                                 |
| `arm_equip_shovel`, `arm_equip_pistol`                      | 0.95 s    | hand drops out of frame, opens, closes on the grip (tool attaches at 0.48 s, `extras.attach_seconds`), rises into HOLD                                  |
| `arm_dig_shovel`                                            | 3 s loop  | wind-up, plunge, bite, lever and scoop, toss, settle; camera-space wrist motion + forearm roll; the wrist uses the dynamic range while the stroke moves |

Old names: `arm_rest`, `arm_relaxed`, `arm_rest_pov` -> `arm_rest`; `arm_reach` -> `arm_reach`; `arm_grip_reclaimer` ->
`arm_hold_reclaimer`; `arm_grip_grapple` -> `arm_hold_grapple`; `arm_grip_shovel` -> `arm_hold_shovel`; `arm_dig_shovel` ->
`arm_dig_shovel`; `arm_take_shovel` -> `arm_equip_shovel`. The mapping is also in the armature extras (`old_clip_names`).
The shovel glb's own `shovel_dig` and the tools' `fp_draw_holster` clips are retired: the arm clips move the tool through
the grip.

## 7. Viewmodel FOV and ultrawide

- Render the arm and the held tool in their own pass (own scene and camera, depth cleared) with a fixed vertical FOV of
  60 deg, near plane 0.1 m. The world keeps the game camera (vertical FOV 72, `src/main.ts`).
- For viewports at 16:9 or wider keep the vertical FOV at 60: ultrawide (Matt plays at 3440x1440) only adds space at the sides,
  so the hand keeps its place relative to the screen height (HOLD grip at NDC x 0.57 at 16:9, 0.42 at 21.5:9) instead of being
  pushed to the far edge.
- For viewports narrower than 16:9, keep the 16:9 horizontal FOV (`fit_fov()`), so the hand never leaves the right edge.
- Disable frustum culling on the skinned arm (`frustumCulled = false`), as usual for viewmodels.

Static holds keep the wrist in the tight band (extension 10..20, ulnar 5..15). Moving strokes (the dig) may use the
comfortable dynamic range (extension -15..25, ulnar 0..30) and must return to the band at rest.

## 8. Automated checks (`fp_check.py`)

`blender -b --factory-startup --python-exit-code 1 --python art/tools/fp_check.py` prints a pass/fail table for REST, REACH,
every HOLD, sampled dig, equip and idle frames, and exits non-zero on any failure.

| Check   | Limit                                                                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| wrist   | extension 10..20 deg, ulnar deviation 5..15 deg (hand vs the IK forearm). Dig frames: dynamic range, extension -15..25, ulnar 0..30 |
| twist   | pronation -40..70 deg from the hinge neutral                                                                                        |
| fingers | joint angles inside the limits above                                                                                                |
| length  | upper arm and forearm lengths constant within 0.5 mm, wrist reached (no stretching)                                                 |
| offscr  | elbow and shoulder (6 cm spheres) fully off-screen at 16:9 and 3440x1440                                                            |
| onscr   | hand (vertices weighted to hand / fingers) fully on-screen in HOLD at both aspects                                                  |
| near    | nothing visible closer than 0.1 m                                                                                                   |
| pen     | glove penetration into the tool <= 2 mm (ray-parity inside test against the real tool mesh)                                         |
| gap     | contact fingers (power: index..pinky; pistol: middle..pinky) within 4 mm of the tool                                                |

## 9. Adding a new tool

1. Model the tool in its own root (`fp_hold`). Add a `grip` frame at the centre of the handle where the fist sits, with the
   axes in section 4. Add an entry to `TOOLS` in `fp_viewmodel.py`: file, `grip` (a function returning the frame in tool space),
   `pose`, `grip_type`, `grip_diameter_mm`, `aim` (keep 0 unless a pistol needs a few degrees), and `trigger` for pistol tools.
2. Handles: round handles at least 90 mm long where the hand sits (the four-finger span), pistol grips at least 75 mm below the
   frame. Put a pistol trigger at the standard trigger point.
3. Run `fp_build.py` (writes the `grip` node and extras into the tool glb, re-exports the arm with a hold clip if you add one in
   `fp_anim.all_clips`), then `fp_check.py`, then `fp_render.py -- only=<name>` and look at the FP, side, 3/4 and close-up images.
4. Never hand-tune arm numbers for the tool. If it does not fit, fix the tool (handle length, diameter, trigger position) or pick
   another library pose.

## 10. Do not

- Never position the arm from the tool, and never add per-tool `off` / `tool_rot` camera offsets (the old system did; it
  bent the wrist and moved the arm around the screen).
- Never bend the wrist to make a tool point somewhere. Rotate around the grip within +-10 deg instead (and not at all for round
  handles).
- Never stretch arm segments or move the shoulder per pose.
- Never key the fingers by hand for a hold: use or extend the library (`solve_library`).
- Never place the hand so the elbow or the upper arm shows on screen.

## 11. Known issues (December 2026)

- Reclaimer and Grapple grips are short for an adult hand (about 50 mm of usable grip under the frame, the four-finger span
  is about 80 mm), so the pinky and the thumb root clip into the tool by 12-15 mm and `fp_check.py` fails `pen` for them. Fix
  in the tool models: lengthen the grips by about 30 mm (or shrink the body above the grip). They were built around the old,
  smaller hand.
- The Shovel's canvas wrap is only about 60 mm long, so the index finger sits on the bare 32 mm shaft beyond it (passes, 3.6 mm
  gap). Lengthening the wrap toward the blade would look tidier.
- A one-handed hatchet-style hold cannot point the Shovel blade at the ground with a natural wrist (checked numerically: the
  blade never drops below about 30 deg above horizontal with the static wrist band, about 10 deg with the dynamic range). The dig
  is therefore a chop-and-scoop stroke. A D-handle spear-style hold (shaft along the forearm) would dig properly; that is a look
  decision for Matt.
- Reclaimer and Grapple glbs still embed the legacy arm (`fp_arm` and the old `arm_*` clips). Ignore them in the game; use
  `gear_fp_arm.glb`.
