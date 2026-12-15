"""Headless export of the rigged first-person arm (art/export/gear_fp_arm.glb): arm_rest, arm_relaxed, arm_reach, arm_grip_reclaimer, arm_grip_grapple,
arm_grip_shovel (new) and arm_dig_shovel (new, 3 s dig loop).  blender -b --factory-startup --python char_arm_export.py"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy
ns = {"__name__": "char_rig_ns"}
exec(open(os.path.join(HERE, "char_rig.py")).read(), ns)
def _new_scene(name):                       # no window/UI in -b mode: reuse the one scene
    sc = bpy.context.scene; sc.name = name
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
    col = bpy.data.collections.new(name); sc.collection.children.link(col)
    return sc, col
ns["new_scene"] = _new_scene
print("ARM_EXPORT", ns["export_arm"]())
