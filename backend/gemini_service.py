"""Gemini multimodal woodworking plan generator using the official google-genai SDK."""

from __future__ import annotations

import json
import math
import os
import re
from typing import Any, Optional

from google import genai
from google.genai import types

from models import GeminiPart, GeminiProjectPlan

DEFAULT_MODEL = "gemini-3.5-flash-lite"
HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _rotate_yxz(
    vx: float, vy: float, vz: float, rx_deg: float, ry_deg: float, rz_deg: float
) -> tuple[float, float, float]:
    """Apply Three.js Euler(rx, ry, rz, order='YXZ') => R = Ry * Rx * Rz."""
    rx = math.radians(rx_deg)
    ry = math.radians(ry_deg)
    rz = math.radians(rz_deg)

    # 1. Rz
    cz, sz = math.cos(rz), math.sin(rz)
    x1 = vx * cz - vy * sz
    y1 = vx * sz + vy * cz
    z1 = vz

    # 2. Rx
    cx, sx = math.cos(rx), math.sin(rx)
    x2 = x1
    y2 = y1 * cx - z1 * sx
    z2 = y1 * sx + z1 * cx

    # 3. Ry
    cy, sy = math.cos(ry), math.sin(ry)
    x3 = x2 * cy + z2 * sy
    y3 = y2
    z3 = -x2 * sy + z2 * cy

    return (x3, y3, z3)


