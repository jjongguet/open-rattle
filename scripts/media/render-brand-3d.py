#!/usr/bin/env python3
"""Render the open-rattle 3D Proof Turnstile (⊢) hero emblem using Blender Cycles.

Usage:
    blender --background --python scripts/media/render-brand-3d.py -- \
        --output /tmp/open-rattle-3d-emblem.png --res 1200 --samples 96
"""

import argparse
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Render open-rattle 3D emblem")
    parser.add_argument(
        "--output",
        default="/tmp/open-rattle-3d-emblem.png",
        help="Output RGBA PNG path",
    )
    parser.add_argument("--res", type=int, default=1200, help="Square resolution px")
    parser.add_argument("--samples", type=int, default=96, help="Cycles samples")
    parser.add_argument("--cpu", action="store_true", help="Force CPU rendering")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def link_obj(obj, col):
    for existing in list(obj.users_collection):
        existing.objects.unlink(obj)
    col.objects.link(obj)


def set_smooth(obj):
    mesh = obj.data
    if hasattr(mesh, "polygons"):
        vals = [True] * len(mesh.polygons)
        mesh.polygons.foreach_set("use_smooth", vals)
        mesh.update()


def set_input(bsdf, names, value):
    for name in names:
        sock = bsdf.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return sock
    return None


def make_principled_material(name):
    mat = bpy.data.materials.new(name=name)
    if getattr(mat, "node_tree", None) is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf, out


