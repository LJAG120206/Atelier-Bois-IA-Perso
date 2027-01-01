export type ToolCategory = "decoupe" | "assemblage" | "finition" | "serrage" | "mesure";
export type WoodType = "panneau" | "tasseau";
export type ProjectStatus = "brouillon" | "en_cours" | "termine";

export interface Tool {
  id: number;
  name: string;
  category: ToolCategory;
  is_owned: boolean;
}

export interface WoodStockItem {
  id: number;
  label: string;
  wood_type: WoodType;
  material: string;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  quantity: number;
}

export interface ProjectPart {
  id: number;
  project_id: number;
  part_code: string;
  name: string;
  wood_type: WoodType;
  material: string;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  quantity: number;
  pos_x_mm: number;
  pos_y_mm: number;
  pos_z_mm: number;
  rot_x_deg: number;
  rot_y_deg: number;
  rot_z_deg: number;
  color_hex: string;
  is_cut: boolean;
}

export interface ProjectHardware {
  id: number;
  project_id: number;
  name: string;
  quantity_label: string;
  category: string;
  is_bought: boolean;
}

export interface ProjectStep {
  id: number;
  project_id: number;
  step_order: number;
  title: string;
  instructions: string;
  tools_needed: string;
  tips_safety: string;
  is_done: boolean;
}

export interface ProjectSummary {
  id: number;
  title: string;
  description: string;
  target_w_mm: number | null;
  target_d_mm: number | null;
  target_h_mm: number | null;
  inspiration_image_path: string | null;
  status: ProjectStatus;
  notes: string;
  created_at: string;
  parts_total: number;
  parts_cut: number;
  steps_total: number;
  steps_done: number;
  progress_pct: number;
}

export interface ProjectDetail extends ProjectSummary {
  parts: ProjectPart[];
  hardware: ProjectHardware[];
  steps: ProjectStep[];
}

export interface PlacedPart2D {
  part_id: number;
  part_code: string;
  name: string;
  x_mm: number;
  y_mm: number;
  width_mm: number;
  height_mm: number;
  original_length_mm: number;
  original_width_mm: number;
  rotated: boolean;
  color_hex: string;
}

export interface BoardLayout2D {
  board_index: number;
  source: "stock" | "achat";
  source_label: string;
  stock_id: number | null;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  used_area_mm2: number;
  total_area_mm2: number;
  waste_pct: number;
  placements: PlacedPart2D[];
}

export interface PlacedPart1D {
  part_id: number;
  part_code: string;
  name: string;
  start_mm: number;
  length_mm: number;
  color_hex: string;
}

export interface BarLayout1D {
  bar_index: number;
  source: "stock" | "achat";
  source_label: string;
  stock_id: number | null;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  used_length_mm: number;
  leftover_mm: number;
  waste_pct: number;
  placements: PlacedPart1D[];
}

export interface CutPlanGroup {
  group_key: string;
  wood_type: WoodType;
  material: string;
  thickness_mm: number;
  width_mm: number | null;
  boards_2d: BoardLayout2D[];
  bars_1d: BarLayout1D[];
  group_waste_pct: number;
  stock_used_count: number;
  boards_to_buy_count: number;
}

export interface PurchaseItem {
  wood_type: WoodType;
  material: string;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  quantity: number;
  label: string;
}

export interface ReusedStockItem {
  stock_id: number;
  label: string;
  wood_type: WoodType;
  material: string;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  quantity_used: number;
}

export interface UnplacedPart {
  part_id: number;
  part_code: string;
  name: string;
  length_mm: number;
  width_mm: number;
  thickness_mm: number;
  reason: string;
}

export interface FinishEstimate {
  total_wood_area_m2: number;
  recommended_finish_liters: number;
  recommended_sanding_sheets: number;
  is_outdoor: boolean;
  environment_note: string;
}

export interface CutPlanResponse {
  project_id: number;
  kerf_mm: number;
  total_waste_pct: number;
  total_parts_count: number;
  reused_stock_count: number;
  boards_to_buy_count: number;
  groups: CutPlanGroup[];
  reused_stock: ReusedStockItem[];
  boards_to_buy: PurchaseItem[];
  unplaced_parts: UnplacedPart[];
  finish_estimate?: FinishEstimate;
}

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:17480"
).replace(/\/$/, "");

export function resolveUploadUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Erreur serveur (${response.status})`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload?.detail)) {
        message = payload.detail.map((d: { msg?: string }) => d.msg).join(", ");
      }
    } catch {
      // Ignore JSON parse errors on non-JSON error responses
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  return (await response.json()) as T;
}

// ---------------------------------------------------------------------------
// Tools API
// ---------------------------------------------------------------------------

export const api = {
  getTools: () => request<Tool[]>("/api/tools"),

  createTool: (payload: { name: string; category: ToolCategory; is_owned?: boolean }) =>
    request<Tool>("/api/tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateTool: (id: number, payload: Partial<Pick<Tool, "name" | "category" | "is_owned">>) =>
    request<Tool>(`/api/tools/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteTool: (id: number) =>
    request<void>(`/api/tools/${id}`, {
      method: "DELETE",
    }),

  // Stock API
  getStock: () => request<WoodStockItem[]>("/api/stock"),

  createStock: (payload: Omit<WoodStockItem, "id">) =>
    request<WoodStockItem>("/api/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteStock: (id: number) =>
    request<void>(`/api/stock/${id}`, {
      method: "DELETE",
    }),

  // Projects API
  getProjects: () => request<ProjectSummary[]>("/api/projects"),

  getProject: (id: number | string) => request<ProjectDetail>(`/api/projects/${id}`),

  updateProject: (
    id: number | string,
    payload: Partial<Pick<ProjectSummary, "title" | "status" | "notes">>
  ) =>
    request<ProjectDetail>(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteProject: (id: number | string) =>
    request<void>(`/api/projects/${id}`, {
      method: "DELETE",
    }),

  generateProject: (formData: FormData) =>
    request<ProjectDetail>("/api/projects/generate", {
      method: "POST",
      body: formData,
    }),

  regenerateProject: (
    projectId: number | string,
    payload: { feedback: string; use_stock?: boolean; strict_tools?: boolean }
  ) =>
    request<ProjectDetail>(`/api/projects/${projectId}/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Toggles
  togglePartCut: (projectId: number | string, partId: number, is_cut: boolean) =>
    request<ProjectPart>(`/api/projects/${projectId}/parts/${partId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_cut }),
    }),

  toggleHardwareBought: (projectId: number | string, hwId: number, is_bought: boolean) =>
    request<ProjectHardware>(`/api/projects/${projectId}/hardware/${hwId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_bought }),
    }),

  toggleStepDone: (projectId: number | string, stepId: number, is_done: boolean) =>
    request<ProjectStep>(`/api/projects/${projectId}/steps/${stepId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_done }),
    }),

  // Cut plan
  getCutPlan: (projectId: number | string, kerfMm = 3) =>
    request<CutPlanResponse>(`/api/projects/${projectId}/cut-plan?kerf_mm=${kerfMm}`),
};
