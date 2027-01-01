"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Boxes,
  Check,
  Hammer,
  Plus,
  Ruler,
  Scissors,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { api, Tool, ToolCategory, WoodStockItem, WoodType } from "@/lib/api";

const CATEGORY_META: Record<
  ToolCategory,
  { label: string; description: string; accent: string }
> = {
  decoupe: {
    label: "Découpe",
    description: "Scies circulaires, sauteuses, à main et coupes d'onglet",
    accent: "text-cedar bg-cedar-soft border-cedar-border",
  },
  assemblage: {
    label: "Assemblage",
    description: "Perçage, tourillons, vis cachées, défonceuse, lamelles",
    accent: "text-brass bg-brass-soft border-brass-border",
  },
  serrage: {
    label: "Serrage",
    description: "Serre-joints, dormants et sangles pour le collage",
    accent: "text-ink bg-birch-200 border-birch-300",
  },
  finition: {
    label: "Finition",
    description: "Ponçage, rabotage et mise en teinte / huilage",
    accent: "text-pine bg-pine-soft border-pine-border",
  },
  mesure: {
    label: "Mesure & Traçage",
    description: "Mètres, équerres, niveaux et traçage précis",
    accent: "text-ink-soft bg-birch-200/80 border-birch-300",
  },
};

const CATEGORY_ORDER: ToolCategory[] = [
  "decoupe",
  "assemblage",
  "serrage",
  "finition",
  "mesure",
];

