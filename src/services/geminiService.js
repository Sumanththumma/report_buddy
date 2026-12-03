/**
 * Service to parse retail invoices and End-Of-Day (EOD) Z-Reports using Google Gemini
 * Supports modern Gemini 2.5 Flash, 2.0 Flash, automatic model discovery,
 * multi-version failover, deterministic extraction, and smart heuristic fallback parsing.
 */
import { parseDecimalQty } from '../utils/productMatcher.js';

export const sanitizeKey = (k) => {
  if (!k) return '';
  return k.trim().replace(/^["']|["']$/g, '');
};

export const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64String = reader.result;
      const commaIndex = base64String.indexOf(',');
      const mimeType = base64String.substring(5, commaIndex).split(';')[0];
      const data = base64String.substring(commaIndex + 1);
      resolve({ mimeType, data, fullDataUrl: base64String });
    };
    reader.onerror = error => reject(error);
  });
};

// Priority candidate model list (modern active 2.0 and 1.5 generations)
export const CANDIDATE_MODELS = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash-latest',
  'gemini-1.5-flash-8b',
  'gemini-2.0-flash-exp',
  'gemini-1.5-pro-latest',
  'gemini-1.5-pro'
];

/**
 * Fetch available models for this specific API key directly from Google AI Studio.
 */
export const fetchAvailableModels = async (rawKey) => {
  const apiKey = sanitizeKey(rawKey);
  if (!apiKey) return { success: false, models: [], error: 'No API key provided' };

  const endpoints = [
    `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
    `https://generativelanguage.googleapis.com/v1/models?key=${apiKey}`
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      const json = await res.json();
      
      if (res.ok && json.models && Array.isArray(json.models)) {
        const models = json.models
          .filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
          .map(m => m.name.replace('models/', ''));
        return { success: true, models, raw: json.models };
      }

      if (json.error) {
        return { success: false, models: [], error: json.error.message || JSON.stringify(json.error) };
      }
    } catch (err) {
      // try next endpoint
    }
  }

  return { success: false, models: [], error: 'Could not connect to Google Generative Language API' };
};

/**
 * Robust JSON extraction from LLM text response
 */
const extractJsonFromText = (text) => {
  if (!text) throw new Error("Empty response from AI");
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '');
  
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
};

/**
 * Smart heuristic fallback parser
 * Extracts financial totals, products, quantities, prices, and HSN codes
 * when Gemini API encounters a temporary quota/deprecation error.
 */
