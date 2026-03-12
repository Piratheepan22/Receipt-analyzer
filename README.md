# Receipt Scanner — Google Document AI

Upload a receipt (image or PDF) → Google Document AI extracts structured data
→ edit inline → export as CSV.

---

## What you need before starting

- A Google account
- A credit card for Google Cloud (there's a free tier — see Costs below)
- Node.js 18+ installed locally

---

## Step-by-step setup

### Step 1 — Create a Google Cloud project

1. Go to https://console.cloud.google.com
2. Click the project dropdown at the top → **New Project**
3. Give it a name (e.g. `receipt-scanner`) and click **Create**
4. Wait ~30 seconds, then make sure it's selected in the dropdown

---

### Step 2 — Enable the Document AI API

1. In the left sidebar go to **APIs & Services → Library**
2. Search for `Document AI API`
3. Click it → click **Enable**
4. Wait for the enable to finish (green checkmark)

---

### Step 3 — Create a processor

This is the ML model that reads your receipts.

1. In the left sidebar go to **Document AI → Overview**
   (If you don't see it, search "Document AI" in the top search bar)
2. Click **+ Create Processor**
3. You'll see a gallery of processors. Choose one of:
   - **Expense Parser** — best for retail receipts, restaurant receipts
   - **Invoice Parser** — best for formal invoices with line items
4. Click your chosen processor → **Create**
5. Choose region **US** (or **EU** if you're in Europe — must match `GOOGLE_LOCATION` env var)
6. Give it any name, click **Create**
7. On the processor detail page, copy the **Processor ID** (looks like `abc1234def567890`)
   → save it for Step 5

---

### Step 4 — Create a service account & download the key

The app needs credentials to call the API from Vercel.

1. In the left sidebar go to **IAM & Admin → Service Accounts**
2. Click **+ Create Service Account**
3. Name it `receipt-scanner-api` → click **Create and Continue**
4. Under **Grant this service account access**:
   - Click the Role dropdown → search for `Document AI Editor`
   - Select it → click **Continue** → click **Done**
5. Click on the service account you just created
6. Go to the **Keys** tab → **Add Key → Create new key**
7. Choose **JSON** → click **Create**
8. A `.json` file downloads automatically → **keep this safe, don't commit it to git**

---

### Step 5 — Set up environment variables

```bash
# In the project folder
cp .env.example .env.local
```

Open `.env.local` and fill in:

```
GOOGLE_PROJECT_ID=your-project-id-here
GOOGLE_LOCATION=us
GOOGLE_PROCESSOR_ID=abc1234def567890
GOOGLE_CREDENTIALS_JSON=<paste the key JSON here>
```

**How to paste the JSON key:**
The key file is multi-line. You need it on one line. Run:

```bash
# Mac / Linux
cat ~/Downloads/your-key-file.json | python3 -m json.tool -c | tr -d '\n'
```

Or open the file in a text editor, select all, and manually remove all newlines.
Paste the result as the value of `GOOGLE_CREDENTIALS_JSON`.

Example (truncated):
```
GOOGLE_CREDENTIALS_JSON={"type":"service_account","project_id":"my-project","private_key_id":"abc...","private_key":"-----BEGIN RSA PRIVATE KEY-----\nMIIE..."}
```

---

### Step 6 — Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000, upload a receipt, click Extract.

---

### Step 7 — Deploy to Vercel

**Option A — Vercel Dashboard (recommended)**

1. Push this folder to a GitHub repo
2. Go to https://vercel.com/new → import your repo
3. Before deploying, click **Environment Variables** and add:
   - `GOOGLE_PROJECT_ID`
   - `GOOGLE_LOCATION`
   - `GOOGLE_PROCESSOR_ID`
   - `GOOGLE_CREDENTIALS_JSON`  ← paste the single-line JSON
4. Click **Deploy**

**Option B — Vercel CLI**

```bash
npm i -g vercel
vercel
# Follow prompts, then add env vars:
vercel env add GOOGLE_PROJECT_ID
vercel env add GOOGLE_LOCATION
vercel env add GOOGLE_PROCESSOR_ID
vercel env add GOOGLE_CREDENTIALS_JSON
vercel --prod
```

---

## How it works

```
Browser                    Vercel                     Google Cloud
──────                     ──────                     ────────────
Upload receipt    →     /api/extract              →   Document AI API
(JPG/PNG/PDF)           converts to base64             (Invoice or Expense Parser)
                        calls Document AI              extracts line items,
                        parses entities         ←      totals, merchant name
                ←       returns JSON
Render table
User edits
Export CSV  ← (client only, no network call)
```

---

## What Document AI extracts

| Field              | Entity type           |
|--------------------|-----------------------|
| Merchant name      | `supplier_name`       |
| Receipt date       | `receipt_date` / `invoice_date` |
| Grand total        | `total_amount`        |
| Item description   | `line_item/description` |
| Item quantity      | `line_item/quantity`  |
| Item unit price    | `line_item/unit_price`|
| Item total         | `line_item/amount`    |

---

## Costs

Google Cloud Document AI pricing (as of 2024):
- **Free tier**: 1,000 pages/month for Invoice Parser
- After that: ~$0.0015 per page (Expense Parser) / ~$0.065 per page (Invoice Parser)

For personal or small-business use, you will likely stay within the free tier.
Check current pricing at: https://cloud.google.com/document-ai/pricing

---

## Supported file types

| Type | Notes                              |
|------|------------------------------------|
| JPEG / JPG | ✓ |
| PNG  | ✓ |
| WEBP | ✓ |
| PDF  | ✓ Multi-page supported |
| Max size | 20 MB |

---

## Project structure

```
receipt-scanner-google/
├── app/
│   ├── layout.js               Root layout + Google Fonts
│   ├── globals.css             Design system / CSS variables
│   ├── page.js                 Main UI
│   ├── page.module.css         Component styles
│   └── api/
│       └── extract/
│           └── route.js        ← THE BACKEND (Document AI call lives here)
├── package.json
├── next.config.js
├── .env.example
└── README.md
```