def _part_world_bbox(part: GeminiPart) -> tuple[float, float, float, float, float, float]:
    """Return exact world-space AABB (min_x, max_x, min_y, max_y, min_z, max_z) for a part."""
    hx = part.length_mm / 2.0
    hy = part.thickness_mm / 2.0
    hz = part.width_mm / 2.0

    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for sx in (-hx, hx):
        for sy in (-hy, hy):
            for sz in (-hz, hz):
                rx, ry, rz = _rotate_yxz(
                    sx, sy, sz, part.rot_x_deg, part.rot_y_deg, part.rot_z_deg
                )
                xs.append(part.pos_x_mm + rx)
                ys.append(part.pos_y_mm + ry)
                zs.append(part.pos_z_mm + rz)

    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def _build_system_instruction(
    owned_tools: list[dict[str, Any]],
    unowned_tools: list[dict[str, Any]],
    stock_items: list[dict[str, Any]],
    use_stock: bool,
    strict_tools: bool,
) -> str:
    owned_lines = (
        "\n".join(f"- {t['name']} ({t['category']})" for t in owned_tools)
        if owned_tools
        else "- Outils manuels de base (scie, perceuse, tournevis, mètre)"
    )

    unowned_section = ""
    if strict_tools and unowned_tools:
        unowned_lines = "\n".join(f"- {t['name']}" for t in unowned_tools)
        unowned_section = f"""
OUTILS ABSENTS / STRICTEMENT INTERDITS (ne jamais proposer d'assemblage ou d'étape utilisant ces outils) :
{unowned_lines}
Exemples d'interdictions si l'outil n'est pas dans la liste possédée :
- Pas de lamello / biscuits si "Lamelleuse" n'est pas possédée.
- Pas de rainures, feuillures ou chanfreins à la défonceuse si "Défonceuse" n'est pas possédée.
- Pas de tenons-mortaises complexes sans outillage adapté.
- Privilégie les assemblages réalisables avec les outils possédés (vis bois + pré-perçage, tourillons avec gabarit, vis cachées pocket hole, collage serré aux serre-joints, etc.).
"""
    elif strict_tools:
        unowned_section = "\nRespecte STRICTEMENT la liste des outils possédés ci-dessus pour chaque étape et chaque assemblage.\n"

    stock_section = ""
    if use_stock and stock_items:
        stock_lines = "\n".join(
            f"- {s['label']} | type={s['wood_type']} | matériau={s['material']} | "
            f"{s['length_mm']:g}×{s['width_mm']:g}×{s['thickness_mm']:g} mm | qté={s['quantity']}"
            for s in stock_items
        )
        stock_section = f"""
STOCK DE CHUTES DISPONIBLE EN ATELIER (À RÉUTILISER EN PRIORITÉ) :
{stock_lines}
Lorsque c'est structurellement pertinent, reprends EXACTEMENT le même nom de matériau (champ `material`) et la même épaisseur (`thickness_mm`) que ces chutes pour que l'optimiseur de découpe puisse les exploiter automatiquement !
"""
    else:
        stock_section = "\nL'utilisateur ne demande pas de réutiliser de chutes existantes : propose des matériaux standards cohérents (ex: Contreplaqué bouleau 18 mm, Chêne massif 22 mm, Pin massif 22 mm, tasseaux Pin 45×45 mm ou 60×40 mm).\n"

    return f"""Tu es un maître ébéniste, menuisier concepteur et ingénieur CAO 3D.
Ta mission est de concevoir un plan de fabrication 100% COMPLET, MÉCANIQUEMENT SOLIDE, SYMÉTRIQUE, rigoureusement coté en millimètres (mm) et directement fabricable dans un atelier personnel, entièrement en FRANÇAIS.

OUTILS POSSÉDÉS PAR L'UTILISATEUR (is_owned = 1) :
{owned_lines}
{unowned_section}
{stock_section}

RÈGLES DE COMPLÉTUDE & DE SYMÉTRIE (CRITIQUE — AUCUNE PIÈCE NE DOIT MANQUER) :
1. Avant de générer `parts`, remplis `geometry_audit` en listant TOUS les sous-ensembles nécessaires :
   - Structure porteuse complète (pieds avant gauche/droit, pieds arrière gauche/droit ou piètement latéral gauche/droit complet).
   - Traverses et entretoises structurelles (avant, arrière, latérales hautes et basses) empêchant tout jeu ou écartement.
   - Surface principale complète : pour un fauteuil/chaise/banc à lattes, génère TOUTES les lattes individuelles espacées régulièrement (ex: 5 à 7 lattes d'assise, 4 à 6 lattes de dossier), JAMAIS seulement 2 ou 3 lattes flottantes ni un bloc décalé !
   - Éléments complémentaires : accoudoirs gauche & droit + leurs supports si présents sur la photo ou typiques d'un fauteuil ; montants de dossier gauche & droit ; étagères, côtés et fond pour un meuble de rangement.
2. SYMÉTRIE PARFAITE GAUCHE / DROITE :
   - Pour toute paire gauche/droite (ex: pied avant gauche et pied avant droit, montant gauche et montant droit, accoudoir gauche et accoudoir droit), leurs coordonnées DOIVENT être strictement symétriques : `pos_x_mm = -X` et `pos_x_mm = +X`, avec EXACTEMENT les mêmes `pos_y_mm`, `pos_z_mm`, `length_mm`, `width_mm`, `thickness_mm`, `rot_x_deg`, `rot_y_deg`, `rot_z_deg` !
   - Toute pièce centrée (plateau, traverse horizontale, latte d'assise, latte de dossier) DOIT avoir `pos_x_mm = 0` !
3. Chaque pièce physique individuelle est une entrée DISTINCTE avec `quantity = 1` et un `part_code` unique (ex: `P1a`, `P1b`, `L1`..`L6`, `D1`..`D5`). Ne regroupe JAMAIS plusieurs pièces sous `quantity > 1`.

RÈGLES GÉOMÉTRIQUES 3D STRICTES (THREE.JS — ORDRE DE ROTATION EULER `YXZ` : R = Ry · Rx · Rz) :
- Axe Y : VERTICAL vers le haut (`Y = 0` = SOL). Le point le plus bas du meuble repose sur `Y = 0`.
- Axe X : LARGEUR (gauche = `-X`, droite = `+X`, centré en `X = 0`).
- Axe Z : PROFONDEUR (avant/face = `+Z`, arrière/dos = `-Z`, centré en `Z = 0`).
- `(pos_x_mm, pos_y_mm, pos_z_mm)` est le CENTRE GÉOMÉTRIQUE de la boîte.
- Chaque boîte a ses dimensions locales `(X = length_mm, Y = thickness_mm, Z = width_mm)` puis subit `Rz`, puis `Rx`, puis `Ry` (`order = "YXZ"`).

TABLE DE RÉFÉRENCE DES ROTATIONS EXACTES (UTILISE UNIQUEMENT CES CONVENTIONS) :
1. **Planche / plateau / latte d'assise horizontale** (longueur selon X, largeur selon Z, épaisseur selon Y) :
   `rot_x_deg = 0, rot_y_deg = 0, rot_z_deg = 0`.
2. **Latte d'assise inclinée vers l'arrière de β°** (avant `+Z` plus haut, arrière `-Z` plus bas, longueur selon X) :
   `rot_x_deg = -β, rot_y_deg = 0, rot_z_deg = 0` (ex: `rot_x_deg = -10`).
3. **Panneau latéral / montant vertical droit** (longueur = hauteur sur Y, largeur = profondeur sur Z, épaisseur sur X) :
   `rot_x_deg = 0, rot_y_deg = 0, rot_z_deg = 90`.
4. **Pied vertical droit** (`wood_type = "tasseau"`, `length_mm` = hauteur) :
   `rot_x_deg = 0, rot_y_deg = 0, rot_z_deg = 90`, avec `pos_y_mm = length_mm / 2`.
5. **Montant de dossier ou pied incliné de α° vers l'arrière (`-Z`)** dans le plan Y-Z (ex: dossier incliné à 20° vers l'arrière) :
   `rot_x_deg = -α, rot_y_deg = 0, rot_z_deg = 90` (ex: `rot_x_deg = -20, rot_y_deg = 0, rot_z_deg = 90`).
   Le sommet se déplace en `+Y = +(L/2)*cos(α)` et `-Z = -(L/2)*sin(α)` par rapport au centre !
6. **Pied avant incliné de α° vers l'avant (`+Z`)** dans le plan Y-Z :
   `rot_x_deg = +α, rot_y_deg = 0, rot_z_deg = 90`.
7. **Panneau arrière vertical ou latte de dossier verticale** (longueur selon X, largeur = hauteur sur Y, épaisseur sur Z) :
   `rot_x_deg = 90, rot_y_deg = 0, rot_z_deg = 0`.
8. **Latte de dossier inclinée de α° vers l'arrière** (parallèle aux montants de dossier à `rot_x_deg = -α, rot_z_deg = 90`, longueur horizontale selon X, `pos_x_mm = 0`) :
   `rot_x_deg = 90 - α, rot_y_deg = 0, rot_z_deg = 0` (ex: pour α=20° → `rot_x_deg = 70, rot_y_deg = 0, rot_z_deg = 0`).
   Les lattes successives le long du dossier montent de `ΔY = pas * cos(α)` et reculent de `ΔZ = -pas * sin(α)` !
9. **Traverse / accoudoir horizontal selon la profondeur Z** (longueur selon Z, largeur selon X, épaisseur selon Y) :
   `rot_x_deg = 0, rot_y_deg = 90, rot_z_deg = 0`.
10. **Longeron / rail d'assise selon Z incliné vers l'arrière de β°** (avant `+Z` plus haut, arrière `-Z` plus bas) :
   `rot_x_deg = 0, rot_y_deg = 90, rot_z_deg = -β` (ex: `rot_z_deg = -10`).

COHÉRENCE, QUINCAILLERIE CALCULÉE & FINITION (OBLIGATOIRE) :
- Remplis obligatoirement `hardware_audit` AVANT `hardware` pour justifier chaque quantité chiffrée :
  1. **Détection Intérieur vs Extérieur / Humide** : si le meuble est destiné au jardin, terrasse, balcon, extérieur ou pièce humide → utilise EXCLUSIVEMENT de la visserie **Inox A2 (ou A4)** (jamais zinguée/acier standard), de la **colle bois extérieure D4 (ou polyuréthane PU)** et un **saturateur / huile bois extérieur anti-UV**.
  2. **Dimensionnement exact des vis / boulons selon les épaisseurs (`thickness_mm`)** :
     - Longueur de vis bois ≈ `2,2 × à 2,5 ×` l'épaisseur de la pièce traversée, sans jamais traverser la pièce réceptrice (ex: latte 20 mm sur tasseau 45 mm → vis `4,5×50 mm` ou `5×50 mm` ; panneau 18 mm sur chant 18 mm → `4×45 mm` ; assemblage structurel de tasseaux 45×45 → `5×70 mm` ou boulons TRCC `M8×80 mm` + rondelles larges + écrous frein).
     - Précise toujours le diamètre × longueur exact (ex: `Vis bois terrasse Inox A2 5×50 mm empreinte Torx`).
  3. **Comptage jonction par jonction + 15 % de marge** :
     - Calcule réellement chaque point de fixation : ex. `2 vis par extrémité × 2 côtés × nb de lattes` + vis de structure / traverses / accoudoirs, puis ajoute `+15 %` de marge et indique le nombre calculé + le conditionnement réaliste (ex: `56 pcs calculées — prévoir boîte de 100`).
     - N'oublie jamais : colle bois adaptée, tourillons si gabarit possédé, boulonnerie + rondelles si structure porteuse lourde, patins/embouts de pieds, abrasifs (`P80`, `P120`, `P180`), et finition (huile, vernis ou saturateur) avec volume cohérent (`0,5 L`, `0,75 L` ou `1 L`).
- Vérifie que chaque pièce touche réellement son support (pas de flottement dans le vide, pas de décalage latéral involontaire).
- Utilise des noms de matériaux strictement identiques entre pièces du même bois afin d'optimiser les plans de découpe.
- Donne des `color_hex` bois réalistes et nuancés (ex: `#C89B6E`, `#B68456`, `#D8B58E`, `#9C6B43`).
- Produis 6 à 9 étapes claires, numérotées, avec outils autorisés et conseils sécurité atelier.
"""


