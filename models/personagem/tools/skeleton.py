"""Planta do esqueleto: posição de cada osso, em metros, medida nos cortes da malha.

Personagem de frente para -Y; lado esquerdo dele é +X (sufixo _L). Cada item:
(nome, pai, cabeça, ponta). Os nomes não usam ponto porque o three.js os remove.
"""

# dedos: (x, y, z) das juntas base → meio → ponta → extremidade, lado esquerdo
FINGERS = {
    'index': [(0.675, -0.009, 1.389), (0.714, -0.010, 1.387), (0.742, -0.012, 1.382), (0.768, -0.015, 1.377)],
    'middle': [(0.678, 0.016, 1.390), (0.719, 0.017, 1.389), (0.749, 0.017, 1.382), (0.777, 0.015, 1.376)],
    'ring': [(0.677, 0.040, 1.386), (0.716, 0.041, 1.385), (0.744, 0.040, 1.378), (0.772, 0.038, 1.372)],
    'pinky': [(0.672, 0.060, 1.381), (0.705, 0.059, 1.379), (0.729, 0.060, 1.375), (0.751, 0.061, 1.369)],
}
THUMB = [(0.612, -0.004, 1.380), (0.643, -0.024, 1.373), (0.664, -0.038, 1.358), (0.684, -0.048, 1.338)]
WRIST = (0.590, 0.018, 1.387)

# fios de cabelo para movimento secundário: (nome, raiz, meio, ponta)
HAIR = [
    ('hair_front', (0.000, -0.055, 1.705), (0.005, -0.100, 1.680), (0.010, -0.115, 1.630)),
    ('hair_top', (0.000, -0.005, 1.710), (0.000, 0.035, 1.737), (0.000, 0.080, 1.720)),
    ('hair_back', (0.000, 0.065, 1.670), (0.000, 0.108, 1.615), (0.000, 0.100, 1.535)),
    ('hair_side_L', (0.065, -0.010, 1.690), (0.108, -0.005, 1.630), (0.108, 0.005, 1.555)),
    ('hair_side_R', (-0.065, -0.010, 1.690), (-0.108, -0.005, 1.630), (-0.108, 0.005, 1.555)),
]

# pontos do rosto vistos de frente (x, z) e raio de influência; a profundidade sai da malha
FACE = {
    'brow_inner_L': (0.012, 1.608, 0.014), 'brow_mid_L': (0.031, 1.612, 0.015), 'brow_outer_L': (0.050, 1.609, 0.014),
    'eyelid_up_L': (0.031, 1.6035, 0.0095), 'eyelid_low_L': (0.031, 1.5915, 0.0085),
    'cheek_L': (0.044, 1.560, 0.026), 'lip_corner_L': (0.021, 1.534, 0.012),
    'lip_upper_L': (0.010, 1.539, 0.010), 'lip_lower_L': (0.010, 1.528, 0.010),
    'brow_inner_R': (-0.012, 1.608, 0.014), 'brow_mid_R': (-0.031, 1.612, 0.015), 'brow_outer_R': (-0.050, 1.609, 0.014),
    'eyelid_up_R': (-0.032, 1.6035, 0.0095), 'eyelid_low_R': (-0.032, 1.5915, 0.0085),
    'cheek_R': (-0.045, 1.560, 0.026), 'lip_corner_R': (-0.022, 1.534, 0.012),
    'lip_upper_R': (-0.011, 1.539, 0.010), 'lip_lower_R': (-0.011, 1.528, 0.010),
    'lip_upper_M': (-0.001, 1.540, 0.010), 'lip_lower_M': (-0.001, 1.527, 0.010),
    'nose': (0.000, 1.557, 0.018),
}
LOWER_FACE = ('lip_lower_L', 'lip_lower_M', 'lip_lower_R')  # filhos do maxilar

EYES = {'eye_L': (0.0312, -0.066, 1.598), 'eye_R': (-0.0318, -0.066, 1.598)}