export default function AtelierPage() {
  const [activeTab, setActiveTab] = useState<"outils" | "stock">("outils");
  const [tools, setTools] = useState<Tool[]>([]);
  const [stock, setStock] = useState<WoodStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick-add tool state
  const [newToolName, setNewToolName] = useState("");
  const [newToolCat, setNewToolCat] = useState<ToolCategory>("decoupe");
  const [addingTool, setAddingTool] = useState(false);

  // Quick-add stock state
  const [stockLabel, setStockLabel] = useState("");
  const [stockType, setStockType] = useState<WoodType>("panneau");
  const [stockMaterial, setStockMaterial] = useState("Contreplaqué bouleau");
  const [stockLength, setStockLength] = useState("1200");
  const [stockWidth, setStockWidth] = useState("600");
  const [stockThickness, setStockThickness] = useState("18");
  const [stockQty, setStockQty] = useState("1");
  const [addingStock, setAddingStock] = useState(false);

  const loadAtelier = async () => {
    setLoading(true);
    setError(null);
    try {
      const [toolsRes, stockRes] = await Promise.all([api.getTools(), api.getStock()]);
      setTools(toolsRes);
      setStock(stockRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement de l'atelier.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAtelier();
  }, []);

  const ownedCount = useMemo(() => tools.filter((t) => t.is_owned).length, [tools]);
  const totalStockPieces = useMemo(
    () => stock.reduce((sum, s) => sum + s.quantity, 0),
    [stock]
  );

  const toolsByCategory = useMemo(() => {
    const map: Record<ToolCategory, Tool[]> = {
      decoupe: [],
      assemblage: [],
      finition: [],
      serrage: [],
      mesure: [],
    };
    for (const t of tools) {
      if (map[t.category]) map[t.category].push(t);
    }
    return map;
  }, [tools]);

  const handleToggleTool = async (tool: Tool) => {
    const nextVal = !tool.is_owned;
    setTools((prev) =>
      prev.map((item) => (item.id === tool.id ? { ...item, is_owned: nextVal } : item))
    );
    try {
      await api.updateTool(tool.id, { is_owned: nextVal });
    } catch (err) {
      // Revert on failure
      setTools((prev) =>
        prev.map((item) => (item.id === tool.id ? { ...item, is_owned: tool.is_owned } : item))
      );
      setError(err instanceof Error ? err.message : "Impossible de mettre à jour l'outil.");
    }
  };

  const handleAddTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToolName.trim()) return;
    setAddingTool(true);
    setError(null);
    try {
      const created = await api.createTool({
        name: newToolName.trim(),
        category: newToolCat,
        is_owned: true,
      });
      setTools((prev) => [...prev, created]);
      setNewToolName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'ajouter cet outil.");
    } finally {
      setAddingTool(false);
    }
  };

  const handleDeleteTool = async (toolId: number) => {
    const snapshot = tools;
    setTools((prev) => prev.filter((t) => t.id !== toolId));
    try {
      await api.deleteTool(toolId);
    } catch (err) {
      setTools(snapshot);
      setError(err instanceof Error ? err.message : "Impossible de supprimer cet outil.");
    }
  };

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const l = parseFloat(stockLength);
    const w = parseFloat(stockWidth);
    const t = parseFloat(stockThickness);
    const q = parseInt(stockQty, 10);
    if (!stockLabel.trim() || !stockMaterial.trim() || !(l > 0) || !(w > 0) || !(t > 0) || !(q >= 1)) {
      setError("Veuillez renseigner un libellé, un matériau et des dimensions valides en mm.");
      return;
    }

    setAddingStock(true);
    setError(null);
    try {
      const created = await api.createStock({
        label: stockLabel.trim(),
        wood_type: stockType,
        material: stockMaterial.trim(),
        length_mm: l,
        width_mm: w,
        thickness_mm: t,
        quantity: q,
      });
      setStock((prev) => [created, ...prev]);
      setStockLabel("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'ajouter la chute.");
    } finally {
      setAddingStock(false);
    }
  };

  const handleDeleteStock = async (stockId: number) => {
    const snapshot = stock;
    setStock((prev) => prev.filter((s) => s.id !== stockId));
    try {
      await api.deleteStock(stockId);
    } catch (err) {
      setStock(snapshot);
      setError(err instanceof Error ? err.message : "Impossible de supprimer cette chute.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-cedar font-semibold">
            Inventaire réel
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink">
            Mon Atelier
          </h1>
          <p className="mt-1 text-sm text-ink-muted max-w-xl">
            Cochez uniquement les outils que vous possédez et ajoutez vos chutes de bois :
            l&apos;IA et l&apos;optimiseur s&apos;y adaptent automatiquement.
          </p>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="inline-grid grid-cols-2 rounded-2xl bg-birch-200/90 border border-birch-300 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("outils")}
            className={`pill-tab ${
              activeTab === "outils"
                ? "bg-ink text-birch-50 shadow-sm"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>Outils ({ownedCount}/{tools.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stock")}
            className={`pill-tab ${
              activeTab === "stock"
                ? "bg-ink text-birch-50 shadow-sm"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Chutes ({totalStockPieces})</span>
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="studio-card border-cedar-border bg-cedar-soft p-3.5 flex items-center gap-3 text-sm text-ink"
        >
          <AlertCircle className="w-4 h-4 text-cedar shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="studio-card h-44 animate-pulse bg-birch-200/60" />
          ))}
        </div>
      ) : activeTab === "outils" ? (
        /* ========================== OUTILS TAB ========================== */
        <div className="space-y-6">
          {/* Quick-add Tool Bar */}
          <form
            onSubmit={handleAddTool}
            className="studio-card p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Ajouter un outil à mon inventaire
              </label>
              <input
                type="text"
                value={newToolName}
                onChange={(e) => setNewToolName(e.target.value)}
                placeholder="Ex : Scie à ruban, Tournevis à frapper, Ciseau à bois..."
                className="studio-input"
              />
            </div>
            <div className="sm:w-48">
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Catégorie
              </label>
              <select
                value={newToolCat}
                onChange={(e) => setNewToolCat(e.target.value as ToolCategory)}
                className="studio-input"
              >
                {CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={addingTool || !newToolName.trim()}
              className="btn-primary sm:self-end"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter</span>
            </button>
          </form>

          {/* Tools Grouped by Category */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {CATEGORY_ORDER.map((cat) => {
              const meta = CATEGORY_META[cat];
              const list = toolsByCategory[cat];
              const catOwned = list.filter((t) => t.is_owned).length;
              return (
                <section key={cat} className="studio-card p-5 flex flex-col gap-3.5">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-birch-200">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${meta.accent}`}
                      >
                        <Hammer className="w-3 h-3" />
                        {meta.label}
                      </span>
                      <p className="mt-1.5 text-xs text-ink-muted">{meta.description}</p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-ink-soft bg-birch-100 border border-birch-200 rounded-lg px-2 py-1">
                      {catOwned}/{list.length}
                    </span>
                  </div>

                  {list.length === 0 ? (
                    <p className="text-xs text-ink-muted italic py-2">
                      Aucun outil dans cette catégorie.
                    </p>
                  ) : (
                    <ul className="divide-y divide-birch-200/70">
                      {list.map((tool) => (
                        <li
                          key={tool.id}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleTool(tool)}
                            className="flex-1 flex items-center gap-3 text-left group"
                          >
                            {/* Tactile Workshop Toggle Switch */}
                            <span
                              role="switch"
                              aria-checked={tool.is_owned}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
                                tool.is_owned ? "bg-pine" : "bg-birch-300"
                              }`}
                            >
                              <span
                                className={`inline-flex h-5 w-5 transform items-center justify-center rounded-full bg-birch-50 shadow-sm transition-transform duration-200 ${
                                  tool.is_owned ? "translate-x-5" : "translate-x-0.5"
                                }`}
                              >
                                {tool.is_owned && <Check className="w-3 h-3 text-pine stroke-[3]" />}
                              </span>
                            </span>
                            <span
                              className={`text-sm font-medium transition-colors ${
                                tool.is_owned
                                  ? "text-ink"
                                  : "text-ink-muted line-through decoration-birch-400"
                              }`}
                            >
                              {tool.name}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteTool(tool.id)}
                            aria-label={`Supprimer ${tool.name}`}
                            className="p-1.5 rounded-lg text-ink-muted/60 hover:text-cedar hover:bg-cedar-soft transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* ========================== STOCK DE CHUTES TAB ========================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add Stock Form */}
          <form
            onSubmit={handleAddStock}
            className="studio-card p-5 lg:col-span-5 space-y-4"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-birch-200">
              <div className="w-9 h-9 rounded-xl bg-pine-soft border border-pine-border text-pine flex items-center justify-center">
                <Scissors className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">
                  Ajouter une chute
                </h2>
                <p className="text-xs text-ink-muted">
                  Prioritaire dans l&apos;optimiseur de découpe
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Type de bois
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["panneau", "tasseau"] as WoodType[]).map((wt) => (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => {
                      setStockType(wt);
                      if (wt === "tasseau") {
                        setStockWidth("45");
                        setStockThickness("45");
                        setStockLength("1800");
                      } else {
                        setStockWidth("600");
                        setStockThickness("18");
                        setStockLength("1200");
                      }
                    }}
                    className={`rounded-xl border py-2.5 text-sm font-semibold transition-all ${
                      stockType === wt
                        ? "bg-ink text-birch-50 border-ink"
                        : "bg-birch-100 text-ink-soft border-birch-300 hover:bg-birch-200"
                    }`}
                  >
                    {wt === "panneau" ? "Panneau (2D)" : "Tasseau / Chevron (1D)"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Libellé / Repère
              </label>
              <input
                type="text"
                value={stockLabel}
                onChange={(e) => setStockLabel(e.target.value)}
                placeholder={
                  stockType === "panneau"
                    ? "Ex : Reste CP bouleau étagère garage"
                    : "Ex : Tasseau sapin raboté 45×45"
                }
                className="studio-input"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                Matériau / Essence
              </label>
              <input
                type="text"
                value={stockMaterial}
                onChange={(e) => setStockMaterial(e.target.value)}
                placeholder="Ex : Contreplaqué bouleau, Chêne massif, Pin massif..."
                className="studio-input"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-ink-soft mb-1">
                  Longueur (mm)
                </label>
                <input
                  type="number"
                  min={10}
                  step="any"
                  value={stockLength}
                  onChange={(e) => setStockLength(e.target.value)}
                  className="studio-input font-mono text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-soft mb-1">
                  Largeur (mm)
                </label>
                <input
                  type="number"
                  min={5}
                  step="any"
                  value={stockWidth}
                  onChange={(e) => setStockWidth(e.target.value)}
                  className="studio-input font-mono text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-soft mb-1">
                  Épaisseur (mm)
                </label>
                <input
                  type="number"
                  min={2}
                  step="any"
                  value={stockThickness}
                  onChange={(e) => setStockThickness(e.target.value)}
                  className="studio-input font-mono text-xs"
                  required
                />
              </div>
            </div>

            <div className="flex items-end gap-3">
              <div className="w-28">
                <label className="block text-xs font-semibold text-ink-soft mb-1.5">
                  Quantité
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="studio-input font-mono"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={addingStock}
                className="btn-primary flex-1"
              >
                <Plus className="w-4 h-4" />
                <span>{addingStock ? "Ajout..." : "Enregistrer la chute"}</span>
              </button>
            </div>
          </form>

          {/* Stock List */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">
                Chutes disponibles ({totalStockPieces} pièce{totalStockPieces > 1 ? "s" : ""})
              </h2>
              <span className="inline-flex items-center gap-1 text-xs text-pine font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                Priorité découpe activée
              </span>
            </div>

            {stock.length === 0 ? (
              <div className="studio-card p-8 text-center">
                <Boxes className="w-10 h-10 mx-auto text-birch-400" />
                <p className="mt-3 font-display text-lg font-semibold text-ink">
                  Aucune chute enregistrée
                </p>
                <p className="mt-1 text-xs text-ink-muted max-w-sm mx-auto">
                  Ajoutez vos chutes de panneaux ou tasseaux à gauche pour que l&apos;IA et
                  l&apos;optimiseur les réutilisent en priorité avant d&apos;acheter du bois neuf.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {stock.map((item) => {
                  const isPanel = item.wood_type === "panneau";
                  return (
                    <div
                      key={item.id}
                      className="studio-card p-4 flex items-center justify-between gap-4 hover:border-birch-400 transition-colors"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-xl border flex flex-col items-center justify-center shrink-0 font-mono text-[10px] font-semibold ${
                            isPanel
                              ? "bg-[#EFE0C9] border-[#D8B98E] text-ink"
                              : "bg-pine-soft border-pine-border text-pine"
                          }`}
                        >
                          <span>{isPanel ? "2D" : "1D"}</span>
                          <span className="text-[9px] opacity-80">×{item.quantity}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-ink truncate">
                              {item.label}
                            </h3>
                            <span className="rounded-md bg-birch-200/80 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                              {item.material}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-ink-muted">
                            <Ruler className="w-3.5 h-3.5 text-brass shrink-0" />
                            <span>
                              {item.length_mm} × {item.width_mm} × {item.thickness_mm} mm
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteStock(item.id)}
                        aria-label={`Supprimer ${item.label}`}
                        className="p-2 rounded-xl text-ink-muted hover:text-cedar hover:bg-cedar-soft transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
