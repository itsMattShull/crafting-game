#!/bin/sh
# Full bake of one or more Drowned City buildings, then shrink textures, meshopt-pack and copy into public/.
#   BPY=python ./dc_bake.sh ferry station    (needs: npm i --no-save @gltf-transform/core@4
#                                             @gltf-transform/extensions@4 meshoptimizer)
set -e
cd "$(dirname "$0")/../.."
BPY=${BPY:-python}
for n in "$@"; do
  $BPY "art/tools/dc_$n.py" > "/tmp/dc_$n.full.log" 2>&1
  grep "^DC_" "/tmp/dc_$n.full.log"
  out="public/models/landmarks/dc_$n.glb"
  cp "art/export/dc_$n.glb" "$out"
  # roughness/AO maps and the insides' normal maps at half size: nothing shows, and far less graphics memory
  SMALL='_orm|int_normal|props_normal' MAX_SIZE=${MAX_SIZE:-2048} python3 tools/shrink_glb_textures.py "$out"
  node tools/pack_glb.mjs "$out"
  ls -l "$out"
done