def add_micro_brush_bump(nt, bsdf, scale_vec=(45.0, 260.0, 45.0), strength=0.025, roughness_range=(0.17, 0.24)):
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-720, -140)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-520, -140)
    mapping.inputs["Scale"].default_value = scale_vec
    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-320, -140)
    noise.inputs["Scale"].default_value = 3.2
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.location = (-80, -40)
    ramp.inputs["From Min"].default_value = 0.25
    ramp.inputs["From Max"].default_value = 0.75
    ramp.inputs["To Min"].default_value = roughness_range[0]
    ramp.inputs["To Max"].default_value = roughness_range[1]
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-80, -260)
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def build_materials():
    mats = {}

    # 1. Obsidian-titanium monolith body (cool dark slate, rich specular response)
    mat, nt, bsdf, _ = make_principled_material("ObsidianTitanium")
    set_input(bsdf, ["Base Color"], (0.048, 0.076, 0.118, 1.0))
    set_input(bsdf, ["Metallic"], 0.90)
    set_input(bsdf, ["Roughness"], 0.23)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 0.34)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.09)
    add_micro_brush_bump(
        nt,
        bsdf,
        scale_vec=(18.0, 120.0, 18.0),
        strength=0.016,
        roughness_range=(0.18, 0.27),
    )
    mats["obsidian"] = mat

    # 2. Recessed inner face plate (deep dark obsidian-emerald satin with subtle sheen)
    mat, nt, bsdf, _ = make_principled_material("RecessedPlate")
    set_input(bsdf, ["Base Color"], (0.018, 0.056, 0.054, 1.0))
    set_input(bsdf, ["Metallic"], 0.74)
    set_input(bsdf, ["Roughness"], 0.33)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 0.22)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.20)
    add_micro_brush_bump(
        nt,
        bsdf,
        scale_vec=(110.0, 110.0, 110.0),
        strength=0.014,
        roughness_range=(0.28, 0.39),
    )
    mats["recess"] = mat

    # 3. Brushed platinum for the Proof Turnstile (⊢) & precision bezel lip
    mat, nt, bsdf, _ = make_principled_material("BrushedPlatinum")
    set_input(bsdf, ["Base Color"], (0.84, 0.90, 0.91, 1.0))
    set_input(bsdf, ["Metallic"], 0.97)
    set_input(bsdf, ["Roughness"], 0.16)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 0.26)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.05)
    add_micro_brush_bump(
        nt,
        bsdf,
        scale_vec=(24.0, 260.0, 140.0),
        strength=0.018,
        roughness_range=(0.12, 0.20),
    )
    mats["platinum"] = mat

    # 4. Dark anodized emerald-slate collar behind the ⊢ mark
    mat, nt, bsdf, _ = make_principled_material("DarkEmeraldAnodized")
    set_input(bsdf, ["Base Color"], (0.016, 0.19, 0.13, 1.0))
    set_input(bsdf, ["Metallic"], 0.88)
    set_input(bsdf, ["Roughness"], 0.25)
    mats["collar"] = mat

    # 5. Gunmetal-silver orbital ring
    mat, nt, bsdf, _ = make_principled_material("GunmetalRing")
    set_input(bsdf, ["Base Color"], (0.54, 0.65, 0.75, 1.0))
    set_input(bsdf, ["Metallic"], 0.94)
    set_input(bsdf, ["Roughness"], 0.18)
    add_micro_brush_bump(
        nt,
        bsdf,
        scale_vec=(60.0, 60.0, 60.0),
        strength=0.014,
        roughness_range=(0.14, 0.22),
    )
    mats["gunmetal"] = mat

    # 6. Luminous emerald accent ring & recessed micro-seam (pure saturated emerald under AgX)
    mat, nt, bsdf, _ = make_principled_material("EmeraldGlowAccent")
    set_input(bsdf, ["Base Color"], (0.0, 0.78, 0.42, 1.0))
    set_input(bsdf, ["Metallic"], 0.25)
    set_input(bsdf, ["Roughness"], 0.12)
    set_input(bsdf, ["Emission Color", "Emission"], (0.0, 0.92, 0.44, 1.0))
    set_input(bsdf, ["Emission Strength"], 1.9)
    mats["emerald_glow"] = mat

    # 7. Subtle emerald seam glow (inside monolith perimeter groove)
    mat, nt, bsdf, _ = make_principled_material("EmeraldSeamGlow")
    set_input(bsdf, ["Base Color"], (0.0, 0.74, 0.40, 1.0))
    set_input(bsdf, ["Metallic"], 0.20)
    set_input(bsdf, ["Roughness"], 0.16)
    set_input(bsdf, ["Emission Color", "Emission"], (0.0, 0.95, 0.46, 1.0))
    set_input(bsdf, ["Emission Strength"], 2.8)
    mats["emerald_seam"] = mat

    # 8. Deep jewel-like translucent emerald crystal glass orb (outer shell)
    mat, nt, bsdf, _ = make_principled_material("EmeraldCrystalGlass")
    set_input(bsdf, ["Base Color"], (0.01, 0.58, 0.30, 1.0))
    set_input(bsdf, ["Metallic"], 0.0)
    set_input(bsdf, ["Roughness"], 0.025)
    set_input(bsdf, ["IOR"], 1.56)
    set_input(bsdf, ["Transmission Weight", "Transmission"], 0.98)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.012)
    set_input(bsdf, ["Emission Color", "Emission"], (0.0, 0.38, 0.20, 1.0))
    set_input(bsdf, ["Emission Strength"], 0.08)
    mats["emerald_glass"] = mat

    # 9. Inner luminous jewel-emerald core inside the orb (rich saturated emerald, never white)
    mat, nt, bsdf, _ = make_principled_material("EmeraldCore")
    set_input(bsdf, ["Base Color"], (0.01, 0.88, 0.46, 1.0))
    set_input(bsdf, ["Roughness"], 0.10)
    set_input(bsdf, ["Emission Color", "Emission"], (0.0, 0.90, 0.42, 1.0))
    set_input(bsdf, ["Emission Strength"], 1.85)
    mats["emerald_core"] = mat

    # 10. Bright specular platinum accent bead
    mat, nt, bsdf, _ = make_principled_material("PlatinumBead")
    set_input(bsdf, ["Base Color"], (0.90, 0.95, 0.98, 1.0))
    set_input(bsdf, ["Metallic"], 0.98)
    set_input(bsdf, ["Roughness"], 0.10)
    set_input(bsdf, ["Emission Color", "Emission"], (0.65, 0.85, 0.98, 1.0))
    set_input(bsdf, ["Emission Strength"], 0.6)
    mats["platinum_bead"] = mat

    return mats


def superellipse_points(radius_x, radius_z, exponent=4.4, segments=160):
    pts = []
    for i in range(segments):
        t = (2.0 * math.pi * i) / segments
        ct = math.cos(t)
        st = math.sin(t)
        x = math.copysign(abs(ct) ** (2.0 / exponent), ct) * radius_x
        z = math.copysign(abs(st) ** (2.0 / exponent), st) * radius_z
        pts.append((x, z))
    return pts


