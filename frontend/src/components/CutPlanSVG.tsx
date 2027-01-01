"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Layers,
  Recycle,
  RotateCw,
  Scissors,
  ShoppingCart,
} from "lucide-react";
import {
  BarLayout1D,
  BoardLayout2D,
  CutPlanResponse,
  PlacedPart1D,
  PlacedPart2D,
} from "@/lib/api";

interface CutPlanSVGProps {
  cutPlan: CutPlanResponse | null;
  kerfMm: number;
  loading: boolean;
  onKerfChange: (nextKerf: number) => void;
}

function getContrastingTextColor(hex: string): string {
  const clean = (hex || "#C89B6E").replace("#", "");
  if (clean.length !== 6) return "#1E1915";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45 ? "#FFFDF9" : "#1E1915";
}

function Board2DCard({ board }: { board: BoardLayout2D }) {
  const [activePart, setActivePart] = useState<PlacedPart2D | null>(null);

  // SVG coordinate system in real mm + crisp ruler margins
  const marginLeft = Math.max(70, board.length_mm * 0.045);
  const marginTop = Math.max(60, board.width_mm * 0.065);
  const marginRight = Math.max(30, board.length_mm * 0.02);
  const marginBottom = Math.max(30, board.width_mm * 0.03);

  const vbW = marginLeft + board.length_mm + marginRight;
  const vbH = marginTop + board.width_mm + marginBottom;
  const baseFont = Math.max(24, Math.min(48, board.length_mm * 0.02));
  const patternId = `waste-hatch-${board.board_index}-${Math.round(board.length_mm)}-${Math.round(
    board.width_mm
  )}`;

  const isStock = board.source === "stock";

  return (
    <div className="studio-card overflow-hidden">
      {/* Board Header */}
      <div className="p-4 border-b border-birch-200 flex flex-wrap items-center justify-between gap-2 bg-birch-50">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
              isStock
                ? "bg-pine-soft text-pine border-pine-border"
                : "bg-cedar-soft text-cedar border-cedar-border"
            }`}
          >
            {isStock ? (
              <Recycle className="w-3 h-3" />
            ) : (
              <ShoppingCart className="w-3 h-3" />
            )}
            {isStock ? "Chute du stock" : "Achat neuf"}
          </span>
          <h4 className="text-sm font-semibold text-ink">{board.source_label}</h4>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="text-ink-soft">
            {board.length_mm} × {board.width_mm} × {board.thickness_mm} mm
          </span>
          <span className="rounded-lg bg-birch-200 px-2 py-0.5 font-semibold text-ink">
            Perte {board.waste_pct}%
          </span>
        </div>
      </div>

      {/* Scaled 2D SVG Canvas */}
      <div className="p-3 sm:p-5 drafting-surface overflow-x-auto">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="w-full h-auto max-h-[380px] select-none"
          role="img"
          aria-label={`Plan de découpe 2D : ${board.source_label}`}
        >
          <defs>
            <pattern
              id={patternId}
              width={Math.max(26, board.length_mm * 0.018)}
              height={Math.max(26, board.length_mm * 0.018)}
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="100%" height="100%" fill="#EAE1D2" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="100%"
                stroke="#CFC2AC"
                strokeWidth={Math.max(3, board.length_mm * 0.0025)}
              />
            </pattern>
          </defs>

          {/* Top Dimension Ruler */}
          <line
            x1={marginLeft}
            y1={marginTop * 0.45}
            x2={marginLeft + board.length_mm}
            y2={marginTop * 0.45}
            stroke="#6E6256"
            strokeWidth={Math.max(2, board.length_mm * 0.0014)}
          />
          <text
            x={marginLeft + board.length_mm / 2}
            y={marginTop * 0.34}
            textAnchor="middle"
            fill="#493F37"
            fontSize={baseFont * 0.9}
            fontFamily="monospace"
            fontWeight="600"
          >
            {board.length_mm} mm
          </text>

          {/* Left Dimension Ruler */}
          <line
            x1={marginLeft * 0.45}
            y1={marginTop}
            x2={marginLeft * 0.45}
            y2={marginTop + board.width_mm}
            stroke="#6E6256"
            strokeWidth={Math.max(2, board.length_mm * 0.0014)}
          />
          <text
            x={marginLeft * 0.33}
            y={marginTop + board.width_mm / 2}
            textAnchor="middle"
            fill="#493F37"
            fontSize={baseFont * 0.9}
            fontFamily="monospace"
            fontWeight="600"
            transform={`rotate(-90 ${marginLeft * 0.33} ${marginTop + board.width_mm / 2})`}
          >
            {board.width_mm} mm
          </text>

          {/* Base Board Sheet (hatched waste background) */}
          <rect
            x={marginLeft}
            y={marginTop}
            width={board.length_mm}
            height={board.width_mm}
            fill={`url(#${patternId})`}
            stroke="#1E1915"
            strokeWidth={Math.max(3, board.length_mm * 0.0022)}
            rx={4}
          />

          {/* Placed Parts */}
          {board.placements.map((p) => {
            const isActive = activePart?.part_code === p.part_code && activePart?.x_mm === p.x_mm;
            const textColor = getContrastingTextColor(p.color_hex);
            const minSide = Math.min(p.width_mm, p.height_mm);
            const labelSize = Math.max(16, Math.min(baseFont * 1.1, minSide * 0.28));
            const subSize = Math.max(12, Math.min(baseFont * 0.72, minSide * 0.18));
            const showSub = p.width_mm > subSize * 5.2 && p.height_mm > labelSize * 2.1;

            return (
              <g
                key={`${p.part_id}-${p.part_code}-${p.x_mm}-${p.y_mm}`}
                onClick={() => setActivePart(p)}
                onMouseEnter={() => setActivePart(p)}
                className="cursor-pointer"
              >
                <rect
                  x={marginLeft + p.x_mm}
                  y={marginTop + p.y_mm}
                  width={p.width_mm}
                  height={p.height_mm}
                  fill={p.color_hex || "#D2A779"}
                  fillOpacity={isActive ? 1 : 0.9}
                  stroke={isActive ? "#C85228" : "#1E1915"}
                  strokeWidth={
                    isActive
                      ? Math.max(5, board.length_mm * 0.0038)
                      : Math.max(2, board.length_mm * 0.0015)
                  }
                />
                {p.width_mm > labelSize * 1.6 && p.height_mm > labelSize * 1.1 && (
                  <text
                    x={marginLeft + p.x_mm + p.width_mm / 2}
                    y={
                      marginTop +
                      p.y_mm +
                      p.height_mm / 2 -
                      (showSub ? subSize * 0.35 : 0)
                    }
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={textColor}
                    fontSize={labelSize}
                    fontFamily="monospace"
                    fontWeight="700"
                  >
                    {p.part_code}
                    {p.rotated ? " ↻" : ""}
                  </text>
                )}
                {showSub && (
                  <text
                    x={marginLeft + p.x_mm + p.width_mm / 2}
                    y={marginTop + p.y_mm + p.height_mm / 2 + labelSize * 0.72}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={textColor}
                    fillOpacity="0.88"
                    fontSize={subSize}
                    fontFamily="monospace"
                  >
                    {p.width_mm}×{p.height_mm}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Piece Inspector Footer */}
      <div className="px-4 py-2.5 bg-birch-100/80 border-t border-birch-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        {activePart ? (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-3.5 h-3.5 rounded-sm border border-ink/20 inline-block"
                style={{ backgroundColor: activePart.color_hex }}
              />
              <span className="font-mono font-bold text-ink">{activePart.part_code}</span>
              <span className="font-medium text-ink">{activePart.name}</span>
              {activePart.rotated && (
                <span className="inline-flex items-center gap-0.5 rounded bg-brass-soft border border-brass-border px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brass">
                  <RotateCw className="w-2.5 h-2.5" />
                  Pivotée 90°
                </span>
              )}
            </div>
            <span className="font-mono text-ink-soft">
              {activePart.width_mm} × {activePart.height_mm} mm · pos ({activePart.x_mm},{" "}
              {activePart.y_mm})
            </span>
          </>
        ) : (
          <span className="text-ink-muted">
            {board.placements.length} pièce{board.placements.length > 1 ? "s" : ""} placée
            {board.placements.length > 1 ? "s" : ""} · Touchez ou survolez un rectangle pour voir
            ses coordonnées exactes.
          </span>
        )}
      </div>
    </div>
  );
}

function Bar1DCard({ bar }: { bar: BarLayout1D }) {
  const [activePart, setActivePart] = useState<PlacedPart1D | null>(null);
  const isStock = bar.source === "stock";

  const padX = Math.max(40, bar.length_mm * 0.02);
  const barH = Math.max(120, bar.length_mm * 0.065);
  const topRuler = Math.max(52, bar.length_mm * 0.028);
  const vbW = bar.length_mm + padX * 2;
  const vbH = topRuler + barH + 36;
  const fontSz = Math.max(24, bar.length_mm * 0.017);
  const hatchId = `bar-hatch-${bar.bar_index}-${Math.round(bar.length_mm)}`;

  return (
    <div className="studio-card overflow-hidden">
      <div className="p-4 border-b border-birch-200 flex flex-wrap items-center justify-between gap-2 bg-birch-50">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
              isStock
                ? "bg-pine-soft text-pine border-pine-border"
                : "bg-cedar-soft text-cedar border-cedar-border"
            }`}
          >
            {isStock ? (
              <Recycle className="w-3 h-3" />
            ) : (
              <ShoppingCart className="w-3 h-3" />
            )}
            {isStock ? "Chute du stock" : "Achat neuf"}
          </span>
          <h4 className="text-sm font-semibold text-ink">{bar.source_label}</h4>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="text-ink-soft">
            L {bar.length_mm} mm ({bar.width_mm}×{bar.thickness_mm})
          </span>
          <span className="rounded-lg bg-birch-200 px-2 py-0.5 font-semibold text-ink">
            Chute {bar.leftover_mm} mm ({bar.waste_pct}%)
          </span>
        </div>
      </div>

      <div className="p-3 sm:p-4 drafting-surface overflow-x-auto">
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="w-full h-auto max-h-[140px] select-none"
          role="img"
          aria-label={`Plan de coupe 1D : ${bar.source_label}`}
        >
          <defs>
            <pattern
              id={hatchId}
              width="28"
              height="28"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="100%" height="100%" fill="#EAE1D2" />
              <line x1="0" y1="0" x2="0" y2="100%" stroke="#CFC2AC" strokeWidth="4" />
            </pattern>
          </defs>

          {/* Ruler */}
          <line
            x1={padX}
            y1={topRuler * 0.55}
            x2={padX + bar.length_mm}
            y2={topRuler * 0.55}
            stroke="#6E6256"
            strokeWidth="2.5"
          />
          <text
            x={padX + bar.length_mm / 2}
            y={topRuler * 0.36}
            textAnchor="middle"
            fill="#493F37"
            fontSize={fontSz * 0.9}
            fontFamily="monospace"
            fontWeight="600"
          >
            Longueur totale : {bar.length_mm} mm
          </text>

          {/* Full Bar Outline */}
          <rect
            x={padX}
            y={topRuler}
            width={bar.length_mm}
            height={barH}
            fill={`url(#${hatchId})`}
            stroke="#1E1915"
            strokeWidth="4"
            rx="6"
          />

          {/* Placed Linear Cuts */}
          {bar.placements.map((p) => {
            const isActive =
              activePart?.part_code === p.part_code && activePart?.start_mm === p.start_mm;
            const textColor = getContrastingTextColor(p.color_hex);
            return (
              <g
                key={`${p.part_id}-${p.part_code}-${p.start_mm}`}
                onClick={() => setActivePart(p)}
                onMouseEnter={() => setActivePart(p)}
                className="cursor-pointer"
              >
                <rect
                  x={padX + p.start_mm}
                  y={topRuler}
                  width={p.length_mm}
                  height={barH}
                  fill={p.color_hex || "#C89B6E"}
                  stroke={isActive ? "#C85228" : "#1E1915"}
                  strokeWidth={isActive ? "6" : "3"}
                />
                {p.length_mm > fontSz * 2.4 && (
                  <>
                    <text
                      x={padX + p.start_mm + p.length_mm / 2}
                      y={topRuler + barH * 0.42}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={textColor}
                      fontSize={fontSz}
                      fontFamily="monospace"
                      fontWeight="700"
                    >
                      {p.part_code}
                    </text>
                    <text
                      x={padX + p.start_mm + p.length_mm / 2}
                      y={topRuler + barH * 0.72}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={textColor}
                      fillOpacity="0.9"
                      fontSize={fontSz * 0.76}
                      fontFamily="monospace"
                    >
                      {p.length_mm} mm
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="px-4 py-2 bg-birch-100/80 border-t border-birch-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        {activePart ? (
          <>
            <span className="font-medium text-ink">
              <strong className="font-mono">{activePart.part_code}</strong> — {activePart.name}
            </span>
            <span className="font-mono text-ink-soft">
              Début {activePart.start_mm} mm · Longueur {activePart.length_mm} mm
            </span>
          </>
        ) : (
          <span className="text-ink-muted">
            {bar.placements.length} tronçon{bar.placements.length > 1 ? "s" : ""} · Chute
            restante en bout de barre :{" "}
            <strong className="font-mono text-ink">{bar.leftover_mm} mm</strong>
          </span>
        )}
      </div>
    </div>
  );
}

export function CutPlanSVG({ cutPlan, kerfMm, loading, onKerfChange }: CutPlanSVGProps) {
  return (
    <div className="space-y-6">
      {/* Kerf Control & Global Efficiency Strip */}
      <div className="studio-card p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cedar-soft border border-cedar-border text-cedar flex items-center justify-center shrink-0">
            <Scissors className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <label
                htmlFor="kerf-slider"
                className="text-sm font-semibold text-ink"
              >
                Trait de scie (kerf)
              </label>
              <span className="font-mono text-sm font-bold text-cedar">
                {kerfMm.toFixed(1).replace(/\.0$/, "")} mm
              </span>
            </div>
            <input
              id="kerf-slider"
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={kerfMm}
              onChange={(e) => onKerfChange(parseFloat(e.target.value))}
              className="studio-slider w-full mt-2"
            />
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-pine-soft/75 border border-pine-border p-3">
            <div className="font-mono text-xl font-bold text-pine">
              {cutPlan?.reused_stock_count ?? "—"}
            </div>
            <div className="text-[11px] font-medium text-ink-soft">Chutes réutilisées</div>
          </div>
          <div className="rounded-xl bg-cedar-soft/75 border border-cedar-border p-3">
            <div className="font-mono text-xl font-bold text-cedar">
              {cutPlan?.boards_to_buy_count ?? "—"}
            </div>
            <div className="text-[11px] font-medium text-ink-soft">Planches à acheter</div>
          </div>
          <div className="rounded-xl bg-birch-100 border border-birch-300 p-3">
            <div className="font-mono text-xl font-bold text-ink">
              {cutPlan ? `${cutPlan.total_waste_pct}%` : "—"}
            </div>
            <div className="text-[11px] font-medium text-ink-soft">Taux de perte</div>
          </div>
        </div>
      </div>

      {/* Unplaced Parts Warning */}
      {cutPlan && cutPlan.unplaced_parts.length > 0 && (
        <div
          role="alert"
          className="studio-card border-brass-border bg-brass-soft p-4 space-y-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <AlertTriangle className="w-4 h-4 text-brass" />
            <span>Pièces hors formats standards</span>
          </div>
          <ul className="space-y-1 text-xs text-ink-soft">
            {cutPlan.unplaced_parts.map((up) => (
              <li key={up.part_id}>
                <strong className="font-mono">{up.part_code}</strong> ({up.name},{" "}
                {up.length_mm}×{up.width_mm}×{up.thickness_mm} mm) : {up.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="studio-card h-64 animate-pulse bg-birch-200/70" />
          ))}
        </div>
      )}

      {/* Groups */}
      {!loading && cutPlan && cutPlan.groups.length === 0 && (
        <div className="studio-card p-8 text-center text-sm text-ink-muted">
          Aucune pièce à optimiser pour ce projet.
        </div>
      )}

      {!loading &&
        cutPlan &&
        cutPlan.groups.map((group) => (
          <section key={group.group_key} className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cedar" />
                <h3 className="font-display text-lg font-semibold text-ink">
                  {group.material}
                </h3>
                <span className="rounded-lg bg-birch-200 px-2 py-0.5 font-mono text-xs font-semibold text-ink-soft">
                  {group.wood_type === "panneau"
                    ? `Panneau ép. ${group.thickness_mm} mm`
                    : `Tasseau ${group.width_mm}×${group.thickness_mm} mm`}
                </span>
              </div>
              <span className="font-mono text-xs text-ink-muted">
                Perte groupe : <strong className="text-ink">{group.group_waste_pct}%</strong>
              </span>
            </div>

            {group.boards_2d.length > 0 && (
              <div className="space-y-4">
                {group.boards_2d.map((board) => (
                  <Board2DCard
                    key={`${group.group_key}-b-${board.board_index}`}
                    board={board}
                  />
                ))}
              </div>
            )}

            {group.bars_1d.length > 0 && (
              <div className="space-y-3.5">
                {group.bars_1d.map((bar) => (
                  <Bar1DCard
                    key={`${group.group_key}-bar-${bar.bar_index}`}
                    bar={bar}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
    </div>
  );
}
