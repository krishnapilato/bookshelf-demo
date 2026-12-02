"""Modello 3D del libro per lo scaffale di Bookshelf.

Uso:  npm run model  (due volte: il libro in mano e, con meno geometria, quelli sullo scaffale)
oppure: blender -b --factory-startup -P blender/book.py -- static/models/book.glb

Legatura cartonata completa: piatti rigidi con angoli arrotondati e appena imbarcati, cerniere incassate,
risguardi, dorso tondo con le cuffie, blocco a fascicoli con fogli sfalsati e taglio concavo, capitelli bicolori.
Nei vertici (colore) ci sono le ombre di contatto e gli spigoli consumati: nessuna immagine incorporata.
Le parti vengono unite per materiale per contenere le draw call; nel libro in mano copertina e dorso restano a sé, perché si muovono.

Convenzioni lette dall'app (src/lib/shelf3d/scene.ts):
- altezza 1, spessore SPINE_THICKNESS; l'app scala ogni libro sulle sue misure;
- origine sullo spigolo in basso del dorso: è il perno quando il libro si piega verso chi guarda;
- materiali "Label" (faccia del dorso, UV 0..1), "Cover" (piatti), "Pages" (taglio delle pagine).
In glTF (Y in alto) il dorso guarda verso +Z e il libro si estende verso -Z.
"""

import math
import sys

import bmesh
import bpy

SPINE_THICKNESS = 0.14
BOOK_DEPTH = 0.7
BOARD = 0.012
OVERHANG = 0.014
SPINE_BULGE = 0.016
# Il dorso è una lastra sottile e curva, staccata dalle pagine; anche il blocco è tondo, dietro quanto incavato davanti.
SPINE_BOARD = 0.0055
BLOCK_BACK = 0.033
BLOCK_ROUND = 0.017
SPINE_SEGMENTS = 8 if "--shelf" in sys.argv else 24
CORNER = 0.011
WARP = 0.0022
# Sullo scaffale un libro è largo trenta pixel: un terzo della geometria si vede uguale e costa un terzo.
SHELF = "--shelf" in sys.argv


def material(name, rgb, roughness):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def planar_uvs(bm, x, y, z):
    """UV 0..1 proiettate su ogni faccia secondo il suo asse principale."""
    uv = bm.loops.layers.uv.new("UVMap")
    span = lambda value, lo, hi: (value - lo) / (hi - lo)
    for face in bm.faces:
        n = face.normal
        for loop in face.loops:
            co = loop.vert.co
            if abs(n.y) >= max(abs(n.x), abs(n.z)):
                loop[uv].uv = (span(co.x, *x), span(co.z, *z))
            elif abs(n.x) >= abs(n.z):
                loop[uv].uv = (span(co.y, *y), span(co.z, *z))
            else:
                loop[uv].uv = (span(co.x, *x), span(co.y, *y))


