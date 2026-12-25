"""Passa as animações do Tripo (base/anim/*.glb) para o esqueleto do personagem e exporta animacoes.glb.

Os dois esqueletos nascem da mesma malha em pose T: o giro que cada osso do Tripo faz em relação ao
repouso, medido no mundo, é o giro que o osso correspondente daqui recebe.
Uso: blender -b personagem.blend -P anim.py -- <pasta_do_personagem> andar=walk chute=front_kick_01,golpe,de=8,ate=44,giro=-85
Opções: `golpe` = movimento único (o deslocamento do quadril fica como está no clipe; sem ela o clipe é um ciclo e
o avanço sai); `de`/`ate` = trecho aproveitado (quadros); `giro` = graus para virar o clipe para a frente do corpo;
`espelho` = troca esquerda e direita; `deita` = o corpo termina no chão: a altura vai da sola às costas.
`levanta=<quadro caído>` (sem arquivo) = clipe montado por levantar.py, do quadro dado de `desmaio` até a `guarda`.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from levantar import rise  # noqa: E402 (o Blender não põe a pasta do script no caminho)

folder, *clips = sys.argv[sys.argv.index('--') + 1:]
# Tripo olha para +X; o personagem olha para -Y
TURN = Matrix.Rotation(-math.pi / 2, 3, 'Z')
SCALE = 1.75  # o modelo do Tripo tem ~1 de altura
ANKLE = 0.102  # altura do tornozelo com a sola no chão

BONES = {
    'hips': 'Pelvis', 'spine_01': 'Waist', 'spine_02': 'Spine01', 'spine_03': 'Spine02',
    'neck_01': 'NeckTwist01', 'neck_02': 'NeckTwist02', 'head': 'Head',
}
for tag in 'LR':
    pairs = {'clavicle': 'Clavicle', 'upperarm': 'Upperarm', 'forearm': 'Forearm', 'hand': 'Hand',
             'thigh': 'Thigh', 'shin': 'Calf', 'foot': 'Foot', 'toe': 'ToeBase'}
    for finger, name in (('thumb', 'Thumb'), ('index', 'Index'), ('middle', 'Mid'), ('ring', 'Ring'), ('pinky', 'Pinky')):
        pairs.update({f'{finger}_0{i}': f'{name}{i}' for i in (1, 2, 3)})
    BONES.update({f'{mine}_{tag}': f'{tag}_{theirs}' for mine, theirs in pairs.items()})

scene = bpy.context.scene
scene.render.fps = 24
rig = bpy.data.objects['esqueleto']
rig.animation_data_clear()
order = [b.name for b in rig.data.bones]  # pais antes dos filhos
rest = {b.name: b.matrix_local.to_3x3() for b in rig.data.bones}


kept = {}  # clipes já gravados: giros e altura do quadril por quadro


def mirrored(turned, move):
    """O mesmo quadro com esquerda e direita trocadas."""
    flip = Matrix.Diagonal((-1, 1, 1))
    other = {'_L': '_R', '_R': '_L'}
    return ({m[:-2] + other[m[-2:]] if m[-2:] in other else m: flip @ q @ flip for m, q in turned.items()}, flip @ move)


def lowest():
    """Altura do ponto mais baixo do corpo na pose atual."""
    graph = bpy.context.evaluated_depsgraph_get()
    low = math.inf
    for o in bpy.data.objects:
        if o.type != 'MESH' or not any(m.type == 'ARMATURE' and m.object == rig for m in o.modifiers):
            continue
        mesh = o.evaluated_get(graph)
        low = min(low, min((mesh.matrix_world @ v.co).z for v in mesh.data.vertices))
    return low


def transfer(name, file, once=False, first=None, last=None, yaw=0, mirror=False, lies=False):
    """Grava em `rig` a ação `name` a partir do clipe `file`."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, 'base', 'anim', f'{file}.glb'))
    added = [o for o in bpy.data.objects if o not in before]
    source = next(o for o in added if o.type == 'ARMATURE')
    whole = [round(v) for v in source.animation_data.action.frame_range]
    first, last = whole[0] if first is None else first, whole[1] if last is None else last
    aim = Matrix.Rotation(math.radians(yaw), 3, 'Z')
    source_rest = {b.name: b.matrix_local.to_3x3() for b in source.data.bones}
    hip_rest = source.data.bones['Hip'].head_local.copy()

    frames = []
    for frame in range(first, last + 1):
        scene.frame_set(frame)
        turned = {m: aim @ TURN @ source.pose.bones[t].matrix.to_3x3() @ source_rest[t].inverted() @ TURN.inverted()
                  for m, t in BONES.items()}
        frame = (turned, aim @ TURN @ (source.pose.bones['Hip'].head - hip_rest) * SCALE)
        frames.append(mirrored(*frame) if mirror else frame)
    borrowed = source.animation_data.action
    write(name, frames, once, lies)
    for o in added:
        bpy.data.objects.remove(o)
    bpy.data.actions.remove(borrowed)
    return len(frames) - 1


