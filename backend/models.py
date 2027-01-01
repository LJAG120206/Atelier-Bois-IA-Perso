from typing import Literal, Optional
from pydantic import BaseModel, Field

ToolCategory = Literal["decoupe", "assemblage", "finition", "serrage", "mesure"]
WoodType = Literal["panneau", "tasseau"]
ProjectStatus = Literal["brouillon", "en_cours", "termine"]


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

class ToolCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: ToolCategory
    is_owned: bool = True


class ToolUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    category: Optional[ToolCategory] = None
    is_owned: Optional[bool] = None


class ToolOut(BaseModel):
    id: int
    name: str
    category: ToolCategory
    is_owned: bool


# ---------------------------------------------------------------------------
# Wood Stock (Chutes)
# ---------------------------------------------------------------------------

class StockCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=160)
    wood_type: WoodType
    material: str = Field(..., min_length=1, max_length=100)
    length_mm: float = Field(..., gt=0)
    width_mm: float = Field(..., gt=0)
    thickness_mm: float = Field(..., gt=0)
    quantity: int = Field(1, ge=1, le=500)


class StockOut(BaseModel):
    id: int
    label: str
    wood_type: WoodType
    material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    quantity: int


# ---------------------------------------------------------------------------
# Project Parts, Hardware, Steps
# ---------------------------------------------------------------------------

class PartOut(BaseModel):
    id: int
    project_id: int
    part_code: str
    name: str
    wood_type: WoodType
    material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    quantity: int
    pos_x_mm: float
    pos_y_mm: float
    pos_z_mm: float
    rot_x_deg: float
    rot_y_deg: float
    rot_z_deg: float
    color_hex: str
    is_cut: bool


class PartUpdate(BaseModel):
    is_cut: bool


class HardwareOut(BaseModel):
    id: int
    project_id: int
    name: str
    quantity_label: str
    category: str
    is_bought: bool


class HardwareUpdate(BaseModel):
    is_bought: bool


class StepOut(BaseModel):
    id: int
    project_id: int
    step_order: int
    title: str
    instructions: str
    tools_needed: str
    tips_safety: str
    is_done: bool


class StepUpdate(BaseModel):
    is_done: bool


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------

class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=160)
    status: Optional[ProjectStatus] = None
    notes: Optional[str] = None


class ProjectSummaryOut(BaseModel):
    id: int
    title: str
    description: str
    target_w_mm: Optional[float] = None
    target_d_mm: Optional[float] = None
    target_h_mm: Optional[float] = None
    inspiration_image_path: Optional[str] = None
    status: ProjectStatus
    notes: str
    created_at: str
    parts_total: int = 0
    parts_cut: int = 0
    steps_total: int = 0
    steps_done: int = 0
    progress_pct: int = 0


