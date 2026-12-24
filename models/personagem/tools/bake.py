"""Abre UV nova na malha reduzida e assa nela a cor da base densa.

A redução estica a UV antiga (manchas em estrela); o bake devolve a textura sem distorção.

Uso: blender -b polido.blend -P bake.py -- <base.blend> <saida.blend> <textura.png>
"""
import math
import sys

import bmesh
import bpy
import numpy as np

base_path, out, tex_path = sys.argv[sys.argv.index('--') + 1:]
SIZE = 4096

low = bpy.data.objects['corpo']
with bpy.data.libraries.load(base_path, link=False) as (src, dst):
    dst.objects = ['corpo']
dense = dst.objects[0]
dense.name = 'denso'
bpy.context.scene.collection.objects.link(dense)

mesh = low.data
while mesh.uv_layers:
    mesh.uv_layers.remove(mesh.uv_layers[0])
mesh.uv_layers.new(name='UVMap')

bpy.ops.object.select_all(action='DESELECT')
low.select_set(True)
bpy.context.view_layer.objects.active = low


def select_faces(predicate):
    """Seleciona em edição as faces cujo centro satisfaz o predicado."""
    bm = bmesh.from_edit_mesh(mesh)
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    for face in bm.faces:
        face.select_set(predicate(face.calc_center_median()))
    bmesh.update_edit_mesh(mesh)


def is_head(c):
    """Rosto e cabelo ganham mais resolução."""
    return c.z > 1.47 and abs(c.x) < 0.2


bpy.ops.object.mode_set(mode='EDIT')
for predicate in (is_head, lambda c: not is_head(c)):
    select_faces(predicate)
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.001)

bm = bmesh.from_edit_mesh(mesh)
layer = bm.loops.layers.uv.active


def density(faces):
    """Raiz da razão área UV / área 3D."""
    uv_area = 0.0
    for f in faces:
        p = [loop[layer].uv for loop in f.loops]
        uv_area += abs(sum(p[i].x * p[i - 1].y - p[i - 1].x * p[i].y for i in range(len(p)))) / 2
    return math.sqrt(uv_area / sum(f.calc_area() for f in faces))


head = [f for f in bm.faces if is_head(f.calc_center_median())]
rest = [f for f in bm.faces if not is_head(f.calc_center_median())]
factor = 1.8 * density(rest) / density(head)
for f in head:
    for loop in f.loops:
        loop[layer].uv *= factor
bmesh.update_edit_mesh(mesh)
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
bpy.ops.object.mode_set(mode='OBJECT')

# material de origem: a cor da textura sai como emissão (sem luz no bake)
source = dense.data.materials[0]
tree = source.node_tree
tex_node = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
emission = tree.nodes.new('ShaderNodeEmission')
output = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
tree.links.new(emission.outputs['Emission'], output.inputs['Surface'])

image = bpy.data.images.new('personagem_basecolor', SIZE, SIZE, alpha=False)
material = bpy.data.materials.new('personagem')
material.use_nodes = True
nodes = material.node_tree.nodes
target = nodes.new('ShaderNodeTexImage')
target.image = image
bsdf = nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.85
bsdf.inputs['Metallic'].default_value = 0.0
material.roughness = 0.85
mesh.materials.clear()
mesh.materials.append(material)
for polygon in mesh.polygons:
    polygon.material_index = 0
nodes.active = target

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 4
dense.select_set(True)
bpy.context.view_layer.objects.active = low


def bake_into(picture, extrusion, reach):
    """Assa a emissão da base densa na imagem dada."""
    target.image = picture
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=extrusion,
                        max_ray_distance=reach, margin=8, margin_type='EXTEND')


def pixels(picture):
    """Pixels da imagem como array (linha, coluna, RGBA)."""
    data = np.empty(SIZE * SIZE * 4, dtype=np.float32)
    picture.pixels.foreach_get(data)
    return data.reshape(SIZE, SIZE, 4)


