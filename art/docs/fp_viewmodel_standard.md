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

## 3. Hand placement: HOLD, HOLD_CARRY and REST (camera space)

The hand orientation always follows the forearm that the IK produced, plus a small natural wrist offset. A viewmodel pose is
`(wrist point, pronation, wrist extension, ulnar deviation)`. There are exactly three canonical poses; tools pick one by type
(`TOOLS[...]["hold"]`), never by tuning numbers.

| Pose       | Used by                                                     | Wrist (Blender)           | Pronation | Ext | Ulnar        | Elbow pole                                     | Result                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------- | ------------------------- | --------- | --- | ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| HOLD       | pointing tools (Reclaimer, Grapple, future guns / scanners) | (0.343, 0.4015, -0.1915)  | -38       | 9   | -10 (radial) | (0.819, -0.15, -0.574), elbow out to the right | Planet Crafter look: arm fairly straight (elbow 125 deg) entering from the bottom-right edge, hand gripping at the bottom right, grip at NDC (0.64, -0.62), depth 0.46 m |
| HOLD_CARRY | swing tools held hatchet-style (Shovel; future axes, picks) | (0.3375, 0.3715, -0.1885) | -20       | 10  | 10           | default                                        | grip at NDC (0.69, -0.62), depth 0.45 m; blade in the upper-right quarter, off the centre (Matt: "perfect")                                                              |
| REST       | empty hand                                                  | (0.3085, 0.3595, -0.2135) | 35        | 5   | -7           | default                                        | relaxed hand forward and low in the bottom-right, knuckles at NDC y -0.76                                                                                                |

The pointing HOLD was matched to Matt's Planet Crafter reference shots (`art/reference/fp/`, reference only, never shipped):
tool in the bottom-right (reference: x 0.76-0.97, y 0.64-1.0 of the screen), hand gripping from the lower right, forearm entering
from the right edge, elbow open. Compare with `art/previews/fp/ref_compare.jpg`. Matching it needs a little more wrist range than
the first standard allowed, so the static band is now extension 5-35 deg and ulnar -12..15 deg (negative = radial).

Why two holds: the fist that aims a barrel stands a long handle upright in the middle of the view (checked numerically), so
swing tools get their own carry pose. Both are camera-space constants, shared by every tool of
that type.

`ar_grip_R` in glTF camera space: HOLD position (0.305, -0.165, -0.463), rotation xyzw (0.156, -0.059, 0.152, 0.974) (pistol
pose); HOLD_CARRY position (0.317, -0.162, -0.451), rotation (0.09, -0.14, 0.168, 0.972) (power_cyl_36).

All three were picked once with `solve_viewmodel_pose()` (HOLD, REST) or a small search (HOLD_CARRY) and frozen in
`fp_viewmodel.py`. If the framing ever changes, change the pose for all tools of that type, rerun `fp_check.py` and the review
renders.

### Framing rules (checked by `fp_check.py` "frame")

- The hand reads clearly in every hold: at least 35 % of the hand's own pixels stay visible in front of the tool (ID-mask
  renders at 16:9 and 3440x1440). Knuckles, strap and some fingers show; the cuff and sleeve leave the bottom-right edge.
- The held tool covers 3-25 % of the screen and sits in the bottom-right quarter (pointing tools) or the upper-right quarter
  (swing tools), never over the screen centre.
- REST is low and unobtrusive: a relaxed hand (natural cascade, pinky curled most, thumb resting alongside the index) at the
  bottom-right.

### AIM rule (pointing tools, checked by `fp_check.py` "aim")

In HOLD the barrel ray passes through the screen's horizontal centre and 5 % of the screen height above the vertical centre, at
15 m (camera-space point (0, 15, 0.866) in Blender axes; with the fixed viewmodel FOV it is the same point at 16:9 and
3440x1440). Tolerance 8 deg: Matt's reference framing (2026-12-16) outranks exact convergence, and HOLD meets the rule to about 7 deg. Every pointing tool glb has an `aim` node at the muzzle whose -Z (glTF) is the barrel direction.
The rule is met through the shared HOLD fist and the tool's grip geometry (handle rake, trigger and grip placement), plus at most
a +-10 deg yaw tweak about the handle axis, which does not tilt the handle in the fist. Never bend the wrist past its limits to
aim. The Warden pistol grips are raked 20 deg (bottom forward) for this; Reclaimer and Grapple meet the rule to 7.2 deg with a
+9.6 deg yaw tweak.

## 4. Grip socket and the tool `grip` node

- The hand has a socket bone `ar_grip_R` at the centre of the closed-fist channel (the axis a handle passes through).
- Every tool glb has a node named `grip`, a direct child of the tool root (`fp_hold`), with the same axes:

| Axis                                                               | glTF | Blender (author the tool like this) |
| ------------------------------------------------------------------ | ---- | ----------------------------------- |
| Up the handle, toward the thumb / index end                        | +Y   | +Z                                  |
| Forward, out of the front of the fist (barrel / knuckle direction) | -Z   | +Y                                  |
| Out of the back of the hand                                        | +X   | +X                                  |