def write(name, frames, once, lies=False, settled=False):
    """Grava os quadros (giros por osso, deslocamento do quadril) como ação de `rig`. `settled` = a altura já está certa."""
    # o avanço sai do clipe: quem leva o corpo é o jogo
    span = len(frames) - 1
    start, end = frames[0][1], frames[-1][1]
    drift = Vector((0, 0, 0)) if once else Vector((end.x - start.x, end.y - start.y, 0)) / span
    middle = sum((f[1].x - drift.x * i for i, f in enumerate(frames)), 0) / len(frames)
    ahead = sum((f[1].y - drift.y * i for i, f in enumerate(frames)), 0) / len(frames)
    if once:
        middle, ahead = start.x, start.y

    if not once:
        close_loop(frames, drift)

    action = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = action
    for bone in rig.pose.bones:
        bone.rotation_mode = 'QUATERNION'

    def pose(index, lift):
        """Aplica o quadro; devolve a altura do tornozelo e da planta mais baixos."""
        turned, move = frames[index]
        world = {}
        for bone_name in order:
            bone = rig.data.bones[bone_name]
            parent = bone.parent.name if bone.parent else None
            above = world.get(parent, Matrix.Identity(3))
            world[bone_name] = turned.get(bone_name, above)
            local = rest[bone_name].inverted() @ above.inverted() @ world[bone_name] @ rest[bone_name]
            rig.pose.bones[bone_name].rotation_quaternion = local.to_quaternion()
        offset = Vector((move.x - drift.x * index - middle, move.y - drift.y * index - ahead, move.z + lift))
        rig.pose.bones['hips'].location = rest['hips'].inverted() @ offset
        bpy.context.view_layer.update()
        return min(rig.pose.bones[f'foot_{t}'].head.z for t in 'LR')

    # um único ajuste de altura para o clipe inteiro: nada de empurrar o corpo a cada quadro
    heights = sorted(pose(i, 0) for i in range(len(frames)))
    lift = ANKLE - heights[len(heights) // 10]
    lifts = [0 if settled else lift] * len(frames)
    if lies:  # de pé vale a sola; deitado, as costas; no meio, conforme o quadril desce
        standing = ANKLE - pose(0, 0)
        pose(len(frames) - 1, 0)
        lying = -lowest()
        top, bottom = frames[0][1].z, min(f[1].z for f in frames)
        for i, (_, move) in enumerate(frames):
            lifts[i] = standing + (lying - standing) * (top - move.z) / (top - bottom)
        print(f'ANIM {name}: altura de pe {standing:.3f}, deitado {lying:.3f}')
    previous = {}
    track = []
    for i in range(len(frames)):
        pose(i, lifts[i])
        for bone_name in BONES:
            bone = rig.pose.bones[bone_name]
            q = bone.rotation_quaternion.copy()
            if bone_name in previous and q.dot(previous[bone_name]) < 0:
                q.negate()
            bone.rotation_quaternion = previous[bone_name] = q
            bone.keyframe_insert('rotation_quaternion', frame=i)
        rig.pose.bones['hips'].keyframe_insert('location', frame=i)
        track.append({b: rig.pose.bones[b].head.copy()
                      for b in ('hips', 'foot_L', 'foot_R', 'toe_L', 'toe_R', 'head', 'hand_L', 'hand_R')})
    (report_once if once else report)(name, track, lifts[0], drift)
    kept[name] = [(turned, move.z + up) for (turned, move), up in zip(frames, lifts)]


def close_loop(frames, drift):
    """Espalha pelo ciclo a diferença entre o último quadro e o primeiro, para a emenda não dar salto."""
    span = len(frames) - 1
    (first, start), (last, end) = frames[0], frames[-1]
    gap = {b: (first[b] @ last[b].inverted()).to_quaternion() for b in first}
    slip = start - (end - drift * span)
    for i, (turned, move) in enumerate(frames):
        t = i / span
        frames[i] = ({b: Quaternion().slerp(gap[b], t).to_matrix() @ m for b, m in turned.items()}, move + slip * t)


def report(name, track, lift, drift):
    """Mede o que interessa para o jogo: velocidade do pé apoiado, altura e quando cada pé pisa."""
    speeds = []
    for tag in 'LR':
        toes = [t[f'toe_{tag}'] for t in track]
        ankles = [t[f'foot_{tag}'] for t in track]
        for i in range(1, len(track)):
            if max(ankles[i].z, ankles[i - 1].z) < ANKLE + 0.012 and max(toes[i].z, toes[i - 1].z) < 0.05:
                speeds.append((toes[i].y - toes[i - 1].y))
        strikes = [i for i in range(1, len(track) - 1) if ankles[i].y <= min(ankles[i - 1].y, ankles[i + 1].y)]
        print(f'ANIM {name} pe {tag}: mais a frente nos quadros', strikes,
              'altura min', round(min(a.z for a in ankles), 3), 'planta min', round(min(t.z for t in toes), 3))
    speeds.sort()
    print(f'ANIM {name}: ajuste {lift:.3f} m, avanco original {drift.length:.4f} m/quadro,',
          f'pe apoiado {speeds[len(speeds) // 2]:.4f} m/quadro (min {speeds[0]:.4f} max {speeds[-1]:.4f}, {len(speeds)})',
          'quadril z', round(min(t['hips'].z for t in track), 3), round(max(t['hips'].z for t in track), 3),
          'emenda', round((track[0]['foot_L'] - track[-1]['foot_L']).length, 4))


def report_once(name, track, lift, _):
    """Mostra o trajeto das mãos e dos pés (x, frente, altura) para achar o quadro do impacto."""
    print(f'ANIM {name}: {len(track)} quadros, ajuste {lift:.3f} m')
    for i in range(0, len(track), 2):
        print('ANIM  ', i, *(f'{b} ' + '/'.join(f'{v:.2f}' for v in (track[i][b].x, -track[i][b].y, track[i][b].z))
                             for b in ('hips', 'hand_L', 'hand_R', 'foot_L', 'foot_R')))


spans = []
for clip in clips:
    name, _, file = clip.partition('=')
    if name == 'levanta':
        frames = rise(rig, order, kept['desmaio'][int(file)], kept['guarda'][0], 0.03)
        write(name, frames, once=True, settled=True)
        spans.append(len(frames) - 1)
        continue
    file, *options = file.split(',')
    given = dict(o.partition('=')[::2] for o in options)
    number = {k: int(v) for k, v in given.items() if v}
    spans.append(transfer(name, file, 'golpe' in given, number.get('de'), number.get('ate'), number.get('giro', 0),
                          'espelho' in given, 'deita' in given))
scene.frame_start, scene.frame_end = 0, max(spans)
scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, 'work', 'animado.blend'), copy=True)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(folder, 'animacoes.glb'), export_format='GLB', use_selection=True, export_yup=True,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False, export_def_bones=False,
)
print('ANIM exportado', os.path.getsize(os.path.join(folder, 'animacoes.glb')), 'bytes')
