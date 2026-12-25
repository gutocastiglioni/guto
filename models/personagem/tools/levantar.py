"""Monta o clipe `levanta`: do chão, de costas, até a guarda. Não vem do Tripo: são poses-chave desenhadas aqui.

Ele senta apoiado na mão direita, puxa os pés para perto, passa pelo agachado com a mão ainda no chão e sobe já em
guarda. Os giros são no mundo a partir da pose T (como em anim.py: frente = -Y, cima = +Z); pernas e o braço de apoio
são resolvidos para o pé e a mão ficarem onde foram postos.
"""
import math

from mathutils import Matrix, Quaternion, Vector

FRAMES = 40
SIT, SQUAT, HALF = 13, 24, 32  # quadros das poses do meio
UP = Vector((0, 0, 1))
smooth = lambda t: (lambda k: k * k * (3 - 2 * k))(max(0, min(1, t)))
pitch = lambda degrees: Matrix.Rotation(math.radians(degrees), 3, 'X')  # positivo = para a frente
yaw = lambda degrees: Matrix.Rotation(math.radians(degrees), 3, 'Z')
side = lambda degrees: Matrix.Rotation(math.radians(degrees), 3, 'Y')

# tronco de cada pose: inclinação de quadril, lombar, tórax, peito, pescoço e cabeça, e giro do peito
TRUNK = {
    SIT: ((-52, -38, -22, -10, 4, 12, 16), -16),
    SQUAT: ((12, 24, 34, 40, 26, 10, 2), -12),
    HALF: ((16, 22, 26, 28, 16, 6, 2), -6),
}
SPINE = ('hips', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'neck_02', 'head')
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def track(keys, frame):
    """Valor num quadro: passa macio por cada pose, sem parar nelas (Hermite com inclinações limitadas)."""
    times = sorted(keys)
    i = max(0, min(len(times) - 2, sum(t <= frame for t in times) - 1))
    slope = lambda k: Vector((0, 0, 0)) if k in (0, len(times) - 1) else (keys[times[k + 1]] - keys[times[k - 1]]) / (times[k + 1] - times[k - 1])
    a, b = times[i], times[i + 1]
    t, h = (frame - a) / (b - a), b - a
    return ((2 * t**3 - 3 * t**2 + 1) * keys[a] + (t**3 - 2 * t**2 + t) * h * slope(i)
            + (-2 * t**3 + 3 * t**2) * keys[b] + (t**3 - t**2) * h * slope(i + 1))


def spin(keys, frame):
    """Giro num quadro, macio entre as poses."""
    times = sorted(keys)
    i = max(0, min(len(times) - 2, sum(t <= frame for t in times) - 1))
    a, b = times[i], times[i + 1]
    return keys[a].slerp(keys[b], (frame - a) / (b - a))


def soften(row, reach=2):
    """Média móvel dos giros, para não haver quina nas poses; as pontas ficam como estão."""
    out = []
    for i, q in enumerate(row):
        r = min(reach, i, len(row) - 1 - i)
        total = Vector((0, 0, 0, 0))
        for k in range(-r, r + 1):
            near = row[i + k]
            total += Vector(near if near.dot(q) >= 0 else -near) * (r + 1 - abs(k))
        out.append(Quaternion(total).normalized())
    return out


def bend(root, goal, upper, lower, pole):
    """Meio do membro (joelho ou cotovelo) para a ponta chegar em `goal`, dobrando para o lado de `pole`."""
    way = goal - root
    far = max(abs(upper - lower) + 0.01, min((upper + lower) * 0.995, way.length))
    way.normalize()
    out = (pole - way * pole.dot(way)).normalized()
    along = (upper**2 - lower**2 + far**2) / (2 * far)
    return root + way * along + out * math.sqrt(max(0, upper**2 - along**2)), root + way * far


def limb(rest_way, rest_pole, way, pole):
    """Giro que leva um osso da pose T para a direção nova, com a dobra virada para `pole`."""
    def frame(a, p):
        a = a.normalized()
        p = (p - a * p.dot(a)).normalized()
        return Matrix((a, p, a.cross(p))).transposed()
    return frame(way, pole) @ frame(rest_way, rest_pole).transposed()


