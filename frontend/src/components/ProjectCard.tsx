"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Layers, Ruler } from "lucide-react";
import { ProjectStatus, ProjectSummary, resolveUploadUrl } from "@/lib/api";

interface ProjectCardProps {
  project: ProjectSummary;
}

const STATUS_META: Record<
  ProjectStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  brouillon: {
    label: "Brouillon",
    badgeClass: "bg-birch-200/90 text-ink-soft border-birch-300",
    dotClass: "bg-ink-muted",
  },
  en_cours: {
    label: "En cours",
    badgeClass: "bg-brass-soft text-brass border-brass-border",
    dotClass: "bg-brass",
  },
  termine: {
    label: "Terminé",
    badgeClass: "bg-pine-soft text-pine border-pine-border",
    dotClass: "bg-pine",
  },
};

export function ProjectCard({ project }: ProjectCardProps) {
  const statusInfo = STATUS_META[project.status] || STATUS_META.brouillon;
  const imageUrl = resolveUploadUrl(project.inspiration_image_path);

  const dimLabel =
    project.target_w_mm && project.target_d_mm && project.target_h_mm
      ? `${Math.round(project.target_w_mm)} × ${Math.round(project.target_d_mm)} × ${Math.round(
          project.target_h_mm
        )} mm`
      : "Dimensions sur mesure";

  // Proportional blueprint rectangle for cards without inspiration image
  const w = project.target_w_mm || 1000;
  const h = project.target_h_mm || 750;
  const maxDim = Math.max(w, h, 1);
  const boxW = Math.max(36, Math.round((w / maxDim) * 86));
  const boxH = Math.max(28, Math.round((h / maxDim) * 58));

  return (
    <Link
      href={`/projets/${project.id}`}
      className="studio-card group flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-elevated hover:border-birch-400"
    >
      {/* Visual Header: Inspiration Photo or Architectural Proportion Blueprint */}
      <div className="relative h-36 w-full overflow-hidden border-b border-birch-200 drafting-surface">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={project.title}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center p-4">
            <div className="relative flex items-center justify-center">
              <div
                style={{ width: `${boxW}px`, height: `${boxH}px` }}
                className="rounded-md border-2 border-ink/75 bg-gradient-to-br from-[#DFBFA0] to-[#C29164] shadow-sm relative"
              >
                <div className="absolute inset-x-1.5 top-1/3 h-px bg-ink/25" />
                <div className="absolute inset-y-1.5 left-1/3 w-px bg-ink/20" />
              </div>
              <span className="absolute -bottom-5 font-mono text-[10px] text-ink-muted whitespace-nowrap">
                L {Math.round(w)} · H {Math.round(h)}
              </span>
            </div>
          </div>
        )}

        {/* Status Stamp */}
        <div className="absolute top-3 left-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${statusInfo.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`} />
            {statusInfo.label}
          </span>
        </div>

        <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-birch-50/90 border border-birch-300/80 flex items-center justify-center text-ink-soft transition-all group-hover:bg-cedar group-hover:text-white group-hover:border-cedar">
          <ArrowUpRight className="w-4 h-4" />
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink leading-snug line-clamp-1 group-hover:text-cedar transition-colors">
            {project.title}
          </h2>
          <p className="mt-1 text-xs text-ink-muted line-clamp-2 leading-relaxed">
            {project.description}
          </p>
        </div>

        {/* Dimensions & Parts chips */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1 rounded-lg bg-birch-100 border border-birch-200 px-2 py-1 font-mono text-[11px] text-ink-soft">
            <Ruler className="w-3 h-3 text-brass" />
            {dimLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg bg-birch-100 border border-birch-200 px-2 py-1 font-mono text-[11px] text-ink-soft">
            <Layers className="w-3 h-3 text-cedar" />
            {project.parts_total} pièces
          </span>
        </div>

        {/* Progress Bar */}
        <div className="mt-auto pt-2 border-t border-birch-200/80">
          <div className="flex items-center justify-between text-[11px] font-medium mb-1.5">
            <span className="inline-flex items-center gap-1 text-ink-muted">
              <CheckCircle2 className="w-3.5 h-3.5 text-pine" />
              Débit {project.parts_cut}/{project.parts_total} · Étapes {project.steps_done}/
              {project.steps_total}
            </span>
            <span className="font-mono font-semibold text-ink">{project.progress_pct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-birch-200 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${project.progress_pct}%`,
                background:
                  project.progress_pct === 100
                    ? "#2D5A3F"
                    : "linear-gradient(90deg, #C85228 0%, #C5862B 100%)",
              }}
            />
          </div>
        </div>
      </div>
    </Link>
  );
}