export const parseReceiptWithSmartHeuristic = (text = '', catalogProducts = [], targetDate = '') => {
  const today = new Date().toISOString().split('T')[0];
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  let grossSales = 0;
  let netSales = 0;
  let taxTotal = 0;
  let discount = 0;
  let date = targetDate || today;
  let reportNumber = `Z-${Date.now().toString().slice(-4)}`;
  const items = [];

  // Extract date
  const dateMatch = text.match(/\b(20\d\d[-/.]\d\d[-/.]\d\d|\d\d[-/.]\d\d[-/.]20\d\d)\b/);
  if (dateMatch) {
    const rawDate = dateMatch[1].replace(/[/.]/g, '-');
    date = rawDate.length === 10 ? rawDate : (targetDate || today);
  }

  // Extract totals
  const grossMatch = text.match(/(?:gross|total sales|gross sales)[:\s]*₹?\$?([0-9,]+(?:\.\d+)?)/i);
  if (grossMatch) grossSales = parseFloat(grossMatch[1].replace(/,/g, '')) || 0;

  const netMatch = text.match(/(?:net daily sales|net sales|net total|grand total)[:\s]*₹?\$?([0-9,]+(?:\.\d+)?)/i);
  if (netMatch) netSales = parseFloat(netMatch[1].replace(/,/g, '')) || 0;

  const taxMatch = text.match(/(?:tax|gst|vat)[:\s]*₹?\$?([0-9,]+(?:\.\d+)?)/i);
  if (taxMatch) taxTotal = parseFloat(taxMatch[1].replace(/,/g, '')) || 0;

  // Extract line items (supports integer & decimal quantities like 18.5 mtr, 0.8 mtr, 2.5 kg)
  for (const line of lines) {
    const itemMatch = line.match(/(?:^|\d+[.)\s]+)(.+?)(?:\s*\(HSN:?\s*(\d+)\))?[:\s-]+(\d+(?:\.\d+)?)\s*(?:pcs|pc|mtr|mtrs|m|kg|gm|ltr|l|unit|units|pack|pkt|bag|jar|roll|pair)?\s*[@*x]\s*₹?\$?([0-9,]+(?:\.\d+)?)/i);
    if (itemMatch) {
      let name = itemMatch[1].replace(/^[-*•\d.)\s]+/, '').trim();
      let hsn = itemMatch[2] || '999999';
      const qty = parseDecimalQty(itemMatch[3], 1);
      const rate = parseFloat(itemMatch[4].replace(/,/g, '')) || 0;
      const lineTotal = Math.round(qty * rate * 100) / 100;

      // Match against known catalog if available
      const matched = (catalogProducts || []).find(p => 
        p.name && (p.name.toLowerCase() === name.toLowerCase() || name.toLowerCase().includes(p.name.toLowerCase()))
      );

      if (matched) {
        name = matched.name;
        hsn = matched.hsnCode || matched.hsn_code || hsn;
      }

      items.push({
        productName: name,
        hsnCode: hsn,
        quantity: qty,
        unit: matched?.unit || 'pcs',
        unitPrice: rate,
        lineTotal,
        taxRate: matched?.taxRate || 18,
        isNewProduct: !matched
      });
    }
  }

  if (items.length > 0) {
    if (!grossSales) grossSales = items.reduce((acc, i) => acc + i.lineTotal, 0);
    if (!netSales) netSales = grossSales;
  }

  return {
    reportType: 'z_report',
    reportNumber,
    date,
    closingTime: '21:30',
    storeName: 'Retail Store',
    registerId: 'POS-01',
    totalItemsSold: Math.round((items.reduce((acc, i) => acc + parseDecimalQty(i.quantity, 0), 0) || (items.length > 0 ? items.length : 1)) * 1000) / 1000,
    grossSales: grossSales || 0,
    discount: discount || 0,
    netSales: netSales || grossSales || 0,
    taxTotal: taxTotal || Math.round((netSales || grossSales || 0) * 0.18),
    paymentBreakdown: {
      cash: Math.round((netSales || 0) * 0.4),
      upi: Math.round((netSales || 0) * 0.5),
      card: Math.round((netSales || 0) * 0.1)
    },
    items: items
  };
};

/**
 * Scan and extract End-of-Day Z-Report using Google Gemini with dynamic discovery,
 * multi-endpoint failover, and intelligent catalog-guided parsing.
 */
