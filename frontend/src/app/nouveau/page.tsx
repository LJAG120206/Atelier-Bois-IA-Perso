"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Recycle,
  Ruler,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";

const IDEA_PRESETS = [
  {
    label: "Bibliothèque basse scandinave",
    description:
      "Bibliothèque basse style scandinave à 2 niveaux avec 3 compartiments ouverts, piètement légèrement surélevé en tasseaux et dos ajouré pour un salon lumineux.",
    w: "1400",
    d: "350",
    h: "820",
    material: "Contreplaqué bouleau 18 mm",
  },
  {
    label: "Banc d'entrée + rangement",
    description:
      "Banc d'entrée robuste pouvant supporter 2 adultes, avec une étagère basse à chaussures sur toute la longueur et des montants latéraux épurés.",
    w: "1100",
    d: "380",
    h: "460",
    material: "Chêne massif 22 mm",
  },
  {
    label: "Bureau compact télétravail",
    description:
      "Bureau minimaliste avec plateau profond, niche ouverte sous le plateau pour clavier et carnet, et 4 pieds droits reliés par des traverses rigides.",
    w: "1200",
    d: "620",
    h: "750",
    material: "Contreplaqué bouleau 18 mm + tasseaux Pin 45×45",
  },
];

const GENERATION_STEPS = [
  "Analyse de votre idée et de vos contraintes dimensionnelles...",
  "Vérification de votre inventaire d'outils et de vos chutes...",
  "Calcul de la géométrie 3D et des assemblages adaptés...",
  "Édition de la fiche de débit, quincaillerie et étapes atelier...",
];

