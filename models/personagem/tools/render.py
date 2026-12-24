"""Folha de conferência do personagem: renderiza vistas de um .blend/.fbx/.glb.

Uso: blender -b [arquivo.blend] -P render.py -- <saida_dir> <prefixo> [--import arquivo] [--clay] [--views a,b]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out_dir, prefix = args[0], args[1]
opts = args[2:]


def opt(name, default=None):
    """Valor da opção `name` na linha de comando."""
    return opts[opts.index(name) + 1] if name in opts else default


source = opt('--import')
if source:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if source.lower().endswith('.fbx'):
        bpy.ops.import_scene.fbx(filepath=source)
    else:
        bpy.ops.import_scene.gltf(filepath=source)

scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render]
corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
lo = Vector([min(c[i] for c in corners) for i in range(3)])
hi = Vector([max(c[i] for c in corners) for i in range(3)])
size, mid = hi - lo, (hi + lo) / 2
h = size.z

scene.render.engine = 'BLENDER_WORKBENCH'
shading = scene.display.shading
shading.light = 'STUDIO'
shading.show_specular_highlight = False
shading.color_type = 'SINGLE' if '--clay' in opts else 'TEXTURE'
shading.single_color = (0.6, 0.6, 0.6)
scene.display.render_aa = '16'
scene.view_settings.view_transform = 'Standard'
scene.world = scene.world or bpy.data.worlds.new('w')
scene.world.color = (0.55, 0.55, 0.55)

cam_data = bpy.data.cameras.new('check')
cam_data.type = 'ORTHO'
cam = bpy.data.objects.new('check', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam

# nome: (ângulo em torno de z, alvo, altura enquadrada, largura px, altura px)
top = Vector((mid.x, mid.y, hi.z))
VIEWS = {
    'front': (0, mid, max(h, size.x) * 1.06, 1400, 1400),
    'back': (180, mid, max(h, size.x) * 1.06, 1400, 1400),
    'side': (90, mid, h * 1.06, 900, 1400),
    'quarter': (35, mid, h * 1.1, 1200, 1400),
    'face': (0, top - Vector((0, 0, h * 0.09)), h * 0.2, 1000, 1000),
    'face34': (40, top - Vector((0, 0, h * 0.09)), h * 0.22, 1000, 1000),
    'hand': (0, Vector((hi.x - size.x * 0.07, mid.y, lo.z + h * 0.81)), h * 0.17, 1000, 800),
    'torso': (0, Vector((mid.x, mid.y, lo.z + h * 0.66)), h * 0.42, 1000, 1100),
    'legs': (0, Vector((mid.x, mid.y, lo.z + h * 0.17)), h * 0.38, 1000, 1000),
}
wanted = opt('--views', 'front,back,side,face,hand,legs').split(',')
os.makedirs(out_dir, exist_ok=True)
for name in wanted:
    angle, target, framed, w, hh = VIEWS[name]
    a = math.radians(angle)
    direction = Vector((math.sin(a), -math.cos(a), 0))
    cam.location = target + direction * h * 4
    cam.rotation_euler = (math.radians(90), 0, a)
    cam_data.ortho_scale = framed * max(1.0, w / hh)
    scene.render.resolution_x, scene.render.resolution_y = w, hh
    scene.render.filepath = os.path.join(out_dir, f'{prefix}_{name}.png')
    bpy.ops.render.render(write_still=True)
print('BBOX', tuple(round(v, 3) for v in lo), tuple(round(v, 3) for v in hi))