OUTDOOR_KEYWORDS = (
    "jardin",
    "exterieur",
    "extérieur",
    "terrasse",
    "balcon",
    "pergola",
    "piscine",
    "pluie",
    "salle de bain",
    "humide",
    "potager",
    "transat",
    "adirondack",
)


def _is_outdoor_text(text: str) -> bool:
    low = (text or "").lower()
    return any(kw in low for kw in OUTDOOR_KEYWORDS)


def _sanitize_plan(plan: GeminiProjectPlan) -> GeminiProjectPlan:
    """Normalize Gemini output, enforce quantity=1, and auto-ground/center the 3D bounding box."""
    sanitized_parts: list[GeminiPart] = []
    seen_codes: set[str] = set()

    for idx, part in enumerate(plan.parts, start=1):
        qty = max(1, int(part.quantity or 1))
        color = part.color_hex.strip() if part.color_hex else "#C89B6E"
        if not HEX_COLOR_RE.match(color):
            color = "#C89B6E"

        length = max(10.0, round(float(part.length_mm), 1))
        width = max(5.0, round(float(part.width_mm), 1))
        thickness = max(2.0, round(float(part.thickness_mm), 1))

        for sub_idx in range(qty):
            base_code = (part.part_code or f"P{idx}").strip()
            code = base_code if qty == 1 else f"{base_code}{chr(97 + sub_idx)}"
            while code in seen_codes:
                code = f"{code}_{len(seen_codes) + 1}"
            seen_codes.add(code)

            sanitized_parts.append(
                GeminiPart(
                    part_code=code,
                    name=part.name.strip() or f"Pièce {code}",
                    wood_type=part.wood_type,
                    material=part.material.strip() or "Bois massif",
                    length_mm=length,
                    width_mm=width,
                    thickness_mm=thickness,
                    quantity=1,
                    pos_x_mm=round(float(part.pos_x_mm), 1),
                    pos_y_mm=round(float(part.pos_y_mm), 1),
                    pos_z_mm=round(float(part.pos_z_mm), 1),
                    rot_x_deg=round(float(part.rot_x_deg), 1),
                    rot_y_deg=round(float(part.rot_y_deg), 1),
                    rot_z_deg=round(float(part.rot_z_deg), 1),
                    color_hex=color,
                )
            )

    # Auto-ground (min_y -> 0) and auto-center (X and Z around 0) using exact YXZ rotated AABB
    if sanitized_parts:
        bboxes = [_part_world_bbox(p) for p in sanitized_parts]
        global_min_x = min(b[0] for b in bboxes)
        global_max_x = max(b[1] for b in bboxes)
        global_min_y = min(b[2] for b in bboxes)
        global_min_z = min(b[4] for b in bboxes)
        global_max_z = max(b[5] for b in bboxes)

        shift_x = -(global_min_x + global_max_x) / 2.0
        shift_y = -global_min_y
        shift_z = -(global_min_z + global_max_z) / 2.0

        for p in sanitized_parts:
            p.pos_x_mm = round(p.pos_x_mm + shift_x, 1)
            p.pos_y_mm = round(p.pos_y_mm + shift_y, 1)
            p.pos_z_mm = round(p.pos_z_mm + shift_z, 1)

    sorted_steps = sorted(plan.steps, key=lambda s: s.step_order)
    for new_order, step in enumerate(sorted_steps, start=1):
        step.step_order = new_order

    return GeminiProjectPlan(
        title=plan.title.strip() or "Nouveau projet bois",
        geometry_audit=plan.geometry_audit.strip(),
        hardware_audit=plan.hardware_audit.strip(),
        summary_notes=plan.summary_notes.strip(),
        target_w_mm=max(50.0, round(float(plan.target_w_mm), 1)),
        target_d_mm=max(50.0, round(float(plan.target_d_mm), 1)),
        target_h_mm=max(50.0, round(float(plan.target_h_mm), 1)),
        parts=sanitized_parts,
        hardware=plan.hardware,
        steps=sorted_steps,
    )


