"""Closes em qualquer direção para conferir a geometria.

Uso: blender -b arq.blend -P closeups.py -- <saida_dir> <prefixo> <spec.json> [--clay]
spec: {"nome": {"target": [x,y,z], "dir": [x,y,z], "size": m, "w": px, "h": px}}
"""
import json
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out_dir, prefix, spec_path = args[:3]
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
shading = scene.display.shading
shading.light = 'STUDIO' if '--clay' in args else 'FLAT'
shading.color_type = 'SINGLE' if '--clay' in args else 'TEXTURE'
shading.single_color = (0.6, 0.6, 0.6)
shading.show_cavity = '--clay' in args
shading.show_specular_highlight = False
scene.display.render_aa = '16'
scene.view_settings.view_transform = 'Standard'
scene.world = scene.world or bpy.data.worlds.new('w')
scene.world.color = (0.55, 0.55, 0.55)
for o in scene.objects:
    if o.type == 'ARMATURE':
        o.hide_render = True

cam_data = bpy.data.cameras.new('closeup')
cam_data.type = 'ORTHO'
cam = bpy.data.objects.new('closeup', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
os.makedirs(out_dir, exist_ok=True)

with open(spec_path, encoding='utf-8') as handle:
    spec = json.load(handle)
for name, view in spec.items():
    target, direction = Vector(view['target']), Vector(view['dir']).normalized()
    cam.location = target + direction * 3
    cam.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    cam_data.ortho_scale = view['size']
    scene.render.resolution_x, scene.render.resolution_y = view.get('w', 1000), view.get('h', 1000)
    scene.render.filepath = os.path.join(out_dir, f'{prefix}_{name}.png')
    bpy.ops.render.render(write_still=True)
