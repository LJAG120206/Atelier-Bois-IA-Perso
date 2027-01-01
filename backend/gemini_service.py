"""Gemini multimodal woodworking plan generator using the official google-genai SDK."""

from __future__ import annotations

import json
import os
import re
from typing import Any, Optional

from google import genai
from google.genai import types

from models import GeminiPart, GeminiProjectPlan

DEFAULT_MODEL = "gemini-3.5-flash-lite"
HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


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
        stock_section = "\nL'utilisateur ne demande pas de réutiliser de chutes existantes : propose des matériaux standards cohérents (ex: Contreplaqué bouleau 18 mm, Chêne massif 20 mm, Pin massif 18 mm, tasseaux Pin 45×45 mm).\n"

    return f"""Tu es un maître ébéniste, menuisier concepteur et ingénieur CAO 3D.
Ta mission est de concevoir un plan de fabrication complet, réaliste, rigoureusement coté en millimètres (mm) et directement fabricable dans un atelier personnel, entièrement en FRANÇAIS.

OUTILS POSSÉDÉS PAR L'UTILISATEUR (is_owned = 1) :
{owned_lines}
{unowned_section}
{stock_section}

RÈGLES GÉOMÉTRIQUES 3D STRICTES (POUR LE RENDU THREE.JS) :
1. Toutes les cotes (`length_mm`, `width_mm`, `thickness_mm`, `pos_x_mm`, `pos_y_mm`, `pos_z_mm`) sont en MILLIMÈTRES (mm).
2. Chaque pièce physique individuelle doit être une entrée DISTINCTE avec `quantity = 1` et un `part_code` unique (ex: `P1a`, `P1b`, `P1c`, `P1d` pour 4 pieds ou `M1`, `M2` pour 2 montants). Ne regroupe JAMAIS plusieurs pièces symétriques sous `quantity > 1`.
3. Repère Three.js :
   - Axe Y : VERTICAL vers le haut (`Y = 0` correspond au SOL). Aucune pièce ne doit descendre sous `Y = 0`.
   - Axe X : LARGEUR du meuble, centré en `X = 0` (de `-target_w_mm/2` à `+target_w_mm/2`).
   - Axe Z : PROFONDEUR du meuble, centré en `Z = 0` (de `-target_d_mm/2` à `+target_d_mm/2`, face avant vers `+Z`).
   - `(pos_x_mm, pos_y_mm, pos_z_mm)` est le CENTRE GÉOMÉTRIQUE de la boîte.
4. Convention de boîte locale dans Three.js :
   Dans le viewer 3D, chaque pièce est créée comme une boîte de dimensions locales `(X = length_mm, Y = thickness_mm, Z = width_mm)` puis tournée par `(rot_x_deg, rot_y_deg, rot_z_deg)` (ordre XYZ) :
   - Plateau / étagère horizontale : `rot_x_deg=0, rot_y_deg=0, rot_z_deg=0`. Exemple : plateau 1200×600×24 mm posé au sommet d'une table de 750 mm -> `length_mm=1200, width_mm=600, thickness_mm=24, pos_x_mm=0, pos_y_mm=738, pos_z_mm=0`.
   - Montant vertical gauche/droit (paroi latérale) : `rot_z_deg=90, rot_x_deg=0, rot_y_deg=0`. Sa `length_mm` devient sa hauteur verticale (Y), sa `thickness_mm` son épaisseur sur X, et sa `width_mm` sa profondeur sur Z. Exemple : montant hauteur 720, profondeur 350, épaisseur 18 mm -> `pos_y_mm=360`, `pos_x_mm=±(W/2 - 9)`.
   - Fond vertical (panneau arrière) : `rot_x_deg=90, rot_y_deg=0, rot_z_deg=0`. Sa `length_mm` est sa largeur sur X, sa `width_mm` devient sa hauteur sur Y, et sa `thickness_mm` son épaisseur sur Z.
   - Pied vertical (`wood_type="tasseau"`) : `length_mm` = hauteur du pied (ex: 726), `width_mm` = 45, `thickness_mm` = 45, `rot_z_deg=90`, `pos_y_mm = 726 / 2 = 363`.
   - Traverse horizontale le long de X : `rot_x_deg=0, rot_y_deg=0, rot_z_deg=0` (ou `rot_x_deg=90` si posée sur chant pour plus de rigidité).
   - Traverse horizontale le long de Z (profondeur) : `rot_y_deg=90` (et `rot_x_deg=90` si posée sur chant).
5. Cohérence mécanique absolue :
   - Vérifie les soustractions d'épaisseurs (ex: si un plateau de 20 mm repose sur des montants pour une hauteur totale de 800 mm, les montants mesurent 780 mm et ont `pos_y_mm = 390`).
   - Les pièces ne doivent PAS se chevaucher ni flotter dans le vide.
   - Utilise des noms de matériaux strictement identiques entre pièces du même bois (ex: toujours `"Contreplaqué bouleau"` plutôt que varier `"CP bouleau"` / `"Bouleau"`) afin d'optimiser les plans de découpe.
   - Donne des `color_hex` bois réalistes et nuancés (ex: `#D7B38C`, `#C49363`, `#A9744F`, `#E5CCA8`, `#8B5E3C`) pour distinguer subtilement les éléments dans la vue 3D.
6. Étapes de fabrication :
   - De 5 à 9 étapes claires, numérotées, réalistes (débit, traçage, perçage/usinage, montage à blanc, collage/assemblage, ponçage, finition).
   - `tools_needed` : liste d'outils séparés par des virgules.
   - `tips_safety` : vrai conseil de précision + sécurité (EPI, sens de coupe, maintien serre-joints).
"""


