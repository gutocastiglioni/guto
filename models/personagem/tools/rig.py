"""Cria o esqueleto, pesa a malha e salva o .blend riggado.

Corpo: calor do Blender; mãos, cabeça, rosto, cabelo, roupa e torções: pesos calculados aqui,
para nenhum osso puxar o que não é dele.

Uso: blender -b pintado.blend -P rig.py -- <saida.blend>
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skeleton as S  # noqa: E402

out = sys.argv[sys.argv.index('--') + 1]
body = bpy.data.objects['corpo']
mesh = body.data
co = np.array([v.co for v in mesh.vertices])
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
N = len(co)

# ---------- cor de cada vértice (para separar cabelo de pele e roupa) ----------
image = next(i for i in bpy.data.images if i.size[0] >= 1024)
W, H = image.size
tex = np.empty(W * H * 4, dtype=np.float32)
image.pixels.foreach_get(tex)
tex = tex.reshape(H, W, 4)[:, :, :3]
colour, count = np.zeros((N, 3)), np.zeros(N)
uv_data = mesh.uv_layers.active.data
for polygon in mesh.polygons:
    uvs = np.array([uv_data[i].uv for i in polygon.loop_indices])
    centre = uvs.mean(0)
    for i, vertex in enumerate(polygon.vertices):
        q = uvs[i] * 0.8 + centre * 0.2
        colour[vertex] += tex[min(int(q[1] * H), H - 1), min(int(q[0] * W), W - 1)]
        count[vertex] += 1
colour /= np.maximum(count, 1)[:, None]
luminance = colour @ np.array([0.3, 0.6, 0.1])

# ---------- esqueleto ----------


def surface_y(x, z):
    """Profundidade da frente do rosto em (x, z)."""
    hit = bvh.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))[0]
    return hit.y if hit else -0.09


face_points = {name: Vector((x, surface_y(x, z), z)) for name, (x, z, _) in S.FACE.items()}

definitions = S.spine() + S.side(1, 'L') + S.side(-1, 'R') + S.cloth() + S.hair()
for name, point in face_points.items():
    parent = 'jaw' if name in S.LOWER_FACE else 'head'
    definitions.append((name, parent, tuple(point + Vector((0, 0.012, 0))), tuple(point + Vector((0, -0.004, 0)))))
for name, centre in S.EYES.items():
    definitions.append((name, 'head', centre, (centre[0], centre[1] - 0.025, centre[2])))

arm_data = bpy.data.armatures.new('esqueleto')
rig = bpy.data.objects.new('esqueleto', arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, parent, head, tail in definitions:
    bone = arm_data.edit_bones.new(name)
    bone.head, bone.tail = head, tail
    if parent:
        bone.parent = arm_data.edit_bones[parent]
        bone.use_connect = False
for bone in arm_data.edit_bones:
    direction = bone.vector.normalized()
    up = Vector((0, -1, 0)) if abs(direction.y) < 0.8 else Vector((0, 0, 1))
    bone.align_roll(up)
bpy.ops.object.mode_set(mode='OBJECT')
segments = {name: (np.array(head, float), np.array(tail, float)) for name, _, head, tail in definitions}

# ---------- pesos de calor só com os ossos principais ----------
MAIN = ['hips', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head']
for tag in 'LR':
    MAIN += [f'{b}_{tag}' for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'toe')]
for bone in arm_data.bones:
    bone.use_deform = bone.name in MAIN
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')

names = [b.name for b in arm_data.bones]
index = {n: i for i, n in enumerate(names)}
weights = np.zeros((N, len(names)))
group_names = [g.name for g in body.vertex_groups]
for vertex in mesh.vertices:
    for g in vertex.groups:
        weights[vertex.index, index[group_names[g.group]]] = g.weight
unweighted = np.nonzero(weights.sum(1) < 1e-4)[0]
print('CALOR vertices_sem_peso', len(unweighted))
for i in unweighted:
    best = min(MAIN, key=lambda n: np.linalg.norm(co[i] - (segments[n][0] + segments[n][1]) / 2))
    weights[i, index[best]] = 1


def smooth(lo, hi, x):
    """Rampa suave 0→1 entre lo e hi."""
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def seg_distance(points, a, b):
    """Distância de cada ponto ao segmento ab e o parâmetro 0..1 da projeção."""
    ab = b - a
    t = np.clip((points - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(points - (a + t[:, None] * ab), axis=1), t


def move(source, target, share):
    """Passa a fração `share` do peso do osso `source` para `target`."""
    amount = weights[:, index[source]] * share
    weights[:, index[source]] -= amount
    weights[:, index[target]] += amount


x, y, z = co[:, 0], co[:, 1], co[:, 2]

# ---------- camiseta não acompanha a coxa ----------
shirt = (z > 0.893) & (np.abs(x) < 0.21) & (luminance < 0.45)
for tag in 'LR':
    move(f'thigh_{tag}', 'hips', np.where(shirt, 1.0, 0.0))

# ---------- cabeça rígida, pescoço em transição ----------
head_w = smooth(1.505, 1.548, z)
is_hair = (z > 1.49) & (luminance < 0.2) & ((y > -0.02) | (z > 1.615) | (np.abs(x) > 0.072))
head_w = np.where(is_hair | (z > 1.56), 1.0, head_w)
head_w *= (np.abs(x) < 0.2)
weights *= (1 - head_w)[:, None]
weights[:, index['head']] += head_w

# ---------- mãos ----------
for sign, tag in ((1, 'L'), (-1, 'R')):
    hand = np.nonzero(x * sign > 0.575)[0]
    pts = co[hand]
    along = pts[:, 0] * sign
    chains = {f: [f'{f}_0{i}_{tag}' for i in (1, 2, 3)] for f in ('index', 'middle', 'ring', 'pinky', 'thumb')}
    dist, param = {}, {}
    for finger, bones in chains.items():
        d = np.stack([seg_distance(pts, *segments[b])[0] for b in bones], 1)
        t = np.stack([seg_distance(pts, *segments[b])[1] for b in bones], 1)
        nearest = d.argmin(1)
        lengths = [np.linalg.norm(segments[b][1] - segments[b][0]) for b in bones]
        start = np.cumsum([0] + lengths[:-1])
        dist[finger] = d.min(1)
        # posição ao longo do dedo (negativa antes da base)
        first = (pts - segments[bones[0]][0]) @ (segments[bones[0]][1] - segments[bones[0]][0]) / lengths[0]
        param[finger] = np.where(first < 0, first, start[nearest] + t[np.arange(len(pts)), nearest] * np.array(lengths)[nearest])
    fingers = list(chains)
    owner = np.stack([dist[f] for f in fingers], 1).argmin(1)
    local = np.zeros((len(hand), len(names)))
    for k, finger in enumerate(fingers):
        mine = owner == k
        s = param[finger][mine]
        bones = chains[finger]
        lengths = [np.linalg.norm(segments[b][1] - segments[b][0]) for b in bones]
        base = f'hand_{tag}' if finger == 'thumb' else f'{finger}_meta_{tag}'
        stops = [0.0, lengths[0], lengths[0] + lengths[1]]
        blend = 0.0085
        r = [smooth(stop - blend, stop + blend, s) for stop in stops]
        rows = np.nonzero(mine)[0]
        local[rows, index[base]] += 1 - r[0]
        local[rows, index[bones[0]]] += r[0] * (1 - r[1])
        local[rows, index[bones[1]]] += r[1] * (1 - r[2])
        local[rows, index[bones[2]]] += r[2]
    # palma: divide o que ficou no metacarpo com a mão
    for finger in ('index', 'middle', 'ring', 'pinky'):
        col = index[f'{finger}_meta_{tag}']
        share = local[:, col] * (1 - 0.6 * smooth(0.625, 0.672, along))
        local[:, col] -= share
        local[:, index[f'hand_{tag}']] += share
    local /= local.sum(1, keepdims=True)
    blend_in = smooth(0.575, 0.615, along)[:, None]
    wrist = np.zeros((len(hand), len(names)))
    wrist[:, index[f'forearm_{tag}']] = 1
    weights[hand] = wrist * (1 - blend_in) + local * blend_in

# ---------- torções de braço e perna ----------
for tag in 'LR':
    _, t = seg_distance(co, *segments[f'upperarm_{tag}'])
    move(f'upperarm_{tag}', f'upperarm_twist_{tag}', smooth(0.35, 0.85, t))
    _, t = seg_distance(co, *segments[f'forearm_{tag}'])
    first, second = smooth(0.2, 0.55, t), smooth(0.6, 0.92, t)
    move(f'forearm_{tag}', f'forearm_twist_01_{tag}', first)
    move(f'forearm_twist_01_{tag}', f'forearm_twist_02_{tag}', second)
    _, t = seg_distance(co, *segments[f'thigh_{tag}'])
    move(f'thigh_{tag}', f'thigh_twist_{tag}', smooth(0.45, 0.9, t))
    _, t = seg_distance(co, *segments[f'shin_{tag}'])
    move(f'shin_{tag}', f'shin_twist_{tag}', smooth(0.45, 0.9, t))


def lend(target, amount):
    """Osso secundário pega a fração `amount` de todos os pesos do vértice."""
    amount = np.clip(amount, 0, 1)
    weights[:] *= (1 - amount)[:, None]
    weights[:, index[target]] += amount


# ---------- rosto ----------
normals = np.array([v.normal for v in mesh.vertices])
face_skin = (~is_hair) & (normals[:, 1] < 0.25) & (y < -0.035) & (z > 1.47) & (z < 1.64)
attr = mesh.attributes.get('boca')
mouth = np.array([d.value for d in attr.data]) if attr else np.zeros(N, int)
z_rel = z - (1.530 - 0.0022 * ((x + 0.0015) / 0.022) ** 2)  # altura em relação à linha dos lábios
width = 0.0008 + 0.012 * smooth(0.018, 0.034, np.abs(x + 0.0015))
jaw_w = ((1 - smooth(-width, width, z_rel)) * smooth(1.478, 1.496, z) * smooth(0.025, 0.060, -y)
         * (1 - smooth(0.05, 0.068, np.abs(x))))
jaw_w = np.where((~is_hair) | (z < 1.54), jaw_w, 0)
jaw_w = np.where(mouth == 1, 0, np.where(mouth == -1, 1, jaw_w))
lend('jaw', np.where(mouth == -1, 1.0, 0.9) * jaw_w)
face_skin = face_skin | (mouth != 0)
for name, point in face_points.items():
    radius = S.FACE[name][2]
    d = np.linalg.norm(co - np.array(point), axis=1)
    amount = 0.75 * (1 - smooth(radius * 0.25, radius * 1.5, d)) * face_skin
    if name.startswith('lip_upper'):
        amount *= (mouth != -1) & (z_rel > -0.0002) | (mouth == 1)
    if name.startswith('lip_lower'):
        amount *= (mouth != 1) & (z_rel < 0.0002) | (mouth == -1)
    if name.startswith('eyelid_low'):
        amount *= smooth(point.z - 0.006, point.z, z)
    if name.startswith('eyelid_up'):
        amount *= 1 - smooth(point.z, point.z + 0.006, z)
    lend(name, amount)
for name, centre in S.EYES.items():
    c = np.array((centre[0], surface_y(centre[0], centre[2]), centre[2]))
    d = np.sqrt(((co[:, 0] - c[0]) / 0.011) ** 2 + ((co[:, 2] - c[2]) / 0.0055) ** 2)
    near = np.abs(co[:, 1] - c[1]) < 0.012
    lend(name, 0.6 * (1 - smooth(0.6, 1.2, d)) * near * face_skin)

# ---------- cabelo ----------
head_centre = np.array((0.0, 0.0, 1.615))
radial = np.linalg.norm((co - head_centre) * np.array((1.0, 0.9, 1.0)), axis=1)
loose = is_hair * smooth(0.082, 0.128, radial)
hair_dist = np.stack([np.minimum(seg_distance(co, np.array(r, float), np.array(m, float))[0],
                                 seg_distance(co, np.array(m, float), np.array(t, float))[0])
                      for _, r, m, t in S.HAIR], 1)
influence = np.exp(-(hair_dist / 0.035) ** 2)
influence /= influence.sum(1, keepdims=True) + 1e-12
for k, (name, root, middle, tip) in enumerate(S.HAIR):
    _, t = seg_distance(co, np.array(root, float), np.array(tip, float))
    amount = 0.85 * loose * influence[:, k]
    second = smooth(0.35, 0.8, t)
    total = weights.sum(1)
    weights *= (1 - amount)[:, None]
    weights[:, index[f'{name}_01']] += amount * total * (1 - second)
    weights[:, index[f'{name}_02']] += amount * total * second

# ---------- barra da camiseta, mangas e barra do short ----------
angle = np.arctan2(x, -y)
hem = shirt * (1 - smooth(0.90, 1.05, z))
for tag, centre in (('front', 0), ('L', np.pi / 2), ('back', np.pi), ('R', -np.pi / 2)):
    share = np.clip(np.cos(angle - centre), 0, None) ** 2
    lend(f'shirt_hem_{tag}', 0.7 * hem * share)
for sign, tag in ((1, 'L'), (-1, 'R')):
    along = x * sign
    radial_arm = np.hypot(y - 0.023, z - 1.388)
    cuff = smooth(0.215, 0.305, along) * (along < 0.325) * (luminance < 0.25) * (radial_arm > 0.03)
    lend(f'sleeve_{tag}', 0.6 * cuff)
    shorts = (along > 0.004) & (z > 0.54) & (z < 0.76) & (luminance < 0.45) | ((along > 0.004) & (z > 0.555) & (z < 0.70))
    hang = shorts * (1 - smooth(0.60, 0.74, z))
    front = smooth(-0.04, 0.06, -(y - 0.012))
    back = smooth(-0.04, 0.06, y - 0.012)
    lend(f'shorts_front_{tag}', 0.45 * hang * front)
    lend(f'shorts_back_{tag}', 0.45 * hang * back)

# ---------- interior da boca e dentes ----------
skin = np.zeros(N, bool)
for polygon in mesh.polygons:
    if polygon.material_index == 0:
        skin[list(polygon.vertices)] = True
for mark, bone in ((1, 'head'), (-1, 'jaw')):
    inner = (~skin) & (mouth == mark)
    weights[inner] = 0
    weights[inner, index[bone]] = 1

# ---------- no máximo 4 ossos por vértice, normalizado ----------
order = np.argsort(-weights, axis=1)[:, :4]
body.vertex_groups.clear()
groups = {}
for i in range(N):
    top = [(j, weights[i, j]) for j in order[i] if weights[i, j] > 0.004]
    total = sum(w for _, w in top)
    for j, w in top:
        if j not in groups:
            groups[j] = body.vertex_groups.new(name=names[j])
        groups[j].add([i], float(w / total), 'REPLACE')
for name in names:
    if name not in body.vertex_groups:
        body.vertex_groups.new(name=name)
for bone in arm_data.bones:
    bone.use_deform = bone.name != 'root'

used = {names[j] for j in groups}
print('RIG ossos', len(names), 'com_peso', len(used), 'sem_peso', sorted(set(names) - used))
print('RIG soma_min %.3f' % min(sum(g.weight for g in v.groups) for v in mesh.vertices))
rig.show_in_front = True
bpy.ops.wm.save_as_mainfile(filepath=out)