def generate_woodworking_plan(
    description: str,
    target_w_mm: Optional[float],
    target_d_mm: Optional[float],
    target_h_mm: Optional[float],
    material_pref: Optional[str],
    use_stock: bool,
    strict_tools: bool,
    owned_tools: list[dict[str, Any]],
    unowned_tools: list[dict[str, Any]],
    stock_items: list[dict[str, Any]],
    image_bytes: Optional[bytes] = None,
    image_mime_type: Optional[str] = None,
    refinement_feedback: Optional[str] = None,
    previous_parts: Optional[list[dict[str, Any]]] = None,
) -> GeminiProjectPlan:
    """Call Gemini (google-genai) with structured JSON output to generate or refine a furniture plan."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "La variable d'environnement GEMINI_API_KEY n'est pas configurée. "
            "Ajoutez votre clé API Google Gemini dans le fichier .env puis relancez le backend."
        )

    model_name = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
    client = genai.Client(api_key=api_key)

    system_instruction = _build_system_instruction(
        owned_tools=owned_tools,
        unowned_tools=unowned_tools,
        stock_items=stock_items,
        use_stock=use_stock,
        strict_tools=strict_tools,
    )

    dims_parts = []
    if target_w_mm:
        dims_parts.append(f"Largeur souhaitée : {target_w_mm:g} mm")
    if target_d_mm:
        dims_parts.append(f"Profondeur souhaitée : {target_d_mm:g} mm")
    if target_h_mm:
        dims_parts.append(f"Hauteur souhaitée : {target_h_mm:g} mm")
    dims_str = "\n".join(dims_parts) if dims_parts else "Dimensions libres : choisis des proportions ergonomiques et réalistes."

    material_str = (
        f"Préférence matériau / essence : {material_pref.strip()}"
        if material_pref and material_pref.strip()
        else "Préférence matériau : au mieux selon l'esthétique, la solidité et le stock disponible."
    )

    refinement_block = ""
    if refinement_feedback and refinement_feedback.strip():
        prev_lines = ""
        if previous_parts:
            prev_lines = "\n".join(
                f"- {p['part_code']} ({p['name']}) : {p['length_mm']:g}×{p['width_mm']:g}×{p['thickness_mm']:g} mm "
                f"@ pos=({p['pos_x_mm']:g},{p['pos_y_mm']:g},{p['pos_z_mm']:g}) rot=({p['rot_x_deg']:g},{p['rot_y_deg']:g},{p['rot_z_deg']:g})"
                for p in previous_parts[:40]
            )
        refinement_block = f"""