- Extras on `grip`: `grip_type` (`power_cyl` or `pistol`), `grip_diameter_mm`, `hand_pose` (library name), `aim_deg`,
  `standard`, `axes`. Pointing tools also get an `aim` node (muzzle, -Z = barrel).
- Runtime rule (three.js): `toolRoot.matrixWorld = gripR.matrixWorld * inverse(grip.matrix)`, where `grip.matrix` is the node's
  local matrix relative to the tool root. With the root parented to the arm: put the tool root under `ar_grip_R` and set its
  local matrix to `inverse(grip.matrix)`. Verified numerically on the exported files (0.005 mm, 0.0 deg).
- Aim tweak: a tool may rotate up to +-10 deg about the grip origin (`aim` in `TOOLS`, baked into the `grip` node on export).
  Prefer yaw about the handle axis (no clipping); pitch or roll tilts the handle in the fist (the Shovel uses -10 pitch to lean
  the blade forward and still passes the penetration check).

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

Static holds keep the wrist in the band (extension 5..35, ulnar -12..15). Moving strokes (the dig) may use the
comfortable dynamic range (extension -15..25, ulnar 0..30) and must return to the band at rest.

## 8. Automated checks (`fp_check.py`)

`blender -b --factory-startup --python-exit-code 1 --python art/tools/fp_check.py` prints a pass/fail table for REST, REACH,
every HOLD, sampled dig, equip and idle frames, and exits non-zero on any failure.

| Check   | Limit                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| wrist   | extension 5..35 deg, ulnar deviation -12..15 deg (hand vs the IK forearm). Dig frames: dynamic range, extension -15..25, ulnar 0..30 |
| twist   | pronation -40..70 deg from the hinge neutral                                                                                         |
| fingers | joint angles inside the limits above                                                                                                 |
| length  | upper arm and forearm lengths constant within 0.5 mm, wrist reached (no stretching)                                                  |
| offscr  | elbow and shoulder (6 cm spheres) fully off-screen at 16:9 and 3440x1440                                                             |
| onscr   | hand (vertices weighted to hand / fingers) fully on-screen in HOLD at both aspects                                                   |
| near    | nothing visible closer than 0.1 m                                                                                                    |
| pen     | glove penetration into the tool <= 2 mm (ray-parity inside test against the real tool mesh)                                          |
| gap     | contact fingers (power: index..pinky; pistol: middle..pinky) within 4 mm of the tool                                                 |

## 9. Adding a new tool

1. Model the tool in its own root (`fp_hold`). Add a `grip` frame at the centre of the handle where the fist sits, with the
   axes in section 4. Add an entry to `TOOLS` in `fp_viewmodel.py`: file, `grip` (a function returning the frame in tool space),
   `pose`, `grip_type`, `grip_diameter_mm`, `hold` (`"carry"` for swing tools, omit for pointing tools), `aim`, and for
   pointing tools `trigger` and `muzzle` (point, forward). Use `best_aim_yaw()` to get the yaw tweak that meets the AIM rule.
2. Handles: round handles at least 90 mm of wrap where the hand sits (the four-finger span), pistol grips 160 mm long with the
   Warden 20 deg rake and the trigger about 44 mm in front of the grip axis. Keep bulky parts out of the line between the eye and
   the hand (the framing check fails otherwise).
3. Run `fp_build.py` (writes the `grip` node and extras into the tool glb, re-exports the arm with a hold clip if you add one in
   `fp_anim.all_clips`), then `fp_check.py`, then `fp_render.py` and look at `art/previews/fp/review_sheet.jpg` and the side, 3/4 and close-up images.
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

## 11. Decisions and known issues (December 2026)

- Matt chose the hatchet-style Shovel hold (2026-12-16): fist on the canvas wrap, blade beyond the thumb, carried upright in
  HOLD_CARRY; the dig is a chop-and-scoop stroke.
- Matt asked for barrels to point slightly above the screen centre (AIM rule), then for the Planet Crafter arm and tool
  placement of his reference shots, which wins where the two conflict (2026-12-16).
- Fingers were shortened 10 % (natural adult proportions) after Matt's review of the empty hand.
- (2026-12-17) The Reclaimer was redesigned compact (art/tools/gear_reclaimer_compact.py, 24 x 7 cm, same grip and trigger, muzzle at (0, 0.148, 0.05), AIM error 7.1 deg). Its beam is no longer baked into the glb: the game draws it in the world pass from the `aim` node to the target. The note below is about the old model.
- The Reclaimer's large rear cell sits between the eye and the hand, so the hand shows below and beside it rather than fully
  (58 % visible, passes the check). Moving the cell forward on the model would show more glove; that is a look change for Matt.
- REST can show only a sliver of cuff: with a natural wrist the forearm rises steeply, so a hand that is low in the frame puts
  the wrist below the bottom edge.
