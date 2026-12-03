/**
 * CV Reconciliation & Historical Conflict Audit Engine
 * Shared pure-JS helpers used by both frontend AI Scan Review Workbench
 * and backend reconciliation APIs.
 */
import {
  cleanProductName,
  detectCatalogDuplicates,
  findBestCatalogMatch,
  normalizeAliasKey,
  parseDecimalQty,
  roundQty
} from './productMatcher.js';

export const DECIMAL_UNITS = new Set([
  'mtr', 'mtrs', 'm', 'meter', 'meters',
  'kg', 'kgs', 'gm', 'g', 'ltr', 'l', 'ml', 'yd', 'ft'
]);

export const isDecimalUnit = (unit) => DECIMAL_UNITS.has((unit || '').toLowerCase().trim());

export const roundMoney = (val) => {
  const num = parseFloat(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
};

/**
 * Check whether lineTotal / catalogPrice produces a clean, realistic quantity
 * (e.g., 1443 / 78 = 18.5 mtr, 48 / 160 = 0.3 mtr, 3092.7 / 78 = 39.65 mtr).
 */
export const tryDeriveCleanQuantity = (lineTotal, catalogPrice, unit = 'pcs') => {
  const total = parseFloat(lineTotal) || 0;
  const rate = parseFloat(catalogPrice) || 0;
  if (total <= 0 || rate <= 0) return null;

  const rawRatio = total / rate;
  const rounded2 = Math.round(rawRatio * 100) / 100;
  if (rounded2 <= 0) return null;

  const reconstructed = roundMoney(rounded2 * rate);
  const tolerance = Math.max(0.5, total * 0.002);
  if (Math.abs(reconstructed - total) > tolerance) {
    return null;
  }

  // For discrete units (pcs/roll/pair), only accept clean integer derived quantities
  if (!isDecimalUnit(unit) && Math.abs(rounded2 - Math.round(rounded2)) > 0.01) {
    return null;
  }

  return roundQty(rounded2);
};

/**
 * Reconcile a single scanned line item against the authoritative catalog & saved aliases.
 */
export const reconcileScannedItem = (item, catalogProducts = [], aliases = []) => {
  const rawName = (item.productName || item.name || '').trim();
  const matchResult = findBestCatalogMatch(rawName, catalogProducts, aliases);

  const extractedQty = parseDecimalQty(item.quantity ?? item.qty, 1);
  const extractedRate = parseFloat(item.unitPrice ?? item.price) || 0;
  const extractedTotal = parseFloat(item.lineTotal ?? item.total) || 0;

  if (matchResult.autoMatch && matchResult.bestMatch) {
    const match = matchResult.bestMatch;
    const catalogPrice = parseFloat(match.price) || 0;
    const unit = match.unit || item.unit || 'pcs';
    const flags = [];

    let finalQty = extractedQty;
    let finalRate = catalogPrice > 0 ? catalogPrice : extractedRate;
    let finalTotal = extractedTotal > 0 ? extractedTotal : roundMoney(finalQty * finalRate);
    let suggestedQty = null;

    if (catalogPrice > 0) {
      const expectedFromExtracted = roundMoney(extractedQty * catalogPrice);
      const hasMathDiffWithCatalog = finalTotal > 0 && Math.abs(expectedFromExtracted - finalTotal) > Math.max(1, finalTotal * 0.01);
      const slipOwnMathMatches = extractedRate > 0 && finalTotal > 0 && Math.abs(roundMoney(extractedQty * extractedRate) - finalTotal) <= Math.max(1, finalTotal * 0.01);
      const slipRateDiffers = extractedRate > 0 && Math.abs(extractedRate - catalogPrice) > 0.5;

      if (hasMathDiffWithCatalog) {
        // If the slip's own qty * rate = total at a clearly different rate (e.g. 13 * 65 = 845 vs catalog 200),
        // treat it as a true PRICE_MISMATCH rather than guessing a decimal quantity.
        if (slipOwnMathMatches && slipRateDiffers) {
          flags.push('PRICE_MISMATCH');
        } else {
          const derived = tryDeriveCleanQuantity(finalTotal, catalogPrice, unit);
          const looksTruncated = derived !== null && (
            isDecimalUnit(unit) ||
            extractedQty === 1 ||
            Math.floor(derived) === Math.floor(extractedQty)
          );

          if (looksTruncated && derived > 0) {
            suggestedQty = derived;
            finalQty = derived;
            flags.push('QTY_DERIVED');
          } else {
            flags.push('PRICE_MISMATCH');
          }
        }
      } else if (slipRateDiffers) {
        flags.push('PRICE_CORRECTED');
      }
    } else if (finalTotal > 0 && finalRate > 0 && Math.abs(roundMoney(finalQty * finalRate) - finalTotal) > 1) {
      flags.push('MATH_MISMATCH');
    }

    return {
      ...item,
      productId: match.id,
      productName: match.name,
      rawExtractedName: rawName,
      hsnCode: match.hsnCode || match.hsn_code || item.hsnCode || '999999',
      taxRate: match.taxRate ?? item.taxRate ?? 5,
      unit,
      quantity: finalQty,
      unitPrice: finalRate,
      lineTotal: finalTotal,
      catalogPrice,
      extractedUnitPrice: extractedRate,
      extractedQuantity: extractedQty,
      suggestedQty,
      matchedVia: matchResult.matchedVia,
      similarity: matchResult.similarity,
      isNewProduct: false,
      flags
    };
  }

  // Unmatched or partial suggestion (< 0.80)
  const cleanedName = matchResult.cleanedName || cleanProductName(rawName) || rawName;
  const unit = item.unit || 'pcs';
  const flags = ['UNMATCHED'];

  let finalRate = extractedRate;
  let finalTotal = extractedTotal;
  if (finalTotal === 0 && finalRate > 0) {
    finalTotal = roundMoney(extractedQty * finalRate);
  } else if (finalRate === 0 && finalTotal > 0 && extractedQty > 0) {
    finalRate = roundMoney(finalTotal / extractedQty);
  } else if (finalTotal > 0 && finalRate > 0 && Math.abs(roundMoney(extractedQty * finalRate) - finalTotal) > Math.max(1, finalTotal * 0.01)) {
    flags.push('MATH_MISMATCH');
  }

  return {
    ...item,
    productId: null,
    productName: cleanedName,
    rawExtractedName: rawName,
    hsnCode: item.hsnCode || item.hsn || '999999',
    taxRate: item.taxRate ?? 5,
    unit,
    quantity: extractedQty,
    unitPrice: finalRate,
    lineTotal: finalTotal,
    catalogPrice: null,
    extractedUnitPrice: extractedRate,
    extractedQuantity: extractedQty,
    suggestedProduct: matchResult.suggestedMatch ? matchResult.bestMatch : null,
    suggestedSimilarity: Math.round((matchResult.similarity || 0) * 100),
    isNewProduct: true,
    flags
  };
};

/**
 * Reconcile an entire extracted Z-report and return summary verification metrics.
 */
export const reconcileScannedReport = (rawReport, catalogProducts = [], aliases = [], isNoiseFn = null) => {
  const rawItems = Array.isArray(rawReport?.items) ? rawReport.items : [];
  const filtered = rawItems.filter(it => {
    const n = (it.productName || it.name || '').trim();
    if (!n) return false;
    if (isNoiseFn && isNoiseFn(n)) return false;
    return true;
  });

  const items = filtered.map(it => reconcileScannedItem(it, catalogProducts, aliases));
  const itemsSum = roundMoney(items.reduce((acc, it) => acc + (parseFloat(it.lineTotal) || 0), 0));
  const totalQty = roundQty(items.reduce((acc, it) => acc + (parseDecimalQty(it.quantity, 0)), 0));
  const grossSales = parseFloat(rawReport?.grossSales) || itemsSum;
  const discount = parseFloat(rawReport?.discount) || 0;
  const netSales = parseFloat(rawReport?.netSales) || Math.max(0, roundMoney(grossSales - discount));

  const cash = parseFloat(rawReport?.paymentBreakdown?.cash) || 0;
  const upi = parseFloat(rawReport?.paymentBreakdown?.upi) || 0;
  const card = parseFloat(rawReport?.paymentBreakdown?.card) || 0;
  const tenderSum = roundMoney(cash + upi + card);

  return {
    ...rawReport,
    items,
    grossSales,
    netSales,
    totalItemsSold: totalQty || parseDecimalQty(rawReport?.totalItemsSold, 0),
    reconciliationSummary: {
      itemsSum,
      grossVariance: roundMoney(grossSales - itemsSum),
      tenderSum,
      tenderVariance: tenderSum > 0 ? roundMoney(netSales - tenderSum) : 0,
      flaggedCount: items.filter(it => it.flags && it.flags.length > 0).length
    }
  };
};

/**
 * Build an actionable historical conflict & data-hygiene audit across catalog & saved Z-reports.
 */
export const buildHistoricalAudit = (products = [], zReports = [], aliases = []) => {
  // 1. Catalog duplicate / word-swap conflicts
  const catalogDuplicates = detectCatalogDuplicates(products).map((dup, idx) => ({
    id: `dup-${dup.product1.id}-${dup.product2.id}`,
    index: idx,
    ...dup
  }));

  const prodById = new Map(products.map(p => [p.id, p]));
  const prodByName = new Map(products.map(p => [normalizeAliasKey(p.name), p]));

  const unlinkedAliases = new Map(); // normalizedRawName -> { rawName, suggestedProduct, occurrences, reportDates }
  const itemFixes = []; // Historical price or truncated decimal-qty fixes

  for (const rep of (zReports || [])) {
    for (const item of (rep.items || [])) {
      const rawName = (item.productName || item.name || '').trim();
      if (!rawName) continue;

      let matchedProd = item.productId ? prodById.get(item.productId) : null;
      let matchResult = null;
      if (!matchedProd) {
        matchedProd = prodByName.get(normalizeAliasKey(rawName)) || null;
      }
      if (!matchedProd) {
        matchResult = findBestCatalogMatch(rawName, products, aliases);
        if (matchResult.bestMatch && matchResult.similarity >= 0.60) {
          const key = normalizeAliasKey(rawName);
          if (!unlinkedAliases.has(key)) {
            unlinkedAliases.set(key, {
              id: `alias-${key}`,
              rawName,
              normalizedName: key,
              targetProduct: matchResult.bestMatch,
              similarity: Math.round(matchResult.similarity * 100),
              matchedVia: matchResult.matchedVia,
              occurrences: 0,
              reportDates: []
            });
          }
          const entry = unlinkedAliases.get(key);
          entry.occurrences += 1;
          if (!entry.reportDates.includes(rep.date)) {
            entry.reportDates.push(rep.date);
          }
          if (matchResult.autoMatch) {
            matchedProd = matchResult.bestMatch;
          }
        }
      }

      if (!matchedProd) continue;

      const catalogPrice = parseFloat(matchedProd.price) || 0;
      const qty = parseDecimalQty(item.quantity ?? item.qty, 1);
      const uPrice = parseFloat(item.unitPrice ?? item.price) || 0;
      const lTotal = parseFloat(item.lineTotal ?? item.total) || 0;
      const unit = matchedProd.unit || item.unit || 'pcs';

      const needsProductIdLink = !item.productId || item.productId !== matchedProd.id;
      const expectedTotal = roundMoney(qty * catalogPrice);
      const hasTotalMismatch = catalogPrice > 0 && lTotal > 0 && Math.abs(expectedTotal - lTotal) > Math.max(1, lTotal * 0.01);
      const hasRateMismatch = catalogPrice > 0 && Math.abs(uPrice - catalogPrice) > 0.5;
      const curTax = item.taxRate !== undefined && item.taxRate !== null ? parseFloat(item.taxRate) : 18;
      const catTax = matchedProd.taxRate !== undefined && matchedProd.taxRate !== null ? parseFloat(matchedProd.taxRate) : 5;
      const hasTaxMismatch = Math.abs(curTax - catTax) > 0.01;

      const derivedQty = catalogPrice > 0 ? tryDeriveCleanQuantity(lTotal, catalogPrice, unit) : null;
      const isTruncatedDecimal = derivedQty !== null && Math.abs(derivedQty - qty) > 0.001;

      if (hasTotalMismatch || hasRateMismatch || isTruncatedDecimal || hasTaxMismatch || needsProductIdLink) {
        // Only surface meaningful anomalies in UI (skip silent productId-only backfill unless something else differs, or bundle cleanly)
        if (hasTotalMismatch || hasRateMismatch || isTruncatedDecimal || hasTaxMismatch) {
          const proposedQty = isTruncatedDecimal ? derivedQty : qty;
          const proposedRate = catalogPrice > 0 ? catalogPrice : uPrice;
          const proposedTotal = lTotal > 0 && isTruncatedDecimal
            ? lTotal
            : roundMoney(proposedQty * proposedRate);

          itemFixes.push({
            id: `fix-${rep.id}-${item.id || rawName}`,
            reportId: rep.id,
            date: rep.date,
            reportNumber: rep.reportNumber,
            itemId: item.id,
            productId: matchedProd.id,
            productName: matchedProd.name,
            rawName,
            unit,
            reason: isTruncatedDecimal
              ? 'TRUNCATED_DECIMAL_QTY'
              : hasRateMismatch
                ? 'PRICE_CONFLICT'
                : 'TAX_CONFLICT',
            before: {
              quantity: qty,
              unitPrice: uPrice,
              lineTotal: lTotal,
              taxRate: curTax
            },
            after: {
              quantity: proposedQty,
              unitPrice: proposedRate,
              lineTotal: isTruncatedDecimal ? lTotal : proposedTotal,
              taxRate: catTax,
              hsnCode: matchedProd.hsnCode || item.hsnCode
            }
          });
        }
      }
    }
  }

  return {
    catalogDuplicates,
    unlinkedAliases: Array.from(unlinkedAliases.values()),
    itemFixes,
    totalIssues: catalogDuplicates.length + unlinkedAliases.size + itemFixes.length
  };
};
