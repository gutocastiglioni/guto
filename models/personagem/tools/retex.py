"""Repinta rosto (projetando a foto) e logos (decalques) na textura da malha polida.

Uso: blender -b polido.blend -P retex.py -- <saida.blend> <frente.jpg> <pasta_decalques> <textura.png>
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

out, photo_path, decal_dir, tex_path = sys.argv[sys.argv.index('--') + 1:]
body = bpy.data.objects['corpo']
mesh = body.data
image = next(i for i in bpy.data.images if i.size[0] >= 1024)
W, H = image.size
tex = np.empty(W * H * 4, dtype=np.float32)
image.pixels.foreach_get(tex)
tex = tex.reshape(H, W, 4)

mesh.calc_loop_triangles()
uv = np.array([d.uv for d in mesh.uv_layers.active.data], dtype=np.float64)
co = np.array([v.co for v in mesh.vertices], dtype=np.float64)
nrm = np.array([v.normal for v in mesh.vertices], dtype=np.float64)
tri_v = np.array([t.vertices for t in mesh.loop_triangles])
tri_l = np.array([t.loops for t in mesh.loop_triangles])
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())


def covered_texels():
    """Texels que ficam dentro de algum triângulo: a folga de um vizinho não pode pintar por cima deles."""
    inside_any = np.zeros((H, W), bool)
    for t in range(len(tri_l)):
        q = uv[tri_l[t]] * (W, H) - 0.5
        a, b, c = q
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        lo = np.clip(np.floor(q.min(0)).astype(int), 0, (W - 1, H - 1))
        hi = np.clip(np.ceil(q.max(0)).astype(int), 0, (W - 1, H - 1))
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        inside = np.ones(gx.shape, bool)
        for i in range(3):
            p, r = q[(i + 1) % 3], q[(i + 2) % 3]
            inside &= ((r[0] - p[0]) * (gy - p[1]) - (r[1] - p[1]) * (gx - p[0])) / area >= 0
        inside_any[gy[inside], gx[inside]] = True
    return inside_any


COVERED = covered_texels()


def texels(box_min, box_max, only=None):
    """Texels dos triângulos que tocam a caixa (e estão em `only`): índices (linha, coluna), posição 3D e normal."""
    pts = co[tri_v]
    inside = np.all(pts.max(1) >= box_min, 1) & np.all(pts.min(1) <= box_max, 1)
    if only is not None:
        inside &= only
    rows, cols, pos, normal = [], [], [], []
    for t in np.nonzero(inside)[0]:
        q = uv[tri_l[t]] * (W, H) - 0.5
        a, b, c = q
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        lo = np.floor(q.min(0) - 2).astype(int)
        hi = np.ceil(q.max(0) + 2).astype(int)
        gx, gy = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], W - 1) + 1),
                             np.arange(max(lo[1], 0), min(hi[1], H - 1) + 1))
        bary = []
        near = np.ones(gx.shape, bool)
        for i in range(3):
            p, r = q[(i + 1) % 3], q[(i + 2) % 3]
            edge = (r[0] - p[0]) * (gy - p[1]) - (r[1] - p[1]) * (gx - p[0])
            w = edge / area
            near &= w * abs(area) / max(np.linalg.norm(r - p), 1e-9) > -1.5
            bary.append(w)
        near &= (np.min(bary, axis=0) >= 0) | ~COVERED[gy, gx]
        if not near.any():
            continue
        w = np.stack([b_[near] for b_ in bary], 1)
        w = np.clip(w, 0, 1)
        w /= w.sum(1, keepdims=True)
        rows.append(gy[near])
        cols.append(gx[near])
        pos.append(w @ co[tri_v[t]])
        normal.append(w @ nrm[tri_v[t]])
    rows, cols = np.concatenate(rows), np.concatenate(cols)
    pos, normal = np.concatenate(pos), np.concatenate(normal)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-12
    return rows, cols, pos, normal


def smooth(lo, hi, x):
    """Rampa suave 0→1 entre lo e hi."""
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def visible(pos, mask, toward, skip=0.003):
    """Quais pontos (dos marcados) não têm nada na frente na direção `toward`, a partir de `skip` metros."""
    result = np.zeros(len(pos), bool)
    direction = Vector(toward)
    for i in np.nonzero(mask)[0]:
        origin = Vector(pos[i]) + direction * skip
        result[i] = bvh.ray_cast(origin, direction)[0] is None
    return result


def sample(img, x, y):
    """Amostra bilinear; x, y em pixels com origem no canto superior esquerdo."""
    h, w = img.shape[:2]
    y = h - 1 - y
    x0 = np.clip(np.floor(x).astype(int), 0, w - 2)
    y0 = np.clip(np.floor(y).astype(int), 0, h - 2)
    fx = np.clip(x - x0, 0, 1)[:, None]
    fy = np.clip(y - y0, 0, 1)[:, None]
    top = img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx
    bottom = img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx
    return top * (1 - fy) + bottom * fy


def load(path):
    """Imagem em disco como array (linha 0 = base)."""
    img = bpy.data.images.load(path)
    w, h = img.size
    data = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(data)
    bpy.data.images.remove(img)
    return data.reshape(h, w, 4)


def paint_face():
    """Projeta o rosto da foto de frente, casando o tom com a textura atual."""
    # pontos medidos: (pixel no close do modelo) ↔ (pixel no recorte 5x da foto)
    pairs = [((365, 512), (345, 425)), ((622, 513), (665, 428)), ((455, 688), (462, 610)),
             ((545, 688), (540, 610)), ((492, 777), (497, 750)), ((407, 775), (397, 746)),
             ((577, 775), (598, 746)), ((490, 962), (497, 935)), ((455, 468), (445, 368)),
             ((540, 468), (558, 370))]
    A = np.array([[(m[0] - 500) * 0.00024, 1.60 - (m[1] - 500) * 0.00024, 1] for m, _ in pairs])
    B = np.array([[650 + p[0] / 5, 200 + p[1] / 5] for _, p in pairs])
    M = np.linalg.lstsq(A, B, rcond=None)[0]
    print('ROSTO erro_px max %.2f' % np.abs(A @ M - B).max())

    rows, cols, pos, normal = texels(np.array([-0.09, -0.2, 1.46]), np.array([0.09, 0.02, 1.65]))
    ellipse = np.sqrt((pos[:, 0] / 0.064) ** 2 + ((pos[:, 2] - 1.549) / 0.076) ** 2)
    # nos olhos a pálpebra tapa e inclina parte do globo: sem isso sobra um traço escuro da textura antiga
    eyes = (np.abs(pos[:, 2] - 1.594) < 0.009) & (np.abs(np.abs(pos[:, 0]) - 0.031) < 0.017)
    facing = np.where(eyes, 1.0, smooth(0.15, 0.55, -normal[:, 1]))
    weight = (1 - smooth(0.78, 1.08, ellipse)) * facing
    seen = visible(pos, (weight > 0.01) & ~eyes, (0, -1, 0))
    seen |= visible(pos, (weight > 0.01) & eyes, (0, -1, 0), skip=0.008)
    weight *= seen
    use = weight > 0.01
    rows, cols, pos, weight = rows[use], cols[use], pos[use], weight[use]
    xy = np.c_[pos[:, 0], pos[:, 2], np.ones(len(pos))] @ M
    colour = sample(load(photo_path), xy[:, 0], xy[:, 1])[:, :3]
    current = tex[rows, cols, :3]
    core = weight > 0.6
    gain = np.clip(current[core].mean(0) / colour[core].mean(0), 0.7, 1.15)
    gain = 1 + (gain - 1) * 0.6
    print('ROSTO ganho', gain.round(3), 'texels', len(rows))
    tex[rows, cols, :3] = current * (1 - weight[:, None]) + np.clip(colour * gain, 0, 1) * weight[:, None]


def lum(rgb):
    """Luminância aproximada."""
    return rgb @ np.array([0.3, 0.6, 0.1])


def erase_light(rows, cols, where):
    """Apaga o logo antigo (claro sobre tecido escuro) com a cor mediana do tecido."""
    current = tex[rows[where], cols[where], :3]
    light = lum(current)
    cloth = np.median(current[light < np.median(light) * 1.3], axis=0)
    mix = smooth(lum(cloth) + 0.04, lum(cloth) + 0.10, light)[:, None]
    tex[rows[where], cols[where], :3] = current * (1 - mix) + cloth * mix


def put(rows, cols, decal, u, v, alpha):
    """Cola o decalque nas coordenadas (u, v) em 0..1, com v de cima para baixo."""
    inside = (u >= 0) & (u <= 1) & (v >= 0) & (v <= 1)
    h, w = decal.shape[:2]
    rgba = sample(decal, u[inside] * (w - 1), v[inside] * (h - 1))
    a = (rgba[:, 3] * alpha[inside])[:, None]
    r, c = rows[inside], cols[inside]
    tex[r, c, :3] = tex[r, c, :3] * (1 - a) + rgba[:, :3] * a


def paint_flat(name, x0, x1, z0, z1, erase, y_max=0.0):
    """Decalque plano visto de frente, na caixa x0..x1 × z0..z1."""
    pad = 0.006
    rows, cols, pos, normal = texels(np.array([x0 - pad, -0.25, z0 - pad]), np.array([x1 + pad, y_max, z1 + pad]))
    front = (-normal[:, 1] > 0.1) & (pos[:, 1] < y_max)
    box = front & (pos[:, 0] > x0 - pad) & (pos[:, 0] < x1 + pad) & (pos[:, 2] > z0 - pad) & (pos[:, 2] < z1 + pad)
    rows, cols, pos = rows[box], cols[box], pos[box]
    if erase:
        erase_light(rows, cols, np.ones(len(rows), bool))
    decal = load(os.path.join(decal_dir, name))
    put(rows, cols, decal, (pos[:, 0] - x0) / (x1 - x0), (z1 - pos[:, 2]) / (z1 - z0), np.ones(len(rows)))


def paint_socks():
    """Duas marcas na frente e duas atrás de cada meia, enroladas no cilindro."""
    decal = load(os.path.join(decal_dir, 'vans.png'))
    z0, z1, arc = 0.281, 0.308, math.radians(70)
    for side in (1, -1):
        ring = co[(co[:, 0] * side > 0) & (co[:, 2] > 0.26) & (co[:, 2] < 0.33)]
        cx, cy = (ring[:, :2].max(0) + ring[:, :2].min(0)) / 2
        lo = np.array([ring[:, 0].min() - 0.01, ring[:, 1].min() - 0.01, z0 - 0.015])
        hi = np.array([ring[:, 0].max() + 0.01, ring[:, 1].max() + 0.01, z1 + 0.015])
        rows, cols, pos, _ = texels(lo, hi)
        band = (pos[:, 0] * side > 0) & (pos[:, 2] > z0 - 0.009) & (pos[:, 2] < z1 + 0.009)
        rows, cols, pos = rows[band], cols[band], pos[band]
        erase_light(rows, cols, np.ones(len(rows), bool))
        theta = np.arctan2(pos[:, 0] - cx, -(pos[:, 1] - cy))
        for centre in (-52, 52, -128, 128):
            delta = np.angle(np.exp(1j * (theta - math.radians(centre))))
            put(rows, cols, decal, delta / arc + 0.5, (z1 - pos[:, 2]) / (z1 - z0), np.ones(len(rows)))
        print('MEIA', side, 'eixo', round(float(cx), 3), round(float(cy), 3))


def paint_cuffs():
    """Boca das mangas: tecido até o fundo da abertura e pele lisa no braço, divididos na aresta da malha."""
    # perfil medido: manga com raio acima de 0.052, funil de x 0.285 a 0.30, braço com raio até 0.05
    corners = co[tri_v]
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    face /= np.linalg.norm(face, axis=1, keepdims=True) + 1e-12
    radius = np.hypot(corners[:, :, 1] - 0.023, corners[:, :, 2] - 1.388)
    for side in (1, -1):
        lo = np.array([min(side * 0.27, side * 0.34), -0.08, 1.30])
        hi = np.array([max(side * 0.27, side * 0.34), 0.12, 1.47])
        opening = (face[:, 0] * side > 0.45) & (radius.max(1) < 0.072)
        sleeve = ~opening & (radius.min(1) > 0.052)
        arm = ~opening & ~sleeve & (radius.max(1) <= 0.054)

        rows, cols, pos, _ = texels(lo, hi, sleeve)
        rim = (pos[:, 0] * side > 0.27) & (pos[:, 0] * side < 0.302)
        rows, cols = rows[rim], cols[rim]
        current = tex[rows, cols, :3]
        cloth = np.median(current, axis=0)
        mix = smooth(lum(cloth) + 0.03, lum(cloth) + 0.08, lum(current))[:, None]
        tex[rows, cols, :3] = current * (1 - mix) + cloth * mix

        rows, cols, pos, _ = texels(lo, hi, arm)
        along = pos[:, 0] * side
        theta = np.arctan2(pos[:, 2] - 1.388, pos[:, 1] - 0.023)
        ring = (along > 0.322) & (along < 0.34)
        edges = np.linspace(-math.pi, math.pi, 25)
        tone = np.array([np.median(tex[rows[s], cols[s], :3], axis=0) for s in
                         (ring & (theta >= a) & (theta < b) for a, b in zip(edges[:-1], edges[1:]))])
        centres = (edges[1:] + edges[:-1]) / 2
        skin = np.stack([np.interp(theta, centres, tone[:, k], period=2 * math.pi) for k in range(3)], 1)
        skin *= (0.84 + 0.16 * smooth(0.286, 0.305, along))[:, None]
        weight = ((1 - smooth(0.312, 0.325, along)) * (along > 0.27))[:, None]
        tex[rows, cols, :3] = tex[rows, cols, :3] * (1 - weight) + skin * weight

        rows, cols, pos, _ = texels(lo, hi, opening)
        along = pos[:, 0] * side
        inside = (along > 0.27) & (along < 0.31)
        shade = 0.75 + 0.25 * smooth(0.288, 0.297, along[inside])
        tex[rows[inside], cols[inside], :3] = cloth * shade[:, None]
        print('MANGA', side, 'faces', int((opening & (corners[:, :, 0].mean(1) * side > 0.27)
                                           & (corners[:, :, 0].mean(1) * side < 0.31)).sum()))


def paint_collar():
    """Refaz a divisa pele/gola numa curva lisa (a original é serrilhada)."""
    rows, cols, pos, _ = texels(np.array([-0.11, -0.12, 1.40]), np.array([0.11, 0.12, 1.497]))
    theta = np.arctan2(pos[:, 0], -(pos[:, 1] - 0.015))
    near = ((np.hypot(pos[:, 0], pos[:, 1] - 0.015) < 0.092) & (pos[:, 2] > 1.40)
            & (pos[:, 2] < 1.487) & (np.abs(theta) < math.radians(115)))
    rows, cols, pos, theta = rows[near], cols[near], pos[near], theta[near]
    light = lum(tex[rows, cols, :3])
    dark = light < 0.17
    edges = np.linspace(-math.radians(115), math.radians(115), 33)
    centres = (edges[1:] + edges[:-1]) / 2
    height = np.full(len(centres), np.nan)
    for i in range(len(centres)):
        inside = dark & (theta >= edges[i]) & (theta < edges[i + 1])
        if inside.sum() > 30:
            height[i] = np.percentile(pos[inside, 2], 86)
    good = ~np.isnan(height)
    height = np.interp(centres, centres[good], height[good])
    padded = np.pad(height, 3, mode='edge')
    height = np.convolve(padded, np.ones(7) / 7, mode='valid')
    edge = np.interp(theta, centres, height)
    cloth = np.median(tex[rows[dark], cols[dark], :3], axis=0)
    below = smooth(-0.0012, 0.0012, edge - pos[:, 2])[:, None]
    tex[rows, cols, :3] = tex[rows, cols, :3] * (1 - below) + cloth * below
    print('GOLA z %.3f..%.3f' % (height.min(), height.max()), 'texels', len(rows))


paint_face()
paint_cuffs()
paint_collar()
paint_flat('adidas.png', 0.128, 0.177, 0.605, 0.649, erase=True)
paint_socks()

image.pixels.foreach_set(tex.ravel())
image.filepath_raw = tex_path
image.file_format = 'PNG'
image.save()
# o pacote antigo (JPG do FBX) sobrevive a image.pack(): troca por uma imagem nova
painted = bpy.data.images.load(tex_path)
painted.pack()
for material in mesh.materials:
    for node in material.node_tree.nodes:
        if node.type == 'TEX_IMAGE':
            node.image = painted
bpy.data.images.remove(image)
painted.name = 'personagem_basecolor'
bpy.ops.wm.save_as_mainfile(filepath=out)