def build_lofted_squircle(name, profile, exponent=4.4, segments=160, mat=None, col=None, cap_ends=True):
    """Build a watertight lofted superellipse shell from (scale_x, scale_z, y) profile tuples."""
    bm = bmesh.new()
    rings = []
    for sx, sz, y in profile:
        pts = superellipse_points(sx, sz, exponent=exponent, segments=segments)
        ring = [bm.verts.new((x, y, z)) for x, z in pts]
        rings.append(ring)

    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(segments):
            j = (i + 1) % segments
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    if col is not None:
        link_obj(obj, col)
    set_smooth(obj)
    return obj


def build_monolith(col, mats):
    objs = []

    # Outer precision chamfered squircle body with recessed front face pocket
    # Profile ordered front (-Y) pocket floor -> inner wall -> raised bezel lip -> rounded outer bevel -> side equator groove -> back bevel -> back face
    s = 1.28
    profile = [
        # Front recessed pocket rim (flat front cap sits at y = -0.155)
        (0.95, 0.95, -0.155),
        (1.01, 1.01, -0.155),
        (1.028, 1.028, -0.165),
        (1.036, 1.036, -0.185),
        (1.044, 1.044, -0.220),
        (1.058, 1.058, -0.238),
        # Raised front titanium bezel flat face
        (1.078, 1.078, -0.246),
        (1.148, 1.148, -0.246),
        # Smooth multi-stepped outer chamfer catching cool + emerald rim light
        (1.190, 1.190, -0.238),
        (1.226, 1.226, -0.218),
        (1.254, 1.254, -0.186),
        (1.272, 1.272, -0.146),
        (s, s, -0.105),
        # Front half side flank into crisp machined center groove
        (s, s, -0.040),
        (s - 0.008, s - 0.008, -0.026),
        (s - 0.030, s - 0.030, -0.022),
        (s - 0.030, s - 0.030, 0.022),
        (s - 0.008, s - 0.008, 0.026),
        (s, s, 0.040),
        # Back half side flank & chamfer
        (s, s, 0.105),
        (1.272, 1.272, 0.146),
        (1.254, 1.254, 0.186),
        (1.226, 1.226, 0.218),
        (1.190, 1.190, 0.238),
        (1.148, 1.148, 0.246),
        (1.00, 1.00, 0.246),
    ]
    body = build_lofted_squircle(
        "MonolithBody", profile, exponent=4.4, segments=192, mat=mats["obsidian"], col=col
    )
    objs.append(body)

    # Separate satin recessed front plate for crisp material contrast
    plate_profile = [
        (0.99, 0.99, -0.162),
        (1.022, 1.022, -0.162),
        (1.025, 1.025, -0.142),
        (0.99, 0.99, -0.142),
    ]
    plate = build_lofted_squircle(
        "RecessedFrontPlate",
        plate_profile,
        exponent=4.4,
        segments=192,
        mat=mats["recess"],
        col=col,
    )
    objs.append(plate)

    # Thin luminous emerald anodized hairline nestled inside the machined side equator groove
    seam_profile = [
        (s - 0.032, s - 0.032, -0.015),
        (s - 0.014, s - 0.014, -0.015),
        (s - 0.010, s - 0.010, 0.0),
        (s - 0.014, s - 0.014, 0.015),
        (s - 0.032, s - 0.032, 0.015),
    ]
    seam = build_lofted_squircle(
        "SideEmeraldSeam",
        seam_profile,
        exponent=4.4,
        segments=192,
        mat=mats["emerald_seam"],
        col=col,
        cap_ends=False,
    )
    objs.append(seam)

    # Precision chamfered brushed-platinum inner frame lip (echoes icon.png border stroke elegantly)
    lip_profile = [
        (1.030, 1.030, -0.214),
        (1.036, 1.036, -0.236),
        (1.050, 1.050, -0.252),
        (1.074, 1.074, -0.254),
        (1.094, 1.094, -0.248),
        (1.096, 1.096, -0.236),
        (1.032, 1.032, -0.210),
    ]
    lip = build_lofted_squircle(
        "FrontPlatinumTrim",
        lip_profile,
        exponent=4.4,
        segments=192,
        mat=mats["platinum"],
        col=col,
        cap_ends=False,
    )
    objs.append(lip)

    # Subtle glowing emerald hairline inlay sitting right beside the front inner trim
    front_glow_profile = [
        (1.019, 1.019, -0.166),
        (1.028, 1.028, -0.166),
        (1.028, 1.028, -0.180),
        (1.019, 1.019, -0.180),
    ]
    front_glow = build_lofted_squircle(
        "FrontRecessGlowLine",
        front_glow_profile,
        exponent=4.4,
        segments=192,
        mat=mats["emerald_glow"],
        col=col,
        cap_ends=False,
    )
    objs.append(front_glow)

    return objs


