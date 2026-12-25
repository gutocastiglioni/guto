#!/usr/bin/env bash
# Refaz o personagem a partir de base/base.fbx (saída do Tripo) até personagem.glb.
# Uso (Git Bash): bash models/personagem/tools/gerar.sh
set -euo pipefail

BLENDER="${BLENDER:-/c/Program Files/Blender Foundation/Blender 4.5/blender.exe}"
cd "$(dirname "$0")/.."
ROOT="$(pwd -W 2>/dev/null || pwd)"
mkdir -p work

step() { # step <arquivo.blend de entrada ou ""> <script> [argumentos...]
  local input="$1" script="$2"; shift 2
  echo "== $script"
  "$BLENDER" -b ${input:+"$input"} --python-exit-code 1 -P "tools/$script" -- "$@" \
    | grep -E "^(IMPORTADO|POLIDO|BAKE|ROSTO|GOLA|MEIA|MANGA|BOCA|CALOR|RIG|EXPORT|ANIM)|Error|Traceback" || true
}

step "" prep.py "$ROOT/base/base.fbx" "$ROOT/base/base.blend" -90
python -I tools/make_decals.py work/decalques
step base/base.blend polish.py "$ROOT/work/polido.blend" 0.14 38
step work/polido.blend bake.py "$ROOT/base/base.blend" "$ROOT/work/assado.blend" "$ROOT/work/assado.png"
step work/assado.blend retex.py "$ROOT/work/pintado.blend" "$ROOT/ref/frente.jpg" "$ROOT/work/decalques" "$ROOT/work/basecolor.png"
step work/pintado.blend mouth.py "$ROOT/work/boca.blend"
step work/boca.blend rig.py "$ROOT/work/riggado.blend"
step work/riggado.blend export.py "$ROOT"
# clipes do Tripo em base/anim/; os números que ele imprime vão para src/player/clips.js e actions.js
step personagem.blend anim.py "$ROOT" andar=walk correr=run,de=5,ate=20 pegar=pickup,golpe,de=6,ate=62 \
  guarda=box_03,golpe,de=46,ate=60 soco=box_03,golpe,de=6,ate=32 sequencia=box_02,golpe,de=12,ate=62 \
  chute=front_kick_01,golpe,de=8,ate=44,giro=-85 giratorio=front_kick_02,golpe,de=8,ate=33 \
  circular=giratorio,golpe,de=8,ate=42,giro=-38 esquiva=esquiva,golpe,de=3,ate=28 \
  esquiva_d=esquiva,golpe,de=3,ate=28,espelho dano=hit_to_body_01,golpe,de=2,ate=28 \
  dano_d=hit_to_body_01,golpe,de=2,ate=28,espelho cambaleia=queda,golpe,de=3,ate=30 desmaio=desmaio,golpe,de=10,ate=66,deita levanta=44
ls -l personagem.glb animacoes.glb personagem.blend
