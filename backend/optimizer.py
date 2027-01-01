"""Pure-Python 1D & 2D woodworking cut-plan optimizer.

Features:
- 2D MaxRects (Best Short Side Fit) bin-packing for panels ('panneau') with 90° rotation allowed.
- 1D Best-Fit Decreasing bin-packing for timber/battens ('tasseau').
- Accurate saw-kerf (kerf_mm, default 3 mm) reservation between adjacent cuts without
  penalizing the trailing edge of a board or bar.
- Prioritizes user's stock offcuts (wood_stock) before allocating standard commercial
  formats (2400x1200 mm & 2500x1220 mm for panels; 2400 mm for battens).
"""

from __future__ import annotations

import math
import unicodedata
from dataclasses import dataclass
from typing import Any

from models import (
    BarLayout1D,
    BoardLayout2D,
    CutPlanGroup,
    CutPlanResponse,
    FinishEstimate,
    PlacedPart1D,
    PlacedPart2D,
    PurchaseItem,
    ReusedStockItem,
    UnplacedPart,
)

STANDARD_PANEL_FORMATS: list[tuple[float, float]] = [
    (2400.0, 1200.0),
    (2500.0, 1220.0),
]
STANDARD_BAR_LENGTH_MM: float = 2400.0
EXTENDED_BAR_LENGTH_MM: float = 3000.0


def normalize_material(text: str) -> str:
    """Normalize material names for reliable matching (case/accent insensitive)."""
    cleaned = " ".join((text or "").strip().lower().split())
    decomposed = unicodedata.normalize("NFD", cleaned)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def round_dim(val: float) -> float:
    return round(float(val), 1)


@dataclass
class PartItem:
    part_id: int
    part_code: str
    name: str
    wood_type: str
    material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    color_hex: str


@dataclass
class StockUnit:
    stock_id: int
    label: str
    wood_type: str
    material: str
    norm_material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    used: bool = False


@dataclass
class Rect:
    x: float
    y: float
    w: float
    h: float


