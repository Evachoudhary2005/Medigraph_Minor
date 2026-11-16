<p align="center">
  <h1 align="center">🏥 MediGraph</h1>
  <p align="center">
    <strong>AI-Powered Clinical Intake & Medical Records Platform</strong>
  </p>
  <p align="center">
    Offline-first · Bilingual (English/Hindi) · ABDM/FHIR R4 Compliant
  </p>
</p>

---

MediGraph is a **100% local, on-premises** clinical platform that digitises patient intake, extracts clinical facts from medical documents using OCR + AI, builds provenance-linked timelines, generates AI clinical summaries, and produces FHIR R4-compliant health records — all without sending any data to external servers.

---

## ✨ Key Features

| Feature | Description |
|---|---|
| **3-Portal System** | Separate login-gated portals — *Clinic Hub*, *Doctor Cockpit*, *Patient Dashboard* |
| **Document OCR Pipeline** | PaddleOCR 3.x extracts text from prescriptions, lab reports, discharge summaries |
| **AI Verification** | MedGemma 4B (via Ollama) verifies OCR output and resolves medical abbreviations |
| **Clinical Fact Extraction** | Rule-based + AI entity extraction for vitals, medications, diagnoses, lab values |
| **LangGraph Orchestration** | Multi-step clinical pipeline: Extract → Validate → Timeline → Summarize → Alerts → FHIR |
| **Provenance-Linked Timeline** | Every clinical fact traced back to its source document with conflict detection |
| **AI Clinical Summary** | MedGemma generates narrative clinical notes with deterministic fallback |
| **Prescription Pad** | Doctor prescribes medicines with bilingual (English + Hindi) instructions; live sync to patient dashboard |
| **FHIR R4 Bundle** | Generates ABDM-compliant FHIR R4 bundles (Patient, Observations, Conditions, MedicationStatements) |
| **ABDM PDF Reports** | ReportLab-generated clinical PDFs ready for ABDM upload |
| **Voice Intake** | Faster-Whisper speech-to-text for hands-free patient intake |
| **Consent Management** | Patient-level consent tracking with audit trail |
| **Clinical Alerts** | Deterministic rule engine flags drug interactions, critical lab values, missing data |
| **Biomarker Trends** | Visual trend analysis for longitudinal lab data |
| **Full Audit Trail** | Every action logged — who did what, when, to which patient |
| **100% Offline** | No cloud APIs required; all AI runs locally via Ollama |

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     Browser (localhost:3000)                     │
│  ┌──────────────┐  ┌──────────────────┐  ┌────────────────────┐ │
│  │  Clinic Hub   │  │ Doctor Cockpit   │  │ Patient Dashboard  │ │
│  │  /clinic      │  │ /clinician       │  │ /patient/:id       │ │
│  └──────────────┘  └──────────────────┘  └────────────────────┘ │
│                            │                                     │
│                    Next.js 14 (SSR + API Rewrites)               │
│                      /api/* → FastAPI :8000                      │
│                      /portal-api/* → Next.js routes              │
└─────────────────────────────────────────────────────────────────┘
                             │
                ┌────────────▼──────────────┐
                │   FastAPI Backend (:8000)  │
                │                           │
                │  ┌─────────────────────┐  │
                │  │  LangGraph Pipeline │  │
                │  │  Extract → Validate │  │
                │  │  → Timeline         │  │
                │  │  → Summarize        │  │
                │  │  → Alerts → FHIR    │  │
                │  └─────────────────────┘  │
                │                           │
                │  Services:                │
                │  • PaddleOCR 3.x          │
                │  • Faster-Whisper (STT)   │
                │  • Entity Extraction      │
                │  • FHIR R4 Mapper         │
                │  • PDF Renderer           │
                │  • Drug Resolver          │
                │  • Prescription Engine    │
                └───────────┬───────────────┘
                            │
              ┌─────────────▼──────────────┐
              │    SQLite (medigraph.db)    │
              └─────────────┬──────────────┘
                            │
              ┌─────────────▼──────────────┐
              │  Ollama (localhost:11434)   │
              │  Model: medgemma:4b        │
              └────────────────────────────┘
```

---

## 📂 Project Structure

```
medigraph/
├── apps/
│   ├── api/                          # Python FastAPI backend
│   │   ├── app/
│   │   │   ├── api/v1/               # REST endpoints
│   │   │   │   ├── auth.py           #   JWT login & registration
│   │   │   │   ├── patients.py       #   Patient CRUD + prescriptions
│   │   │   │   ├── documents.py      #   Document upload & OCR
│   │   │   │   ├── facts.py          #   Clinical fact management
│   │   │   │   ├── timeline.py       #   Provenance-linked timeline
│   │   │   │   ├── summary.py        #   AI clinical summary
│   │   │   │   ├── intake_sessions.py#   Patient intake flow
│   │   │   │   ├── questionnaires.py #   Structured questionnaires
│   │   │   │   ├── speech.py         #   Voice-to-text (Whisper)
│   │   │   │   ├── fhir.py           #   FHIR R4 bundle generation
│   │   │   │   ├── consents.py       #   Consent management
│   │   │   │   ├── orchestrate.py    #   Full pipeline trigger
│   │   │   │   ├── ai_review.py      #   AI-assisted review
│   │   │   │   └── health.py         #   Health check
│   │   │   ├── core/
│   │   │   │   └── config.py         # Pydantic settings
│   │   │   ├── db/
│   │   │   │   └── session.py        # SQLAlchemy engine & session
│   │   │   ├── models/               # SQLAlchemy ORM models
│   │   │   │   ├── patient.py        #   Patient demographics
│   │   │   │   ├── document.py       #   Uploaded documents & OCR data
│   │   │   │   ├── fact.py           #   Clinical facts (vitals, meds, dx)
│   │   │   │   ├── intake.py         #   Intake sessions & questionnaire responses
│   │   │   │   ├── timeline.py       #   Timeline events
│   │   │   │   ├── summary_draft.py  #   AI-generated summary drafts
│   │   │   │   ├── audit.py          #   Audit log entries
│   │   │   │   └── user.py           #   Users, roles & credentials
│   │   │   ├── orchestration/        # LangGraph pipeline
│   │   │   │   ├── graph.py          #   State machine (7 nodes, conditional edges)
│   │   │   │   └── state.py          #   Pipeline state definition
│   │   │   ├── schemas/              # Pydantic request/response schemas
│   │   │   ├── security/             # JWT token handling
│   │   │   ├── services/             # Business logic layer
│   │   │   │   ├── document_ai.py    #   PaddleOCR + document classification
│   │   │   │   ├── ocr_verifier.py   #   AI-powered OCR verification
│   │   │   │   ├── entity_extractor.py#  Clinical entity extraction
│   │   │   │   ├── drug_resolver.py  #   Drug name resolution via LLM
│   │   │   │   ├── timeline_builder.py#  Conflict-aware timeline assembly
│   │   │   │   ├── summary_builder.py#   Structured summary construction
│   │   │   │   ├── clinical_summary_generator.py  # AI narrative with fallback
│   │   │   │   ├── prescription_service.py  #  Prescription extraction & bilingual
│   │   │   │   ├── fhir_mapper.py    #   FHIR R4 bundle generation
│   │   │   │   ├── fhir_validator.py #   FHIR validation (Java HL7 validator)
│   │   │   │   ├── pdf_renderer.py   #   ABDM-compliant PDF rendering
│   │   │   │   ├── alert_rules.py    #   Clinical alert rule engine
│   │   │   │   ├── biomarker_trends.py#  Longitudinal lab trend analysis
│   │   │   │   ├── speech.py         #   Faster-Whisper speech-to-text
│   │   │   │   ├── auth_service.py   #   Authentication & user management
│   │   │   │   └── audit.py          #   Audit trail logging
│   │   │   ├── workers/              # Background task processors
│   │   │   └── main.py              # FastAPI app entrypoint
│   │   ├── data/
│   │   │   ├── samples/              # Sample documents for testing
│   │   │   └── drug_cache.json       # Cached drug resolution data
│   │   ├── tools/
│   │   │   └── validator_cli.jar     # HL7 FHIR Validator (Java)
│   │   ├── requirements.txt          # Python dependencies
│   │   └── medigraph.db             # SQLite database
│   │
│   └── web/                          # Next.js 14 frontend
│       ├── src/
│       │   ├── app/
│       │   │   ├── login/            # 3-tab portal login
│       │   │   ├── clinician/        # Doctor Cockpit pages
│       │   │   ├── clinic/           # Clinic Hub (OPD Register, Vault)
│       │   │   ├── patient/[id]/     # Patient Dashboard
│       │   │   ├── admin/            # Admin panel
│       │   │   ├── intake/           # Patient intake flow
│       │   │   └── portal-api/       # Next.js-handled API routes
│       │   ├── components/
│       │   │   ├── Header.tsx        # Global header (hidden on portal routes)
│       │   │   ├── ClinicianHeader.tsx# Doctor Cockpit header with RBAC
│       │   │   ├── PrescriptionModal.tsx  # Prescription Studio (7 presets, bilingual)
│       │   │   ├── AuthBootstrap.tsx  # Auth state management
│       │   │   ├── BiomarkerTrendVisualizer.tsx
│       │   │   ├── FhirPanel.tsx     # FHIR bundle viewer
│       │   │   └── MicButton.tsx     # Voice recording UI
│       │   └── lib/                  # Utilities & helpers
│       ├── next.config.js            # API rewrites to FastAPI
│       ├── tailwind.config.ts
│       └── package.json
│
├── data/
│   ├── eval/                         # Evaluation data
│   │   ├── ground_truth.csv
│   │   └── report.json
│   └── samples/                      # Test documents
│
├── scripts/                          # Utility scripts
│   ├── evaluate.py                   # Pipeline accuracy evaluation
│   ├── dump_facts.py
│   └── check_delete.py
│
├── .env                              # Environment configuration
├── .env.example                      # Template env file
├── docker-compose.yml                # PostgreSQL + Redis + MinIO (optional)
├── Makefile                          # Dev shortcuts
├── install.bat                       # Windows installer
├── install.ps1                       # PowerShell installer
├── run.bat                           # Windows launcher (CMD)
├── run.ps1                           # Windows launcher (PowerShell)
└── medigraph.db                      # Root SQLite database copy
```

---

## 🔧 Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| **Python** | 3.10+ | Must be on PATH |
| **Node.js** | 18+ (LTS) | Includes npm |
| **Ollama** | Latest | [ollama.com/download](https://ollama.com/download) |
| **Java** (optional) | 11+ | For HL7 FHIR Validator only |

### AI Model Setup

```bash
# Install Ollama, then pull the clinical AI model:
ollama pull medgemma:4b
```

> **Note**: MedGemma 4B (~3.3 GB download) runs entirely on your local machine. The application works without it too — it falls back to deterministic summary generation.

---

## 🚀 Quick Start (Windows)

### Option 1: One-Click Install + Launch

```powershell
# Step 1: Install all dependencies
.\install.bat

# Step 2: Start everything (API + Web + Ollama)
.\run.bat
```

### Option 2: PowerShell

```powershell
# Install
.\install.ps1

# Launch
.\run.ps1
```

### Option 3: Manual Setup

```powershell
# 1. Create Python virtual environment
cd apps/api
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

# 2. Install frontend dependencies
cd ../web
npm install

# 3. Start Ollama (in a separate terminal)
ollama serve

# 4. Start the API server
cd ../api
python -m uvicorn app.main:app --reload --port 8000

# 5. Start the web frontend (in another terminal)
cd ../web
npm run dev
```

### Access the Application

| Service | URL |
|---|---|
| 🌐 Web Frontend | [http://localhost:3000](http://localhost:3000) |
| 📡 API Docs (Swagger) | [http://localhost:8000/docs](http://localhost:8000/docs) |
| 📄 OpenAPI Spec | [http://localhost:8000/openapi.json](http://localhost:8000/openapi.json) |

---

## 🔑 Login Credentials

Access the portal selector at [http://localhost:3000/login](http://localhost:3000/login):

| Portal | Tab | Username | Password | Role |
|---|---|---|---|---|
| 🩺 Doctor Cockpit | Doctor | `doctor` | `doctor` | `clinician` |
| 🏥 Clinic Hub | Clinic | `clinic` | `clinic` | `admin` |
| 👤 Patient Portal | Patient | `SYN-069` | `SYN-069` | `patient` |

---

## 🔬 LangGraph Clinical Pipeline

The core intelligence runs as a **LangGraph state machine** with conditional routing:

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌───────────┐
│ Extract  │───▶│ Validate │──┬▶│ Timeline │───▶│ Summarize │
│ (OCR+AI) │    │          │  │ │          │    │  (AI Gen) │
└──────────┘    └──────────┘  │ └──────────┘    └─────┬─────┘
                              │                       │
                    conf < 0.8│                       ▼
                              │               ┌──────────┐
                              │               │  Alerts   │
                    ┌─────────▼──┐            │  (Rules)  │
                    │   Review    │            └─────┬─────┘
                    │  (Human)   │                  │
                    └─────┬──────┘                  ▼
                          │               ┌───────────────┐
                          └──────────────▶│  FHIR Bundle  │
                                          └───────┬───────┘
                                                  ▼
                                          ┌───────────────┐
                                          │   Finalize    │
                                          │  (Audit Log)  │
                                          └───────────────┘
```

**Pipeline Nodes:**
1. **Extract** — Runs PaddleOCR on uploaded documents, applies AI verification via MedGemma, extracts clinical entities
2. **Validate** — Checks extraction confidence; routes to human review if < 80% or flagged
3. **Review** — Human-in-the-loop pause point for clinician approval
4. **Timeline** — Builds provenance-linked timeline with conflict detection across all patient data
5. **Summarize** — Generates AI clinical narrative (MedGemma) with structured draft sections
6. **Alerts** — Deterministic rule engine flags drug interactions, critical values, missing data
7. **FHIR** — Produces FHIR R4 Bundle (Patient, Observations, Conditions, MedicationStatements)
8. **Finalize** — Records audit trail entry for the pipeline run

---

## 🖥️ Portal Overview

### 🩺 Doctor Cockpit (`/clinician`)
- Patient list with search
- Full clinical dashboard per patient
- Document upload + OCR pipeline trigger
- Clinical timeline with conflict resolution
- AI-generated clinical summary review
- **Prescription Studio** — 7 drug presets, custom medications, bilingual instructions (English + Hindi), dosage/timing/meal relation
- FHIR bundle viewer
- Biomarker trend visualisation
- Consent management

### 🏥 Clinic Hub (`/clinic`)
- OPD Register — patient registration & queue management
- Document Vault — centralised document storage and retrieval

### 👤 Patient Dashboard (`/patient/:id`)
- Active medications with Hindi translations
- Pill checklist — daily medication tracking
- Adherence score tracker
- Clinical timeline view (read-only)
- Document history

---

## 🌐 API Endpoints

All endpoints are prefixed with `/api/v1`. Interactive docs at `/docs`.

| Module | Endpoints | Description |
|---|---|---|
| `auth` | `POST /login`, `POST /register` | JWT authentication |
| `patients` | CRUD + `POST /{id}/prescribe` | Patient management & prescriptions |
| `documents` | Upload, OCR, verify | Document processing pipeline |
| `facts` | CRUD, bulk operations | Clinical fact management |
| `intake_sessions` | Create, answer, complete | Structured patient intake |
| `questionnaires` | Templates & responses | Intake questionnaire engine |
| `speech` | `POST /transcribe` | Faster-Whisper voice-to-text |
| `timeline` | `POST /build/{patient_id}` | Provenance-linked timeline |
| `summary` | Generate, review, approve | AI clinical summary workflow |
| `fhir` | `GET /{patient_id}/bundle` | FHIR R4 bundle generation |
| `consents` | CRUD | Patient consent management |
| `orchestrate` | `POST /run` | Full LangGraph pipeline execution |
| `ai_review` | Review suggestions | AI-assisted clinical review |
| `health` | `GET /health` | Service health check |

---

## ⚙️ Environment Variables

All configuration is in `.env` (project root) and `apps/api/.env`:

```env
# App
APP_ENV=development
APP_NAME=MediGraph
APP_PORT=8000
FRONTEND_URL=http://localhost:3000

# Database
DATABASE_URL=sqlite:///medigraph.db

# Auth
JWT_SECRET=change-me-in-production
JWT_ALG=HS256
JWT_EXPIRE_MINUTES=60

# Ollama (Local LLM)
OLLAMA_HOST=http://127.0.0.1:11434
OLLAMA_MODEL=medgemma:4b
OLLAMA_TIMEOUT=300

# Optional: FHIR Validator
JAVA_BIN=java
JAVA_HEAP=-Xmx2g
VALIDATOR_TIMEOUT=180
```

---

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 14, React 18, TypeScript, Tailwind CSS |
| **Backend** | FastAPI, Python 3.10+, Pydantic v2 |
| **Database** | SQLite (dev) / PostgreSQL 16 (production-ready) |
| **OCR Engine** | PaddleOCR 3.x (PaddlePaddle) |
| **Clinical AI** | MedGemma 4B via Ollama (local inference) |
| **Speech-to-Text** | Faster-Whisper (CTranslate2) |
| **Pipeline** | LangGraph (stateful multi-step orchestration) |
| **Health Standard** | FHIR R4 / ABDM Compliance |
| **PDF Generation** | ReportLab |
| **Auth** | JWT (python-jose) + bcrypt |
| **Containerisation** | Docker Compose (PostgreSQL + Redis + MinIO) |

---

## 🐳 Docker (Optional)

For production-like setup with PostgreSQL, Redis, and MinIO:

```bash
# Start infrastructure services
docker compose up -d

# Update .env to use PostgreSQL
# DATABASE_URL=postgresql+psycopg://medigraph:medigraph@localhost:5432/medigraph
```

---

## 🧪 Development

```bash
# Run API tests
cd apps/api && pytest -q

# Type-check frontend
cd apps/web && npx tsc --noEmit

# Format code
cd apps/api && black app tests

# Evaluate pipeline accuracy
python scripts/evaluate.py
```

---

## 📊 Data Models

| Model | Table | Description |
|---|---|---|
| `Patient` | `patients` | Demographics, synthetic ID, ABHA number |
| `Document` | `documents` | Uploaded files, OCR text, verified output, classification |
| `ClinicalFact` | `clinical_facts` | Extracted entities (vitals, meds, dx, labs) with provenance |
| `IntakeSession` | `intake_sessions` | Patient intake workflows & questionnaire responses |
| `TimelineEvent` | `timeline_events` | Provenance-linked clinical events with conflict groups |
| `SummaryDraft` | `summary_drafts` | AI-generated clinical summary versions |
| `AuditLog` | `audit_log` | Full audit trail of all system actions |
| `User` | `users` | Credentials, roles (admin, clinician, patient) |

---

## 🔒 Security

- **JWT Authentication** with configurable expiry
- **Role-Based Access Control (RBAC)** — admin, clinician, patient roles with route-level guards
- **bcrypt** password hashing
- **Full audit trail** for every clinical action
- **Patient consent** tracking and enforcement
- **No external data transmission** — all processing is 100% local

---

## 📜 License

Private — All rights reserved.

---

<p align="center">
  Built with ❤️ for Indian healthcare
</p>

