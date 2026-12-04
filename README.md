# Report Buddy (RetailKhata)

**Mobile-First Daily Sales Ledger, AI Z-Report Scanner, B2B GST Invoicing & Retail Analytics Platform**

🌐 **Live Application**: [https://report-buddy-v2x7.onrender.com](https://report-buddy-v2x7.onrender.com)

Report Buddy (RetailKhata) is a full-stack retail operations and GST compliance web application built for store owners. It replaces manual spreadsheets and paper registers by turning daily End-Of-Day (EOD) Z-reports and handwritten sales slips into structured SQL records, clean product catalogs, B2B tax invoices, and CA-ready monthly and quarterly GST reports.

---

## 🔑 Quick Demo Access

Try the live app immediately without creating an account:
- **Live URL**: [https://report-buddy-v2x7.onrender.com](https://report-buddy-v2x7.onrender.com)
- **Email**: `demo@retailstore.com`
- **Password**: `demo1234`
*(Or click **"Demo Shop Sign In"** in the sign-in modal.)*

---

## ✨ Core Features & Latest Updates

### 1. 🧾 AI Scan & Verify Studio (`AIScanTab` + `ScanReviewWorkbench`)
- **Zero-Cost AI Extraction**: Powered by Google Gemini (`gemini-2.0-flash` priority with automatic model discovery and failover in [`src/services/geminiService.js`](src/services/geminiService.js)), plus a built-in smart heuristic fallback parser when offline or rate-limited.
- **Photos & Raw Text**: Upload or capture POS thermal Z-reports, daily summaries, or handwritten slips, or paste receipt text directly.
- **Decimal & Fractional Quantities**: Full support for fractional quantities (e.g., meters, kg) across scanning, storage, and reporting without integer truncation.
- **Interactive Scan Review Workbench**:
  - Side-by-side zoomable receipt preview and editable line-item table.
  - Live math & catalog-rate verification with 1-click quick fixes (apply catalog rate, derive clean decimal quantity).
  - Receipt noise filtering and opt-in new product creation with manual category selection.
  - **Same-Date Merge Mode**: Combine multiple slips uploaded for the same date into one consolidated daily Z-report.

### 2. 📦 Authoritative Product Catalog, Aliases & Reconciliation (`ProductsTab` + `CatalogReconciliationModal`)
- **Catalog Management**: Track product names, HSN/SAC codes, selling & cost prices, GST rates (`0%`, `5%`, `12%`, `18%`, `28%`), units (`pcs`, `mtr`, `kg`, `box`, etc.), categories, and stock levels.
- **OCR Normalization & Deterministic Aliases**: Fuzzy matching (`src/utils/productMatcher.js`) and persistent `product_aliases` automatically map OCR variants and shorthand names back to canonical catalog items.
- **Duplicate Scanner & 1-Click Merge**:
  - Live duplicate / word-swap warning while adding or editing products.
  - Automated **"Find Duplicates"** scanner with side-by-side comparison and 1-click merging (`POST /api/products/merge`) that reassigns historical `z_report_items` and consolidates same-day lines.
- **Historical Catalog Reconciliation**: Audit and resolve catalog duplicates, unlinked OCR aliases, and historical decimal/tax mismatches in bulk (`GET /api/reconciliation/audit`, `POST /api/reconciliation/apply`).

### 3. 📅 Daily Sales Journal & Safe Recycle Bin (`DailyJournalTab`)
- **Timezone-Safe Date Navigation**: `< Previous Day` / `Next Day >` controls, calendar picker, `Today` shortcut, and a 7-day status strip showing logged days.
- **Itemized Daily Breakdown**: View shift/report numbers, closing times, gross/net sales, discounts, payment breakdown (Cash, UPI, Card), and line-by-line items sold.
- **Two-Step Deletion & Restore**: Explicit confirmation modals for permanent deletions plus soft-delete recycle bin recovery (`POST /api/z-reports/restore/:date`).

### 4. 📊 Analytics, GST Filing & Quarterly Reports (`MonthlyAnalyticsTab`, `GSTFilingView`, `QuarterlyReportView`)
- **Monthly Sales Analytics**:
  - Interactive daily revenue trajectory & bar charts (click any day to jump to its Z-report), executive KPIs, payment split, and Top-Selling Products leaderboard (toggle by quantity or revenue).
  - **Excel & CSV Exports** (`src/utils/excelExport.js`): Export a 4-sheet `.xlsx` workbook (*Item Daily Matrix*, *Item-Wise Sales Log*, *Daily Store Summary*, *Store Overview*) or CSV.
- **GST Compliance & GSTR-1 Filing** (`src/utils/gstCalculations.js`):
  - **Table 12**: 4-digit statutory HSN-wise summary with UQC mapping and expandable product varieties.
  - **Table 4 & Table 7**: B2B invoice summary and B2C rate-slab breakdown with accurate 50/50 CGST/SGST splits.
  - **GSTR-3B Liability Estimator**: Input ITC estimator, CSV export, print view, and 1-click WhatsApp summary for your Chartered Accountant (CA).
- **Cumulative Quarterly B2C Reports** (`src/utils/quarterlyReport.js`):
  - Automatic Indian Financial Year quarters (`Q1 Apr–Jun`, `Q2 Jul–Sep`, `Q3 Oct–Dec`, `Q4 Jan–Mar`).
  - Exportable to CSV and a 3-sheet `.xlsx` workbook (*Quarterly B2C Sales*, *Month-Wise Item Split*, *Monthly Summary*).

### 5. 🧾 B2B GST Tax Invoicing & UPI QR (`B2BInvoicesTab` + `B2BInvoicePrintPreview`)
- **Parties Directory**: Manage B2B buyers with GSTIN validation and automatic Intra-State (CGST + SGST) vs. Inter-State (IGST) supply detection.
- **Tax Invoice Builder**: Supports Tax-Exclusive and Tax-Inclusive pricing, sequential financial-year invoice numbering, discounts, shipping, round-off, and payment lifecycle (`Draft`, `Issued`, `Partially Paid`, `Paid`, `Cancelled`) with idempotent stock deduction.
- **Banking Details & Dynamic UPI QR Code**: Displays seller bank details (Bank, Branch, Account No, IFSC) and renders a client-side NPCI `upi://pay` QR code (`qrcode`) pre-filled with the outstanding balance due.
- **A4 Print, PDF & WhatsApp Share**: Export clean A4 tax invoices via `jspdf` / `jspdf-autotable` (`src/utils/invoicePdf.js`), print directly, or share summaries on WhatsApp.

### 6. 🔐 Multi-Tenant Auth, Personalization & Backups
- **Store Isolation**: Bcrypt password hashing, 30-day JWT sessions, and strict `user_id` scoping across all endpoints.
- **Responsive UI & Branding**: Desktop sidebar + mobile bottom navigation (`AppShell`), Light/Dark mode, custom store identity (name, category, tagline, icon, theme color, GSTIN, currency, banking/UPI details, receipt/invoice terms).
- **JSON Backup & Restore**: Export or import full store backups (`GET /api/backup/export`, `POST /api/backup/import`) and bulk sync (`POST /api/sync/bulk`).

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, Tailwind CSS 3, Lucide React, Motion (`motion`), SheetJS (`xlsx`), `jspdf` + `jspdf-autotable`, `qrcode` |
| **Backend** | Node.js (`>=18`), Express 5, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `cors`, `dotenv` |
| **Database** | Dual persistence via [`server/dbAdapter.js`](server/dbAdapter.js): **Supabase PostgreSQL** (`@supabase/supabase-js`) with automatic **SQLite** (`better-sqlite3`, WAL mode) fallback |
| **AI / OCR** | Google Gemini REST API (`generativelanguage.googleapis.com`) + smart heuristic fallback parser |

---

## 📁 Project Structure

```text
├── server/
│   ├── index.js              # Express API routes & static production server
│   ├── database.js           # SQLite (better-sqlite3) initialization & schema
│   ├── supabase.js           # Supabase client configuration
│   ├── dbAdapter.js          # Unified Supabase / SQLite persistence & fallback layer
│   └── middleware/auth.js    # JWT verification & role middleware
├── src/
│   ├── components/           # Dashboard, AIScanTab, ScanReviewWorkbench, DailyJournalTab,
│   │                         # ProductsTab, CatalogReconciliationModal, MonthlyAnalyticsTab,
│   │                         # GSTFilingView, QuarterlyReportView, B2BInvoicesTab, etc.
│   ├── context/              # AuthContext, AppContext, ThemeContext
│   ├── services/             # api.js (REST client), geminiService.js (AI + heuristics)
│   └── utils/                # productMatcher.js, reconciliation.js, gstCalculations.js,
│                             # excelExport.js, quarterlyReport.js, b2bInvoiceUtils.js, invoicePdf.js
├── scripts/                  # Test suites & Supabase migration/repair utilities
├── supabase_schema.sql       # Complete PostgreSQL schema & migrations for Supabase
├── render.yaml               # Render Web Service deployment blueprint
├── Dockerfile                # Multi-stage Node 20 container build
└── .env.example              # Environment variable template
```

---

## 🚀 Running Locally

### Prerequisites
- **Node.js** `>= 18.0.0`
- **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Available environment variables:
- `PORT` — Server port (defaults to `5000`; `10000` in Render/Docker configs)
- `JWT_SECRET` — Secret key for signing JWT auth tokens
- `NODE_ENV` — `development` or `production`
- `DB_PATH` *(optional)* — Custom SQLite file path (defaults to `retail_database.sqlite` in project root)
- `SUPABASE_URL` *(optional)* — Your Supabase project URL for cloud PostgreSQL persistence
- `SUPABASE_KEY` or `SUPABASE_SERVICE_ROLE_KEY` *(optional)* — Supabase API/service role key

> If `SUPABASE_URL` and `SUPABASE_KEY` are omitted, the backend automatically runs using local SQLite (`retail_database.sqlite`) with zero extra setup.

### 3. (Optional) Initialize Supabase Schema
If connecting to Supabase, run [`supabase_schema.sql`](supabase_schema.sql) in your Supabase SQL Editor. To migrate existing local SQLite data to Supabase:
```bash
npm run migrate:supabase
```

### 4. Start the Application

**Development Mode (Hot-Reload):**
Vite runs on port `5173` and proxies `/api` requests to the Express backend on port `5000`:
```bash
# Terminal 1: Express API & database
npm run server

# Terminal 2: Vite dev server
npm run dev
```
Open **`http://localhost:5173`**.

**Production Mode (Single Server):**
Builds `dist/` and serves both the REST API and React frontend from Express:
```bash
npm run build
npm start
```
Open **`http://localhost:5000`**.

---

## 🧪 Testing

Run the automated test suite covering Monthly Excel exports, Quarterly B2C reports, and B2B GST invoicing / GSTR-1 / UPI QR generation:
```bash
npm test
```

Additional targeted verification scripts are available in `scripts/`:
- `node scripts/test-reconciliation.mjs`
- `node scripts/test_gst_calculations.js`

---

## ☁️ Deployment

The repository includes ready-to-use deployment configurations:
- **Render**: [`render.yaml`](render.yaml) configures a Node web service (`npm install --include=dev && npm run build`, `npm start`, health check at `/api/health`, port `10000`).
- **Docker**: [`Dockerfile`](Dockerfile) provides a multi-stage `node:20-slim` build with native build tools for `better-sqlite3`, exposing port `10000`.
