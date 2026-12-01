"""Il legno del ripiano, calcolato: una tavola di rovere massiccio oliato. Nessuna fotografia.

Uso:  npm run model
oppure: blender -b --factory-startup -P blender/wood.py -- src/lib/shelf3d/wood/oak.webp src/lib/shelf3d/wood/oak-relief.webp

La tavola è tagliata da un tronco: ogni punto, sul piano e sul fronte, sa a che distanza è dal midollo, quindi gli anelli
sono quelli di un albero e girano lo spigolo senza interrompersi. Poi i pori del legno primaverile, le fibre, gli specchi
del rovere, e poca usura. L'immagine è la tavola srotolata: in alto il fondo del piano, in basso il fronte
(src/lib/shelf3d/plank.ts). Il rilievo tiene nel rosso l'altezza e nel verde quanto è opaco.
"""

import os
import sys

import bpy
import numpy as np

WIDTH, HEIGHT = 3072, 448
# Centimetri: quanto è lunga l'immagine, quanto è profondo il piano, quanto è spessa la tavola.
LENGTH, DEPTH, THICK = 133.0, 16.3, 2.6
rng = np.random.default_rng(1962)
lattice = rng.random((512, 512))


def noise(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    at = lambda i, j: lattice[j % 512, i % 512]
    top = at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx
    bottom = at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx
    return top * (1 - fy) + bottom * fy


def fbm(x, y, octaves):
    total, weight = np.zeros_like(x), 0.0
    for octave in range(octaves):
        scale = 2 ** octave
        total += noise(x * scale + 31 * octave, y * scale + 17 * octave) / scale
        weight += 1 / scale
    return total / weight - 0.5


def tree(x, s):
    """Distanza dal midollo, in centimetri: il tronco non è mai dritto né tondo."""
    z = np.minimum(s, DEPTH)
    y = -np.maximum(s - DEPTH, 0)
    heart_z = 9.6 + 5.2 * fbm(x * 0.011, np.zeros_like(x), 3) + 0.7 * fbm(x * 0.05, np.ones_like(x) * 7, 2)
    heart_y = -5.2 + 5.6 * fbm(x * 0.009, np.ones_like(x) * 3.3, 3)
    r = np.hypot((z - heart_z) * 0.92, y - heart_y)
    r += 0.55 * fbm(x * 0.035, (z - y) * 0.16, 4)
    r += 0.10 * fbm(x * 0.22, (z - y) * 0.9, 3)
    return r


def grain():
    u, v = np.meshgrid((np.arange(WIDTH) + 0.5) / WIDTH, (np.arange(HEIGHT) + 0.5) / HEIGHT)
    x, s = u * LENGTH, v * (DEPTH + THICK)
    r = tree(x, s)
    # Anni buoni e anni cattivi: gli anelli non sono mai larghi uguale.
    years = r * 2.5 + 1.5 * fbm(r * 0.55, np.zeros_like(r) + 9, 3)
    phase = years % 1.0
    year = np.floor(years)
    strength = 0.55 + 0.75 * noise(year * 0.73 + 5, np.zeros_like(r) + 2)
    # Il legno primaverile, poroso e scuro, sfuma piano in quello estivo, compatto; poi riparte di colpo.
    early = np.exp(-((phase / 0.24) ** 1.5)) + 0.5 * np.exp(-(((1 - phase) / 0.05) ** 2))
    late = np.clip((phase - 0.35) / 0.65, 0, 1) ** 1.5
    # I vasi: trattini lunghi e sottili, fitti nel legno primaverile, radi altrove.
    across = s + 0.35 * fbm(x * 0.12, s * 0.5, 2)
    vessels = noise(x * 2.1, across * 17.0) * 0.6 + noise(x * 3.7 + 50, across * 23.0 + 9) * 0.4
    pores = np.clip(vessels - (0.70 - 0.20 * early * strength), 0, 1) * 4.2
    pores = np.clip(pores, 0, 1)
    fibres = fbm(x * 0.55, across * 21.0, 4)
    silk = fbm(x * 0.16, across * 6.5, 4)
    # Gli specchi: lenti chiare e lucide, dove il taglio segue i raggi del tronco.
    mirror = np.clip(noise(x * 0.75 + 11, across * 7.0) - 0.80, 0, 1) * 5 * np.clip(noise(x * 0.05, s * 0.2) - 0.35, 0, 1)
    light = 0.735 - 0.15 * early * strength - 0.055 * late - 0.20 * pores * (0.45 + 0.55 * early)
    light += 0.17 * fibres + 0.15 * silk + 0.10 * mirror + 0.11 * fbm(x * 0.02, s * 0.28, 3)
    height = 0.62 - 0.42 * pores - 0.12 * early * strength + 0.16 * fibres
    rough = 0.60 + 0.14 * early * strength + 0.16 * pores + 0.10 * silk - 0.22 * mirror
    return light, height, rough, u, v


def wear(light, height, rough, u, v):
    front = DEPTH / (DEPTH + THICK)
    # Lo spigolo, dove poggiano le mani: più chiaro, più lucido, appena consumato.
    edge = np.exp(-(((v - front) / 0.012) ** 2)) * (0.55 + 0.9 * (fbm(u * 70, v * 9, 4) + 0.5))
    light += 0.05 * edge
    rough -= 0.12 * edge
    # Dietro, sotto i libri, il legno ha preso meno luce: è rimasto più chiaro e più opaco.
    light += 0.02 * np.clip((0.55 - v) / 0.55, 0, 1)
    yy, xx = np.mgrid[0:HEIGHT, 0:WIDTH]
    for _ in range(9):
        cx, cy, radius = rng.integers(0, WIDTH), rng.integers(int(HEIGHT * 0.55), HEIGHT), rng.uniform(2.0, 4.5)
        d = np.sqrt(((xx - cx) / 1.8) ** 2 + (yy - cy) ** 2) / radius
        light -= 0.05 * np.exp(-d ** 2 * 2)
        height -= 0.22 * np.exp(-d ** 2 * 2)
    for _ in range(70):
        sx, sy, size, slope = rng.integers(0, WIDTH), rng.integers(0, HEIGHT), rng.integers(20, 160), rng.normal(0, 0.04)
        for i in range(size):
            px, py = sx + i, int(sy + slope * i)
            if 0 <= px < WIDTH and 0 <= py < HEIGHT:
                fade = np.sin(np.pi * i / size)
                light[py, px] += 0.025 * fade
                height[py, px] -= 0.08 * fade


def colour(light):
    """Rovere oliato chiaro: dal bruno dei pori al paglierino."""
    stops = np.array([0.22, 0.42, 0.58, 0.70, 0.84])
    tones = np.array([[0.27, 0.17, 0.10], [0.50, 0.35, 0.215], [0.69, 0.53, 0.36], [0.79, 0.645, 0.465], [0.875, 0.755, 0.585]])
    return np.stack([np.interp(light, stops, tones[:, c]) for c in range(3)], axis=-1)


def save(pixels, output, quality):
    image = bpy.data.images.new(os.path.basename(output), WIDTH, HEIGHT)
    full = np.ones((HEIGHT, WIDTH, 4), dtype=np.float32)
    # Blender scrive dal basso: la prima riga dell'array è quella in basso.
    full[..., :3] = np.flipud(np.clip(pixels, 0, 1))
    image.pixels.foreach_set(full.ravel())
    image.file_format = "WEBP"
    image.filepath_raw = os.path.abspath(output)
    image.save(quality=quality)
    print(f"Legno esportato in {output}")


if __name__ == "__main__":
    colour_path, relief_path = sys.argv[sys.argv.index("--") + 1:]
    light, height, rough, u, v = grain()
    wear(light, height, rough, u, v)
    tint = colour(light)
    # Striature di colore lungo la fibra: lo stesso albero non è mai di un solo bruno.
    warm = fbm(u * 2.2, v * 9, 3)[..., None]
    tint = tint * (1 + warm * np.array([0.05, 0.0, -0.09]))
    save(tint, colour_path, 84)
    save(np.stack([height, rough, np.zeros_like(rough)], axis=-1), relief_path, 80)