class ProjectDetailOut(ProjectSummaryOut):
    parts: list[PartOut] = Field(default_factory=list)
    hardware: list[HardwareOut] = Field(default_factory=list)
    steps: list[StepOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Gemini Structured Output Schema
# ---------------------------------------------------------------------------

class GeminiPart(BaseModel):
    part_code: str = Field(
        ...,
        description="Code court unique de la pièce (ex: P1, P2a, P2b, T1). Chaque pièce symétrique doit avoir son propre code.",
    )
    name: str = Field(..., description="Nom clair en français de la pièce (ex: Plateau supérieur, Pied avant gauche).")
    wood_type: WoodType = Field(..., description="'panneau' pour planche/plateau/montant large ou 'tasseau' pour chevron/pied/traverse fine.")
    material: str = Field(..., description="Matériau homogène en français (ex: Contreplaqué bouleau, Chêne massif, Pin massif).")
    length_mm: float = Field(..., description="Plus grande dimension de la pièce en mm (axe local X avant rotation).")
    width_mm: float = Field(..., description="Largeur de la pièce en mm (axe local Z avant rotation).")
    thickness_mm: float = Field(..., description="Épaisseur de la pièce en mm (axe local Y avant rotation).")
    quantity: int = Field(..., description="Toujours 1 car chaque pièce individuelle est listée séparément avec sa position 3D.")
    pos_x_mm: float = Field(..., description="Centre de la pièce sur l'axe X en mm (largeur du meuble, centré en X = 0).")
    pos_y_mm: float = Field(..., description="Centre de la pièce sur l'axe Y en mm (hauteur verticale vers le haut, Y = 0 correspond au sol).")
    pos_z_mm: float = Field(..., description="Centre de la pièce sur l'axe Z en mm (profondeur du meuble, centré en Z = 0).")
    rot_x_deg: float = Field(..., description="Rotation autour de l'axe X en degrés (0, 90, -90, 180, etc.). Mettre 0 si aucune rotation.")
    rot_y_deg: float = Field(..., description="Rotation autour de l'axe Y en degrés. Mettre 0 si aucune rotation.")
    rot_z_deg: float = Field(..., description="Rotation autour de l'axe Z en degrés (ex: 90 pour mettre une pièce verticale, 0 sinon).")
    color_hex: str = Field(..., description="Couleur hexadécimale réaliste du bois (ex: #D4A373, #A97142, #E6CCB2, #7F5539).")


class GeminiHardware(BaseModel):
    name: str = Field(..., description="Nom précis de la quincaillerie ou consommable (ex: Vis bois 4x40 mm, Tourillons hêtre 8x40 mm, Colle bois D3).")
    quantity_label: str = Field(..., description="Quantité ou conditionnement (ex: 24 pcs, 1 flacon 250 ml, 2 paires).")
    category: str = Field(..., description="Catégorie (ex: Visserie, Assemblage, Finition, Quincaillerie).")


class GeminiStep(BaseModel):
    step_order: int = Field(..., description="Numéro séquentiel de l'étape à partir de 1.")
    title: str = Field(..., description="Titre court et actif de l'étape en français.")
    instructions: str = Field(..., description="Instructions précises, concrètes et mesurées en mm.")
    tools_needed: str = Field(..., description="Liste des outils requis séparés par des virgules (uniquement parmi les outils autorisés).")
    tips_safety: str = Field(..., description="Conseil de menuisier et règle de sécurité atelier pour cette étape.")


class GeminiProjectPlan(BaseModel):
    title: str = Field(..., description="Titre court et évocateur du meuble en français.")
    geometry_audit: str = Field(
        ...,
        description=(
            "Avant de lister les pièces, détaille obligatoirement : "
            "1) tous les sous-ensembles nécessaires pour un meuble 100% complet et solide "
            "(piètement gauche/droit, traverses/renforts, assise/plateau, dossier/montants, accoudoirs si présents), "
            "2) le nombre exact de pièces par sous-ensemble et leur symétrie gauche/droite (-X / +X), "
            "3) les angles et coordonnées clés (sol Y=0, hauteur d'assise/plateau, inclinaisons)."
        ),
    )
    hardware_audit: str = Field(
        ...,
        description=(
            "Calcul détaillé de toute la quincaillerie : "
            "1) usage intérieur ou extérieur/humide (si extérieur -> Inox A2/A4 + colle D4 + saturateur obligatoires), "
            "2) comptage exact par jonction (ex: nb lattes × 2 côtés × 2 vis + 15% de marge), "
            "3) choix précis du diamètre et de la longueur des vis/boulons selon les épaisseurs réelles en mm, "
            "4) abrasifs et quantité de finition estimée selon la surface totale en m²."
        ),
    )
    summary_notes: str = Field(..., description="Résumé technique : choix des assemblages, astuces de réutilisation des chutes et finition conseillée.")
    target_w_mm: float = Field(..., description="Largeur hors-tout finale du meuble en mm.")
    target_d_mm: float = Field(..., description="Profondeur hors-tout finale du meuble en mm.")
    target_h_mm: float = Field(..., description="Hauteur hors-tout finale du meuble en mm.")
    parts: list[GeminiPart] = Field(..., description="Liste complète de chaque pièce individuelle en bois avec coordonnées 3D précises.")
    hardware: list[GeminiHardware] = Field(..., description="Liste complète et chiffrée de la quincaillerie, visserie, colle, abrasifs et finition nécessaires.")
    steps: list[GeminiStep] = Field(..., description="Étapes de fabrication ordonnées du débit jusqu'à la finition.")


class RegenerateProjectRequest(BaseModel):
    feedback: str = Field(
        ...,
        min_length=3,
        max_length=2000,
        description="Corrections ou pièces manquantes à intégrer lors de la régénération du plan.",
    )
    use_stock: bool = True
    strict_tools: bool = True


# ---------------------------------------------------------------------------
# Cut Plan Optimizer Schemas
# ---------------------------------------------------------------------------

class PlacedPart2D(BaseModel):
    part_id: int
    part_code: str
    name: str
    x_mm: float
    y_mm: float
    width_mm: float
    height_mm: float
    original_length_mm: float
    original_width_mm: float
    rotated: bool
    color_hex: str


class BoardLayout2D(BaseModel):
    board_index: int
    source: Literal["stock", "achat"]
    source_label: str
    stock_id: Optional[int] = None
    length_mm: float
    width_mm: float
    thickness_mm: float
    used_area_mm2: float
    total_area_mm2: float
    waste_pct: float
    placements: list[PlacedPart2D]


class PlacedPart1D(BaseModel):
    part_id: int
    part_code: str
    name: str
    start_mm: float
    length_mm: float
    color_hex: str


class BarLayout1D(BaseModel):
    bar_index: int
    source: Literal["stock", "achat"]
    source_label: str
    stock_id: Optional[int] = None
    length_mm: float
    width_mm: float
    thickness_mm: float
    used_length_mm: float
    leftover_mm: float
    waste_pct: float
    placements: list[PlacedPart1D]


class CutPlanGroup(BaseModel):
    group_key: str
    wood_type: WoodType
    material: str
    thickness_mm: float
    width_mm: Optional[float] = None
    boards_2d: list[BoardLayout2D] = Field(default_factory=list)
    bars_1d: list[BarLayout1D] = Field(default_factory=list)
    group_waste_pct: float = 0.0
    stock_used_count: int = 0
    boards_to_buy_count: int = 0


class PurchaseItem(BaseModel):
    wood_type: WoodType
    material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    quantity: int
    label: str


class ReusedStockItem(BaseModel):
    stock_id: int
    label: str
    wood_type: WoodType
    material: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    quantity_used: int


class UnplacedPart(BaseModel):
    part_id: int
    part_code: str
    name: str
    length_mm: float
    width_mm: float
    thickness_mm: float
    reason: str


class FinishEstimate(BaseModel):
    total_wood_area_m2: float
    recommended_finish_liters: float
    recommended_sanding_sheets: int
    is_outdoor: bool
    environment_note: str


class CutPlanResponse(BaseModel):
    project_id: int
    kerf_mm: float
    total_waste_pct: float
    total_parts_count: int
    reused_stock_count: int
    boards_to_buy_count: int
    groups: list[CutPlanGroup]
    reused_stock: list[ReusedStockItem]
    boards_to_buy: list[PurchaseItem]
    unplaced_parts: list[UnplacedPart] = Field(default_factory=list)
    finish_estimate: FinishEstimate