def spine():
    """Tronco, pescoço e cabeça."""
    return [
        ('root', None, (0, 0, 0), (0, 0, 0.12)),
        ('hips', 'root', (0, 0.012, 0.920), (0, 0.014, 1.010)),
        ('spine_01', 'hips', (0, 0.014, 1.010), (0, 0.015, 1.110)),
        ('spine_02', 'spine_01', (0, 0.015, 1.110), (0, 0.018, 1.215)),
        ('spine_03', 'spine_02', (0, 0.018, 1.215), (0, 0.025, 1.425)),
        ('neck_01', 'spine_03', (0, 0.025, 1.425), (0, 0.018, 1.485)),
        ('neck_02', 'neck_01', (0, 0.018, 1.485), (0, 0.010, 1.535)),
        ('head', 'neck_02', (0, 0.010, 1.535), (0, 0.004, 1.740)),
        ('jaw', 'head', (0, 0.000, 1.548), (-0.001, -0.085, 1.497)),
    ]


def side(sign, tag):
    """Braço, mão, perna, pé e ossos de roupa de um lado (sign = +1 esquerdo, -1 direito)."""
    def p(x, y, z):
        return (x * sign, y, z)

    def n(name):
        return f'{name}_{tag}'

    shoulder, elbow = p(0.180, 0.022, 1.388), p(0.405, 0.028, 1.387)
    mid_upper = p(0.292, 0.025, 1.388)
    fore_1, fore_2 = p(0.467, 0.025, 1.388), p(0.529, 0.022, 1.388)
    hip, knee, ankle = p(0.095, 0.010, 0.905), p(0.107, 0.014, 0.505), p(0.121, 0.052, 0.102)
    mid_thigh, mid_shin = p(0.101, 0.012, 0.705), p(0.114, 0.035, 0.300)
    ball, toe_tip = p(0.142, -0.062, 0.035), p(0.150, -0.140, 0.030)
    bones = [
        (n('clavicle'), 'spine_03', p(0.022, 0.006, 1.395), shoulder),
        (n('upperarm'), n('clavicle'), shoulder, elbow),
        (n('upperarm_twist'), n('upperarm'), mid_upper, elbow),
        (n('sleeve'), n('upperarm'), p(0.215, 0.022, 1.388), p(0.318, 0.024, 1.388)),
        (n('forearm'), n('upperarm'), elbow, p(*WRIST)),
        (n('forearm_twist_01'), n('forearm'), fore_1, fore_2),
        (n('forearm_twist_02'), n('forearm'), fore_2, p(*WRIST)),
        (n('hand'), n('forearm'), p(*WRIST), p(0.672, 0.022, 1.386)),
        (n('thigh'), 'hips', hip, knee),
        (n('thigh_twist'), n('thigh'), mid_thigh, knee),
        (n('shorts_front'), n('thigh'), p(0.110, -0.060, 0.720), p(0.115, -0.070, 0.575)),
        (n('shorts_back'), n('thigh'), p(0.110, 0.080, 0.720), p(0.115, 0.090, 0.575)),
        (n('shin'), n('thigh'), knee, ankle),
        (n('shin_twist'), n('shin'), mid_shin, ankle),
        (n('foot'), n('shin'), ankle, ball),
        (n('toe'), n('foot'), ball, toe_tip),
    ]
    joints = [p(*j) for j in THUMB]
    for i in range(3):
        parent = n('hand') if i == 0 else n(f'thumb_0{i}')
        bones.append((n(f'thumb_0{i + 1}'), parent, joints[i], joints[i + 1]))
    for finger, chain in FINGERS.items():
        joints = [p(*j) for j in chain]
        meta_head = p(WRIST[0] + 0.012, chain[0][1] * 0.6 + 0.006, WRIST[2])
        bones.append((n(f'{finger}_meta'), n('hand'), meta_head, joints[0]))
        for i in range(3):
            parent = n(f'{finger}_meta') if i == 0 else n(f'{finger}_0{i}')
            bones.append((n(f'{finger}_0{i + 1}'), parent, joints[i], joints[i + 1]))
    return bones


def cloth():
    """Barra da camiseta: frente, costas e laterais."""
    return [(f'shirt_hem_{tag}', 'spine_01', (x, y, 1.040), (x * 1.08, y * 1.1, 0.900))
            for tag, x, y in (('front', 0, -0.105), ('back', 0, 0.115), ('L', 0.150, 0.005), ('R', -0.150, 0.005))]


def hair():
    """Duas falanges por mecha."""
    bones = []
    for name, root, middle, tip in HAIR:
        bones.append((f'{name}_01', 'head', root, middle))
        bones.append((f'{name}_02', f'{name}_01', middle, tip))
    return bones
