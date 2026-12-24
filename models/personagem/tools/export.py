"""Salva o .blend final e exporta o GLB riggado (textura JPEG, pele com 4 ossos por vértice).

Uso: blender -b riggado.blend -P export.py -- <pasta_do_personagem>
"""
import os
import sys

import bpy

folder = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, 'personagem.blend'), copy=True)
bpy.ops.object.select_all(action='DESELECT')
for name in ('corpo', 'esqueleto'):
    bpy.data.objects[name].select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(folder, 'personagem.glb'),
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_skins=True,
    export_def_bones=False,
    export_animations=False,
    export_normals=True,
    export_image_format='JPEG',
    export_image_quality=90,
)
mesh = bpy.data.objects['corpo'].data
print('EXPORT faces', len(mesh.polygons), 'verts', len(mesh.vertices),
      'ossos', len(bpy.data.objects['esqueleto'].data.bones))
