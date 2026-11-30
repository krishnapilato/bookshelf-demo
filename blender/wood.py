"""Il legno del ripiano, calcolato: frassino massiccio chiaro, con i segni di una biblioteca usata. Nessuna fotografia.

Uso:  npm run model
oppure: blender -b --factory-startup -P blender/wood.py -- src/lib/shelf3d/wood/wood-top.webp src/lib/shelf3d/wood/wood-front.webp

Anelli di crescita tagliati per il lungo, piegati attorno a tre nodi; pori allungati; e l'usura: lo spigolo schiarito
dalle mani, graffi dei libri trascinati, qualche ammaccatura.
"""

import os
import sys

import bpy
import numpy as np

WIDTH = 2400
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
        total += noise(x * scale, y * scale + 17 * octave) / scale
        weight += 1 / scale
    return total / weight


def grain(height, across, shift):
    """`across`: quanti centimetri di tavola si vedono in altezza. Restituisce chiaro (0–1) e le coordinate."""
    u, v = np.meshgrid(np.arange(WIDTH) / WIDTH, np.arange(height) / height)
    length, depth = u * 160.0, v * across + shift
    bend = 5.0 * (fbm(length * 0.018, depth * 0.1, 4) - 0.5)
    knots = np.zeros_like(u)
    for kx, ky, size in ((31.0, shift + across * 0.3, 2.2), (88.0, shift + across * 0.8, 1.5), (133.0, shift + across * 0.1, 2.8)):
        d2 = ((length - kx) / 2.6) ** 2 + (depth - ky) ** 2
        bend += 1.6 * size * np.exp(-d2 / (size * size * 3)) * np.sign(depth - ky + 1e-6)
        knots = np.maximum(knots, np.exp(-d2 / (size * 0.22)))
    rings = (depth + bend) * 1.9 + 0.5 * fbm(length * 0.05, depth * 1.2, 3)
    # Un anello: legno primaverile chiaro che scurisce piano, poi si interrompe di colpo.
    ring = (rings % 1.0) ** 2.2
    pores = np.clip(fbm(length * 2.2, depth * 16.0, 4) - 0.56, 0, 1) * 3.0
    silk = fbm(length * 0.35, depth * 30.0, 3) - 0.5
    light = 0.80 - 0.15 * ring - 0.15 * pores + 0.07 * silk + 0.05 * (fbm(length * 0.02, depth * 0.2, 3) - 0.5)
    return light - 0.34 * knots, u, v


def scratches(light, count, longest):
    height = light.shape[0]
    for _ in range(count):
        x, y = rng.integers(0, WIDTH), rng.integers(0, height)
        size, slope = rng.integers(12, longest), rng.normal(0, 0.05)
        value = rng.choice([0.06, -0.07]) * rng.uniform(0.4, 1.0)
        for i in range(size):
            px, py = x + i, int(y + slope * i)
            if 0 <= px < WIDTH and 0 <= py < height:
                light[py, px] += value * np.sin(np.pi * i / size)


def dents(light, count):
    height = light.shape[0]
    yy, xx = np.mgrid[0:height, 0:WIDTH]
    for _ in range(count):
        x, y, r = rng.integers(0, WIDTH), rng.integers(0, height), rng.uniform(2.5, 6.0)
        d = np.sqrt(((xx - x) / 1.7) ** 2 + (yy - y) ** 2) / r
        light -= 0.15 * np.exp(-d ** 2 * 2)
        light += 0.06 * np.exp(-((d - 1.3) ** 2) * 9)


def colour(light):
    """Frassino oliato: dal miele scuro al paglierino."""
    stops = np.array([0.30, 0.55, 0.72, 0.90])
    tones = np.array([[0.42, 0.28, 0.16], [0.69, 0.52, 0.34], [0.85, 0.70, 0.51], [0.95, 0.85, 0.69]])
    return np.stack([np.interp(light, stops, tones[:, c]) for c in range(3)], axis=-1)


def save(light, output):
    height = light.shape[0]
    pixels = np.ones((height, WIDTH, 4), dtype=np.float32)
    # Blender scrive dal basso: la prima riga dell'array è quella in basso.
    pixels[..., :3] = np.flipud(np.clip(colour(light), 0, 1))
    image = bpy.data.images.new(os.path.basename(output), WIDTH, height)
    image.pixels.foreach_set(pixels.ravel())
    image.file_format = "WEBP"
    image.filepath_raw = os.path.abspath(output)
    image.save(quality=86)
    print(f"Legno esportato in {output}")


if __name__ == "__main__":
    top_path, front_path = sys.argv[sys.argv.index("--") + 1:]

    top, u, v = grain(96, 12.0, 0.0)
    # In fondo, sotto i libri, il legno è rimasto più scuro e lucido; davanti lo hanno schiarito le mani.
    top += 0.07 * (v - 0.5) + 0.05 * np.clip((v - 0.8) / 0.2, 0, 1) * fbm(u * 60, v * 3, 3)
    scratches(top, 190, 150)
    dents(top, 10)
    save(top, top_path)

    front, u, v = grain(104, 3.0, 30.0)
    rub = np.clip(1 - v / 0.16, 0, 1) * (0.35 + 0.9 * fbm(u * 45, v * 2 + 5, 4))
    under = np.clip((v - 0.8) / 0.2, 0, 1)
    front += 0.16 * rub - 0.14 * under
    scratches(front, 80, 90)
    dents(front, 26)
    save(front, front_path)