def turnstile_contour_points(stem_x, stem_half_h, bar_end_x, hw, rf, inset=0.0, arc_segs=20):
    """Exact C1-continuous CCW contour of a monolithic rounded ⊢ billet with concave corner fillets.

    Applying `inset > 0` computes the exact mathematical parallel inward offset curve:
    convex cap radii shrink by `inset`, concave fillet radii grow by `inset`, and all tangencies hold.
    """
    r = max(0.008, hw - inset)
    r_f = max(0.008, rf + inset)
    x_l = stem_x - r
    x_r = stem_x + r
    # Fixed centers for caps and concave inner fillets
    bot_cy = -stem_half_h + hw
    top_cy = stem_half_h - hw
    arm_cx = bar_end_x - hw
    fil_cx = stem_x + hw + rf
    fil_cy = hw + rf

    pts = []

    def add_arc(cx, cy, rad, a0, a1, segs, include_first=False):
        start = 0 if include_first else 1
        for i in range(start, segs + 1):
            a = a0 + (a1 - a0) * (i / segs)
            pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))

    # 1. Bottom semicircle cap (CCW: pi -> 2*pi)
    add_arc(stem_x, bot_cy, r, math.pi, 2.0 * math.pi, arc_segs, include_first=True)
    # 2. Lower concave inner fillet (CW: pi -> pi/2)
    add_arc(fil_cx, -fil_cy, r_f, math.pi, 0.5 * math.pi, arc_segs // 2 + 4, include_first=True)
    # 3. Right arm semicircle cap (CCW: -pi/2 -> +pi/2)
    add_arc(arm_cx, 0.0, r, -0.5 * math.pi, 0.5 * math.pi, arc_segs, include_first=True)
    # 4. Upper concave inner fillet (CW: -pi/2 -> -pi)
    add_arc(fil_cx, fil_cy, r_f, -0.5 * math.pi, -math.pi, arc_segs // 2 + 4, include_first=True)
    # 5. Top semicircle cap (CCW: 0 -> pi)
    add_arc(stem_x, top_cy, r, 0.0, math.pi, arc_segs, include_first=True)
    # Left wall automatically closes back to index 0
    return pts


def build_monolithic_turnstile(name, stem_x, stem_half_h, bar_end_x, width, y_front, y_back, bevel_w=0.036, rf=0.088, mat=None, col=None):
    """Build a seamless single-piece CNC-chamfered ⊢ billet lying in the X-Z plane."""
    hw = width * 0.5
    b = min(bevel_w, hw * 0.42)
    # Parallel inward-offset profile rings (front flat -> curved chamfer -> vertical flank -> back lip)
    profile = [
        (b + 0.010, y_front),          # inner flat anchor keeps cap normals strictly (0,-1,0)
        (b, y_front),
        (b * 0.62, y_front + b * 0.07),
        (b * 0.30, y_front + b * 0.24),
        (b * 0.08, y_front + b * 0.56),
        (0.0, y_front + b),
        (0.0, y_back - b * 0.22),
        (-b * 0.06, y_back),
    ]

    bm = bmesh.new()
    rings = []
    for inset, yv in profile:
        pts = turnstile_contour_points(
            stem_x=stem_x,
            stem_half_h=stem_half_h,
            bar_end_x=bar_end_x,
            hw=hw,
            rf=rf,
            inset=inset,
            arc_segs=20,
        )
        rings.append([bm.verts.new((x, yv, z)) for x, z in pts])

    n = len(rings[0])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    front_cap = bm.faces.new(list(reversed(rings[0])))
    back_cap = bm.faces.new(rings[-1])
    bmesh.ops.triangulate(bm, faces=[front_cap, back_cap], ngon_method="BEAUTY")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    if col is not None:
        link_obj(obj, col)
    set_smooth(obj)
    return obj


def build_turnstile_symbol(col, mats):
    objs = []

    # Proportions inspired directly by assets/logo-dark.svg (seamless single-piece billet ⊢)
    stem_x = -0.32
    stem_half_h = 0.56
    bar_end_x = 0.36
    orb_x = 0.44
    orb_y = -0.270

    # Recessed dark emerald-anodized monolithic collar directly beneath the ⊢ mark
    objs.append(
        build_monolithic_turnstile(
            "TurnstileCollar",
            stem_x=stem_x,
            stem_half_h=stem_half_h + 0.032,
            bar_end_x=bar_end_x + 0.025,
            width=0.258,
            y_front=-0.204,
            y_back=-0.155,
            bevel_w=0.020,
            rf=0.080,
            mat=mats["collar"],
            col=col,
        )
    )

    # Raised seamless brushed-platinum ⊢ billet (zero T-junction seam!)
    objs.append(
        build_monolithic_turnstile(
            "TurnstilePlatinum",
            stem_x=stem_x,
            stem_half_h=stem_half_h,
            bar_end_x=bar_end_x,
            width=0.196,
            y_front=-0.318,
            y_back=-0.188,
            bevel_w=0.038,
            rf=0.095,
            mat=mats["platinum"],
            col=col,
        )
    )

    # Machined socket cradle ring where the emerald verification orb seats at the tip
    bpy.ops.mesh.primitive_torus_add(
        major_segments=96,
        minor_segments=32,
        major_radius=0.205,
        minor_radius=0.032,
        location=(orb_x, -0.214, 0.0),
        rotation=(math.radians(90.0), 0.0, 0.0),
    )
    cradle = bpy.context.active_object
    cradle.name = "OrbSocketCradle"
    cradle.data.materials.append(mats["platinum"])
    link_obj(cradle, col)
    set_smooth(cradle)
    objs.append(cradle)

    # Outer translucent jewel-emerald crystal glass orb
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=96,
        ring_count=64,
        radius=0.215,
        location=(orb_x, orb_y, 0.0),
    )
    orb = bpy.context.active_object
    orb.name = "EmeraldCrystalOrb"
    orb.data.materials.append(mats["emerald_glass"])
    link_obj(orb, col)
    set_smooth(orb)
    objs.append(orb)

    # Inner glowing rich-emerald core sphere
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=64,
        ring_count=48,
        radius=0.105,
        location=(orb_x, orb_y, 0.0),
    )
    core = bpy.context.active_object
    core.name = "EmeraldOrbCore"
    core.data.materials.append(mats["emerald_core"])
    link_obj(core, col)
    set_smooth(core)
    objs.append(core)

    return objs


