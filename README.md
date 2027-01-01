# AtelierWood (V2) — Studio Personnel de Conception & Fabrication Bois

**AtelierWood** est une application web PWA mobile-first, auto-hébergée et sans abonnement, dédiée à la conception et à la fabrication de meubles en bois.

Elle transforme une idée (description texte + dimensions en mm + photo d'inspiration optionnelle) en un **dossier de fabrication complet**, strictement adapté à **votre inventaire réel d'outils** et à **votre stock de chutes**, avec :
- **Aperçu 3D interactif (Three.js)** : rotation libre, préréglages caméra, vue éclatée par curseur, clic sur une pièce pour inspecter ses cotes exactes et la marquer comme coupée.
- **Optimiseur de découpe 1D & 2D pur Python** : algorithme *MaxRects-BSSF* (panneaux avec rotation 90° autorisée) + *Best-Fit Decreasing* (tasseaux/chevrons), prise en compte du trait de scie (`kerf_mm`), priorité absolue à vos chutes en stock, puis formats commerciaux (`2400×1200`, `2500×1220`, `2400 mm`), rendu **SVG à l'échelle** et calcul du taux de perte.
- **Suivi atelier complet** : fiche de débit cochable, liste de courses (bois déduit + quincaillerie), étapes numérotées avec outils requis, conseils sécurité et carnet de notes sauvegardable.

---

## Architecture

```text
.
├── docker-compose.yml
├── .env.example
├── README.md
├── data/                    # Créé au lancement : atelierwood.db + uploads/
├── backend/
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── requirements.txt
│   ├── main.py              # API REST FastAPI, CORS, uploads statiques
│   ├── database.py          # SQLite (/app/data/atelierwood.db) + seed d'outils
│   ├── models.py            # Modèles Pydantic v2 & Structured Output Gemini
│   ├── gemini_service.py    # Appel multimodal google-genai
│   └── optimizer.py         # Bin-packing 1D/2D + calcul taux de perte
└── frontend/
    ├── Dockerfile
    ├── .dockerignore
    ├── package.json
    ├── public/              # Manifest PWA, Service Worker, icônes
    └── src/
        ├── app/
        │   ├── page.tsx                 # Tableau de bord projets
        │   ├── atelier/page.tsx         # Gestion Outils & Stock de chutes
        │   ├── nouveau/page.tsx         # Générateur multimodal IA
        │   └── projets/[id]/page.tsx    # Fiche projet (5 onglets)
        ├── components/
        │   ├── Viewer3D.tsx             # Scène Three.js + vue éclatée
        │   ├── CutPlanSVG.tsx           # Rendu SVG 1D/2D interactif
        │   └── ...
        └── lib/api.ts                   # Client REST typé
```

---

## Lancement rapide en local (Docker)

1. Copiez le fichier d'environnement et renseignez votre clé API Gemini :
   ```bash
   cp .env.example .env
   nano .env
   ```
2. Lancez la stack complète :
   ```bash
   docker compose up --build -d
   ```
3. Ouvrez l'application :
   - **Frontend PWA** : [http://localhost:17430](http://localhost:17430)
   - **Backend FastAPI (Swagger)** : [http://localhost:17480/docs](http://localhost:17480/docs)

Les données (`atelierwood.db` et les photos uploadées) sont persistées dans `./data/`.

---

## Déploiement sur un VPS (Ubuntu / Debian)

```bash
# 1. Cloner le dépôt
git clone https://github.com/LJAG120206/Atelier-Bois-IA-Perso.git
cd Atelier-Bois-IA-Perso

# 2. Configurer les variables d'environnement (.env)
cp .env.example .env
nano .env
# Renseignez :
#   GEMINI_API_KEY=...
#   FRONTEND_PORT=17430
#   BACKEND_PORT=17480
#   NEXT_PUBLIC_API_URL=http://<IP_OU_DOMAINE_VPS>:17480
#   CORS_ORIGINS=http://<IP_OU_DOMAINE_VPS>:17430,http://localhost:17430

# 3. Construire et démarrer en arrière-plan
docker compose up --build -d

# 4. Vérifier les logs
docker compose logs -f
```

> **Astuce PWA mobile** : pour installer AtelierWood comme application sur l'écran d'accueil iOS/Android, exposez-la en HTTPS via un reverse proxy (Caddy ou Nginx + Let's Encrypt) pointant vers les ports `17430` (app) et `17480` (API).
