"""AtelierWood FastAPI backend — REST API, SQLite persistence, Gemini generation, and cut optimizer."""

from __future__ import annotations

import os
import sqlite3
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from database import UPLOADS_DIR, db_session, ensure_directories, init_db
from gemini_service import generate_woodworking_plan
from models import (
    CutPlanResponse,
    HardwareOut,
    HardwareUpdate,
    PartOut,
    PartUpdate,
    ProjectDetailOut,
    ProjectSummaryOut,
    ProjectUpdate,
    RegenerateProjectRequest,
    StepOut,
    StepUpdate,
    StockCreate,
    StockOut,
    ToolCreate,
    ToolOut,
    ToolUpdate,
)
from optimizer import optimize_cut_plan

load_dotenv()

ALLOWED_IMAGE_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/heic": ".heic",
}
MAX_UPLOAD_BYTES = 12 * 1024 * 1024  # 12 MB


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_directories()
    init_db()
    yield


app = FastAPI(
    title="AtelierWood API",
    description="API de conception et fabrication de meubles en bois (Gemini + 3D + Optimiseur 1D/2D)",
    version="2.0.0",
    lifespan=lifespan,
)

# CORS configuration (allows local Next.js + optional VPS origins via CORS_ORIGINS env)
raw_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:17430,http://127.0.0.1:17430,http://localhost:3000,http://127.0.0.1:3000",
)
cors_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure uploads dir exists before mounting StaticFiles
ensure_directories()
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


# ---------------------------------------------------------------------------
# Row mapping helpers
# ---------------------------------------------------------------------------

def _row_to_tool(row: sqlite3.Row) -> ToolOut:
    return ToolOut(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        is_owned=bool(row["is_owned"]),
    )


def _row_to_stock(row: sqlite3.Row) -> StockOut:
    return StockOut(
        id=row["id"],
        label=row["label"],
        wood_type=row["wood_type"],
        material=row["material"],
        length_mm=float(row["length_mm"]),
        width_mm=float(row["width_mm"]),
        thickness_mm=float(row["thickness_mm"]),
        quantity=int(row["quantity"]),
    )


def _row_to_part(row: sqlite3.Row) -> PartOut:
    return PartOut(
        id=row["id"],
        project_id=row["project_id"],
        part_code=row["part_code"],
        name=row["name"],
        wood_type=row["wood_type"],
        material=row["material"],
        length_mm=float(row["length_mm"]),
        width_mm=float(row["width_mm"]),
        thickness_mm=float(row["thickness_mm"]),
        quantity=int(row["quantity"]),
        pos_x_mm=float(row["pos_x_mm"]),
        pos_y_mm=float(row["pos_y_mm"]),
        pos_z_mm=float(row["pos_z_mm"]),
        rot_x_deg=float(row["rot_x_deg"]),
        rot_y_deg=float(row["rot_y_deg"]),
        rot_z_deg=float(row["rot_z_deg"]),
        color_hex=row["color_hex"],
        is_cut=bool(row["is_cut"]),
    )


def _row_to_hardware(row: sqlite3.Row) -> HardwareOut:
    return HardwareOut(
        id=row["id"],
        project_id=row["project_id"],
        name=row["name"],
        quantity_label=row["quantity_label"],
        category=row["category"],
        is_bought=bool(row["is_bought"]),
    )


def _row_to_step(row: sqlite3.Row) -> StepOut:
    return StepOut(
        id=row["id"],
        project_id=row["project_id"],
        step_order=int(row["step_order"]),
        title=row["title"],
        instructions=row["instructions"],
        tools_needed=row["tools_needed"],
        tips_safety=row["tips_safety"],
        is_done=bool(row["is_done"]),
    )


def _compute_progress(parts_total: int, parts_cut: int, steps_total: int, steps_done: int) -> int:
    total = parts_total + steps_total
    if total == 0:
        return 0
    return int(round(((parts_cut + steps_done) / total) * 100))