class MaxRectsBin:
    """2D MaxRects bin-packer (Best Short Side Fit) with exact kerf handling.

    The bin virtual canvas is expanded by +kerf on width and height, and each
    placed part reserves (w + kerf, h + kerf). That guarantees:
    - At least `kerf` mm between any two adjacent pieces.
    - A piece reaching the board boundary is NOT rejected for missing trailing kerf.
    """

    def __init__(self, board_w: float, board_h: float, kerf_mm: float) -> None:
        self.board_w = float(board_w)
        self.board_h = float(board_h)
        self.kerf = max(0.0, float(kerf_mm))
        self.free_rects: list[Rect] = [
            Rect(0.0, 0.0, self.board_w + self.kerf, self.board_h + self.kerf)
        ]
        self.placements: list[PlacedPart2D] = []

    def can_fit(self, part_l: float, part_w: float) -> bool:
        return self._find_best_node(part_l, part_w) is not None

    def _find_best_node(self, part_l: float, part_w: float) -> tuple[Rect, bool, float, float] | None:
        req_w_0 = part_l + self.kerf
        req_h_0 = part_w + self.kerf
        req_w_90 = part_w + self.kerf
        req_h_90 = part_l + self.kerf

        best_rect: Rect | None = None
        best_rotated = False
        best_short_side = float("inf")
        best_long_side = float("inf")

        for fr in self.free_rects:
            # Orientation 0 deg: length along X, width along Y
            if req_w_0 <= fr.w + 1e-6 and req_h_0 <= fr.h + 1e-6:
                if fr.x + part_l <= self.board_w + 1e-6 and fr.y + part_w <= self.board_h + 1e-6:
                    leftover_h = abs(fr.w - req_w_0)
                    leftover_v = abs(fr.h - req_h_0)
                    short_side = min(leftover_h, leftover_v)
                    long_side = max(leftover_h, leftover_v)
                    if short_side < best_short_side - 1e-6 or (
                        abs(short_side - best_short_side) <= 1e-6 and long_side < best_long_side
                    ):
                        best_rect = Rect(fr.x, fr.y, req_w_0, req_h_0)
                        best_rotated = False
                        best_short_side = short_side
                        best_long_side = long_side

            # Orientation 90 deg: width along X, length along Y
            if abs(part_l - part_w) > 1e-6 and req_w_90 <= fr.w + 1e-6 and req_h_90 <= fr.h + 1e-6:
                if fr.x + part_w <= self.board_w + 1e-6 and fr.y + part_l <= self.board_h + 1e-6:
                    leftover_h = abs(fr.w - req_w_90)
                    leftover_v = abs(fr.h - req_h_90)
                    short_side = min(leftover_h, leftover_v)
                    long_side = max(leftover_h, leftover_v)
                    if short_side < best_short_side - 1e-6 or (
                        abs(short_side - best_short_side) <= 1e-6 and long_side < best_long_side
                    ):
                        best_rect = Rect(fr.x, fr.y, req_w_90, req_h_90)
                        best_rotated = True
                        best_short_side = short_side
                        best_long_side = long_side

        if best_rect is None:
            return None
        return best_rect, best_rotated, best_short_side, best_long_side

    def insert(self, part: PartItem) -> bool:
        found = self._find_best_node(part.length_mm, part.width_mm)
        if found is None:
            return False

        placed_reserved, rotated, _, _ = found
        actual_w = part.width_mm if rotated else part.length_mm
        actual_h = part.length_mm if rotated else part.width_mm

        self._split_free_rects(placed_reserved)
        self._prune_free_rects()

        self.placements.append(
            PlacedPart2D(
                part_id=part.part_id,
                part_code=part.part_code,
                name=part.name,
                x_mm=round_dim(placed_reserved.x),
                y_mm=round_dim(placed_reserved.y),
                width_mm=round_dim(actual_w),
                height_mm=round_dim(actual_h),
                original_length_mm=round_dim(part.length_mm),
                original_width_mm=round_dim(part.width_mm),
                rotated=rotated,
                color_hex=part.color_hex,
            )
        )
        return True

    def _split_free_rects(self, used: Rect) -> None:
        new_rects: list[Rect] = []
        i = 0
        while i < len(self.free_rects):
            fr = self.free_rects[i]
            if not self._intersects(fr, used):
                i += 1
                continue

            # Left split
            if used.x > fr.x + 1e-6:
                new_rects.append(Rect(fr.x, fr.y, used.x - fr.x, fr.h))
            # Right split
            if used.x + used.w < fr.x + fr.w - 1e-6:
                new_rects.append(
                    Rect(used.x + used.w, fr.y, (fr.x + fr.w) - (used.x + used.w), fr.h)
                )
            # Top split
            if used.y > fr.y + 1e-6:
                new_rects.append(Rect(fr.x, fr.y, fr.w, used.y - fr.y))
            # Bottom split
            if used.y + used.h < fr.y + fr.h - 1e-6:
                new_rects.append(
                    Rect(fr.x, used.y + used.h, fr.w, (fr.y + fr.h) - (used.y + used.h))
                )

            self.free_rects.pop(i)

        self.free_rects.extend(r for r in new_rects if r.w > 1e-3 and r.h > 1e-3)

    def _prune_free_rects(self) -> None:
        pruned: list[Rect] = []
        n = len(self.free_rects)
        for i in range(n):
            ri = self.free_rects[i]
            contained = False
            for j in range(n):
                if i == j:
                    continue
                rj = self.free_rects[j]
                if self._contains(rj, ri):
                    # Avoid removing equal rectangles twice
                    if self._contains(ri, rj) and i < j:
                        continue
                    contained = True
                    break
            if not contained:
                pruned.append(ri)
        self.free_rects = pruned

    @staticmethod
    def _intersects(a: Rect, b: Rect) -> bool:
        return not (
            a.x + a.w <= b.x + 1e-6
            or b.x + b.w <= a.x + 1e-6
            or a.y + a.h <= b.y + 1e-6
            or b.y + b.h <= a.y + 1e-6
        )

    @staticmethod
    def _contains(outer: Rect, inner: Rect) -> bool:
        return (
            inner.x >= outer.x - 1e-6
            and inner.y >= outer.y - 1e-6
            and inner.x + inner.w <= outer.x + outer.w + 1e-6
            and inner.y + inner.h <= outer.y + outer.h + 1e-6
        )

    @property
    def used_area(self) -> float:
        return sum(p.width_mm * p.height_mm for p in self.placements)

    @property
    def total_area(self) -> float:
        return self.board_w * self.board_h

    @property
    def waste_pct(self) -> float:
        if self.total_area <= 0:
            return 0.0
        return round(max(0.0, (1.0 - self.used_area / self.total_area) * 100.0), 1)