export default function NouveauProjetPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [description, setDescription] = useState("");
  const [targetW, setTargetW] = useState("1200");
  const [targetD, setTargetD] = useState("450");
  const [targetH, setTargetH] = useState("780");
  const [materialPref, setMaterialPref] = useState("Contreplaqué bouleau 18 mm");
  const [useStock, setUseStock] = useState(true);
  const [strictTools, setStrictTools] = useState(true);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [ownedToolsCount, setOwnedToolsCount] = useState<number | null>(null);
  const [stockCount, setStockCount] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [loadingStepIdx, setLoadingStepIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.getTools().catch(() => []),
      api.getStock().catch(() => []),
    ]).then(([tools, stock]) => {
      setOwnedToolsCount(tools.filter((t) => t.is_owned).length);
      setStockCount(stock.reduce((sum, s) => sum + s.quantity, 0));
    });
  }, []);

  // Animate workshop generation steps while waiting for Gemini
  useEffect(() => {
    if (!submitting) {
      setLoadingStepIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setLoadingStepIdx((prev) => (prev + 1) % GENERATION_STEPS.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [submitting]);

  const handleFileChange = (file: File | null) => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    if (!file) {
      setImageFile(null);
      setImagePreview(null);
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const applyPreset = (preset: (typeof IDEA_PRESETS)[number]) => {
    setDescription(preset.description);
    setTargetW(preset.w);
    setTargetD(preset.d);
    setTargetH(preset.h);
    setMaterialPref(preset.material);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 5) {
      setError("Décrivez votre projet en quelques mots (au moins 5 caractères).");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("description", description.trim());
      if (targetW.trim()) formData.append("target_w_mm", targetW.trim());
      if (targetD.trim()) formData.append("target_d_mm", targetD.trim());
      if (targetH.trim()) formData.append("target_h_mm", targetH.trim());
      if (materialPref.trim()) formData.append("material_pref", materialPref.trim());
      formData.append("use_stock", String(useStock));
      formData.append("strict_tools", String(strictTools));
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const created = await api.generateProject(formData);
      router.push(`/projets/${created.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Échec de la génération du plan par Gemini."
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour aux projets</span>
        </Link>
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-cedar font-semibold">
          Générateur Gemini Multimodal
        </span>
      </div>

      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
          Nouveau projet bois
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Décrivez le meuble souhaité, précisez son encombrement en millimètres et ajoutez
          si besoin une photo d&apos;inspiration.
        </p>
      </div>

      {/* Quick Inspiration Presets */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <span className="text-xs font-semibold text-ink-muted shrink-0">Exemples :</span>
        {IDEA_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={submitting}
            onClick={() => applyPreset(preset)}
            className="shrink-0 rounded-full bg-birch-50 border border-birch-300 px-3 py-1.5 text-xs font-medium text-ink-soft hover:border-cedar hover:text-cedar transition-colors"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="studio-card border-cedar-border bg-cedar-soft p-4 flex items-start gap-3 text-sm text-ink"
        >
          <AlertCircle className="w-5 h-5 text-cedar shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Génération interrompue</p>
            <p className="text-xs text-ink-soft mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* AI Generation Loading Overlay Card */}
      {submitting ? (
        <div className="studio-card p-8 sm:p-12 text-center space-y-6 relative overflow-hidden">
          <div className="mx-auto w-20 h-20 rounded-3xl bg-ink text-birch-50 flex items-center justify-center shadow-elevated relative">
            <Sparkles className="w-9 h-9 text-cedar animate-pulse" />
            <Loader2 className="w-20 h-20 absolute inset-0 text-brass/40 animate-spin stroke-[1.2]" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-ink">
              L&apos;ébéniste IA dessine votre plan...
            </h2>
            <p className="text-sm text-cedar font-medium min-h-[1.5rem] transition-all">
              {GENERATION_STEPS[loadingStepIdx]}
            </p>
          </div>

          <div className="max-w-md mx-auto space-y-2 text-left pt-2">
            {GENERATION_STEPS.map((stepText, idx) => {
              const done = idx < loadingStepIdx;
              const current = idx === loadingStepIdx;
              return (
                <div
                  key={stepText}
                  className={`flex items-center gap-2.5 text-xs rounded-xl px-3 py-2 transition-colors ${
                    current
                      ? "bg-cedar-soft text-ink font-semibold"
                      : done
                      ? "text-pine"
                      : "text-ink-muted/70"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                      done
                        ? "bg-pine text-white"
                        : current
                        ? "bg-cedar text-white"
                        : "bg-birch-200"
                    }`}
                  >
                    {done ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : idx + 1}
                  </span>
                  <span>{stepText}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Description + Photo */}
          <div className="studio-card p-5 sm:p-6 space-y-5">
            <div>
              <label
                htmlFor="project-description"
                className="block text-sm font-semibold text-ink mb-2"
              >
                1. Décrivez votre meuble
              </label>
              <textarea
                id="project-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex : Meuble TV suspendu ou sur pieds fins, 2 niches centrales pour ampli et console, 2 compartiments latéraux, look épuré bois clair..."
                className="studio-input resize-y min-h-[110px] leading-relaxed"
                required
              />
            </div>

            {/* Inspiration Image Upload / Mobile Camera */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-semibold text-ink">
                  Photo d&apos;inspiration{" "}
                  <span className="text-xs font-normal text-ink-muted">(optionnelle)</span>
                </label>
                {imagePreview && (
                  <button
                    type="button"
                    onClick={() => handleFileChange(null)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cedar hover:underline"
                  >
                    <X className="w-3.5 h-3.5" />
                    Retirer
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
              />

              {imagePreview ? (
                <div className="relative rounded-2xl overflow-hidden border border-birch-300 bg-birch-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagePreview}
                    alt="Aperçu inspiration"
                    className="w-full max-h-64 object-cover"
                  />
                  <div className="absolute bottom-3 left-3 rounded-xl bg-ink/85 backdrop-blur-sm text-birch-50 px-3 py-1.5 text-xs font-medium">
                    {imageFile?.name}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-2xl border-2 border-dashed border-birch-300 bg-birch-100/70 hover:bg-birch-200/60 hover:border-cedar/60 p-6 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left transition-all"
                >
                  <div className="w-11 h-11 rounded-xl bg-birch-50 border border-birch-300 flex items-center justify-center text-cedar shrink-0">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      Importer une photo ou prendre un cliché
                    </p>
                    <p className="text-xs text-ink-muted mt-0.5 flex items-center justify-center sm:justify-start gap-1">
                      <Camera className="w-3.5 h-3.5" />
                      JPG, PNG ou WebP · Croquis, photo Pinterest ou espace réel
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Dimensions & Material */}
          <div className="studio-card p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ruler className="w-4 h-4 text-brass" />
                <h2 className="text-sm font-semibold text-ink">
                  2. Dimensions hors-tout (mm) &amp; essence
                </h2>
              </div>
              {targetW && targetD && targetH && (
                <span className="font-mono text-[11px] bg-birch-100 border border-birch-300 rounded-lg px-2 py-0.5 text-ink-soft">
                  {targetW} × {targetD} × {targetH} mm
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                  Largeur L (mm)
                </label>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  value={targetW}
                  onChange={(e) => setTargetW(e.target.value)}
                  placeholder="1200"
                  className="studio-input font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                  Profondeur P (mm)
                </label>
                <input
                  type="number"
                  min={100}
                  max={3000}
                  value={targetD}
                  onChange={(e) => setTargetD(e.target.value)}
                  placeholder="450"
                  className="studio-input font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                  Hauteur H (mm)
                </label>
                <input
                  type="number"
                  min={100}
                  max={3000}
                  value={targetH}
                  onChange={(e) => setTargetH(e.target.value)}
                  placeholder="780"
                  className="studio-input font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Préférence de bois / panneaux
              </label>
              <input
                type="text"
                value={materialPref}
                onChange={(e) => setMaterialPref(e.target.value)}
                placeholder="Ex : Contreplaqué bouleau 18 mm, Chêne massif, Pin massif, Mélaminé..."
                className="studio-input"
              />
            </div>
          </div>

          {/* Workshop Constraints Toggles */}
          <div className="studio-card p-5 sm:p-6 space-y-3.5">
            <h2 className="text-sm font-semibold text-ink">
              3. Contraintes de mon atelier
            </h2>

            <button
              type="button"
              onClick={() => setUseStock((v) => !v)}
              className={`w-full rounded-2xl border p-4 flex items-center justify-between gap-4 text-left transition-all ${
                useStock
                  ? "bg-pine-soft/70 border-pine-border"
                  : "bg-birch-100/70 border-birch-300"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    useStock ? "bg-pine text-white" : "bg-birch-200 text-ink-muted"
                  }`}
                >
                  <Recycle className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">
                    Réutiliser mes chutes en priorité
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {stockCount !== null
                      ? `${stockCount} chute${stockCount > 1 ? "s" : ""} actuellement enregistrée${
                          stockCount > 1 ? "s" : ""
                        } dans Mon Atelier.`
                      : "Aligne les épaisseurs et matériaux sur votre stock."}
                  </p>
                </div>
              </div>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  useStock ? "bg-pine" : "bg-birch-300"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    useStock ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStrictTools((v) => !v)}
              className={`w-full rounded-2xl border p-4 flex items-center justify-between gap-4 text-left transition-all ${
                strictTools
                  ? "bg-cedar-soft/70 border-cedar-border"
                  : "bg-birch-100/70 border-birch-300"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    strictTools ? "bg-cedar text-white" : "bg-birch-200 text-ink-muted"
                  }`}
                >
                  <Wrench className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-ink">
                    Limiter strictement à mes outils
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {ownedToolsCount !== null
                      ? `Basé sur vos ${ownedToolsCount} outils cochés (aucun assemblage impossible).`
                      : "Adapte les assemblages à votre équipement réel."}
                  </p>
                </div>
              </div>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  strictTools ? "bg-cedar" : "bg-birch-300"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    strictTools ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Submit CTA */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-1">
            <Link href="/" className="btn-secondary">
              Annuler
            </Link>
            <button type="submit" className="btn-primary py-3.5 px-7 text-base rounded-2xl">
              <Sparkles className="w-5 h-5" />
              <span>Générer le plan complet avec Gemini</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