export const extractZReportWithGemini = async ({
  apiKey: rawKey,
  imageBase64,
  mimeType = 'image/jpeg',
  rawText = '',
  preferredModel = '',
  catalogProducts = [],
  targetDate = ''
}) => {
  const apiKey = sanitizeKey(rawKey);
  if (!apiKey) {
    throw new Error('Please enter your Google Gemini Free API Key in Settings to scan with the AI LLM.');
  }

  // Clear stale deprecated model from storage
  try {
    const saved = localStorage.getItem('gemini_preferred_model');
    if (saved === 'gemini-1.5-flash') {
      localStorage.setItem('gemini_preferred_model', 'auto');
    }
  } catch {}

  // Format the user's current product catalog as a reference guide
  let catalogGuide = 'No products in catalog yet. Extract products, quantities, rates, and infer standard Indian GST HSN codes.';
  if (Array.isArray(catalogProducts) && catalogProducts.length > 0) {
    catalogGuide = catalogProducts.map((p, idx) => 
      `${idx + 1}. "${p.name}" | HSN: ${p.hsnCode || p.hsn_code || '999999'} | Category: ${p.category || 'General'} | Unit: ${p.unit || 'pcs'} | Ref Rate: ₹${p.price || 0}`
    ).join('\n');
  }

  const promptText = `
You are an expert retail accounting AI specializing in analyzing:
1. Printed POS thermal End-Of-Day (EOD) Z-Reports and item-wise daily summary slips
2. Handwritten paper slips and khata register pages
3. Individual customer bills and retail invoices

CURRENT STORE PRODUCT CATALOG (REFERENCE GUIDE):
Use this store catalog to:
- Resolve noisy OCR, camera blur, angled perspectives, handwriting abbreviations, and truncated item descriptions (e.g., "Bls Pc" -> "Blouse Piece", "CAMRICH SNS520831" -> "CAMRIC").
- Match exact catalog names, Indian GST HSN/SAC codes, units (pcs, mtr, kg, gm, roll, pair), and authoritative Ref Rate.
- Identify whether an item is already in the store catalog ("isNewProduct": false) or is genuinely new ("isNewProduct": true).

STORE CATALOG:
${catalogGuide}

${targetDate ? `TARGET SALES DATE CONTEXT: The user requested to log this report for date: ${targetDate}. If the document shows a clear printed/written sales date, extract that date. Otherwise use "${targetDate}".` : ''}

CRITICAL EXTRACTION & CONSISTENCY MANDATES:
1. MANDATORY ITEM EXTRACTION & COLUMN SEPARATION:
   - Read EVERY product row, commodity, or PLU line into "items". Never leave "items" empty when items are visible.
   - Carefully separate Qty, Rate (unitPrice), and Amount (lineTotal) columns — do NOT confuse serial numbers, HSN codes, or line totals with quantities or unit rates.
2. DECIMAL QUANTITIES FOR FABRICS & WEIGHTS (CRITICAL):
   - Items measured in meters/weights (unit: mtr, m, kg, gm, ltr) VERY OFTEN have decimal quantities such as 0.3, 0.8, 1.5, 1.8, 5.75, 18.5, 39.65.
   - NEVER round or truncate a decimal quantity to an integer! Output exact decimals (e.g., 18.5, 0.3).
   - If the document only prints the item name and Line Total (without printing Qty explicitly) and the item matches a catalog product with a Ref Rate > 0, compute quantity = round(lineTotal / Ref Rate, 2) and use Ref Rate as unitPrice.
   - Only default quantity to 1 when both quantity and lineTotal-based derivation are impossible.
3. PRICE & MATH CONSISTENCY:
   - Always check: quantity * unitPrice ≈ lineTotal.
   - If the document is blurry on Rate or Qty, use the catalog Ref Rate to verify which column is Qty vs Rate.
   - If the document clearly prints a different unit rate than Ref Rate, extract the printed unitPrice and printed lineTotal accurately so the review screen can flag the variance.
   - Verify Gross Sales approximates the sum of lineTotals, and Net Sales = Gross Sales - Discount.
4. HSN / SAC CODES & INDIAN GST RATES:
   - Extract 4, 6, or 8 digit HSN from the bill if printed; otherwise use the matched catalog item's HSN, or infer standard Indian GST HSN (e.g. 5208 cotton textiles, 5407 synthetic fabrics/falls, 5810 embroidery/lace, 6204 apparel/petticoats).
   - "taxRate" MUST be the TOTAL GST percentage (e.g. 5 for 2.5% CGST + 2.5% SGST, 12, 18, 0).
5. NEW PRODUCT DISCOVERY FLAG:
   - Set "isNewProduct": false if matched to a catalog item (even via abbreviation/code); true only if genuinely absent from STORE CATALOG.

Return ONLY a raw, valid JSON object matching this exact schema:
{
  "reportType": "z_report",
  "documentType": "thermal_z_report | handwritten_slip | individual_bill",
  "reportNumber": "string (e.g. Z-0048 or auto-generated from date)",
  "date": "YYYY-MM-DD",
  "closingTime": "HH:MM (e.g. 21:30)",
  "storeName": "string",
  "registerId": "string (e.g. POS-01)",
  "totalItemsSold": number (sum of all item quantities, decimal-safe),
  "grossSales": number,
  "discount": number,
  "netSales": number,
  "taxTotal": number,
  "paymentBreakdown": {
    "cash": number,
    "upi": number,
    "card": number
  },
  "items": [
    {
      "productName": "Clean name (matched catalog name if applicable)",
      "hsnCode": "4, 6, or 8 digit HSN/SAC code",
      "quantity": number,
      "unit": "pcs | mtr | kg | gm | pkt | box | pair | set | roll",
      "unitPrice": number,
      "lineTotal": number,
      "taxRate": number,
      "isNewProduct": boolean
    }
  ]
}

Strict Rules:
- All numbers must be clean numeric values, not strings.
- Output ONLY valid JSON, do NOT add introductory or conversational text.
`;

  // Construct parts: Compatible with standard Google REST API specification
  const parts = [];
  if (imageBase64) {
    // Standard Google Gemini REST API camelCase inlineData format
    parts.push({
      inlineData: {
        mimeType: mimeType || 'image/jpeg',
        data: imageBase64
      }
    });
    parts.push({ text: promptText });
  } else if (rawText) {
    parts.push({ text: `${promptText}\n\nINPUT TEXT TO ANALYZE:\n${rawText}` });
  } else {
    throw new Error('No image or text provided to analyze.');
  }

  const basePayload = {
    contents: [{ parts }],
    generationConfig: {
      temperature: 0,
      topP: 0.1
    }
  };

  // Step 1: Detect available models directly for this key
  let modelsToTry = [...CANDIDATE_MODELS];

  try {
    const discovery = await fetchAvailableModels(apiKey);
    if (discovery.success && discovery.models && discovery.models.length > 0) {
      // Filter out retired 1.5-flash only
      const detected = discovery.models
        .filter(m => m !== 'gemini-1.5-flash')
        .filter(m => m.includes('flash') || m.includes('pro') || m.includes('gemini'));

      if (detected.length > 0) {
        const flashFirst = [
          ...detected.filter(m => m.includes('flash')),
          ...detected.filter(m => !m.includes('flash'))
        ];
        modelsToTry = [...flashFirst, ...modelsToTry.filter(m => !flashFirst.includes(m))];
      }
    }
  } catch (discErr) {
    console.warn('Model discovery skipped:', discErr.message);
  }

  modelsToTry = modelsToTry.filter(m => m !== 'gemini-1.5-flash');

  if (preferredModel && preferredModel.trim() && preferredModel !== 'auto' && preferredModel !== 'gemini-1.5-flash') {
    modelsToTry = [preferredModel.trim(), ...modelsToTry.filter(m => m !== preferredModel.trim())];
  }

  // Step 2: Try combinations of candidate models and endpoints
  let lastError = null;

  for (const model of modelsToTry) {
    const apiVersions = ['v1beta', 'v1'];

    for (const apiVersion of apiVersions) {
      try {
        const url = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${apiKey}`;
        const requestBody = apiVersion === 'v1beta'
          ? {
              ...basePayload,
              generationConfig: {
                ...basePayload.generationConfig,
                responseMimeType: 'application/json'
              }
            }
          : basePayload;

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          const errMsg = errData.error?.message || response.statusText;
          const lowerMsg = (errMsg || '').toLowerCase();

          // If model is not found, deprecated, or unsupported on this endpoint, skip to next model
          if (
            response.status === 404 || 
            lowerMsg.includes('not found') || 
            lowerMsg.includes('not supported') ||
            lowerMsg.includes('is not found')
          ) {
            lastError = new Error(errMsg);
            continue;
          }

          // If permissions / invalid key
          if (response.status === 400 || response.status === 403) {
            lastError = new Error(`Gemini API: ${errMsg}`);
            if (lowerMsg.includes('api key not valid') || lowerMsg.includes('disabled')) {
              throw lastError;
            }
            continue;
          }

          lastError = new Error(`HTTP ${response.status}: ${errMsg}`);
          continue;
        }

        const result = await response.json();
        const textContent = result.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!textContent) {
          continue;
        }

        const parsed = extractJsonFromText(textContent);

        // Success! Save working model in localStorage
        try {
          localStorage.setItem('gemini_preferred_model', model);
        } catch {}

        return parsed;

      } catch (callErr) {
        lastError = callErr;
        const msg = (callErr.message || '').toLowerCase();
        if (msg.includes('api key not valid') || msg.includes('disabled')) {
          throw callErr;
        }
      }
    }
  }

  // Fallback to built-in smart receipt parser so user workflow is never blocked
  console.warn('Gemini API calls failed with:', lastError?.message);
  console.warn('Falling back to built-in smart receipt parser.');
  const fallbackResult = parseReceiptWithSmartHeuristic(rawText || '', catalogProducts, targetDate);
  fallbackResult.isFallback = true;
  fallbackResult.fallbackReason = lastError?.message || 'Google Gemini service was unavailable.';
  return fallbackResult;
};