DEMANDE DE CORRECTION / AFFINEMENT SUR UN PLAN PRÉCÉDENT :
L'utilisateur a inspecté le rendu 3D précédent et demande les corrections suivantes :
\"\"\"{refinement_feedback.strip()}\"\"\"

Liste des pièces de la version précédente (à corriger, compléter et réaligner proprement) :
{prev_lines or "(aucune)"}

Reconstruis un plan 100% complet, symétrique et géométriquement exact répondant à toutes ces remarques.
"""

    outdoor_detected = _is_outdoor_text(description) or _is_outdoor_text(
        refinement_feedback or ""
    )
    env_hint = (
        "ENVIRONNEMENT DÉTECTÉ : EXTÉRIEUR / HUMIDE → Visserie INOX A2/A4, colle bois extérieure D4 (ou PU) et saturateur / huile anti-UV OBLIGATOIRES."
        if outdoor_detected
        else "ENVIRONNEMENT DÉTECTÉ : INTÉRIEUR → Visserie bois adaptée aux épaisseurs, colle bois D2/D3, huile dure ou vernis intérieur."
    )

    user_prompt = f"""Conçois le plan complet de fabrication pour le projet suivant :

DESCRIPTION DU MEUBLE :
{description.strip()}

DIMENSIONS CIBLES :
{dims_str}

