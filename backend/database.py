import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DATA_DIR = Path(os.getenv("DATA_DIR", "/app/data"))
DATABASE_PATH = Path(os.getenv("DATABASE_PATH", str(DATA_DIR / "atelierwood.db")))
UPLOADS_DIR = Path(os.getenv("UPLOADS_DIR", str(DATA_DIR / "uploads")))

INITIAL_TOOLS: list[tuple[str, str, int]] = [
    # Découpe
    ("Scie circulaire + rail de guidage", "decoupe", 1),
    ("Scie sauteuse", "decoupe", 1),
    ("Scie japonaise (Ryoba)", "decoupe", 1),
    ("Scie à onglet radiale", "decoupe", 0),
    ("Scie sur table", "decoupe", 0),
    # Assemblage
    ("Perceuse-visseuse sans fil", "assemblage", 1),
    ("Gabarit de perçage pour tourillons", "assemblage", 1),
    ("Défonceuse", "assemblage", 1),
    ("Gabarit vis cachées (Pocket Hole)", "assemblage", 1),
    ("Lamelleuse (Biscuit)", "assemblage", 0),
    # Finition
    ("Ponceuse orbitale excentrique", "finition", 1),
    ("Cale à poncer et abrasifs", "finition", 1),
    ("Rabot à main", "finition", 1),
    # Serrage
    ("Serre-joints à pompe (x4)", "serrage", 1),
    ("Serre-joints dormants longs (x2)", "serrage", 1),
    ("Sangles de serrage d'angle", "serrage", 1),
    # Mesure
    ("Mètre ruban 5 m", "mesure", 1),
    ("Équerre de menuisier", "mesure", 1),
    ("Niveau à bulle", "mesure", 1),
    ("Crayon de charpentier & trusquin", "mesure", 1),
]


def ensure_directories() -> None:
    """Ensure SQLite parent directory and uploads directory exist."""
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    """Return a SQLite connection configured with Row factory and foreign keys."""
    ensure_directories()
    conn = sqlite3.connect(str(DATABASE_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    """Context manager yielding a transactional SQLite connection."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create database tables if missing and seed default workshop tools."""
    ensure_directories()
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS tools (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL CHECK (category IN ('decoupe', 'assemblage', 'finition', 'serrage', 'mesure')),
                is_owned INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS wood_stock (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label TEXT NOT NULL,
                wood_type TEXT NOT NULL CHECK (wood_type IN ('panneau', 'tasseau')),
                material TEXT NOT NULL,
                length_mm REAL NOT NULL,
                width_mm REAL NOT NULL,
                thickness_mm REAL NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                target_w_mm REAL,
                target_d_mm REAL,
                target_h_mm REAL,
                inspiration_image_path TEXT,
                status TEXT NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon', 'en_cours', 'termine')),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS project_parts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                part_code TEXT NOT NULL,
                name TEXT NOT NULL,
                wood_type TEXT NOT NULL CHECK (wood_type IN ('panneau', 'tasseau')),
                material TEXT NOT NULL,
                length_mm REAL NOT NULL,
                width_mm REAL NOT NULL,
                thickness_mm REAL NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                pos_x_mm REAL NOT NULL DEFAULT 0,
                pos_y_mm REAL NOT NULL DEFAULT 0,
                pos_z_mm REAL NOT NULL DEFAULT 0,
                rot_x_deg REAL NOT NULL DEFAULT 0,
                rot_y_deg REAL NOT NULL DEFAULT 0,
                rot_z_deg REAL NOT NULL DEFAULT 0,
                color_hex TEXT NOT NULL DEFAULT '#C89B6E',
                is_cut INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS project_hardware (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                quantity_label TEXT NOT NULL,
                category TEXT NOT NULL,
                is_bought INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS project_steps (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                step_order INTEGER NOT NULL,
                title TEXT NOT NULL,
                instructions TEXT NOT NULL,
                tools_needed TEXT NOT NULL DEFAULT '',
                tips_safety TEXT NOT NULL DEFAULT '',
                is_done INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_project_parts_project_id ON project_parts(project_id);
            CREATE INDEX IF NOT EXISTS idx_project_hardware_project_id ON project_hardware(project_id);
            CREATE INDEX IF NOT EXISTS idx_project_steps_project_id ON project_steps(project_id);
            """
        )

        # Seed initial workshop tools only when the table is empty
        count_row = conn.execute("SELECT COUNT(*) AS cnt FROM tools").fetchone()
        if count_row and count_row["cnt"] == 0:
            conn.executemany(
                "INSERT OR IGNORE INTO tools (name, category, is_owned) VALUES (?, ?, ?)",
                INITIAL_TOOLS,
            )
