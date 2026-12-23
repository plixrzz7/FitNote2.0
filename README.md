# FitNote 3.0 — Phase 1 Product Data Infrastructure & Storefront

FitNote 3.0 is a local-first fashion sizing prototype for Singapore apparel brands. It pairs a calm, browse-first storefront with a canonical product/variant/size-chart schema, CSV/JSON validation importer, deterministic measurement comparison engine, and an Admin Review workflow.

> **Honest Phase 1 Scope:** Starter catalogue records and pilot charts are clearly labelled **Synthetic Demo Data** until you import and verify your official retailer datasets via **Admin Review**. No automatic AI sizing model, cloud accounts, or checkout are active in this milestone.

## What Was Built (Phase 1)
- **Canonical Data Model (`src/types/fitnote.ts`):** Separate entities for `Brand`, `Retailer`, `Product`, `ProductVariant` (preserving exact retailer size labels), `SizeChart` (with explicit `measurement_type` and `verification_status`), `Measurement` (raw value/unit + normalized cm), `DataSource`, `FitProfile`, and `AuditEntry`.
- **Deterministic Sizing Engine (`src/lib/sizingEngine.ts`):**
  - Strictly separates `flat_lay`, `finished_garment`, and `body` measurements—never silently conflates unlike types.
  - Explicitly discloses half-circumference approximations (`÷ 2`) only when documented on the chart.
  - Abstains honestly when charts are unverified, stale, incompatible, or out of range.
  - Validates all external retailer links (`http:`/`https:` only) and normalizes fabric text spacing.
- **CSV / JSON Importer & Admin Review (`src/components/AdminReviewView.tsx`, `src/lib/importer.ts`):**
  - Upload CSV or JSON files (or load the built-in synthetic CSV sample), inspect row-level errors/warnings, and commit valid rows as unpublished **Drafts**.
  - Add products manually, edit/version typed size charts, set verification statuses, publish/unpublish to the storefront, inspect the Audit Log, and export Canonical FitNote 3.0 JSON.
- **Rollback Preservation:** Your original 4 static files are preserved untouched inside `fitnote-3.0-original-starter/`.

## Local Run & Test Commands
```bash
npm install
npm run dev      # Starts Vite dev server on http://localhost:3000
npm test         # Runs Vitest unit tests for sizing engine & importer
npm run build    # Production build check
```
