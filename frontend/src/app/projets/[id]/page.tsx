"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  ClipboardList,
  ListChecks,
  Loader2,
  Recycle,
  Ruler,
  Save,
  Scissors,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  api,
  CutPlanResponse,
  ProjectDetail,
  ProjectHardware,
  ProjectPart,
  ProjectStatus,
  ProjectStep,
  resolveUploadUrl,
} from "@/lib/api";
import { Viewer3D } from "@/components/Viewer3D";
import { CutPlanSVG } from "@/components/CutPlanSVG";

type TabId = "3d" | "debit" | "decoupe" | "courses" | "etapes";

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "3d", label: "3D", icon: Box },
  { id: "debit", label: "Débit", icon: ClipboardList },
  { id: "decoupe", label: "Découpe", icon: Scissors },
  { id: "courses", label: "Courses", icon: ShoppingBag },
  { id: "etapes", label: "Étapes", icon: ListChecks },
];

const STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: "brouillon", label: "Brouillon" },
  { value: "en_cours", label: "En cours" },
  { value: "termine", label: "Terminé" },
];

const REFINE_CHIPS = [
  "Compléter toutes les pièces manquantes (traverses, renforts, lattes complètes)",
  "Corriger l'alignement 3D et la symétrie gauche/droite",
  "Ajouter les accoudoirs et leurs supports",
];

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params?.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [cutPlan, setCutPlan] = useState<CutPlanResponse | null>(null);
  const [kerfMm, setKerfMm] = useState<number>(3);
  const [activeTab, setActiveTab] = useState<TabId>("3d");

  const [loading, setLoading] = useState(true);
  const [cutPlanLoading, setCutPlanLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Notes & delete state
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // AI Plan Refinement state
  const [showRefine, setShowRefine] = useState(false);
  const [refineFeedback, setRefineFeedback] = useState("");
  const [regenerating, setRegenerating] = useState(false);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await api.getProject(projectId);
      setProject(detail);
      setNotesDraft(detail.notes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger ce projet.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const loadCutPlan = useCallback(
    async (kerf: number) => {
      if (!projectId) return;
      setCutPlanLoading(true);
      try {
        const plan = await api.getCutPlan(projectId, kerf);
        setCutPlan(plan);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Impossible de calculer le plan de découpe.");
      } finally {
        setCutPlanLoading(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  useEffect(() => {
    if (projectId) {
      const timer = setTimeout(() => {
        loadCutPlan(kerfMm);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [projectId, kerfMm, loadCutPlan]);

  // Recompute live progress locally whenever parts/steps toggle
  const liveProgress = useMemo(() => {
    if (!project) return { partsCut: 0, stepsDone: 0, pct: 0 };
    const partsCut = project.parts.filter((p) => p.is_cut).length;
    const stepsDone = project.steps.filter((s) => s.is_done).length;
    const total = project.parts.length + project.steps.length;
    const pct = total > 0 ? Math.round(((partsCut + stepsDone) / total) * 100) : 0;
    return { partsCut, stepsDone, pct };
  }, [project]);

  const handleTogglePartCut = async (part: ProjectPart) => {
    if (!project) return;
    const nextVal = !part.is_cut;
    setProject((prev) =>
      prev
        ? {
            ...prev,
            parts: prev.parts.map((p) => (p.id === part.id ? { ...p, is_cut: nextVal } : p)),
          }
        : prev
    );
    try {
      await api.togglePartCut(project.id, part.id, nextVal);
    } catch (err) {
      setProject((prev) =>
        prev
          ? {
              ...prev,
              parts: prev.parts.map((p) =>
                p.id === part.id ? { ...p, is_cut: part.is_cut } : p
              ),
            }
          : prev
      );
      setError(err instanceof Error ? err.message : "Erreur lors de la mise à jour de la pièce.");
    }
  };

  const handleToggleHardwareBought = async (hw: ProjectHardware) => {
    if (!project) return;
    const nextVal = !hw.is_bought;
    setProject((prev) =>
      prev
        ? {
            ...prev,
            hardware: prev.hardware.map((item) =>
              item.id === hw.id ? { ...item, is_bought: nextVal } : item
            ),
          }
        : prev
    );
    try {
      await api.toggleHardwareBought(project.id, hw.id, nextVal);
    } catch (err) {
      setProject((prev) =>
        prev
          ? {
              ...prev,
              hardware: prev.hardware.map((item) =>
                item.id === hw.id ? { ...item, is_bought: hw.is_bought } : item
              ),
            }
          : prev
      );
      setError(err instanceof Error ? err.message : "Erreur de mise à jour quincaillerie.");
    }
  };

  const handleToggleStepDone = async (step: ProjectStep) => {
    if (!project) return;
    const nextVal = !step.is_done;
    setProject((prev) =>
      prev
        ? {
            ...prev,
            steps: prev.steps.map((s) => (s.id === step.id ? { ...s, is_done: nextVal } : s)),
          }
        : prev
    );
    try {
      await api.toggleStepDone(project.id, step.id, nextVal);
    } catch (err) {
      setProject((prev) =>
        prev
          ? {
              ...prev,
              steps: prev.steps.map((s) =>
                s.id === step.id ? { ...s, is_done: step.is_done } : s
              ),
            }
          : prev
      );
      setError(err instanceof Error ? err.message : "Erreur de mise à jour de l'étape.");
    }
  };

  const handleStatusChange = async (newStatus: ProjectStatus) => {
    if (!project) return;
    const oldStatus = project.status;
    setProject((prev) => (prev ? { ...prev, status: newStatus } : prev));
    try {
      await api.updateProject(project.id, { status: newStatus });
    } catch (err) {
      setProject((prev) => (prev ? { ...prev, status: oldStatus } : prev));
      setError(err instanceof Error ? err.message : "Impossible de changer le statut.");
    }
  };

  const handleSaveNotes = async () => {
    if (!project) return;
    setSavingNotes(true);
    try {
      const updated = await api.updateProject(project.id, { notes: notesDraft });
      setProject(updated);
      setNotesSavedToast(true);
      setTimeout(() => setNotesSavedToast(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de sauvegarde des notes.");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    setDeleting(true);
    try {
      await api.deleteProject(project.id);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de supprimer ce projet.");
      setDeleting(false);
    }
  };

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || refineFeedback.trim().length < 3 || regenerating) return;
    setRegenerating(true);
    setError(null);
    try {
      const updated = await api.regenerateProject(project.id, {
        feedback: refineFeedback.trim(),
        use_stock: true,
        strict_tools: true,
      });
      setProject(updated);
      setNotesDraft(updated.notes || "");
      setRefineFeedback("");
      setShowRefine(false);
      loadCutPlan(kerfMm);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de régénérer le plan avec l'IA."
      );
    } finally {
      setRegenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-8 w-40 rounded-lg bg-birch-200" />
        <div className="h-24 rounded-2xl bg-birch-200/80" />
        <div className="h-[420px] rounded-3xl bg-birch-200/70" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="studio-card p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-cedar mx-auto" />
        <h1 className="font-display text-2xl font-semibold text-ink">Projet introuvable</h1>
        {error && <p className="text-sm text-ink-muted">{error}</p>}
        <Link href="/" className="btn-primary">
          <ArrowLeft className="w-4 h-4" />
          <span>Retour au tableau de bord</span>
        </Link>
      </div>
    );
  }

  const imageUrl = resolveUploadUrl(project.inspiration_image_path);
  const hwBoughtCount = project.hardware.filter((h) => h.is_bought).length;

  return (
    <div className="space-y-5">
      {/* Top Bar: Back + Status Selector + Delete */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Projets</span>
        </Link>

        <div className="flex items-center gap-2">
          <select
            aria-label="Statut du projet"
            value={project.status}
            onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
            className="rounded-xl bg-birch-50 border border-birch-300 px-3 py-1.5 text-xs font-semibold text-ink focus:outline-none focus:border-cedar"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {confirmDelete ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-cedar-soft border border-cedar-border px-2.5 py-1">
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteProject}
                className="text-xs font-bold text-cedar hover:underline"
              >
                {deleting ? "..." : "Confirmer"}
              </button>
              <span className="text-birch-400">·</span>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-ink-soft hover:text-ink"
              >
                Annuler
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Supprimer le projet"
              className="p-2 rounded-xl bg-birch-50 border border-birch-300 text-ink-muted hover:text-cedar hover:border-cedar-border transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Project Title Banner */}
      <section className="studio-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={project.title}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-birch-300 shrink-0"
            />
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink leading-tight">
              {project.title}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-ink-muted line-clamp-2">
              {project.description}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {project.target_w_mm && project.target_d_mm && project.target_h_mm && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-birch-100 border border-birch-300 px-2.5 py-1 font-mono text-xs font-medium text-ink">
                  <Ruler className="w-3.5 h-3.5 text-brass" />
                  {Math.round(project.target_w_mm)} × {Math.round(project.target_d_mm)} ×{" "}
                  {Math.round(project.target_h_mm)} mm
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg bg-pine-soft border border-pine-border px-2.5 py-1 font-mono text-xs font-semibold text-pine">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {liveProgress.pct}% avancé
              </span>
            </div>
          </div>
        </div>

        {/* Mini Progress Overview */}
        <div className="md:w-56 shrink-0 space-y-2 pt-2 md:pt-0 border-t md:border-t-0 border-birch-200">
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span>Débit</span>
            <span className="font-mono font-semibold text-ink">
              {liveProgress.partsCut}/{project.parts.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span>Étapes</span>
            <span className="font-mono font-semibold text-ink">
              {liveProgress.stepsDone}/{project.steps.length}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-birch-200 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${liveProgress.pct}%`,
                background:
                  liveProgress.pct === 100
                    ? "#2D5A3F"
                    : "linear-gradient(90deg, #C85228 0%, #C5862B 100%)",
              }}
            />
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="studio-card border-cedar-border bg-cedar-soft p-3.5 flex items-center gap-2.5 text-xs text-ink"
        >
          <AlertCircle className="w-4 h-4 text-cedar shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 5-Tab Sticky Pill Bar */}
      <div className="sticky top-16 z-20 -mx-4 px-4 py-2 bg-birch-100/90 backdrop-blur-md sm:mx-0 sm:px-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-birch-200/90 border border-birch-300 p-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`pill-tab flex-1 min-w-[92px] ${
                  active
                    ? "bg-ink text-birch-50 shadow-sm"
                    : "text-ink-soft hover:bg-birch-100/80 hover:text-ink"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================== TAB 1: VUE 3D ===================== */}
      {activeTab === "3d" && (
        <div className="space-y-4">
          <Viewer3D parts={project.parts} onTogglePartCut={handleTogglePartCut} />

          {/* AI Plan Refinement Card */}
          <div className="studio-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-cedar-soft border border-cedar-border text-cedar flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Un doute sur la 3D ou une pièce manquante ?
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Demandez à l&apos;IA de corriger l&apos;alignement ou d&apos;ajouter des
                    éléments en gardant votre photo et vos cotes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRefine((v) => !v)}
                className="btn-secondary text-xs py-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-cedar" />
                <span>{showRefine ? "Fermer" : "Corriger / Affiner le plan"}</span>
              </button>
            </div>

            {showRefine && (
              <form onSubmit={handleRegenerate} className="space-y-3 pt-2 border-t border-birch-200">
                <div className="flex flex-wrap gap-1.5">
                  {REFINE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={regenerating}
                      onClick={() =>
                        setRefineFeedback((prev) =>
                          prev.trim() ? `${prev.trim()}. ${chip}` : chip
                        )
                      }
                      className="rounded-full bg-birch-100 border border-birch-300 px-3 py-1 text-[11px] font-medium text-ink-soft hover:border-cedar hover:text-cedar transition-colors text-left"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  value={refineFeedback}
                  onChange={(e) => setRefineFeedback(e.target.value)}
                  disabled={regenerating}
                  placeholder="Ex : Il manque les accoudoirs, ajoute 6 lattes sur l'assise et 5 sur le dossier, et relie bien les pieds avant/arrière avec des traverses..."
                  className="studio-input text-xs leading-relaxed resize-y"
                  required
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={regenerating || refineFeedback.trim().length < 3}
                    className="btn-primary text-xs py-2.5"
                  >
                    {regenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Recalcul du plan 3D...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Régénérer le plan corrigé</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: FICHE DE DÉBIT ===================== */}
      {activeTab === "debit" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">
                Fiche de débit ({project.parts.length} pièces)
              </h2>
              <p className="text-xs text-ink-muted">
                Cochez chaque pièce au fur et à mesure de vos coupes.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold rounded-xl bg-pine-soft border border-pine-border text-pine px-3 py-1.5">
              {liveProgress.partsCut} / {project.parts.length} coupées
            </span>
          </div>

          <div className="studio-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-birch-200 bg-birch-100/70 text-[11px] uppercase tracking-wider text-ink-muted font-semibold">
                    <th className="py-3 pl-4 pr-2 w-14">Coupé</th>
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">Pièce</th>
                    <th className="py-3 px-3">Matériau</th>
                    <th className="py-3 px-3 text-right">L × l × ép (mm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-birch-200/80 text-sm">
                  {project.parts.map((part) => (
                    <tr
                      key={part.id}
                      onClick={() => handleTogglePartCut(part)}
                      className={`cursor-pointer transition-colors ${
                        part.is_cut
                          ? "bg-pine-soft/35 hover:bg-pine-soft/55"
                          : "hover:bg-birch-100/70"
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2">
                        <button
                          type="button"
                          aria-label={`Marquer ${part.part_code} comme coupée`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePartCut(part);
                          }}
                          className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
                            part.is_cut
                              ? "bg-pine border-pine text-white"
                              : "bg-birch-50 border-birch-400 text-transparent hover:border-cedar"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </button>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-ink">
                          <span
                            className="w-3 h-3 rounded-sm border border-ink/20 shrink-0"
                            style={{ backgroundColor: part.color_hex }}
                          />
                          {part.part_code}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <div
                          className={`font-medium ${
                            part.is_cut ? "line-through text-ink-muted" : "text-ink"
                          }`}
                        >
                          {part.name}
                        </div>
                        <span className="text-[11px] text-ink-muted uppercase">
                          {part.wood_type}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-ink-soft">{part.material}</td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold text-ink whitespace-nowrap">
                        {part.length_mm} × {part.width_mm} × {part.thickness_mm}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ===================== TAB 3: PLAN DE DÉCOUPE SVG ===================== */}
      {activeTab === "decoupe" && (
        <CutPlanSVG
          cutPlan={cutPlan}
          kerfMm={kerfMm}
          loading={cutPlanLoading}
          onKerfChange={setKerfMm}
        />
      )}

      {/* ===================== TAB 4: LISTE DE COURSES ===================== */}
      {activeTab === "courses" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Bois déduit de l'optimiseur */}
          <section className="lg:col-span-6 space-y-4">
            <div className="studio-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-birch-200 pb-3">
                <div>
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Bois à acheter
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Déduit automatiquement de l&apos;optimiseur (kerf {kerfMm} mm)
                  </p>
                </div>
                <span className="font-mono text-xs font-bold rounded-lg bg-cedar-soft border border-cedar-border text-cedar px-2.5 py-1">
                  {cutPlan?.boards_to_buy_count ?? 0} unité
                  {(cutPlan?.boards_to_buy_count ?? 0) > 1 ? "s" : ""}
                </span>
              </div>

              {!cutPlan || cutPlan.boards_to_buy.length === 0 ? (
                <div className="rounded-xl bg-pine-soft/70 border border-pine-border p-4 text-xs text-pine font-medium flex items-center gap-2">
                  <Recycle className="w-4 h-4 shrink-0" />
                  <span>
                    Aucun achat bois neuf nécessaire : tout est couvert par vos chutes !
                  </span>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {cutPlan.boards_to_buy.map((item, idx) => (
                    <li
                      key={`${item.material}-${item.length_mm}-${idx}`}
                      className="rounded-xl bg-birch-100/80 border border-birch-200 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-ink">{item.label}</div>
                        <div className="text-xs text-ink-muted mt-0.5 font-mono">
                          {item.wood_type === "panneau"
                            ? `${item.length_mm} × ${item.width_mm} × ép. ${item.thickness_mm} mm`
                            : `Longueur ${item.length_mm} mm · section ${item.width_mm}×${item.thickness_mm} mm`}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-bold rounded-xl bg-ink text-birch-50 px-3 py-1 shrink-0">
                        ×{item.quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Chutes du stock réutilisées */}
            {cutPlan && cutPlan.reused_stock.length > 0 && (
              <div className="studio-card border-pine-border bg-pine-soft/45 p-5 space-y-3">
                <div className="flex items-center gap-2 text-pine font-semibold text-sm">
                  <Recycle className="w-4 h-4" />
                  <span>Chutes de mon atelier réutilisées (à ne pas acheter)</span>
                </div>
                <ul className="space-y-2">
                  {cutPlan.reused_stock.map((st) => (
                    <li
                      key={st.stock_id}
                      className="rounded-xl bg-birch-50/90 border border-pine-border/70 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-ink">{st.label}</div>
                        <div className="font-mono text-ink-muted">
                          {st.material} · {st.length_mm}×{st.width_mm}×{st.thickness_mm} mm
                        </div>
                      </div>
                      <span className="font-mono font-bold text-pine">
                        ×{st.quantity_used}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Quincaillerie & consommables */}
          <section className="lg:col-span-6 space-y-4">
            {/* Calcul deterministe surface bois & finition */}
            {cutPlan?.finish_estimate && (
              <div className="studio-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-ink">
                    Calcul surface &amp; finition
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      cutPlan.finish_estimate.is_outdoor
                        ? "bg-brass-soft border-brass-border text-brass"
                        : "bg-birch-100 border-birch-300 text-ink-soft"
                    }`}
                  >
                    {cutPlan.finish_estimate.is_outdoor ? "Usage extérieur" : "Usage intérieur"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-birch-100 border border-birch-200 p-2.5">
                    <div className="font-mono text-base font-bold text-ink">
                      {cutPlan.finish_estimate.total_wood_area_m2} m²
                    </div>
                    <div className="text-[11px] text-ink-muted">Surface 6 faces</div>
                  </div>
                  <div className="rounded-xl bg-birch-100 border border-birch-200 p-2.5">
                    <div className="font-mono text-base font-bold text-cedar">
                      {cutPlan.finish_estimate.recommended_finish_liters} L
                    </div>
                    <div className="text-[11px] text-ink-muted">Finition (2 couches)</div>
                  </div>
                  <div className="rounded-xl bg-birch-100 border border-birch-200 p-2.5">
                    <div className="font-mono text-base font-bold text-pine">
                      ×{cutPlan.finish_estimate.recommended_sanding_sheets}
                    </div>
                    <div className="text-[11px] text-ink-muted">Abrasifs / grain</div>
                  </div>
                </div>

                <p className="text-xs text-ink-soft leading-relaxed">
                  {cutPlan.finish_estimate.environment_note}
                </p>
              </div>
            )}

            <div className="studio-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-birch-200 pb-3">
                <div>
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Quincaillerie &amp; Finition
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Quantités calculées par jonction (+15 % de marge)
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold rounded-lg bg-pine-soft border border-pine-border text-pine px-2.5 py-1">
                  {hwBoughtCount}/{project.hardware.length} achetés
                </span>
              </div>

              {project.hardware.length === 0 ? (
                <p className="text-xs text-ink-muted">Aucune quincaillerie listée.</p>
              ) : (
              <ul className="divide-y divide-birch-200/80">
                {project.hardware.map((hw) => (
                  <li key={hw.id} className="py-3 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => handleToggleHardwareBought(hw)}
                      className="w-full flex items-center justify-between gap-3 text-left group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${
                            hw.is_bought
                              ? "bg-pine border-pine text-white"
                              : "bg-birch-50 border-birch-400 text-transparent group-hover:border-cedar"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium ${
                              hw.is_bought ? "line-through text-ink-muted" : "text-ink"
                            }`}
                          >
                            {hw.name}
                          </div>
                          <span className="text-[11px] text-ink-muted">{hw.category}</span>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold bg-birch-100 border border-birch-300 rounded-lg px-2.5 py-1 text-ink-soft shrink-0">
                        {hw.quantity_label}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            </div>
          </section>
        </div>
      )}

      {/* ===================== TAB 5: ÉTAPES & NOTES ===================== */}
      {activeTab === "etapes" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Numbered Craftsmanship Checklist */}
          <section className="lg:col-span-8 space-y-3.5">
            {project.steps.map((step) => {
              const toolsList = step.tools_needed
                ? step.tools_needed
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean)
                : [];
              return (
                <article
                  key={step.id}
                  className={`studio-card p-5 transition-all ${
                    step.is_done ? "bg-pine-soft/30 border-pine-border" : ""
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => handleToggleStepDone(step)}
                      aria-label={`Étape ${step.step_order} terminée`}
                      className={`mt-0.5 w-8 h-8 rounded-xl border-2 flex items-center justify-center shrink-0 font-display text-sm font-bold transition-all ${
                        step.is_done
                          ? "bg-pine border-pine text-white"
                          : "bg-birch-100 border-birch-400 text-ink hover:border-cedar"
                      }`}
                    >
                      {step.is_done ? <Check className="w-4 h-4 stroke-[3]" /> : step.step_order}
                    </button>

                    <div className="flex-1 min-w-0 space-y-3">
                      <div>
                        <h3
                          className={`font-display text-lg font-semibold leading-snug ${
                            step.is_done ? "line-through text-ink-muted" : "text-ink"
                          }`}
                        >
                          {step.title}
                        </h3>
                        <p className="mt-1.5 text-sm text-ink-soft leading-relaxed whitespace-pre-line">
                          {step.instructions}
                        </p>
                      </div>

                      {/* Tool Badges */}
                      {toolsList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {toolsList.map((toolName) => (
                            <span
                              key={toolName}
                              className="inline-flex items-center gap-1 rounded-lg bg-birch-100 border border-birch-300 px-2.5 py-1 text-[11px] font-medium text-ink-soft"
                            >
                              <Wrench className="w-3 h-3 text-cedar" />
                              {toolName}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Safety & Pro Tip Callout */}
                      {step.tips_safety && (
                        <div className="rounded-xl bg-brass-soft/80 border border-brass-border px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-ink-soft">
                          <ShieldAlert className="w-4 h-4 text-brass shrink-0 mt-0.5" />
                          <p className="leading-relaxed">
                            <strong className="text-ink">Astuce &amp; Sécurité :</strong>{" "}
                            {step.tips_safety}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Carnet d'atelier (Personal Notes) */}
          <aside className="lg:col-span-4 studio-card p-5 space-y-3.5 lg:sticky lg:top-32">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">
                Carnet d&apos;atelier
              </h2>
              {notesSavedToast && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-pine">
                  <Check className="w-3.5 h-3.5" />
                  Enregistré
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted">
              Notez vos ajustements de cotes, teintes d&apos;huile, réglages de butée ou
              remarques de montage.
            </p>
            <textarea
              rows={8}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Ajoutez vos notes personnelles d'atelier..."
              className="studio-input text-xs leading-relaxed resize-y"
            />
            <button
              type="button"
              disabled={savingNotes}
              onClick={handleSaveNotes}
              className="btn-primary w-full"
            >
              <Save className="w-4 h-4" />
              <span>{savingNotes ? "Sauvegarde..." : "Sauvegarder les notes"}</span>
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
