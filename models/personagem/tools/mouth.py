"""Abre o corte dos lábios e cria o interior da boca com dentes, para o maxilar poder abrir.

Marca cada vértice no atributo "boca": 1 lábio/interior de cima, -1 de baixo, 0 o resto.

Uso: blender -b pintado.blend -P mouth.py -- <saida.blend>
"""
import sys

import bmesh
import bpy
from mathutils import Vector

out = sys.argv[sys.argv.index('--') + 1]
body = bpy.data.objects['corpo']
mesh = body.data
X0, X1, LINE_Z = -0.0215, 0.0185, 1.5300


def bend(x):
    """Quanto a linha dos lábios desce em direção aos cantos."""
    return 0.0022 * ((x + 0.0015) / 0.022) ** 2


def material(name, colour):
    """Material liso para o interior da boca."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*colour, 1)
    bsdf.inputs['Roughness'].default_value = 0.9
    mat.diffuse_color = (*colour, 1)
    mat.roughness = 0.9
    mesh.materials.append(mat)
    return len(mesh.materials) - 1


cavity_mat = material('boca', (0.030, 0.006, 0.006))
teeth_mat = material('dentes', (0.50, 0.45, 0.38))

bm = bmesh.new()
bm.from_mesh(mesh)
side = bm.verts.layers.int.new('boca')


def near_mouth(co):
    """Região da frente da boca."""
    return -0.033 < co.x < 0.030 and 1.512 < co.z < 1.548 and co.y < -0.06


# endireita a linha curva, corta por um plano e devolve a curva
for v in bm.verts:
    if near_mouth(v.co):
        v.co.z += bend(v.co.x)
for x in (X0, X1):
    faces = [f for f in bm.faces if near_mouth(f.calc_center_median())]
    geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-5)
faces = [f for f in bm.faces if near_mouth(f.calc_center_median())]
geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, LINE_Z), plane_no=(0, 0, 1), dist=1e-5)


def on_line(edge):
    """Aresta do corte entre os dois cantos."""
    return all(abs(v.co.z - LINE_Z) < 2e-5 and X0 - 1e-4 < v.co.x < X1 + 1e-4 and v.co.y < -0.06
               for v in edge.verts)


cut = [e for e in bm.edges if on_line(e)]
bmesh.ops.split_edges(bm, edges=cut)


def chain(above):
    """Vértices de uma das margens do corte, da esquerda para a direita."""
    verts = set()
    for e in bm.edges:
        if e.is_boundary and on_line(e):
            if (e.link_faces[0].calc_center_median().z > LINE_Z) == above:
                verts.update(e.verts)
    return sorted(verts, key=lambda v: v.co.x)


upper, lower = chain(True), chain(False)
print('BOCA arestas', len(cut), 'cima', len(upper), 'baixo', len(lower))
for v in bm.verts:
    if near_mouth(v.co):
        v.co.z -= bend(v.co.x)
for v in upper[1:-1]:
    v[side] = 1
for v in lower[1:-1]:
    v[side] = -1


def new_vert(co, mark):
    """Vértice novo já marcado."""
    v = bm.verts.new(co)
    v[side] = mark
    return v


def face(verts, index, facing):
    """Face com a normal voltada para `facing`."""
    verts = list(dict.fromkeys(verts))
    if len(verts) < 3:
        return
    f = bm.faces.new(verts)
    f.material_index = index
    f.smooth = True
    f.normal_update()
    if f.normal.dot(Vector(facing)) < 0:
        f.normal_flip()


# interior: céu e chão da boca até uma parede no fundo
back_up = [new_vert(v.co + Vector((0, 0.020, 0.006)), 1) for v in upper]
back_low = [new_vert(v.co + Vector((0, 0.020, -0.011)), -1) for v in lower]
for i in range(len(upper) - 1):
    face([upper[i], upper[i + 1], back_up[i + 1], back_up[i]], cavity_mat, (0, 0, -1))
for i in range(len(lower) - 1):
    face([lower[i], lower[i + 1], back_low[i + 1], back_low[i]], cavity_mat, (0, 0, 1))
wall = back_up + back_low[::-1]
face(wall, cavity_mat, (0, -1, 0))
face([upper[0], back_up[0], back_low[0], lower[0]], cavity_mat, (1, 0, 0))
face([upper[-1], back_up[-1], back_low[-1], lower[-1]], cavity_mat, (-1, 0, 0))


def lip_y(x):
    """Profundidade da linha dos lábios em x."""
    return min(upper, key=lambda v: abs(v.co.x - x)).co.y


# arcadas: ficam escondidas atrás dos lábios com a boca fechada
for mark, top, bottom in ((1, 0.0042, -0.0006), (-1, -0.0022, -0.0068)):
    columns = []
    for k in range(9):
        x = -0.0150 + 0.0270 * k / 8
        y = lip_y(x) + 0.0065 + 0.004 * ((x + 0.0015) / 0.0135) ** 2
        z = LINE_Z - bend(x)
        columns.append((new_vert((x, y, z + top), mark), new_vert((x, y, z + bottom), mark)))
    for (a, b), (c, d) in zip(columns, columns[1:]):
        face([a, c, d, b], teeth_mat, (0, -1, 0))

bm.to_mesh(mesh)
bm.free()
mesh.update()
bpy.ops.wm.save_as_mainfile(filepath=out)