def build_machined_ring(name, major_r, width_radial, thickness_axial, rot_deg, mat, col, segments=220):
    """Build a crisp flat-chamfered machined orbital ring (never a blobby torus)."""
    bm = bmesh.new()
    hw = width_radial * 0.5
    ht = thickness_axial * 0.5
    ch = min(hw, ht) * 0.32

    # 8-point chamfered rectangular cross-section in (r, z)
    sec = [
        (major_r - hw + ch, -ht),
        (major_r + hw - ch, -ht),
        (major_r + hw, -ht + ch),
        (major_r + hw, ht - ch),
        (major_r + hw - ch, ht),
        (major_r - hw + ch, ht),
        (major_r - hw, ht - ch),
        (major_r - hw, -ht + ch),
    ]
    n_sec = len(sec)
    rings = []
    for i in range(segments):
        a = (2.0 * math.pi * i) / segments
        ca, sa = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r * ca, r * sa, z)) for r, z in sec])

    for i in range(segments):
        j = (i + 1) % segments
        r0, r1 = rings[i], rings[j]
        for k in range(n_sec):
            kn = (k + 1) % n_sec
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
    obj.data.materials.append(mat)
    link_obj(obj, col)
    set_smooth(obj)
    return obj


def build_orbital_node(name, major_r, angle_deg, ring_rot_deg, radius, mat, col):
    rot = Euler([math.radians(a) for a in ring_rot_deg], "XYZ").to_matrix()
    a = math.radians(angle_deg)
    local_pos = Vector((major_r * math.cos(a), major_r * math.sin(a), 0.0))
    world_pos = rot @ local_pos
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=radius, location=world_pos)
    bead = bpy.context.active_object
    bead.name = name
    bead.data.materials.append(mat)
    link_obj(bead, col)
    set_smooth(bead)
    return bead


