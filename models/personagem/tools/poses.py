"""Poses de teste do rig: aplica a pose e renderiza, para achar peso errado.

Uso: blender -b riggado.blend -P poses.py -- <saida_dir> <pose>[,<pose>...]
"""
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

out_dir, wanted = sys.argv[sys.argv.index('--') + 1:]
rig = bpy.data.objects['esqueleto']
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def turn(bone, axis, degrees):
    """Gira o osso em torno de um eixo do mundo (definido na pose de repouso)."""
    pose = rig.pose.bones[bone]
    rest = pose.bone.matrix_local.to_quaternion()
    pose.rotation_mode = 'QUATERNION'
    world = Quaternion(Vector(axis), math.radians(degrees))
    pose.rotation_quaternion = rest.inverted() @ world @ rest @ pose.rotation_quaternion


def both(bone, axis, degrees):
    """Mesmo movimento, espelhado, nos dois lados."""
    mirrored = degrees if axis == X else -degrees
    turn(f'{bone}_L', axis, degrees)
    turn(f'{bone}_R', axis, mirrored)


def fingers(degrees):
    """Fecha os dedos das duas mãos (palma para baixo: flexão em torno de Y)."""
    for finger in ('index', 'middle', 'ring', 'pinky'):
        for i in (1, 2, 3):
            both(f'{finger}_0{i}', Y, degrees)
    both('thumb_01', Z, degrees * 0.2)
    both('thumb_02', Z, degrees * 0.35)
    both('thumb_03', Z, degrees * 0.45)


def pose_relaxed():
    """Braços ao lado do corpo."""
    both('upperarm', Y, 74)
    both('upperarm_twist', Y, 0)
    both('forearm', X, 0)
    turn('forearm_L', Z, -12)
    turn('forearm_R', Z, 12)
    fingers(14)


def pose_walk():
    """Passada larga com braços balançando."""
    pose_relaxed()
    turn('thigh_L', X, -38)
    turn('shin_L', X, 30)
    turn('thigh_R', X, 26)
    turn('shin_R', X, 48)
    turn('foot_R', X, 8)
    turn('toe_R', X, -30)
    turn('upperarm_L', X, 24)
    turn('upperarm_R', X, -28)
    turn('forearm_R', X, -25)
    turn('spine_02', Z, 7)


def pose_crouch():
    """Agachado, joelhos bem dobrados."""
    both('thigh', X, -95)
    both('shin', X, 125)
    both('foot', X, -28)
    turn('spine_01', X, 22)
    turn('spine_02', X, 12)
    both('upperarm', Z, -70)
    both('upperarm', X, 0)
    fingers(60)
    rig.pose.bones['hips'].location = (0, -0.38, 0)


def pose_stretch():
    """Braços para cima e para a frente, tronco torcido, cabeça virada."""
    turn('clavicle_L', Y, -18)
    turn('upperarm_L', Y, -68)
    turn('upperarm_R', Z, 85)
    turn('forearm_R', Z, 90)
    turn('spine_01', Z, 12)
    turn('spine_03', Z, 14)
    turn('neck_01', Z, 15)
    turn('head', Z, 25)
    turn('head', X, -8)
    for finger in ('index', 'middle', 'ring', 'pinky'):
        for i in (1, 2, 3):
            turn(f'{finger}_0{i}_R', Y, -75)


def pose_face():
    """Sobrancelhas erguidas, piscada, sorriso e queixo aberto."""
    for tag in 'LR':
        for part, amount in (('inner', 0.004), ('mid', 0.006), ('outer', 0.005)):
            move(f'brow_{part}_{tag}', (0, 0, amount))
        move(f'eyelid_up_{tag}', (0, 0, -0.0055))
        move(f'lip_corner_{tag}', (0.004 if tag == 'L' else -0.004, 0.002, 0.004))
        move(f'cheek_{tag}', (0, -0.001, 0.003))
    turn('jaw', X, 9)


def pose_fist():
    """Braços estendidos e punhos fechados."""
    fingers(78)
    turn('forearm_L', X, 0)
    turn('forearm_twist_01_L', X, 30)
    turn('forearm_twist_02_L', X, 60)
    turn('hand_L', X, 80)


def pose_secondary():
    """Vento: mechas, barra da camiseta, mangas e short."""
    for name in ('hair_front', 'hair_top', 'hair_back', 'hair_side_L', 'hair_side_R'):
        turn(f'{name}_01', X, 14)
        turn(f'{name}_02', X, 18)
    for tag in ('front', 'back', 'L', 'R'):
        turn(f'shirt_hem_{tag}', X, 14)
    both('shorts_front', X, 12)
    both('shorts_back', X, 12)
    both('sleeve', Y, -14)


def pose_closed():
    """Repouso, para conferir a boca fechada."""


def move(bone, delta):
    """Desloca o osso em coordenadas do mundo."""
    pose = rig.pose.bones[bone]
    pose.location = pose.bone.matrix_local.to_3x3().inverted() @ Vector(delta)


scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
shading = scene.display.shading
shading.light = 'STUDIO'
shading.show_specular_highlight = False
shading.color_type = 'TEXTURE'
scene.display.render_aa = '16'
scene.view_settings.view_transform = 'Standard'
scene.world = scene.world or bpy.data.worlds.new('w')
scene.world.color = (0.55, 0.55, 0.55)
rig.hide_render = True
camera = bpy.data.objects.new('pose_cam', bpy.data.cameras.new('pose_cam'))
camera.data.type = 'ORTHO'
scene.collection.objects.link(camera)
scene.camera = camera
os.makedirs(out_dir, exist_ok=True)


def shoot(name, target, direction, size, w, h):
    """Renderiza uma vista ortográfica."""
    direction = Vector(direction).normalized()
    camera.location = Vector(target) + direction * 4
    camera.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    camera.data.ortho_scale = size
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.filepath = os.path.join(out_dir, f'{name}.png')
    bpy.ops.render.render(write_still=True)


for name in wanted.split(','):
    for pose in rig.pose.bones:
        pose.rotation_mode = 'QUATERNION'
        pose.rotation_quaternion = (1, 0, 0, 0)
        pose.location = (0, 0, 0)
    globals()[f'pose_{name}']()
    if name in ('face', 'closed'):
        shoot(f'{name}_frente', (0, -0.05, 1.575), (0, -1, 0), 0.26, 900, 900)
        shoot(f'{name}_34', (0, -0.05, 1.575), (0.6, -1, 0), 0.26, 900, 900)
    elif name == 'fist':
        shoot('fist_L', (0.69, 0.0, 1.38), (0.25, -1, 0.55), 0.3, 1000, 800)
        shoot('fist_R', (-0.69, 0.0, 1.38), (-0.25, -1, 0.55), 0.3, 1000, 800)
    else:
        shoot(f'{name}_frente', (0, 0, 0.92), (0.0, -1, 0.05), 1.95, 1000, 1300)
        shoot(f'{name}_lado', (0, 0, 0.92), (1, -0.55, 0.15), 1.95, 1000, 1300)