def _sanitize_plan(plan: GeminiProjectPlan) -> GeminiProjectPlan:
    """Normalize Gemini output so every part has valid dimensions, hex color, and quantity=1."""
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

        # Ensure length >= width for panels and bars (keep thickness as thickness)
        # Only swap length/width if clearly inverted AND no rotation conflict? Keep Gemini's
        # axis convention intact for 3D accuracy, just ensure positive sane numbers.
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
                    material=part.material.strip() or "Contreplaqué bouleau",
                    length_mm=length,
                    width_mm=width,
                    thickness_mm=thickness,
                    quantity=1,
                    pos_x_mm=round(float(part.pos_x_mm), 1),
                    pos_y_mm=max(0.0, round(float(part.pos_y_mm), 1)),
                    pos_z_mm=round(float(part.pos_z_mm), 1),
                    rot_x_deg=round(float(part.rot_x_deg), 1),
                    rot_y_deg=round(float(part.rot_y_deg), 1),
                    rot_z_deg=round(float(part.rot_z_deg), 1),
                    color_hex=color,
                )
            )

    sorted_steps = sorted(plan.steps, key=lambda s: s.step_order)
    for new_order, step in enumerate(sorted_steps, start=1):
        step.step_order = new_order

    return GeminiProjectPlan(
        title=plan.title.strip() or "Nouveau projet bois",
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
) -> GeminiProjectPlan:
    """Call Gemini (google-genai) with structured JSON output to generate a full furniture plan."""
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

    user_prompt = f"""Conçois le plan complet de fabrication pour le projet suivant :

DESCRIPTION DU MEUBLE :
{description.strip()}

DIMENSIONS CIBLES :
{dims_str}

{material_str}
Réutiliser le stock de chutes en priorité : {"OUI" if use_stock else "NON"}
Limiter strictement aux outils possédés : {"OUI" if strict_tools else "NON"}
{"Une photo d'inspiration est jointe : inspire-toi fidèlement de sa silhouette, de ses proportions et de son style tout en respectant les dimensions cibles et mes outils." if image_bytes else ""}

Retourne UNIQUEMENT l'objet JSON conforme au schéma demandé."""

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
            temperature=0.3,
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