def build_orbital_rings(col, mats):
    objs = []

    # Outer brushed gunmetal precision ring (tight, bold architectural orbit)
    outer_rot = (72.0, 20.0, -24.0)
    outer_r = 1.94
    objs.append(
        build_machined_ring(
            "OuterOrbitalRing",
            major_r=outer_r,
            width_radial=0.056,
            thickness_axial=0.028,
            rot_deg=outer_rot,
            mat=mats["gunmetal"],
            col=col,
        )
    )
    # Subtle platinum beacon bead sitting on the upper-left arc
    objs.append(
        build_orbital_node(
            "OuterRingBeacon",
            major_r=outer_r,
            angle_deg=142.0,
            ring_rot_deg=outer_rot,
            radius=0.054,
            mat=mats["platinum_bead"],
            col=col,
        )
    )

    # Inner luminous emerald hairline ring (counter-tilted loop)
    inner_rot = (103.0, -17.0, 18.0)
    inner_r = 1.72
    objs.append(
        build_machined_ring(
            "InnerEmeraldLoop",
            major_r=inner_r,
            width_radial=0.026,
            thickness_axial=0.022,
            rot_deg=inner_rot,
            mat=mats["emerald_glow"],
            col=col,
        )
    )
    # Glowing emerald beacon bead riding the lower-right arc
    objs.append(
        build_orbital_node(
            "InnerRingBeacon",
            major_r=inner_r,
            angle_deg=326.0,
            ring_rot_deg=inner_rot,
            radius=0.046,
            mat=mats["emerald_core"],
            col=col,
        )
    )

    return objs


def setup_world():
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    if getattr(world, "node_tree", None) is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (500, 0)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.location = (260, 0)
    bg.inputs["Strength"].default_value = 0.65

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-560, 0)
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-340, 0)
    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-60, 0)
    elems = ramp.color_ramp.elements
    elems[0].position = 0.0
    elems[0].color = (0.018, 0.032, 0.056, 1.0)
    elems[1].position = 1.0
    elems[1].color = (0.14, 0.21, 0.32, 1.0)
    mid = ramp.color_ramp.elements.new(0.48)
    mid.color = (0.04, 0.075, 0.115, 1.0)

    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def add_area_light(name, location, target, color, energy, size_x, size_y=None, col=None):
    data = bpy.data.lights.new(name=name, type="AREA")
    data.energy = energy
    data.color = color
    data.shape = "RECTANGLE" if size_y is not None else "SQUARE"
    data.size = size_x
    if size_y is not None:
        data.size_y = size_y
    obj = bpy.data.objects.new(name=name, object_data=data)
    obj.location = Vector(location)
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if col is not None:
        link_obj(obj, col)
    else:
        bpy.context.scene.collection.objects.link(obj)
    return obj