def box_mesh(x, y, z, cuts_x=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x[0] if v.co.x < 0 else x[1]
        v.co.y = y[0] if v.co.y < 0 else y[1]
        v.co.z = z[0] if v.co.z < 0 else z[1]
    if cuts_x:
        along_x = [e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > 1e-6]
        bmesh.ops.subdivide_edges(bm, edges=along_x, cuts=cuts_x, use_grid_fill=True)
    bm.normal_update()
    return bm


def add_object(name, bm, materials, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in materials:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if bevel:
        modifier = obj.modifiers.new("Bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = 1 if SHELF else 3
        modifier.limit_method = "ANGLE"
    return obj


def spine(cover, label):
    """Dorso curvo: la faccia verso chi guarda (-Y in Blender) si gonfia al centro."""
    half = SPINE_THICKNESS / 2
    x, y, z = (-half, half), (0.0, BOARD), (0.0, 1.0)
    bm = box_mesh(x, y, z, cuts_x=SPINE_SEGMENTS)
    for v in bm.verts:
        round_ = 1 - (v.co.x / half) ** 2
        if v.co.y < BOARD / 2:
            v.co.y -= SPINE_BULGE * round_
        else:
            # Dentro segue la stessa curva: agli spigoli è il cartone dei piatti, al centro la sola lastra.
            edge = min(1.0, max(0.0, (abs(v.co.x / half) - 0.7) / 0.13))
            edge = edge * edge * (3 - 2 * edge)
            v.co.y = SPINE_BOARD + (BOARD - SPINE_BOARD) * edge - SPINE_BULGE * round_
    bm.normal_update()
    for face in bm.faces:
        face.material_index = 1 if face.normal.y < -0.5 else 0
    planar_uvs(bm, x, (-SPINE_BULGE, BOARD), z)
    for face in bm.faces:
        face.smooth = face.material_index == 1
    return add_object("Spine", bm, [cover, label], bevel=0.004)


def flat_box(name, x, y, z, mat, bevel=0.0):
    bm = box_mesh(x, y, z)
    planar_uvs(bm, x, y, z)
    return add_object(name, bm, [mat], bevel)


def rounded_outline(y0, y1, z0, z1, radius, steps=5):
    """Contorno del piatto: diritto verso il dorso, angoli arrotondati sul taglio davanti."""
    points = [(y0, z0)]
    for cy, cz, start in ((y1 - radius, z0 + radius, -90), (y1 - radius, z1 - radius, 0)):
        for i in range(steps + 1):
            angle = math.radians(start + 90 * i / steps)
            points.append((cy + radius * math.cos(angle), cz + radius * math.sin(angle)))
    points.append((y0, z1))
    return points


def board(side, cover, printed):
    """Un vero incavo longitudinale vicino al dorso, con piatto e costa arrotondati."""
    half = SPINE_THICKNESS / 2
    bm = bmesh.new()
    # La cerniera: tela che scende nel canale e risale sul cartone.
    # Comincia un poco dentro la spalla del dorso: tra i due non si vede attraverso.
    channel = [(BOARD - 0.007, 0), (0.02, 0), (0.028, -0.0016), (0.034, -0.0042), (0.041, -0.005),
               (0.048, -0.0042), (0.056, -0.0012), (0.063, 0)]
    rings = []
    for depth, recess in channel:
        outer, inner = side * (half + recess), side * (half - BOARD)
        rings.append([bm.verts.new(p) for p in [
            (outer, depth, 0), (inner, depth, 0), (inner, depth, 1), (outer, depth, 1)]])
    bm.faces.new(tuple(reversed(rings[0])))
    for a, b in zip(rings, rings[1:]):
        for j in range(4):
            face = bm.faces.new((a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]))
            face.smooth = True
    # Il cartone: rigido, ma non perfettamente piano (l'umidità lo imbarca di un soffio).
    outline = rounded_outline(0.063, BOOK_DEPTH, 0.0, 1.0, CORNER, 2 if SHELF else 5)
    rows = 2 if SHELF else 10
    def warp(y, z):
        # Solo fuori: dentro il risguardo è incollato piatto, e il cartone non lo deve bucare.
        if not outer_face:
            return 0
        t = (y - 0.063) / (BOOK_DEPTH - 0.063)
        return WARP * (t ** 2 - 0.35 * math.sin(math.pi * z) * t)
    for outer_face in (True, False):
        x0 = side * (half if outer_face else half - BOARD)
        grid = []
        for i in range(rows + 1):
            t = i / rows
            y = 0.063 + (BOOK_DEPTH - CORNER - 0.063) * t
            grid.append([bm.verts.new((x0 - side * warp(y, z), y, z)) for z in (0, 0.25, 0.5, 0.75, 1)])
        rim = [(y, z) for y, z in outline if y >= BOOK_DEPTH - CORNER - 1e-6 and 0 < z < 1 or y > BOOK_DEPTH - CORNER]
        edge = [bm.verts.new((x0 - side * warp(y, z), y, z)) for y, z in rim]
        for a, b in zip(grid, grid[1:]):
            for j in range(4):
                face = bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
                face.material_index = 1 if outer_face else 0
                face.smooth = True
        fan = list(reversed(grid[-1])) + edge
        face = bm.faces.new(fan)
        face.material_index = 1 if outer_face else 0
        if outer_face:
            outer_loop = [row[0] for row in grid] + edge + [row[-1] for row in reversed(grid)]
        else:
            inner_loop = [row[0] for row in grid] + edge + [row[-1] for row in reversed(grid)]
    for i in range(len(outer_loop)):
        j = (i + 1) % len(outer_loop)
        bm.faces.new((outer_loop[i], outer_loop[j], inner_loop[j], inner_loop[i]))
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    planar_uvs(bm, (-half, half), (0.063, BOOK_DEPTH), (0, 1))
    uv = bm.loops.layers.uv.active
    for face in bm.faces:
        if face.material_index != 1:
            continue
        for loop in face.loops:
            u = (loop.vert.co.y - 0.063) / (BOOK_DEPTH - 0.063)
            # Atlas: fronte a sinistra, retro a destra; entrambi leggibili dall'esterno.
            if side < 0:
                u = 1 - u
            loop[uv].uv = ((u + (1 if side > 0 else 0)) / 2, loop.vert.co.z)
    add_object("CoverBoard" if side > 0 else "BackBoard", bm, [cover, printed], 0.0032)


def page_block(pages):
    """Fascicoli accennati nella sagoma, non centinaia di fogli con draw call separate."""
    half = SPINE_THICKNESS / 2 - BOARD - 0.002
    bm = bmesh.new()
    rings = []
    steps = 36 if SHELF else 120
    signatures = 12
    for i in range(steps + 1):
        t = i / steps
        x = -half + 2 * half * t
        # Ogni fascicolo è un piccolo dorso tondo; i fogli non sono mai perfettamente pari.
        fold = 0.0013 * abs(math.sin(math.pi * signatures * t)) ** 1.6
        uneven = 0.0005 * math.sin(i * 12.9898) * math.sin(i * 4.1414)
        fore = BOOK_DEPTH - OVERHANG - 0.010 * math.sin(t * math.pi) - fold - uneven
        back = BLOCK_BACK - BLOCK_ROUND * (1 - (x / half) ** 2)
        bottom = OVERHANG + 0.6 * fold + 0.5 * uneven
        top = 1 - OVERHANG - fold + 0.4 * uneven
        rings.append([bm.verts.new(p) for p in [
            (x, back, bottom), (x, fore, bottom),
            (x, fore, top), (x, back, top)]])
    bm.faces.new(tuple(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for a, b in zip(rings, rings[1:]):
        for j in range(4):
            bm.faces.new((a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    planar_uvs(bm, (-half, half), (0.033, BOOK_DEPTH - OVERHANG), (OVERHANG, 1 - OVERHANG))
    add_object("GatheredPages", bm, [pages])


def headbands(cover, pages):
    """Capitelli tondi in testa e al piede, con filo bicolore nella geometria."""
    half = SPINE_THICKNESS / 2 - BOARD - 0.002
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for z in (OVERHANG + 0.002, 1 - OVERHANG - 0.002):
        rings = []
        for i in range(29):
            x = -half + 2 * half * i / 28
            depth = BLOCK_BACK - 0.004 - BLOCK_ROUND * (1 - (x / half) ** 2)
            rings.append([bm.verts.new((x, depth + 0.004 * math.cos(j * math.tau / 8),
                                       z + 0.004 * math.sin(j * math.tau / 8))) for j in range(8)])
        bm.faces.new(tuple(reversed(rings[0])))
        bm.faces.new(rings[-1])
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            for j in range(8):
                face = bm.faces.new((a[j], a[(j + 1) % 8], b[(j + 1) % 8], b[j]))
                face.material_index = i % 2
                face.smooth = True
                for loop in face.loops:
                    loop[uv].uv = (0.5, 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    add_object("SewnHeadbands", bm, [cover, pages])


def shade(co, normal, kind):
    """Ombre di contatto (scure) e spigoli consumati (chiari): moltiplicano il colore, 0.5 non cambia nulla."""
    half = SPINE_THICKNESS / 2
    x, y, z = co
    light = 0.5
    ends = min(z, 1 - z)
    if kind == "Pages":
        # Vicino ai piatti e alla cucitura entra meno luce.
        light -= 0.10 * max(0.0, 1 - (half - BOARD - abs(x)) / 0.012)
        light -= 0.12 * max(0.0, min(1.0, 1 - (y - 0.033) / 0.05))
    elif kind == "Endpaper":
        light -= 0.16 * max(0.0, 1 - (y - 0.026) / 0.05)
    else:
        groove = max(0.0, 1 - abs(y - 0.041) / 0.017)
        light -= 0.17 * groove * (1 if abs(x) > half * 0.7 else 0)
        # Dove le mani e il ripiano strofinano: cuffie del dorso, spigoli e angoli dei piatti.
        rub = max(0.0, 1 - ends / 0.016)
        rub = max(rub, max(0.0, 1 - (BOOK_DEPTH - y) / 0.012))
        corner = max(0.0, 1 - ends / 0.05) * max(0.0, 1 - (BOOK_DEPTH - y) / 0.05)
        grain = 0.5 + 0.5 * math.sin(x * 911.0 + y * 377.0 + z * 613.0)
        light += (0.11 * rub + 0.16 * corner) * (0.55 + 0.45 * grain)
        if abs(x) < half - BOARD * 0.5 and y > BOARD:
            light -= 0.08
    return max(0.2, min(0.8, light))


def paint(obj):
    mesh = obj.data
    layer = mesh.color_attributes.new("Shade", "FLOAT_COLOR", "CORNER")
    for polygon in mesh.polygons:
        kind = mesh.materials[polygon.material_index].name
        for index in polygon.loop_indices:
            co = mesh.vertices[mesh.loops[index].vertex_index].co
            value = shade(co, polygon.normal, kind)
            layer.data[index].color = (value, value, value, 1.0)
    mesh.color_attributes.active_color = layer


def merge_parts(name, parts):
    """Applica gli smussi, unisce la geometria: glTF esporta una primitiva per materiale."""
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    # Normali pesate: superfici piane e riflesso morbido sui bordi.
    normal = obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=normal.name)
    paint(obj)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cover = material("Cover", (0.12, 0.11, 0.1), 0.7)
    label = material("Label", (0.12, 0.11, 0.1), 0.65)
    pages = material("Pages", (0.93, 0.9, 0.82), 0.9)
    printed = material("CoverPrint", (0.12, 0.11, 0.1), 0.85)
    endpaper = material("Endpaper", (0.79, 0.76, 0.66), 0.95)

    half = SPINE_THICKNESS / 2
    spine(cover, label)
    board(-1, cover, printed)
    board(1, cover, printed)
    for side in (-1, 1):
        x = side * (half - BOARD)
        flat_box("CoverPastedown" if side > 0 else "Pastedown", (x - 0.0008, x + 0.0008), (0.026, BOOK_DEPTH - 0.008),
                 (0.008, 0.992), endpaper, 0.0006)
    page_block(pages)
    if not SHELF:
        headbands(cover, pages)
    parts = list(bpy.context.scene.objects)
    # In mano il libro si apre: copertina e dorso si muovono, e sono oggetti a sé. Sullo scaffale è tutto uno.
    cover_parts = [] if SHELF else [part for part in parts if part.name.startswith("Cover")]
    spine_parts = [] if SHELF else [part for part in parts if part.name == "Spine"]
    merge_parts("BoundBook", [part for part in parts if part not in cover_parts + spine_parts])
    if not SHELF:
        merge_parts("FrontCover", cover_parts)
        merge_parts("SpinePlate", spine_parts)


if __name__ == "__main__":
    output = next(arg for arg in sys.argv[sys.argv.index("--") + 1:] if not arg.startswith("--"))
    build()
    bpy.ops.export_scene.gltf(filepath=output, export_format="GLB", export_apply=True, export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    print(f"Modello esportato in {output}")