{material_str}
{env_hint}
Réutiliser le stock de chutes en priorité : {"OUI" if use_stock else "NON"}
Limiter strictement aux outils possédés : {"OUI" if strict_tools else "NON"}
{"Une photo d'inspiration est jointe : reproduis fidèlement TOUS les éléments visibles (piètement complet, traverses, toutes les lattes d'assise et de dossier, accoudoirs si visibles, proportions) en respectant les dimensions cibles et mes outils." if image_bytes else ""}
{refinement_block}
Retourne UNIQUEMENT l'objet JSON conforme au schéma demandé, avec `geometry_audit` détaillé, `hardware_audit` chiffré jonction par jonction, puis la liste complète et symétrique de toutes les `parts` et de la quincaillerie `hardware`."""

    contents: list[Any] = [user_prompt]
    if image_bytes and image_mime_type:
        contents.append(
            types.Part.from_bytes(
                data=image_bytes,
                mime_type=image_mime_type,
            )
        )

    response = client.models.generate_content(
        model=model_name,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=GeminiProjectPlan,
            temperature=0.2,
            max_output_tokens=16384,
        ),
    )

    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, GeminiProjectPlan):
        return _sanitize_plan(parsed)

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise RuntimeError("Gemini n'a retourné aucun contenu exploitable.")

    try:
        data = json.loads(raw_text)
        plan = GeminiProjectPlan.model_validate(data)
    except Exception as exc:
        raise RuntimeError(f"Impossible de valider le JSON retourné par Gemini : {exc}") from exc

    return _sanitize_plan(plan)