def setup_lighting_and_camera(col, hero_empty):
    # Subtle studio 3-point + dual rim strip lights
    # 1. Cool ice-white softbox key from top-left-front
    add_area_light(
        "KeySoftbox",
        location=(-4.6, -4.8, 4.2),
        target=(0.0, -0.1, 0.0),
        color=(0.88, 0.94, 1.0),
        energy=195.0,
        size_x=3.8,
        size_y=3.2,
        col=col,
    )

    # 2. Saturated emerald rim strip behind-right kissing the chamfered right edge & orb
    add_area_light(
        "EmeraldRimRight",
        location=(4.8, 2.2, 0.8),
        target=(0.6, 0.0, 0.0),
        color=(0.06, 0.95, 0.58),
        energy=260.0,
        size_x=1.1,
        size_y=4.8,
        col=col,
    )

    # 3. Cool platinum rim strip behind-top-left separating silhouette cleanly
    add_area_light(
        "PlatinumRimTopLeft",
        location=(-3.8, 3.2, 3.6),
        target=(-0.4, 0.0, 0.6),
        color=(0.76, 0.88, 1.0),
        energy=135.0,
        size_x=3.6,
        size_y=0.9,
        col=col,
    )

    # 4. Gentle cool-slate fill light from bottom-front-left (prevents crushed darks)
    add_area_light(
        "SlateFillBottomLeft",
        location=(-3.6, -4.4, -3.0),
        target=(0.0, 0.0, -0.2),
        color=(0.56, 0.72, 0.95),
        energy=55.0,
        size_x=4.5,
        size_y=3.5,
        col=col,
    )

    # 5. Subtle emerald under-bounce kissing the bottom chamfer & rings
    add_area_light(
        "EmeraldBounceBottom",
        location=(2.2, -2.8, -3.6),
        target=(0.3, -0.1, -0.2),
        color=(0.08, 0.88, 0.58),
        energy=48.0,
        size_x=2.6,
        size_y=1.6,
        col=col,
    )

    # 6. Crisp specular pinprick kicker for the emerald crystal orb & platinum bevels
    add_area_light(
        "SpecularKicker",
        location=(2.4, -5.2, 2.8),
        target=(0.44, -0.27, 0.0),
        color=(1.0, 1.0, 1.0),
        energy=80.0,
        size_x=0.45,
        size_y=0.45,
        col=col,
    )

    # Camera: 62mm lens for sleek product-photography compression, generous margins
    cam_data = bpy.data.cameras.new("HeroCamera")
    cam_data.lens = 62.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("HeroCamera", cam_data)
    cam_obj.location = Vector((0.0, -9.2, 0.58))
    cam_dir = Vector((0.0, 0.0, 0.0)) - cam_obj.location
    cam_obj.rotation_euler = cam_dir.to_track_quat("-Z", "Y").to_euler()
    link_obj(cam_obj, col)
    bpy.context.scene.camera = cam_obj

    # Subtle 3/4 architectural angle: face turns slightly LEFT (-X) toward the OG typography
    # and showcases the gleaming machined right-side chamfer + emerald seam groove
    hero_empty.rotation_euler = Euler(
        (math.radians(-6.5), math.radians(-2.5), math.radians(-24.0)), "XYZ"
    )
    return cam_obj


def configure_cycles(scene, res, samples, force_cpu=False):
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15

    # Color management: AgX for rich metallic highlights and crisp emerald saturation
    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            scene.view_settings.look = "None"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.20

    cycles = scene.cycles
    cycles.samples = samples
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.015
    cycles.max_bounces = 8
    cycles.diffuse_bounces = 4
    cycles.glossy_bounces = 6
    cycles.transmission_bounces = 8
    cycles.transparent_max_bounces = 8
    cycles.sample_clamp_indirect = 8.0

    # OpenImageDenoise if available
    cycles.use_denoising = True
    if hasattr(cycles, "denoiser"):
        try:
            cycles.denoiser = "OPENIMAGEDENOISE"
        except Exception:
            pass
    if hasattr(cycles, "denoising_input_passes"):
        try:
            cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        except Exception:
            pass

    backend = "CPU"
    if not force_cpu:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            gpu_enabled = False
            for d in prefs.devices:
                if d.type == "METAL":
                    d.use = True
                    gpu_enabled = True
                else:
                    d.use = False
            if gpu_enabled:
                cycles.device = "GPU"
                backend = "METAL GPU"
            else:
                cycles.device = "CPU"
        except Exception as exc:
            print(f"[render-brand-3d] Metal GPU unavailable ({exc}); falling back to CPU")
            cycles.device = "CPU"
    else:
        cycles.device = "CPU"

    return backend


def main():
    args = parse_args()
    out_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    t0 = time.time()
    clear_scene()
    scene = bpy.context.scene

    hero_col = get_or_create_collection("Hero")
    rig_col = get_or_create_collection("Rig")

    mats = build_materials()

    hero_empty = bpy.data.objects.new("HeroRoot", None)
    link_obj(hero_empty, hero_col)

    monolith_objs = build_monolith(hero_col, mats)
    symbol_objs = build_turnstile_symbol(hero_col, mats)
    ring_objs = build_orbital_rings(hero_col, mats)

    for obj in monolith_objs + symbol_objs + ring_objs:
        obj.parent = hero_empty

    setup_world()
    setup_lighting_and_camera(rig_col, hero_empty)
    backend = configure_cycles(scene, args.res, args.samples, force_cpu=args.cpu)

    scene.render.filepath = out_path
    print(
        f"[render-brand-3d] Rendering {args.res}x{args.res} @ {args.samples} spp "
        f"({backend}) -> {out_path}"
    )
    bpy.ops.render.render(write_still=True)
    elapsed = time.time() - t0
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[render-brand-3d] Done in {elapsed:.1f}s ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