def _fetch_project_detail(conn: sqlite3.Connection, project_id: int) -> ProjectDetailOut:
    proj = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj:
        raise HTTPException(status_code=404, detail="Projet introuvable.")

    parts_rows = conn.execute(
        "SELECT * FROM project_parts WHERE project_id = ? ORDER BY id ASC", (project_id,)
    ).fetchall()
    hw_rows = conn.execute(
        "SELECT * FROM project_hardware WHERE project_id = ? ORDER BY category ASC, id ASC",
        (project_id,),
    ).fetchall()
    steps_rows = conn.execute(
        "SELECT * FROM project_steps WHERE project_id = ? ORDER BY step_order ASC, id ASC",
        (project_id,),
    ).fetchall()

    parts = [_row_to_part(r) for r in parts_rows]
    hardware = [_row_to_hardware(r) for r in hw_rows]
    steps = [_row_to_step(r) for r in steps_rows]

    parts_total = len(parts)
    parts_cut = sum(1 for p in parts if p.is_cut)
    steps_total = len(steps)
    steps_done = sum(1 for s in steps if s.is_done)

    return ProjectDetailOut(
        id=proj["id"],
        title=proj["title"],
        description=proj["description"],
        target_w_mm=proj["target_w_mm"],
        target_d_mm=proj["target_d_mm"],
        target_h_mm=proj["target_h_mm"],
        inspiration_image_path=proj["inspiration_image_path"],
        status=proj["status"],
        notes=proj["notes"],
        created_at=proj["created_at"],
        parts_total=parts_total,
        parts_cut=parts_cut,
        steps_total=steps_total,
        steps_done=steps_done,
        progress_pct=_compute_progress(parts_total, parts_cut, steps_total, steps_done),
        parts=parts,
        hardware=hardware,
        steps=steps,
    )


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "atelierwood-backend"}


# ---------------------------------------------------------------------------
# Tools endpoints
# ---------------------------------------------------------------------------

@app.get("/api/tools", response_model=list[ToolOut])
def list_tools() -> list[ToolOut]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM tools ORDER BY category ASC, name ASC"
        ).fetchall()
        return [_row_to_tool(r) for r in rows]


@app.post("/api/tools", response_model=ToolOut, status_code=status.HTTP_201_CREATED)
def create_tool(payload: ToolCreate) -> ToolOut:
    with db_session() as conn:
        try:
            cur = conn.execute(
                "INSERT INTO tools (name, category, is_owned) VALUES (?, ?, ?)",
                (payload.name.strip(), payload.category, 1 if payload.is_owned else 0),
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=409,
                detail="Un outil portant ce nom existe déjà dans votre atelier.",
            ) from exc

        row = conn.execute("SELECT * FROM tools WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_tool(row)


@app.patch("/api/tools/{tool_id}", response_model=ToolOut)
def update_tool(tool_id: int, payload: ToolUpdate) -> ToolOut:
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM tools WHERE id = ?", (tool_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Outil introuvable.")

        new_name = payload.name.strip() if payload.name is not None else existing["name"]
        new_cat = payload.category if payload.category is not None else existing["category"]
        new_owned = (
            (1 if payload.is_owned else 0)
            if payload.is_owned is not None
            else existing["is_owned"]
        )

        try:
            conn.execute(
                "UPDATE tools SET name = ?, category = ?, is_owned = ? WHERE id = ?",
                (new_name, new_cat, new_owned, tool_id),
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=409, detail="Un autre outil porte déjà ce nom."
            ) from exc

        row = conn.execute("SELECT * FROM tools WHERE id = ?", (tool_id,)).fetchone()
        return _row_to_tool(row)


