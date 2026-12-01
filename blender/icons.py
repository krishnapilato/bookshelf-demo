"""Le due icone del passaggio tra scaffale ed elenco, modellate e fotografate: piccoli oggetti veri, senza sfondo.

Uso:  npm run model
oppure: blender -b --factory-startup -P blender/icons.py -- src/lib/components/icons/list.webp src/lib/components/icons/shelf.webp

Le tele sono quelle dei dorsi (src/lib/styles/material.css), un poco più vive: a trenta pixel i colori si spengono.
"""

import math
import os
import sys

import bpy

SIZE = 144
BLUE, RED, GREEN, GOLD = (0.035, 0.16, 0.62), (0.58, 0.09, 0.04), (0.03, 0.27, 0.13), (0.78, 0.43, 0.06)
INK, PAPER, OAK = (0.10, 0.13, 0.18), (0.86, 0.80, 0.68), (0.58, 0.33, 0.13)


def material(name, rgb, roughness=0.42):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = 0.25
    return mat


def box(size, at, mat, bevel=0.06, roll=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=(0, roll, 0))
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = obj.modifiers.new("Bevel", "BEVEL")
    modifier.width = bevel
    modifier.segments = 5
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def book(width, height, depth, at, rgb, roll=0.0):
    """Un libro in piedi: tela attorno, e sopra si vedono le pagine."""
    x, y, z = at
    pivot = (x, y, z)
    cloth = material("Tela", rgb)
    box((width, depth, height), (x, y, z + height / 2), cloth, 0.05)
    box((width * 0.66, depth * 0.86, 0.06), (x, y + 0.04, z + height), material("Pagine", PAPER, 0.9), 0.01)
    parts = bpy.context.scene.objects[-2:]
    for part in parts:
        if roll:
            part.rotation_euler = (0, roll, 0)
            dz = part.location.z - pivot[2]
            part.location.x = x + dz * math.sin(roll)
            part.location.z = z + dz * math.cos(roll)


def list_icon():
    for row, rgb in enumerate((BLUE, RED, GREEN)):
        z = 0.92 - row * 0.92
        box((0.62, 0.5, 0.66), (-0.98, 0, z), material("Dorso", rgb), 0.1)
        box((1.62, 0.36, 0.34), (0.47, 0, z), material("Riga", INK, 0.5), 0.15)


def shelf_icon():
    box((3.0, 1.0, 0.3), (0, 0, -1.2), material("Rovere", OAK, 0.6), 0.07)
    book(0.52, 1.75, 0.72, (-0.95, 0, -1.05), BLUE)
    book(0.56, 2.15, 0.72, (-0.37, 0, -1.05), RED)
    book(0.48, 1.55, 0.72, (0.19, 0, -1.05), GOLD)
    book(0.50, 1.85, 0.72, (1.02, 0, -1.0), GREEN, -0.24)


def light(kind, at, power, size, color=(1, 1, 1)):
    data = bpy.data.lights.new("Luce", kind)
    data.energy, data.size, data.color = power, size, color
    obj = bpy.data.objects.new("Luce", data)
    obj.location = at
    target = bpy.data.objects.new("Centro", None)
    for item in (obj, target):
        bpy.context.collection.objects.link(item)
    track = obj.constraints.new("TRACK_TO")
    track.target, track.track_axis, track.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"


def shoot(build, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    build()
    light("AREA", (-3.5, -5, 5.5), 620, 3.0)
    light("AREA", (4.5, -4, 1.5), 160, 4.0, (0.85, 0.92, 1))
    light("AREA", (0, 4, 4), 220, 4.0)
    world = bpy.data.worlds.new("Stanza")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.94, 1, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55
    data = bpy.data.cameras.new("Vista")
    data.type, data.ortho_scale = "ORTHO", 3.55
    camera = bpy.data.objects.new("Vista", data)
    # Di tre quarti dall'alto: si vedono il davanti, il sopra e un fianco.
    camera.location = (3.4, -8, 4.6)
    camera.rotation_euler = (math.radians(62), 0, math.radians(23))
    scene.collection.objects.link(camera)
    # La camera guarda il centro degli oggetti.
    target = bpy.data.objects.new("Mira", None)
    target.location = (0, 0, -0.12)
    scene.collection.objects.link(target)
    track = camera.constraints.new("TRACK_TO")
    track.target, track.track_axis, track.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 160
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 90
    scene.render.filepath = os.path.abspath(output)
    bpy.ops.render.render(write_still=True)
    print(f"Icona esportata in {output}")


if __name__ == "__main__":
    list_path, shelf_path = sys.argv[sys.argv.index("--") + 1:]
    os.makedirs(os.path.dirname(os.path.abspath(list_path)), exist_ok=True)
    shoot(list_icon, list_path)
    shoot(shelf_icon, shelf_path)