def _choose_best_standard_panel(
    remaining_parts: list[PartItem], kerf_mm: float
) -> tuple[float, float] | None:
    """Choose between standard panel formats (2400x1200 vs 2500x1220) to maximize efficiency."""
    best_format: tuple[float, float] | None = None
    best_score: tuple[int, float, float] | None = None

    for fmt_l, fmt_w in STANDARD_PANEL_FORMATS:
        trial = MaxRectsBin(fmt_l, fmt_w, kerf_mm)
        fitted = 0
        for p in remaining_parts:
            if trial.insert(p):
                fitted += 1
        if fitted == 0:
            continue
        utilization = trial.used_area / trial.total_area if trial.total_area > 0 else 0.0
        # Prefer fitting more parts, then higher utilization, then smaller board area
        score = (fitted, round(utilization, 4), -trial.total_area)
        if best_score is None or score > best_score:
            best_score = score
            best_format = (fmt_l, fmt_w)

    return best_format


def _pack_2d_group(
    parts: list[PartItem],
    matching_stock: list[StockUnit],
    thickness_mm: float,
    material_label: str,
    kerf_mm: float,
    unplaced_out: list[UnplacedPart],
) -> list[BoardLayout2D]:
    """Pack a group of panel parts using stock offcuts first, then commercial sheets."""
    # Sort parts descending by largest dimension, then by area
    remaining = sorted(
        parts,
        key=lambda p: (max(p.length_mm, p.width_mm), p.length_mm * p.width_mm),
        reverse=True,
    )
    layouts: list[BoardLayout2D] = []

    # 1. Try available matching stock panels (smallest area first to preserve large sheets)
    sorted_stock = sorted(
        matching_stock,
        key=lambda s: s.length_mm * s.width_mm,
    )

    for stock_unit in sorted_stock:
        if not remaining:
            break
        board_l = max(stock_unit.length_mm, stock_unit.width_mm)
        board_w = min(stock_unit.length_mm, stock_unit.width_mm)
        bin2d = MaxRectsBin(board_l, board_w, kerf_mm)
        next_remaining: list[PartItem] = []

        for part in remaining:
            if not bin2d.insert(part):
                next_remaining.append(part)

        if bin2d.placements:
            stock_unit.used = True
            remaining = next_remaining
            layouts.append(
                BoardLayout2D(
                    board_index=len(layouts) + 1,
                    source="stock",
                    source_label=f"Chute stock : {stock_unit.label}",
                    stock_id=stock_unit.stock_id,
                    length_mm=round_dim(board_l),
                    width_mm=round_dim(board_w),
                    thickness_mm=round_dim(thickness_mm),
                    used_area_mm2=round(bin2d.used_area, 1),
                    total_area_mm2=round(bin2d.total_area, 1),
                    waste_pct=bin2d.waste_pct,
                    placements=bin2d.placements,
                )
            )

    # 2. Allocate commercial standard panels for all remaining pieces
    while remaining:
        fmt = _choose_best_standard_panel(remaining, kerf_mm)
        if fmt is None:
            # Remaining pieces exceed even the largest standard panel format
            for p in remaining:
                unplaced_out.append(
                    UnplacedPart(
                        part_id=p.part_id,
                        part_code=p.part_code,
                        name=p.name,
                        length_mm=round_dim(p.length_mm),
                        width_mm=round_dim(p.width_mm),
                        thickness_mm=round_dim(p.thickness_mm),
                        reason="Dimensions supérieures au format panneau standard maximal (2500 × 1220 mm).",
                    )
                )
            break

        board_l, board_w = fmt
        bin2d = MaxRectsBin(board_l, board_w, kerf_mm)
        next_remaining = []
        for part in remaining:
            if not bin2d.insert(part):
                next_remaining.append(part)

        if not bin2d.placements:
            # Safety guard against infinite loop
            for p in remaining:
                unplaced_out.append(
                    UnplacedPart(
                        part_id=p.part_id,
                        part_code=p.part_code,
                        name=p.name,
                        length_mm=round_dim(p.length_mm),
                        width_mm=round_dim(p.width_mm),
                        thickness_mm=round_dim(p.thickness_mm),
                        reason="Impossible de placer cette pièce dans un panneau standard.",
                    )
                )
            break

        remaining = next_remaining
        layouts.append(
            BoardLayout2D(
                board_index=len(layouts) + 1,
                source="achat",
                source_label=f"Panneau neuf {int(board_l)}×{int(board_w)} mm — {material_label}",
                stock_id=None,
                length_mm=round_dim(board_l),
                width_mm=round_dim(board_w),
                thickness_mm=round_dim(thickness_mm),
                used_area_mm2=round(bin2d.used_area, 1),
                total_area_mm2=round(bin2d.total_area, 1),
                waste_pct=bin2d.waste_pct,
                placements=bin2d.placements,
            )
        )

    return layouts


