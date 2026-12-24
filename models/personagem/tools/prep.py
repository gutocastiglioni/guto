"""Importa a base do Tripo, põe de frente para -Y, 1,75 m, pés em z=0, e mede a malha.

Uso: blender -b -P prep.py -- <base.fbx> <saida.blend> <giro_z_graus>
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

src, out, turn = sys.argv[sys.argv.index('--') + 1:]
HEIGHT = 1.75

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.view_layer.objects.active

world = body.matrix_world.copy()
body.parent = None
body.data.transform(Matrix.Rotation(math.radians(float(turn)), 4, 'Z') @ world)
body.matrix_world = Matrix.Identity(4)
for o in list(bpy.context.scene.objects):
    if o is not body:
        bpy.data.objects.remove(o)

co = [v.co for v in body.data.vertices]
lo = Vector([min(c[i] for c in co) for i in range(3)])
hi = Vector([max(c[i] for c in co) for i in range(3)])
scale = HEIGHT / (hi.z - lo.z)
offset = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
body.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-offset))
body.name = body.data.name = 'corpo'


def report(label):
    """Imprime contagens de topologia e as ilhas soltas."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    seen, islands = set(), []
    for start in bm.verts:
        if start.index in seen:
            continue
        stack, island = [start], []
        seen.add(start.index)
        while stack:
            v = stack.pop()
            island.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w.index not in seen:
                    seen.add(w.index)
                    stack.append(w)
        islands.append(island)
    islands.sort(key=len, reverse=True)
    print(label, 'verts', len(bm.verts), 'faces', len(bm.faces),
          'borda', sum(e.is_boundary for e in bm.edges),
          'nao_manifold', sum(len(e.link_faces) > 2 for e in bm.edges),
          'ilhas', len(islands))
    for island in islands[:12]:
        c = sum((v.co for v in island), Vector()) / len(island)
        print('  ilha', len(island), tuple(round(x, 3) for x in c))
    bm.free()


report('IMPORTADO')
print('MATERIAIS', [m.name for m in body.data.materials], 'UV', len(body.data.uv_layers))
print('IMAGENS', [(i.name, tuple(i.size)) for i in bpy.data.images])
print('DIM', tuple(round(d, 3) for d in body.dimensions))
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=out)
