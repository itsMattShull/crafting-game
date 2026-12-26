#!/bin/sh
# Full bake of one or more Frost Spine landmarks, then shrink textures, meshopt-pack and copy into public/.
#   BPY=python ./fs_bake.sh mast works        (needs: npm i --no-save @gltf-transform/core@4
#                                              @gltf-transform/extensions@4 meshoptimizer)
set -e
cd "$(dirname "$0")/../.."
BPY=${BPY:-python}
for n in "$@"; do
  $BPY "art/tools/fs_$n.py" > "/tmp/fs_$n.full.log" 2>&1
  grep "^FS_" "/tmp/fs_$n.full.log"
  out="public/models/landmarks/fs_$n.glb"
  cp "art/export/fs_$n.glb" "$out"
  # roughness/AO maps and the insides' normal maps at half size: nothing shows, and far less graphics memory
  SMALL='_orm|int_normal|props_normal' MAX_SIZE=${MAX_SIZE:-2048} python3 tools/shrink_glb_textures.py "$out"
  node tools/pack_glb.mjs "$out"
  ls -l "$out"
done
