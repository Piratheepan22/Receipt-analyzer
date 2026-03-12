/**
 * POST /api/extract
 *
 * Accepts a multipart/form-data body with a single "file" field
 * (image or PDF), sends it to Google Cloud Document AI using the
 * Invoice Parser or Expense Parser processor you configured, and
 * returns structured JSON:
 *
 *   { meta: { store, date, total }, items: [...], confidence: 0..1 }
 */

import { GoogleAuth } from "google-auth-library";

// ── env vars ────────────────────────────────────────────────────────
const PROJECT_ID    = process.env.GOOGLE_PROJECT_ID;
const LOCATION      = process.env.GOOGLE_LOCATION || "us";
const PROCESSOR_ID  = process.env.GOOGLE_PROCESSOR_ID;
const CREDENTIALS   = process.env.GOOGLE_CREDENTIALS_JSON;

// ── Google auth (service account from env) ──────────────────────────
let _auth = null;
function getAuth() {
  if (_auth) return _auth;
  const creds = typeof CREDENTIALS === "string" ? JSON.parse(CREDENTIALS) : CREDENTIALS;
  _auth = new GoogleAuth({
    credentials: creds,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  return _auth;
}

// ── helpers: pull an entity's text value ───────────────────────────
function entityText(entity) {
  return entity?.mentionText?.trim() || entity?.normalizedValue?.text?.trim() || "";
}

function entityConfidence(entity) {
  return typeof entity?.confidence === "number" ? entity.confidence : null;
}

// ── helpers: find entity by type (first match) ─────────────────────
function findEntity(entities, type) {
  return entities.find(e => e.type === type);
}

function findAllEntities(entities, type) {
  return entities.filter(e => e.type === type);
}

// ── main handler ────────────────────────────────────────────────────
export async function POST(req) {
  try {
    // 1. Validate env
    if (!PROJECT_ID || !PROCESSOR_ID || !CREDENTIALS) {
      return Response.json(
        { error: "Server misconfigured: missing GOOGLE_PROJECT_ID, GOOGLE_PROCESSOR_ID, or GOOGLE_CREDENTIALS_JSON." },
        { status: 500 }
      );
    }

    // 2. Parse uploaded file
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file) {
      return Response.json({ error: "No file provided." }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Content = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = file.type;          // e.g. "image/jpeg" or "application/pdf"

    // 3. Get access token
    const auth    = getAuth();
    const client  = await auth.getClient();
    const tokenRes = await client.getAccessToken();
    const token   = tokenRes.token;

    // 4. Call Document AI REST API
    const endpoint =
      `https://${LOCATION}-documentai.googleapis.com/v1/` +
      `projects/${PROJECT_ID}/locations/${LOCATION}/processors/${PROCESSOR_ID}:process`;

    const body = {
      rawDocument: {
        content: base64Content,
        mimeType: mimeType,
      },
    };

    const apiRes = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      console.error("Document AI error:", errText);
      return Response.json(
        { error: `Document AI returned ${apiRes.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const apiData = await apiRes.json();
    const doc = apiData.document;

    if (!doc) {
      return Response.json({ error: "Document AI returned no document." }, { status: 502 });
    }

    // 5. Parse entities
    // Both Invoice Parser and Expense Parser expose a flat array of entities.
    // Line items are entities of type "line_item" with nested properties.
    const allEntities = doc.entities || [];

    // ── Meta fields ─────────────────────────────────────────────────
    //  Invoice Parser  →  supplier_name, invoice_date, total_amount
    //  Expense Parser  →  supplier_name, receipt_date, total_amount
    const storeName = entityText(
      findEntity(allEntities, "supplier_name") ||
      findEntity(allEntities, "receiver_name")
    );

    const receiptDate = entityText(
      findEntity(allEntities, "invoice_date") ||
      findEntity(allEntities, "receipt_date") ||
      findEntity(allEntities, "due_date")
    );

    const totalAmount = entityText(
      findEntity(allEntities, "total_amount") ||
      findEntity(allEntities, "net_amount")
    );

    const meta = {
      store: storeName,
      date:  receiptDate,
      total: totalAmount,
    };

    // ── Line items ──────────────────────────────────────────────────
    const lineItemEntities = findAllEntities(allEntities, "line_item");

    // Helper: pull a named property from a line-item entity's properties array
    const prop = (lineItem, propType) => {
      const p = (lineItem.properties || []).find(p => p.type === propType);
      return p ? entityText(p) : "";
    };

    const items = lineItemEntities.map(li => ({
      description: prop(li, "line_item/description") || prop(li, "line_item/product_code") || entityText(li),
      quantity:    prop(li, "line_item/quantity") || "1",
      unit_price:  prop(li, "line_item/unit_price"),
      total:       prop(li, "line_item/amount") || prop(li, "line_item/total_amount") || entityText(li),
    }));

    // Fallback: if no structured line items, try to pull top-level item entities
    // (some processor versions use "line_item/description" directly at the top level)
    if (items.length === 0) {
      const descEntities  = findAllEntities(allEntities, "line_item/description");
      const amountEntities = findAllEntities(allEntities, "line_item/amount");
      if (descEntities.length > 0) {
        descEntities.forEach((d, i) => {
          items.push({
            description: entityText(d),
            quantity:    "1",
            unit_price:  "",
            total:       i < amountEntities.length ? entityText(amountEntities[i]) : "",
          });
        });
      }
    }

    // Last resort: if still empty, show a single "unknown" row so the user knows
    // the file was processed but no items were detected
    if (items.length === 0) {
      items.push({
        description: "No line items detected – please edit manually",
        quantity:    "",
        unit_price:  "",
        total:       totalAmount,
      });
    }

    // ── Overall confidence ──────────────────────────────────────────
    const confidences = allEntities.map(entityConfidence).filter(c => c != null);
    const avgConfidence = confidences.length
      ? confidences.reduce((a, b) => a + b, 0) / confidences.length
      : null;

    return Response.json({ meta, items, confidence: avgConfidence });

  } catch (err) {
    console.error("Extract route error:", err);
    return Response.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
}