def rise(rig, order, lie, guard, tall):
    """
    Quadros do clipe, no formato de anim.py: (giros por osso, posição do quadril).
    `lie` e `guard` = (giros, altura do quadril em relação à pose T) do último quadro caído e do primeiro da guarda;
    `tall` = altura da mão espalmada no chão.
    """
    rest = {b.name: b.head_local.copy() for b in rig.data.bones}
    parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
    length = lambda a, b: (rest[b] - rest[a]).length

    def heads(turned, hips):
        """Posição de cada osso com os giros dados."""
        at = {}
        for bone in order:
            p = parent[bone]
            at[bone] = hips if p not in at else at[p] + turned[p] @ (rest[bone] - rest[p])
        return at

    full = lambda turned: {b: turned.get(b) or turned.get(parent[b]) or Matrix.Identity(3) for b in order}
    start, end = full(lie[0]), full(guard[0])
    base = rest['hips']
    first = Vector((0, base.y, base.z + lie[1]))
    lying = heads(start, first)
    ahead = -0.42  # onde ele fica de pé: um passo à frente de onde o quadril estava
    last = Vector((0, base.y + ahead, base.z + guard[1]))
    standing = heads(end, last)

    turns = {0: start, FRAMES: end}
    for frame, (pitches, twist) in TRUNK.items():
        pose = {b: yaw(twist * k / 6) @ pitch(a) for k, (b, a) in enumerate(zip(SPINE, pitches))}
        chest = pose['spine_03']
        for tag, s in (('L', 1), ('R', -1)):
            pose[f'clavicle_{tag}'] = chest
            free = {SIT: (30, -62, -80), SQUAT: (62, -55, -95), HALF: (70, -40, -112)}[frame]
            pose[f'upperarm_{tag}'] = chest @ pitch(free[1]) @ side(s * free[0])
            pose[f'forearm_{tag}'] = pose[f'hand_{tag}'] = chest @ pitch(free[2]) @ side(s * 78)
            pose[f'foot_{tag}'] = pitch(0) @ yaw(s * 14)
            pose[f'toe_{tag}'] = pose[f'foot_{tag}']
            for finger in FINGERS:
                for i in (1, 2, 3):
                    pose[f'{finger}_0{i}_{tag}'] = pose[f'hand_{tag}'] @ (end[f'hand_{tag}'].inverted() @ end[f'{finger}_0{i}_{tag}'])
        turns[frame] = full(pose)
    quats = {b: soften([spin({k: t[b].to_quaternion() for k, t in turns.items()}, i) for i in range(FRAMES + 1)]) for b in order}

    hips = {0: first, SIT: Vector((0, base.y - 0.02, 0.135)), SQUAT: Vector((0, base.y + ahead + 0.16, 0.40)),
            HALF: Vector((0, base.y + ahead + 0.05, 0.66)), FRAMES: last}
    feet = {}
    for tag, land in (('L', 9), ('R', 13)):  # quando cada pé pisa de vez
        goal = standing[f'foot_{tag}']
        over = lying[f'foot_{tag}'].lerp(goal, 0.6) + UP * 0.13
        feet[tag] = {0: lying[f'foot_{tag}'], land * 0.55: over, land: goal, FRAMES: goal}
    palm = Vector((-0.30, base.y + 0.20, tall))

    def leg(tag, at, goal, pole):
        """Giros de coxa e canela para o tornozelo chegar em `goal`, com o joelho para `pole`."""
        thigh, shin, foot = (f'{n}_{tag}' for n in ('thigh', 'shin', 'foot'))
        knee, ankle = bend(at[thigh], goal, length(thigh, shin), length(shin, foot), pole)
        front = Vector((0, -1, 0))
        return {thigh: limb(rest[shin] - rest[thigh], front, knee - at[thigh], pole).to_quaternion(),
                shin: limb(rest[foot] - rest[shin], front, ankle - knee, pole).to_quaternion()}

    # nas pontas o joelho aponta para onde o clipe vizinho manda, e a perna fica com a torção dele
    ends = {}
    for tag in 'LR':
        for key, turned, at in (('first', start, lying), ('last', end, standing)):
            thigh, shin, foot = (at[f'{n}_{tag}'] for n in ('thigh', 'shin', 'foot'))
            way = (foot - thigh).normalized()
            pole = ((shin - thigh) - way * (shin - thigh).dot(way)).normalized()
            solved = leg(tag, at, foot, pole)
            ends[tag, key] = pole, {b: q.inverted() @ turned[b].to_quaternion() for b, q in solved.items()}

    frames = []
    for i in range(FRAMES + 1):
        turned = {b: quats[b][i].to_matrix() for b in order}
        at_hips = track(hips, i)
        at = heads(turned, at_hips)
        near = {'first': 1 - smooth(i / 8), 'last': smooth((i - 26) / (FRAMES - 26))}
        for tag, s in (('L', 1), ('R', -1)):
            goal = track(feet[tag], i)
            settled = i / {'L': 9, 'R': 13}[tag]
            if settled >= 1:
                goal = feet[tag][FRAMES]
            pole = Vector((s * 0.35, -1, 0.35)).normalized()
            for key, k in near.items():
                pole = pole.lerp(ends[tag, key][0], k)
            for bone, solved in leg(tag, at, goal, pole).items():
                for key, k in near.items():
                    solved = solved @ Quaternion().slerp(ends[tag, key][1][bone], k)
                turned[bone] = solved.to_matrix()
        # mão direita espalmada atrás do quadril, até o corpo pender para a frente
        press = smooth((i - 3) / 6) * (1 - smooth((i - 12) / 9))
        if press > 0:
            at = heads(turned, at_hips)
            pole = Vector((-0.5, 0.9, 0.3))
            elbow, wrist = bend(at['upperarm_R'], palm, length('upperarm_R', 'forearm_R'), length('forearm_R', 'hand_R'), pole)
            for bone, rested, way in (('upperarm_R', rest['forearm_R'] - rest['upperarm_R'], elbow - at['upperarm_R']),
                                      ('forearm_R', rest['hand_R'] - rest['forearm_R'], wrist - elbow)):
                solved = limb(rested, Vector((0, 1, 0)), way, pole).to_quaternion()
                turned[bone] = turned[bone].to_quaternion().slerp(solved, press).to_matrix()
            flat = yaw(-50).to_quaternion()  # palma para baixo como na pose T, dedos para trás e para fora
            for bone in order:
                if bone == 'hand_R' or bone[:-5] in FINGERS and bone.endswith('_R'):
                    turned[bone] = turned[bone].to_quaternion().slerp(flat, press).to_matrix()
        frames.append((turned, at_hips - base))
    return frames