@app.delete("/api/tools/{tool_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_tool(tool_id: int) -> Response:
    with db_session() as conn:
        cur = conn.execute("DELETE FROM tools WHERE id = ?", (tool_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Outil introuvable.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Wood stock endpoints
# ---------------------------------------------------------------------------

@app.get("/api/stock", response_model=list[StockOut])
def list_stock() -> list[StockOut]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM wood_stock ORDER BY wood_type ASC, material ASC, id DESC"
        ).fetchall()
        return [_row_to_stock(r) for r in rows]


@app.post("/api/stock", response_model=StockOut, status_code=status.HTTP_201_CREATED)
def create_stock(payload: StockCreate) -> StockOut:
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO wood_stock (label, wood_type, material, length_mm, width_mm, thickness_mm, quantity)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.label.strip(),
                payload.wood_type,
                payload.material.strip(),
                payload.length_mm,
                payload.width_mm,
                payload.thickness_mm,
                payload.quantity,
            ),
        )
        row = conn.execute("SELECT * FROM wood_stock WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_stock(row)


@app.delete("/api/stock/{stock_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_stock(stock_id: int) -> Response:
    with db_session() as conn:
        cur = conn.execute("DELETE FROM wood_stock WHERE id = ?", (stock_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Chute introuvable.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Projects endpoints
# ---------------------------------------------------------------------------

@app.get("/api/projects", response_model=list[ProjectSummaryOut])
def list_projects() -> list[ProjectSummaryOut]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT
                p.*,
                COALESCE((SELECT COUNT(*) FROM project_parts pp WHERE pp.project_id = p.id), 0) AS parts_total,
                COALESCE((SELECT SUM(CASE WHEN pp.is_cut = 1 THEN 1 ELSE 0 END) FROM project_parts pp WHERE pp.project_id = p.id), 0) AS parts_cut,
                COALESCE((SELECT COUNT(*) FROM project_steps ps WHERE ps.project_id = p.id), 0) AS steps_total,
                COALESCE((SELECT SUM(CASE WHEN ps.is_done = 1 THEN 1 ELSE 0 END) FROM project_steps ps WHERE ps.project_id = p.id), 0) AS steps_done
            FROM projects p
            ORDER BY p.created_at DESC, p.id DESC
            """
        ).fetchall()

        results: list[ProjectSummaryOut] = []
        for r in rows:
            parts_total = int(r["parts_total"])
            parts_cut = int(r["parts_cut"])
            steps_total = int(r["steps_total"])
            steps_done = int(r["steps_done"])
            results.append(
                ProjectSummaryOut(
                    id=r["id"],
                    title=r["title"],
                    description=r["description"],
                    target_w_mm=r["target_w_mm"],
                    target_d_mm=r["target_d_mm"],
                    target_h_mm=r["target_h_mm"],
                    inspiration_image_path=r["inspiration_image_path"],
                    status=r["status"],
                    notes=r["notes"],
                    created_at=r["created_at"],
                    parts_total=parts_total,
                    parts_cut=parts_cut,
                    steps_total=steps_total,
                    steps_done=steps_done,
                    progress_pct=_compute_progress(parts_total, parts_cut, steps_total, steps_done),
                )
            )
        return results


@app.get("/api/projects/{project_id}", response_model=ProjectDetailOut)
def get_project(project_id: int) -> ProjectDetailOut:
    with db_session() as conn:
        return _fetch_project_detail(conn, project_id)


@app.patch("/api/projects/{project_id}", response_model=ProjectDetailOut)
def update_project(project_id: int, payload: ProjectUpdate) -> ProjectDetailOut:
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Projet introuvable.")

        new_title = payload.title.strip() if payload.title is not None else existing["title"]
        new_status = payload.status if payload.status is not None else existing["status"]
        new_notes = payload.notes if payload.notes is not None else existing["notes"]

        conn.execute(
            "UPDATE projects SET title = ?, status = ?, notes = ? WHERE id = ?",
            (new_title, new_status, new_notes, project_id),
        )
        return _fetch_project_detail(conn, project_id)


@app.delete("/api/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_project(project_id: int) -> Response:
    image_to_remove: Optional[str] = None
    with db_session() as conn:
        row = conn.execute(
            "SELECT inspiration_image_path FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Projet introuvable.")
        image_to_remove = row["inspiration_image_path"]
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))

    # Clean up uploaded image file if present
    if image_to_remove and image_to_remove.startswith("/uploads/"):
        filename = Path(image_to_remove).name
        file_path = UPLOADS_DIR / filename
        if file_path.exists() and file_path.is_file():
            try:
                file_path.unlink()
            except OSError:
                pass
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post(
    "/api/projects/generate",
    response_model=ProjectDetailOut,
    status_code=status.HTTP_201_CREATED,
)
async def generate_project(
    description: str = Form(..., min_length=3),
    target_w_mm: Optional[float] = Form(None),
    target_d_mm: Optional[float] = Form(None),
    target_h_mm: Optional[float] = Form(None),
    material_pref: Optional[str] = Form(None),
    use_stock: bool = Form(True),
    strict_tools: bool = Form(True),
    image: Optional[UploadFile] = File(None),
) -> ProjectDetailOut:
    image_bytes: Optional[bytes] = None
    image_mime_type: Optional[str] = None
    saved_image_url: Optional[str] = None

    if image is not None and image.filename:
        content_type = (image.content_type or "").lower()
        if content_type not in ALLOWED_IMAGE_TYPES:
            raise HTTPException(
                status_code=400,
                detail="Format d'image non pris en charge. Utilisez JPG, PNG ou WebP.",
            )
        image_bytes = await image.read()
        if len(image_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=400,
                detail="L'image dépasse la taille maximale autorisée (12 Mo).",
            )
        if len(image_bytes) > 0:
            image_mime_type = content_type
            ext = ALLOWED_IMAGE_TYPES[content_type]
            filename = f"{uuid.uuid4().hex}{ext}"
            ensure_directories()
            dest = UPLOADS_DIR / filename
            dest.write_bytes(image_bytes)
            saved_image_url = f"/uploads/{filename}"

    # Read current workshop tools & wood stock
    with db_session() as conn:
        tool_rows = conn.execute("SELECT * FROM tools ORDER BY category, name").fetchall()
        stock_rows = conn.execute("SELECT * FROM wood_stock ORDER BY id DESC").fetchall()

    owned_tools: list[dict[str, Any]] = [dict(r) for r in tool_rows if r["is_owned"]]
    unowned_tools: list[dict[str, Any]] = [dict(r) for r in tool_rows if not r["is_owned"]]
    stock_items: list[dict[str, Any]] = [dict(r) for r in stock_rows]

    try:
        plan = generate_woodworking_plan(
            description=description,
            target_w_mm=target_w_mm,
            target_d_mm=target_d_mm,
            target_h_mm=target_h_mm,
            material_pref=material_pref,
            use_stock=use_stock,
            strict_tools=strict_tools,
            owned_tools=owned_tools,
            unowned_tools=unowned_tools,
            stock_items=stock_items,
            image_bytes=image_bytes,
            image_mime_type=image_mime_type,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Erreur lors de la génération IA Gemini : {exc}",
        ) from exc

    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO projects (
                title, description, target_w_mm, target_d_mm, target_h_mm,
                inspiration_image_path, status, notes
            )
            VALUES (?, ?, ?, ?, ?, ?, 'brouillon', ?)
            """,
            (
                plan.title,
                description.strip(),
                target_w_mm if target_w_mm is not None else plan.target_w_mm,
                target_d_mm if target_d_mm is not None else plan.target_d_mm,
                target_h_mm if target_h_mm is not None else plan.target_h_mm,
                saved_image_url,
                plan.summary_notes,
            ),
        )
        project_id = int(cur.lastrowid)

        conn.executemany(
            """
            INSERT INTO project_parts (
                project_id, part_code, name, wood_type, material,
                length_mm, width_mm, thickness_mm, quantity,
                pos_x_mm, pos_y_mm, pos_z_mm,
                rot_x_deg, rot_y_deg, rot_z_deg, color_hex, is_cut
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            [
                (
                    project_id,
                    p.part_code,
                    p.name,
                    p.wood_type,
                    p.material,
                    p.length_mm,
                    p.width_mm,
                    p.thickness_mm,
                    p.quantity,
                    p.pos_x_mm,
                    p.pos_y_mm,
                    p.pos_z_mm,
                    p.rot_x_deg,
                    p.rot_y_deg,
                    p.rot_z_deg,
                    p.color_hex,
                )
                for p in plan.parts
            ],
        )

        conn.executemany(
            """
            INSERT INTO project_hardware (project_id, name, quantity_label, category, is_bought)
            VALUES (?, ?, ?, ?, 0)
            """,
            [
                (project_id, h.name.strip(), h.quantity_label.strip(), h.category.strip())
                for h in plan.hardware
            ],
        )

        conn.executemany(
            """
            INSERT INTO project_steps (
                project_id, step_order, title, instructions, tools_needed, tips_safety, is_done
            )
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            [
                (
                    project_id,
                    s.step_order,
                    s.title.strip(),
                    s.instructions.strip(),
                    s.tools_needed.strip(),
                    s.tips_safety.strip(),
                )
                for s in plan.steps
            ],
        )

        return _fetch_project_detail(conn, project_id)


EXT_TO_MIME: dict[str, str] = {v: k for k, v in ALLOWED_IMAGE_TYPES.items()}


@app.post("/api/projects/{project_id}/regenerate", response_model=ProjectDetailOut)
def regenerate_project(
    project_id: int,
    payload: RegenerateProjectRequest,
) -> ProjectDetailOut:
    with db_session() as conn:
        proj = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail="Projet introuvable.")

        prev_part_rows = conn.execute(
            "SELECT * FROM project_parts WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        tool_rows = conn.execute("SELECT * FROM tools ORDER BY category, name").fetchall()
        stock_rows = conn.execute("SELECT * FROM wood_stock ORDER BY id DESC").fetchall()

    owned_tools: list[dict[str, Any]] = [dict(r) for r in tool_rows if r["is_owned"]]
    unowned_tools: list[dict[str, Any]] = [dict(r) for r in tool_rows if not r["is_owned"]]
    stock_items: list[dict[str, Any]] = [dict(r) for r in stock_rows]
    previous_parts: list[dict[str, Any]] = [dict(r) for r in prev_part_rows]

    # Reload saved inspiration photo if present
    image_bytes: Optional[bytes] = None
    image_mime_type: Optional[str] = None
    img_path = proj["inspiration_image_path"]
    if img_path and str(img_path).startswith("/uploads/"):
        file_path = UPLOADS_DIR / Path(str(img_path)).name
        if file_path.exists() and file_path.is_file():
            try:
                image_bytes = file_path.read_bytes()
                image_mime_type = EXT_TO_MIME.get(file_path.suffix.lower(), "image/jpeg")
            except OSError:
                image_bytes = None

    try:
        plan = generate_woodworking_plan(
            description=proj["description"],
            target_w_mm=proj["target_w_mm"],
            target_d_mm=proj["target_d_mm"],
            target_h_mm=proj["target_h_mm"],
            material_pref=None,
            use_stock=payload.use_stock,
            strict_tools=payload.strict_tools,
            owned_tools=owned_tools,
            unowned_tools=unowned_tools,
            stock_items=stock_items,
            image_bytes=image_bytes,
            image_mime_type=image_mime_type,
            refinement_feedback=payload.feedback,
            previous_parts=previous_parts,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Erreur lors de la régénération IA Gemini : {exc}",
        ) from exc

    with db_session() as conn:
        conn.execute(
            "UPDATE projects SET title = ?, notes = ? WHERE id = ?",
            (plan.title, plan.summary_notes, project_id),
        )
        conn.execute("DELETE FROM project_parts WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM project_hardware WHERE project_id = ?", (project_id,))
        conn.execute("DELETE FROM project_steps WHERE project_id = ?", (project_id,))

        conn.executemany(
            """
            INSERT INTO project_parts (
                project_id, part_code, name, wood_type, material,
                length_mm, width_mm, thickness_mm, quantity,
                pos_x_mm, pos_y_mm, pos_z_mm,
                rot_x_deg, rot_y_deg, rot_z_deg, color_hex, is_cut
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            [
                (
                    project_id,
                    p.part_code,
                    p.name,
                    p.wood_type,
                    p.material,
                    p.length_mm,
                    p.width_mm,
                    p.thickness_mm,
                    p.quantity,
                    p.pos_x_mm,
                    p.pos_y_mm,
                    p.pos_z_mm,
                    p.rot_x_deg,
                    p.rot_y_deg,
                    p.rot_z_deg,
                    p.color_hex,
                )
                for p in plan.parts
            ],
        )

        conn.executemany(
            """
            INSERT INTO project_hardware (project_id, name, quantity_label, category, is_bought)
            VALUES (?, ?, ?, ?, 0)
            """,
            [
                (project_id, h.name.strip(), h.quantity_label.strip(), h.category.strip())
                for h in plan.hardware
            ],
        )

        conn.executemany(
            """
            INSERT INTO project_steps (
                project_id, step_order, title, instructions, tools_needed, tips_safety, is_done
            )
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            [
                (
                    project_id,
                    s.step_order,
                    s.title.strip(),
                    s.instructions.strip(),
                    s.tools_needed.strip(),
                    s.tips_safety.strip(),
                )
                for s in plan.steps
            ],
        )

        return _fetch_project_detail(conn, project_id)


# ---------------------------------------------------------------------------
# Project checklist toggles
# ---------------------------------------------------------------------------

@app.patch("/api/projects/{project_id}/parts/{part_id}", response_model=PartOut)
def toggle_part_cut(project_id: int, part_id: int, payload: PartUpdate) -> PartOut:
    with db_session() as conn:
        cur = conn.execute(
            "UPDATE project_parts SET is_cut = ? WHERE id = ? AND project_id = ?",
            (1 if payload.is_cut else 0, part_id, project_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Pièce introuvable.")
        row = conn.execute("SELECT * FROM project_parts WHERE id = ?", (part_id,)).fetchone()
        return _row_to_part(row)


@app.patch("/api/projects/{project_id}/hardware/{hw_id}", response_model=HardwareOut)
def toggle_hardware_bought(
    project_id: int, hw_id: int, payload: HardwareUpdate
) -> HardwareOut:
    with db_session() as conn:
        cur = conn.execute(
            "UPDATE project_hardware SET is_bought = ? WHERE id = ? AND project_id = ?",
            (1 if payload.is_bought else 0, hw_id, project_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Article de quincaillerie introuvable.")
        row = conn.execute("SELECT * FROM project_hardware WHERE id = ?", (hw_id,)).fetchone()
        return _row_to_hardware(row)


@app.patch("/api/projects/{project_id}/steps/{step_id}", response_model=StepOut)
def toggle_step_done(project_id: int, step_id: int, payload: StepUpdate) -> StepOut:
    with db_session() as conn:
        cur = conn.execute(
            "UPDATE project_steps SET is_done = ? WHERE id = ? AND project_id = ?",
            (1 if payload.is_done else 0, step_id, project_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Étape introuvable.")
        row = conn.execute("SELECT * FROM project_steps WHERE id = ?", (step_id,)).fetchone()
        return _row_to_step(row)


# ---------------------------------------------------------------------------
# Cut Plan optimizer endpoint
# ---------------------------------------------------------------------------

@app.get("/api/projects/{project_id}/cut-plan", response_model=CutPlanResponse)
def get_project_cut_plan(
    project_id: int,
    kerf_mm: float = Query(3.0, ge=0.0, le=20.0),
) -> CutPlanResponse:
    with db_session() as conn:
        proj = conn.execute(
            "SELECT id, title, description FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail="Projet introuvable.")

        part_rows = conn.execute(
            "SELECT * FROM project_parts WHERE project_id = ? ORDER BY id ASC",
            (project_id,),
        ).fetchall()
        stock_rows = conn.execute("SELECT * FROM wood_stock ORDER BY id ASC").fetchall()

    return optimize_cut_plan(
        project_id=project_id,
        raw_parts=[dict(r) for r in part_rows],
        raw_stock=[dict(r) for r in stock_rows],
        kerf_mm=kerf_mm,
        project_text=f"{proj['title']} {proj['description']}",
    )
