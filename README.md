# TRACEFORGE AI

> **From noisy logs to actionable intelligence.**

TRACEFORGE AI is an AI Incident Triage Engine designed to turn raw system logs and operational Markdown runbooks into structured, actionable incident intelligence.

This repository currently contains the **application foundation**: a clean Next.js App Router workspace, strict TypeScript + Zod validation contracts, and a calm, light-mode dashboard UI ready for the AI triage engine integration.

---

## Tech Stack

- **Framework:** Next.js (App Router)
- **UI Library:** React
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS v4
- **Validation:** Zod
- **Linting:** ESLint (`eslint-config-next`)
- **Package Manager:** npm

---

## Project Structure

```text
traceforge-ai/
├── eslint.config.mjs                 # Next.js + TypeScript ESLint configuration
├── next.config.ts                    # Next.js configuration
├── package.json                      # Dependencies & scripts
├── postcss.config.mjs                # Tailwind CSS PostCSS plugin
├── tsconfig.json                     # Strict TypeScript configuration
└── src/
    ├── app/
    │   ├── globals.css               # Design tokens & base light workspace styles
    │   ├── layout.tsx                # Root layout, metadata, WorkspaceProvider & shell
    │   ├── page.tsx                  # Overview workspace (empty state + upload intake)
    │   ├── incidents/page.tsx        # Incident Queue route
    │   ├── logs/page.tsx             # System Log Files intake route
    │   └── runbooks/page.tsx         # Markdown Runbooks intake route
    ├── components/
    │   ├── dashboard/
    │   │   ├── EmptyIncidentState.tsx
    │   │   ├── IncidentOverviewPanel.tsx
    │   │   └── SeverityBadge.tsx
    │   ├── layout/
    │   │   ├── DashboardShell.tsx
    │   │   ├── NavigationItems.ts
    │   │   └── Sidebar.tsx
    │   ├── ui/
    │   │   ├── Card.tsx
    │   │   └── Icons.tsx
    │   └── upload/
    │       ├── FileDropzone.tsx
    │       └── UploadSection.tsx
    ├── context/
    │   └── WorkspaceContext.tsx      # Client intake state shared across routes
    ├── lib/
    │   ├── format.ts                 # Formatting utilities
    │   ├── ingestion.ts              # Safe UTF-8 text reading, deduplication & payload prep
    │   └── schemas/intake.ts         # Centralized intake limits & Zod schemas
    └── types/
        └── incident.ts               # TypeScript types inferred from Zod schemas
```

---

## Getting Started

### Prerequisites

- Node.js `>= 20.x`
- npm `>= 10.x`

### 1. Install Dependencies

```bash
npm install
```

### 2. Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Type Check, Lint, and Build for Production

```bash
npm run typecheck
npm run lint
npm run build
```

To run the production build locally after `npm run build`:

```bash
npm run start
```

---

## Current Scope (Foundation Milestone)

- Responsive dashboard shell with light sidebar and mobile navigation drawer
- Incident overview area with a genuine empty state (zero fabricated metrics or AI output)
- Separate drag-and-drop / file picker intake panels for **System Log Files** (`.log`, `.txt`) and **Markdown Runbooks** (`.md`)
- Client-side Zod validation, UTF-8 text integrity checks, duplicate prevention, and retained `File` + normalized content state ready for backend processing
- No database, authentication, or AI inference wired at this stage