@dataclass
class _OpenBar:
    source: str
    source_label: str
    stock_id: int | None
    length_mm: float
    width_mm: float
    thickness_mm: float
    cursor_mm: float
    placements: list[PlacedPart1D]


def _pack_1d_group(
    parts: list[PartItem],
    matching_stock: list[StockUnit],
    width_mm: float,
    thickness_mm: float,
    material_label: str,
    kerf_mm: float,
    unplaced_out: list[UnplacedPart],
) -> list[BarLayout1D]:
    """Pack linear timber parts ('tasseau') via Best-Fit Decreasing with kerf."""
    kerf = max(0.0, float(kerf_mm))
    remaining = sorted(parts, key=lambda p: p.length_mm, reverse=True)
    open_bars: list[_OpenBar] = []

    # 1. Try matching stock bars (shortest fitting stock first to minimize waste)
    sorted_stock = sorted(matching_stock, key=lambda s: s.length_mm)
    for stock_unit in sorted_stock:
        if not remaining:
            break
        bar_len = stock_unit.length_mm
        cursor = 0.0
        placed_here: list[PlacedPart1D] = []
        next_remaining: list[PartItem] = []

        for part in remaining:
            start = cursor if not placed_here else cursor + kerf
            if start + part.length_mm <= bar_len + 1e-6:
                placed_here.append(
                    PlacedPart1D(
                        part_id=part.part_id,
                        part_code=part.part_code,
                        name=part.name,
                        start_mm=round_dim(start),
                        length_mm=round_dim(part.length_mm),
                        color_hex=part.color_hex,
                    )
                )
                cursor = start + part.length_mm
            else:
                next_remaining.append(part)

        if placed_here:
            stock_unit.used = True
            remaining = next_remaining
            open_bars.append(
                _OpenBar(
                    source="stock",
                    source_label=f"Chute stock : {stock_unit.label}",
                    stock_id=stock_unit.stock_id,
                    length_mm=round_dim(bar_len),
                    width_mm=round_dim(width_mm),
                    thickness_mm=round_dim(thickness_mm),
                    cursor_mm=round_dim(cursor),
                    placements=placed_here,
                )
            )

    # 2. Best-Fit Decreasing on standard commercial 2400 mm bars
    commercial_bars: list[_OpenBar] = []
    for part in remaining:
        best_bar_idx: int | None = None
        best_leftover = float("inf")

        for idx, bar in enumerate(commercial_bars):
            start = bar.cursor_mm if not bar.placements else bar.cursor_mm + kerf
            if start + part.length_mm <= bar.length_mm + 1e-6:
                leftover = bar.length_mm - (start + part.length_mm)
                if leftover < best_leftover:
                    best_leftover = leftover
                    best_bar_idx = idx

        if best_bar_idx is not None:
            bar = commercial_bars[best_bar_idx]
            start = bar.cursor_mm if not bar.placements else bar.cursor_mm + kerf
            bar.placements.append(
                PlacedPart1D(
                    part_id=part.part_id,
                    part_code=part.part_code,
                    name=part.name,
                    start_mm=round_dim(start),
                    length_mm=round_dim(part.length_mm),
                    color_hex=part.color_hex,
                )
            )
            bar.cursor_mm = round_dim(start + part.length_mm)
        else:
            if part.length_mm <= STANDARD_BAR_LENGTH_MM:
                bar_len = STANDARD_BAR_LENGTH_MM
            elif part.length_mm <= EXTENDED_BAR_LENGTH_MM:
                bar_len = EXTENDED_BAR_LENGTH_MM
            else:
                # Oversized timber: round up to next 500 mm commercial length
                bar_len = float(math.ceil(part.length_mm / 500.0) * 500)

            new_bar = _OpenBar(
                source="achat",
                source_label=f"Tasseau neuf {int(bar_len)} mm ({int(width_mm)}×{int(thickness_mm)}) — {material_label}",
                stock_id=None,
                length_mm=round_dim(bar_len),
                width_mm=round_dim(width_mm),
                thickness_mm=round_dim(thickness_mm),
                cursor_mm=round_dim(part.length_mm),
                placements=[
                    PlacedPart1D(
                        part_id=part.part_id,
                        part_code=part.part_code,
                        name=part.name,
                        start_mm=0.0,
                        length_mm=round_dim(part.length_mm),
                        color_hex=part.color_hex,
                    )
                ],
            )
            commercial_bars.append(new_bar)

    all_bars = open_bars + commercial_bars
    result: list[BarLayout1D] = []
    for idx, bar in enumerate(all_bars, start=1):
        used_len = sum(p.length_mm for p in bar.placements)
        leftover = max(0.0, bar.length_mm - bar.cursor_mm)
        waste_pct = round(max(0.0, (1.0 - used_len / bar.length_mm) * 100.0), 1) if bar.length_mm > 0 else 0.0
        result.append(
            BarLayout1D(
                bar_index=idx,
                source="stock" if bar.source == "stock" else "achat",
                source_label=bar.source_label,
                stock_id=bar.stock_id,
                length_mm=bar.length_mm,
                width_mm=bar.width_mm,
                thickness_mm=bar.thickness_mm,
                used_length_mm=round_dim(used_len),
                leftover_mm=round_dim(leftover),
                waste_pct=waste_pct,
                placements=bar.placements,
            )
        )

    return result


