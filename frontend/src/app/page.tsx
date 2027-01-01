"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Hammer,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Wrench,
} from "lucide-react";
import { api, ProjectStatus, ProjectSummary } from "@/lib/api";
import { ProjectCard } from "@/components/ProjectCard";

type FilterValue = "tous" | ProjectStatus;

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: "tous", label: "Tous" },
  { value: "brouillon", label: "Brouillons" },
  { value: "en_cours", label: "En cours" },
  { value: "termine", label: "Terminés" },
];

export default function DashboardPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [toolsOwnedCount, setToolsOwnedCount] = useState<number | null>(null);
  const [stockCount, setStockCount] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterValue>("tous");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [projList, toolsList, stockList] = await Promise.all([
        api.getProjects(),
        api.getTools().catch(() => []),
        api.getStock().catch(() => []),
      ]);
      setProjects(projList);
      setToolsOwnedCount(toolsList.filter((t) => t.is_owned).length);
      setStockCount(stockList.reduce((acc, s) => acc + s.quantity, 0));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de contacter l'API AtelierWood."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredProjects = useMemo(() => {
    if (filter === "tous") return projects;
    return projects.filter((p) => p.status === filter);
  }, [projects, filter]);

  const activeCount = useMemo(
    () => projects.filter((p) => p.status === "en_cours").length,
    [projects]
  );

  return (
    <div className="space-y-7">
      {/* Bold Editorial Hero Strip */}
      <section className="relative overflow-hidden rounded-3xl bg-ink text-birch-50 p-6 sm:p-8 shadow-elevated">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full opacity-25"
          style={{
            background: "radial-gradient(circle, #C85228 0%, transparent 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-44 rounded-full opacity-20"
          style={{
            background: "radial-gradient(circle, #C5862B 0%, transparent 70%)",
          }}
        />

        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-birch-400">
              Établi personnel · Plans 3D &amp; Débit optimisé
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-birch-50 leading-[1.12]">
              De l&apos;idée au copeau, pensé pour{" "}
              <span className="text-[#E8845E] italic font-medium">votre</span>{" "}
              atelier.
            </h1>
            <p className="mt-3 text-sm sm:text-base text-birch-300/90 max-w-xl leading-relaxed">
              Décrivez votre meuble ou importez une inspiration : AtelierWood génère
              la maquette 3D, adapte chaque assemblage à vos outils réels et optimise
              vos chutes au millimètre près.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/nouveau"
              className="inline-flex items-center gap-2 rounded-2xl bg-cedar px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-cedar-hover active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4" />
              <span>Concevoir un meuble</span>
            </Link>
            <Link
              href="/atelier"
              className="inline-flex items-center gap-2 rounded-2xl bg-white/10 border border-white/15 px-4 py-3 text-sm font-medium text-birch-100 transition-all hover:bg-white/15 active:scale-[0.98]"
            >
              <Hammer className="w-4 h-4 text-brass" />
              <span>Mon Atelier</span>
            </Link>
          </div>
        </div>

        {/* Live Workshop Pulse Strip */}
        <div className="relative mt-6 pt-5 border-t border-white/10 grid grid-cols-3 gap-3 sm:gap-6 max-w-xl">
          <div>
            <div className="font-mono text-2xl font-semibold text-birch-50">
              {projects.length}
            </div>
            <div className="text-xs text-birch-300/80">
              Projet{projects.length > 1 ? "s" : ""} ({activeCount} en cours)
            </div>
          </div>
          <div>
            <div className="font-mono text-2xl font-semibold text-[#E8845E]">
              {toolsOwnedCount ?? "—"}
            </div>
            <div className="text-xs text-birch-300/80">Outils actifs</div>
          </div>
          <div>
            <div className="font-mono text-2xl font-semibold text-[#91C4A5]">
              {stockCount ?? "—"}
            </div>
            <div className="text-xs text-birch-300/80">Chutes en stock</div>
          </div>
        </div>
      </section>

      {/* Filters & Section Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Carnet de projets
          </h2>
          <p className="text-xs text-ink-muted">
            Suivez l&apos;avancement du débit et des étapes de montage.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
          {FILTERS.map((f) => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? "bg-ink text-birch-50 shadow-sm"
                    : "bg-birch-50 border border-birch-300 text-ink-soft hover:bg-birch-200/60"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="studio-card border-cedar-border bg-cedar-soft p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-cedar shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-ink">Connexion à l&apos;atelier impossible</p>
              <p className="text-xs text-ink-soft mt-0.5">{error}</p>
            </div>
          </div>
          <button type="button" onClick={loadData} className="btn-secondary text-xs shrink-0">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Réessayer</span>
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="studio-card overflow-hidden animate-pulse">
              <div className="h-36 bg-birch-200/80" />
              <div className="p-4 space-y-3">
                <div className="h-5 w-2/3 rounded bg-birch-200" />
                <div className="h-3 w-full rounded bg-birch-200/70" />
                <div className="h-6 w-1/2 rounded bg-birch-200/80" />
                <div className="h-2 w-full rounded-full bg-birch-200" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredProjects.length === 0 && (
        <div className="studio-card p-8 sm:p-12 text-center flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-cedar-soft border border-cedar-border flex items-center justify-center text-cedar">
            <Layers className="w-8 h-8" />
          </div>
          <h3 className="mt-4 font-display text-xl font-semibold text-ink">
            {projects.length === 0
              ? "Votre établi est prêt pour un premier meuble"
              : "Aucun projet dans cette catégorie"}
          </h3>
          <p className="mt-2 text-sm text-ink-muted max-w-md leading-relaxed">
            {projects.length === 0
              ? "Commencez par vérifier vos outils et vos chutes dans Mon Atelier, puis lancez votre première génération de plan 3D + découpe."
              : "Essayez un autre filtre de statut ou démarrez un nouveau projet."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/nouveau" className="btn-primary">
              <Plus className="w-4 h-4" />
              <span>Nouveau projet</span>
            </Link>
            {projects.length === 0 && (
              <Link href="/atelier" className="btn-secondary">
                <Wrench className="w-4 h-4 text-cedar" />
                <span>Configurer mes outils</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Projects Grid */}
      {!loading && !error && filteredProjects.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}

      {/* Floating Action Button (Desktop & Tablet quick create) */}
      <Link
        href="/nouveau"
        aria-label="Nouveau projet"
        className="hidden md:inline-flex fixed bottom-7 right-7 z-30 items-center gap-2 rounded-full bg-cedar px-5 py-3.5 text-sm font-semibold text-white shadow-dock transition-all hover:bg-cedar-hover hover:scale-[1.03] active:scale-[0.97]"
      >
        <Plus className="w-5 h-5 stroke-[2.4]" />
        <span>Nouveau projet</span>
      </Link>
    </div>
  );
}
