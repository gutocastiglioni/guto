"""Polimento: reduz a base densa (QEM) e suaviza o serrilhado sem mudar a forma.

Uso: blender -b base.blend -P polish.py -- <saida.blend> <razao> <angulo_quina_graus>
Mede o desvio do resultado em relação à base densa (mm).
"""
import math
import sys

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

out, ratio, angle = sys.argv[sys.argv.index('--') + 1:]
body = bpy.data.objects['corpo']
bpy.context.view_layer.objects.active = body
body.select_set(True)

dense = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())

bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.mode_set(mode='OBJECT')


def is_head(co):
    """Cabeça e cabelo."""
    return co.z > 1.47 and abs(co.x) < 0.2


def is_hand(co):
    """Mãos (ponta dos braços em T)."""
    return abs(co.x) > 0.61


def reduce(region, keep):
    """Colapsa (QEM) só os vértices da região, até a fração `keep`."""
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(body.data)
    bpy.context.tool_settings.mesh_select_mode = (True, False, False)
    for v in bm.verts:
        v.select = region(v.co)
    bm.select_flush_mode()
    bmesh.update_edit_mesh(body.data)
    bpy.ops.mesh.decimate(ratio=keep)
    bpy.ops.object.mode_set(mode='OBJECT')


ratio = float(ratio)
reduce(is_head, min(1.0, ratio * 1.8))
reduce(is_hand, min(1.0, ratio * 1.5))
reduce(lambda co: not is_head(co) and not is_hand(co), ratio)

bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(body.data)
bm.free()

mesh = body.data
for polygon in mesh.polygons:
    polygon.use_smooth = True
mesh.set_sharp_from_angle(angle=math.radians(float(angle)))

distances = sorted(dense.find_nearest(v.co)[3] * 1000 for v in mesh.vertices)
n = len(distances)
print('POLIDO faces', len(mesh.polygons), 'verts', n,
      'desvio_mm mediana %.2f p99 %.2f max %.2f' % (distances[n // 2], distances[int(n * .99)], distances[-1]))
bpy.ops.wm.save_as_mainfile(filepath=out)