OUTDOOR_HINTS = (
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

COMMERCIAL_FINISH_TINS_L = (0.25, 0.5, 0.75, 1.0, 2.5, 5.0)


def _compute_finish_estimate(
    parts: list[PartItem],
    project_text: str = "",
) -> FinishEstimate:
    """Compute exact total developable wood surface (all 6 faces), finish volume, and sanding consumables."""
    total_area_mm2 = sum(
        2.0
        * (
            p.length_mm * p.width_mm
            + p.length_mm * p.thickness_mm
            + p.width_mm * p.thickness_mm
        )
        for p in parts
    )
    total_area_m2 = round(total_area_mm2 / 1_000_000.0, 2)

    # 2 coats at ~10 m²/L coverage + 15% workshop margin, snapped to standard retail can sizes
    raw_liters = (total_area_m2 * 2.0 / 10.0) * 1.15
    rec_liters = COMMERCIAL_FINISH_TINS_L[-1]
    for tin in COMMERCIAL_FINISH_TINS_L:
        if raw_liters <= tin + 1e-6:
            rec_liters = tin
            break
    if raw_liters > COMMERCIAL_FINISH_TINS_L[-1]:
        rec_liters = round(math.ceil(raw_liters), 1)
    if total_area_m2 <= 0:
        rec_liters = 0.0

    # ~1 sanding sheet/disc per 1.2 m² per grit (min 2 sheets per grit when parts exist)
    sanding_sheets = max(2, int(math.ceil(total_area_m2 / 1.2))) if parts else 0

    low_text = (project_text or "").lower()
    is_outdoor = any(kw in low_text for kw in OUTDOOR_HINTS)
    env_note = (
        "Usage extérieur détecté : privilégiez visserie Inox A2/A4, colle bois extérieure D4 et saturateur anti-UV."
        if is_outdoor
        else "Usage intérieur : huile dure, vernis ou cire (2 couches) + colle bois D2/D3."
    )

    return FinishEstimate(
        total_wood_area_m2=total_area_m2,
        recommended_finish_liters=rec_liters,
        recommended_sanding_sheets=sanding_sheets,
        is_outdoor=is_outdoor,
        environment_note=env_note,
    )


def optimize_cut_plan(
    project_id: int,
    raw_parts: list[dict[str, Any]],
    raw_stock: list[dict[str, Any]],
    kerf_mm: float = 3.0,
    project_text: str = "",
) -> CutPlanResponse:
    """Compute complete 1D/2D cutting plans, stock reuse, shopping list, waste metrics, and finish estimate."""
    safe_kerf = max(0.0, min(float(kerf_mm), 20.0))

    # Expand parts by quantity
    expanded_parts: list[PartItem] = []
    for rp in raw_parts:
        qty = max(1, int(rp.get("quantity", 1)))
        for idx in range(qty):
            code = str(rp["part_code"]) if qty == 1 else f"{rp['part_code']}.{idx + 1}"
            expanded_parts.append(
                PartItem(
                    part_id=int(rp["id"]),
                    part_code=code,
                    name=str(rp["name"]),
                    wood_type=str(rp["wood_type"]),
                    material=str(rp["material"]).strip() or "Bois standard",
                    length_mm=max(1.0, float(rp["length_mm"])),
                    width_mm=max(1.0, float(rp["width_mm"])),
                    thickness_mm=max(1.0, float(rp["thickness_mm"])),
                    color_hex=str(rp.get("color_hex") or "#C89B6E"),
                )
            )

    # Expand available wood_stock by quantity
    stock_pool: list[StockUnit] = []
    for rs in raw_stock:
        qty = max(1, int(rs.get("quantity", 1)))
        for _ in range(qty):
            stock_pool.append(
                StockUnit(
                    stock_id=int(rs["id"]),
                    label=str(rs["label"]),
                    wood_type=str(rs["wood_type"]),
                    material=str(rs["material"]).strip(),
                    norm_material=normalize_material(str(rs["material"])),
                    length_mm=max(1.0, float(rs["length_mm"])),
                    width_mm=max(1.0, float(rs["width_mm"])),
                    thickness_mm=max(1.0, float(rs["thickness_mm"])),
                )
            )

    # Group parts:
    # - Panneaux grouped by (wood_type, norm_material, rounded thickness)
    # - Tasseaux grouped by (wood_type, norm_material, sorted cross-section (min, max))
    grouped_parts: dict[tuple[Any, ...], tuple[str, list[PartItem]]] = {}
    for p in expanded_parts:
        norm_mat = normalize_material(p.material)
        if p.wood_type == "panneau":
            key = ("panneau", norm_mat, round(p.thickness_mm, 1))
        else:
            sec_a, sec_b = sorted((round(p.width_mm, 1), round(p.thickness_mm, 1)))
            key = ("tasseau", norm_mat, sec_a, sec_b)

        if key not in grouped_parts:
            grouped_parts[key] = (p.material, [])
        grouped_parts[key][1].append(p)

    groups_out: list[CutPlanGroup] = []
    unplaced_out: list[UnplacedPart] = []

    # Global waste accumulators (area-weighted for 2D + equivalent surface for 1D)
    total_used_metric = 0.0
    total_gross_metric = 0.0

    purchase_agg: dict[tuple[str, str, float, float, float], PurchaseItem] = {}
    reused_agg: dict[int, ReusedStockItem] = {}

    for key, (display_material, group_items) in sorted(
        grouped_parts.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2])
    ):
        wood_type = key[0]
        norm_mat = key[1]

        if wood_type == "panneau":
            thickness = float(key[2])
            matching_stock = [
                s
                for s in stock_pool
                if not s.used
                and s.wood_type == "panneau"
                and s.norm_material == norm_mat
                and abs(s.thickness_mm - thickness) <= 0.6
            ]
            boards = _pack_2d_group(
                parts=group_items,
                matching_stock=matching_stock,
                thickness_mm=thickness,
                material_label=display_material,
                kerf_mm=safe_kerf,
                unplaced_out=unplaced_out,
            )

            group_used = sum(b.used_area_mm2 for b in boards)
            group_total = sum(b.total_area_mm2 for b in boards)
            group_waste = round(max(0.0, (1.0 - group_used / group_total) * 100.0), 1) if group_total > 0 else 0.0

            total_used_metric += group_used
            total_gross_metric += group_total

            stock_cnt = sum(1 for b in boards if b.source == "stock")
            buy_cnt = sum(1 for b in boards if b.source == "achat")

            for b in boards:
                if b.source == "achat":
                    pkey = ("panneau", display_material, b.length_mm, b.width_mm, b.thickness_mm)
                    if pkey not in purchase_agg:
                        purchase_agg[pkey] = PurchaseItem(
                            wood_type="panneau",
                            material=display_material,
                            length_mm=b.length_mm,
                            width_mm=b.width_mm,
                            thickness_mm=b.thickness_mm,
                            quantity=0,
                            label=f"Panneau {display_material} ({int(b.length_mm)}×{int(b.width_mm)}×{b.thickness_mm:g} mm)",
                        )
                    purchase_agg[pkey].quantity += 1
                elif b.stock_id is not None:
                    if b.stock_id not in reused_agg:
                        orig = next((s for s in stock_pool if s.stock_id == b.stock_id), None)
                        reused_agg[b.stock_id] = ReusedStockItem(
                            stock_id=b.stock_id,
                            label=orig.label if orig else b.source_label,
                            wood_type="panneau",
                            material=display_material,
                            length_mm=b.length_mm,
                            width_mm=b.width_mm,
                            thickness_mm=b.thickness_mm,
                            quantity_used=0,
                        )
                    reused_agg[b.stock_id].quantity_used += 1

            groups_out.append(
                CutPlanGroup(
                    group_key=f"panneau-{norm_mat}-{thickness:g}",
                    wood_type="panneau",
                    material=display_material,
                    thickness_mm=thickness,
                    width_mm=None,
                    boards_2d=boards,
                    bars_1d=[],
                    group_waste_pct=group_waste,
                    stock_used_count=stock_cnt,
                    boards_to_buy_count=buy_cnt,
                )
            )
        else:
            sec_a = float(key[2])
            sec_b = float(key[3])
            matching_stock = [
                s
                for s in stock_pool
                if not s.used
                and s.wood_type == "tasseau"
                and s.norm_material == norm_mat
                and sorted((round(s.width_mm, 1), round(s.thickness_mm, 1)))
                and abs(min(s.width_mm, s.thickness_mm) - sec_a) <= 1.0
                and abs(max(s.width_mm, s.thickness_mm) - sec_b) <= 1.0
            ]
            bars = _pack_1d_group(
                parts=group_items,
                matching_stock=matching_stock,
                width_mm=sec_b,
                thickness_mm=sec_a,
                material_label=display_material,
                kerf_mm=safe_kerf,
                unplaced_out=unplaced_out,
            )

            group_used_len = sum(b.used_length_mm for b in bars)
            group_total_len = sum(b.length_mm for b in bars)
            group_waste = (
                round(max(0.0, (1.0 - group_used_len / group_total_len) * 100.0), 1)
                if group_total_len > 0
                else 0.0
            )

            # Weight 1D bars in global metric by face area (length * width) so units match 2D
            total_used_metric += group_used_len * sec_b
            total_gross_metric += group_total_len * sec_b

            stock_cnt = sum(1 for b in bars if b.source == "stock")
            buy_cnt = sum(1 for b in bars if b.source == "achat")

            for b in bars:
                if b.source == "achat":
                    pkey = ("tasseau", display_material, b.length_mm, b.width_mm, b.thickness_mm)
                    if pkey not in purchase_agg:
                        purchase_agg[pkey] = PurchaseItem(
                            wood_type="tasseau",
                            material=display_material,
                            length_mm=b.length_mm,
                            width_mm=b.width_mm,
                            thickness_mm=b.thickness_mm,
                            quantity=0,
                            label=f"Tasseau {display_material} ({int(b.length_mm)}×{b.width_mm:g}×{b.thickness_mm:g} mm)",
                        )
                    purchase_agg[pkey].quantity += 1
                elif b.stock_id is not None:
                    if b.stock_id not in reused_agg:
                        orig = next((s for s in stock_pool if s.stock_id == b.stock_id), None)
                        reused_agg[b.stock_id] = ReusedStockItem(
                            stock_id=b.stock_id,
                            label=orig.label if orig else b.source_label,
                            wood_type="tasseau",
                            material=display_material,
                            length_mm=b.length_mm,
                            width_mm=b.width_mm,
                            thickness_mm=b.thickness_mm,
                            quantity_used=0,
                        )
                    reused_agg[b.stock_id].quantity_used += 1

            groups_out.append(
                CutPlanGroup(
                    group_key=f"tasseau-{norm_mat}-{sec_b:g}x{sec_a:g}",
                    wood_type="tasseau",
                    material=display_material,
                    thickness_mm=sec_a,
                    width_mm=sec_b,
                    boards_2d=[],
                    bars_1d=bars,
                    group_waste_pct=group_waste,
                    stock_used_count=stock_cnt,
                    boards_to_buy_count=buy_cnt,
                )
            )

    total_waste_pct = (
        round(max(0.0, (1.0 - total_used_metric / total_gross_metric) * 100.0), 1)
        if total_gross_metric > 0
        else 0.0
    )

    reused_list = list(reused_agg.values())
    buy_list = list(purchase_agg.values())
    finish_estimate = _compute_finish_estimate(expanded_parts, project_text=project_text)

    return CutPlanResponse(
        project_id=project_id,
        kerf_mm=safe_kerf,
        total_waste_pct=total_waste_pct,
        total_parts_count=len(expanded_parts),
        reused_stock_count=sum(r.quantity_used for r in reused_list),
        boards_to_buy_count=sum(b.quantity for b in buy_list),
        groups=groups_out,
        reused_stock=reused_list,
        boards_to_buy=buy_list,
        unplaced_parts=unplaced_out,
        finish_estimate=finish_estimate,
    )