def tri_texels(tri, pad):
    """(linhas, colunas) dos texels do triângulo na UV, com folga de `pad` pixels."""
    layer_uv = mesh.uv_layers.active.data
    q = np.array([layer_uv[i].uv for i in tri.loops]) * SIZE - 0.5
    a, b, c = q
    area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(area) < 1e-9:
        return np.empty(0, int), np.empty(0, int)
    lo = np.clip(np.floor(q.min(0) - pad).astype(int), 0, SIZE - 1)
    hi = np.clip(np.ceil(q.max(0) + pad).astype(int), 0, SIZE - 1)
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    near = np.ones(gx.shape, bool)
    for i in range(3):
        p, r = q[(i + 1) % 3], q[(i + 2) % 3]
        edge = (r[0] - p[0]) * (gy - p[1]) - (r[1] - p[1]) * (gx - p[0])
        near &= edge / area * abs(area) / max(np.linalg.norm(r - p), 1e-9) > -pad
    return gy[near], gx[near]


def used_texels():
    """Máscara dos texels cobertos pela UV da malha, com 8 px de folga."""
    mesh.calc_loop_triangles()
    used = np.zeros((SIZE, SIZE), bool)
    for tri in mesh.loop_triangles:
        used[tri_texels(tri, 0.75)] = True
    for _ in range(8):
        used |= np.roll(used, 1, 0) | np.roll(used, -1, 0) | np.roll(used, 1, 1) | np.roll(used, -1, 1)
    return used


def paint_slivers(color):
    """Lascas que ficaram sem cor nenhuma (pretas) recebem a cor dos vizinhos na malha."""
    layer_uv = mesh.uv_layers.active.data
    black = color[..., :3].max(-1) < 0.002
    dead, around = [], {}
    for tri in mesh.loop_triangles:
        q = np.array([layer_uv[i].uv for i in tri.loops])
        centre = q.mean(0)
        cells = [np.clip((pt * SIZE).astype(int), 0, SIZE - 1) for pt in [centre, *((centre + v) / 2 for v in q)]]
        if all(black[c[1], c[0]] for c in cells):
            dead.append(tri)
            continue
        for v in tri.vertices:
            around.setdefault(v, []).append(color[cells[0][1], cells[0][0]].copy())
    for tri in dead:
        near = [c for v in tri.vertices for c in around.get(v, [])]
        if near:
            color[tri_texels(tri, 2.0)] = np.mean(near, axis=0)
    return len(dead)


def fill_misses(color, hit, holes):
    """Preenche onde o raio do bake errou (ficaria preto) com a média dos vizinhos válidos."""
    valid = hit.copy()
    ys, xs = np.nonzero(holes)
    for _ in range(64):
        if not len(ys):
            break
        total = np.zeros((len(ys), 4), np.float32)
        count = np.zeros(len(ys), np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            ny, nx = (ys + dy) % SIZE, (xs + dx) % SIZE
            ok = valid[ny, nx]
            total[ok] += color[ny[ok], nx[ok]]
            count[ok] += 1
        done = count > 0
        color[ys[done], xs[done]] = total[done] / count[done, None]
        valid[ys[done], xs[done]] = True
        ys, xs = ys[~done], xs[~done]
    return len(ys)


mask = bpy.data.images.new('acerto', SIZE, SIZE, alpha=False)


def bake_pass(extrusion, reach):
    """Uma passada: a cor assada e onde o raio acertou (segundo bake em branco puro)."""
    link = tree.links.new(tex_node.outputs['Color'], emission.inputs['Color'])
    bake_into(image, extrusion, reach)
    color = pixels(image)
    tree.links.remove(link)
    emission.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bake_into(mask, extrusion, reach)
    return color, pixels(mask)[..., 0] > 0.5


color, hit = bake_pass(0.0025, 0.006)
# onde o raio curto errou ficaria preto (lascas no modelo): tenta de novo com raio longo
wide, hit_wide = bake_pass(0.008, 0.03)
used = used_texels()
retry = used & ~hit & hit_wide
color[retry] = wide[retry]
hit |= retry
holes = used & ~hit
fill_misses(color, hit, holes)
slivers = paint_slivers(color)
image.pixels.foreach_set(color.ravel())
print('BAKE refeitos', int(retry.sum()), 'lascas', slivers)
target.image = image
bpy.data.images.remove(mask)

material.node_tree.links.new(target.outputs['Color'], bsdf.inputs['Base Color'])
image.filepath_raw = tex_path
image.file_format = 'PNG'
image.save()
image.pack()
bpy.data.objects.remove(dense)
for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
    for item in list(block):
        if item.users == 0:
            block.remove(item)
print('BAKE ok; UVs', [u.name for u in mesh.uv_layers], 'fator_cabeca', round(factor, 2))
bpy.ops.wm.save_as_mainfile(filepath=out)
