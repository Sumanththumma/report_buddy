/**
 * Product Matcher & OCR Text Normalizer
 * Handles cleaning of computer vision / receipt scan artifacts and provides
 * deterministic alias + fuzzy similarity matching against the authoritative catalog.
 */

export const normalizeAliasKey = (rawName) => {
  if (!rawName || typeof rawName !== 'string') return '';
  return rawName.trim().toLowerCase().replace(/\s+/g, ' ');
};

export const parseDecimalQty = (val, fallback = 1) => {
  if (val === null || val === undefined || val === '') return fallback;
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, ''));
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(num * 1000) / 1000;
};

export const roundQty = (val) => {
  const num = parseFloat(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1000) / 1000;
};

/**
 * Strip embedded SKU / HSN / register codes like "SNS520831", "HSN 5208", "(52081190)"
 * for cleaner fuzzy matching while preserving legitimate product sizes (5kg, 65W, 2x2).
 */
export const stripCatalogNoiseCodes = (rawName) => {
  if (!rawName || typeof rawName !== 'string') return '';
  return rawName
    .replace(/\(?\b(?:HSN|SAC|PLU|SKU)[:\s-]*\d{4,8}\b\)?/gi, '')
    .replace(/\b[A-Z]{2,5}\d{4,}\b/gi, '')
    .replace(/\b\d{6,8}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Standardize and clean product names from OCR/CV anomalies:
 * 1. Collapses spaced letters (e.g. "C O T T O N" -> "COTTON", "T - S H I R T" -> "T-SHIRT")
 * 2. Collapses multi-spaces, tabs, newlines
 * 3. Strips edge punctuation, symbols (*, #, :, ;, ., ,, /, \, !, -, _)
 * 4. Strips trailing receipt noise (e.g. '@499', '1x', '2pcs')
 * 5. Converts to clean Title Case while preserving acronyms and units (e.g. 5kg, 65W, USB-C)
 */
export const cleanProductName = (rawName) => {
  if (!rawName || typeof rawName !== 'string') return '';

  let name = rawName.trim();
  if (!name) return '';

  // 1. Strip stray trailing unit price tags like "@499", "@ 499.00", "Rs. 499"
  name = name.replace(/\s*@\s*\d+(\.\d{1,2})?\s*$/i, '');
  name = name.replace(/\s*(?:rs\.?|inr)\s*\d+(\.\d{1,2})?\s*$/i, '');

  // 2. Strip stray trailing receipt item quantity suffixes like "1x", "(2x)", "1 pcs", "3 pc", "1 unit"
  // (Carefully avoids stripping product size specifications like 5kg, 500g, 1L, 200ml)
  name = name.replace(/\s*\(?\b\d+\s*(?:x|pcs|pc|units?|nos?)\b\)?\s*$/i, '');

  // 3. Strip leading & trailing symbols, numbers, punctuation (*, #, :, ;, ., ,, /, \, !, ~, -, _)
  name = name.replace(/^[\s*#:\;.,\/\\!~_=\-+]+/, '');
  name = name.replace(/[\s*#:\;.,\/\\!~_=\-+]+$/, '');

  // Strip stray leading serial/item numbers (e.g. "1. Cotton T-Shirt", "#01 Cotton", "01- Cotton")
  name = name.replace(/^\d+[\.\)\-:\s]\s*/, '');

  // 4. Collapse spaced letters within words:
  // If words are separated by 2 or more spaces, split by multi-space first to preserve words
  const rawWords = name.includes('  ') ? name.split(/\s{2,}/) : [name];
  const processedWords = rawWords.map(chunk => {
    // Within each chunk, replace single-spaced individual letters: "C O T T O N" -> "COTTON"
    return chunk.replace(/\b([a-zA-Z])\s+([a-zA-Z])(?:\s+([a-zA-Z]))*\b/g, (match) => {
      // If the match consists entirely of single letters separated by single space, collapse it
      const parts = match.split(' ');
      if (parts.every(p => p.length === 1)) {
        return parts.join('');
      }
      return match;
    });
  });
  name = processedWords.join(' ');

  // Handle hyphen spacing like "T - SHIRT", "USB - C"
  name = name.replace(/\bUSB\s*-\s*C\b/gi, 'USB-C');
  name = name.replace(/\b([a-zA-Z])\s*-\s*([a-zA-Z])/g, '$1-$2');

  // Strip again in case leading/trailing symbols were exposed
  name = name.replace(/^[\s*#:\;.,\/\\!~_=\-+]+/, '');
  name = name.replace(/[\s*#:\;.,\/\\!~_=\-+]+$/, '');

  // 5. Collapse all consecutive whitespace to a single space
  name = name.replace(/\s+/g, ' ').trim();
  if (!name) return '';

  // 6. Title Case formatting while preserving known acronyms and size units (5kg, 500g, 65W, 20000mAh)
  const ACRONYMS = new Set(['USB', 'USB-C', 'LED', 'RGB', 'PVC', 'HD', 'HDMI', 'FHD', '4K', 'AC', 'DC', 'GST', 'HSN', 'MRP', 'UPI', 'PLU']);

  const words = name.split(' ');
  const titleCasedWords = words.map(word => {
    if (!word) return '';
    const upper = word.toUpperCase();
    if (ACRONYMS.has(upper)) return upper;

    // Preserve unit specifications with numbers: e.g. "5kg", "500g", "65W", "20000mAh", "1L", "250ml"
    if (/^\d+(?:kg|g|gm|l|ml|w|mah|v|a|m|cm|mm|pcs|inch)$/i.test(word)) {
      return word.replace(/^(\d+)([a-zA-Z]+)$/, (_, num, unit) => {
        const lowerUnit = unit.toLowerCase();
        if (lowerUnit === 'mah') return `${num}mAh`;
        if (lowerUnit === 'w') return `${num}W`;
        if (lowerUnit === 'l') return `${num}L`;
        return `${num}${lowerUnit}`;
      });
    }
    
    // Check hyphenated words like "T-Shirt"
    if (word.includes('-')) {
      return word.split('-').map(part => {
        if (!part) return '';
        const partUpper = part.toUpperCase();
        if (ACRONYMS.has(partUpper)) return partUpper;
        return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
      }).join('-');
    }

    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });

  return titleCasedWords.join(' ').trim();
};

/**
 * Levenshtein distance between two normalized strings
 */
export const levenshteinDistance = (a, b) => {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,      // deletion
        d[i][j - 1] + 1,      // insertion
        d[i - 1][j - 1] + cost // substitution
      );
    }
  }

  return d[m][n];
};

/**
 * Calculate similarity between 0 and 1 using token sorting and Levenshtein distance
 */
export const calculateSimilarity = (str1, str2) => {
  if (!str1 || !str2) return 0;
  
  const norm1 = str1.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
  const norm2 = str2.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();

  if (norm1 === norm2) return 1;
  if (!norm1 || !norm2) return 0;

  // 1. Direct Levenshtein similarity
  const maxLen = Math.max(norm1.length, norm2.length);
  const levDist = levenshteinDistance(norm1, norm2);
  const directSim = Math.max(0, (maxLen - levDist) / maxLen);

  // 2. Token sort similarity (word order independent, e.g. "Polo T-Shirt Cotton" vs "Cotton Polo T-Shirt")
  const tokens1 = norm1.split(' ').sort().join(' ');
  const tokens2 = norm2.split(' ').sort().join(' ');
  const tokenMaxLen = Math.max(tokens1.length, tokens2.length);
  const tokenLevDist = levenshteinDistance(tokens1, tokens2);
  const tokenSim = Math.max(0, (tokenMaxLen - tokenLevDist) / tokenMaxLen);

  // 3. Substring containment bonus (e.g. "Cotton Polo" is fully in "Cotton Polo T-Shirt")
  let containmentBonus = 0;
  if (norm1.includes(norm2) || norm2.includes(norm1)) {
    containmentBonus = 0.15;
  }

  return Math.min(1, Math.max(directSim, tokenSim) + containmentBonus);
};

/**
 * Match a raw OCR product name against saved aliases and catalog products.
 * Returns:
 * {
 *   cleanedName: string,
 *   bestMatch: product | null,
 *   similarity: number (0-1),
 *   autoMatch: boolean (similarity >= 0.80),
 *   suggestedMatch: boolean (similarity >= 0.55 && similarity < 0.80),
 *   matchedVia: 'alias' | 'exact' | 'token_exact' | 'fuzzy' | null
 * }
 */
export const findBestCatalogMatch = (rawName, catalogProducts = [], aliases = []) => {
  const cleaned = cleanProductName(rawName);
  const rawKey = normalizeAliasKey(rawName);
  const cleanedKey = normalizeAliasKey(cleaned);

  if (!cleaned && !rawKey) {
    return {
      cleanedName: '',
      bestMatch: null,
      similarity: 0,
      autoMatch: false,
      suggestedMatch: false,
      matchedVia: null
    };
  }

  // 1. Deterministic Alias Match (highest priority)
  if (Array.isArray(aliases) && aliases.length > 0) {
    const matchedAlias = aliases.find(a => {
      const aKey = normalizeAliasKey(a.normalizedAlias || a.normalized_alias || a.aliasName || a.alias_name);
      return aKey && (aKey === rawKey || aKey === cleanedKey);
    });
    if (matchedAlias) {
      const pid = matchedAlias.productId || matchedAlias.product_id;
      const targetProd = catalogProducts.find(p => p.id === pid);
      if (targetProd) {
        return {
          cleanedName: cleaned || targetProd.name,
          bestMatch: targetProd,
          similarity: 1,
          autoMatch: true,
          suggestedMatch: false,
          matchedVia: 'alias'
        };
      }
    }
  }

  let bestMatch = null;
  let highestSimilarity = 0;
  let matchedVia = null;

  const cleanedLower = cleaned.toLowerCase();
  const stripped = stripCatalogNoiseCodes(cleaned);
  const strippedLower = stripped.toLowerCase();
  const tokenSortedTarget = strippedLower.replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');

  for (const product of catalogProducts) {
    const prodName = product.name || '';
    const prodLower = prodName.toLowerCase().trim();

    // Exact match shortcut
    if (cleanedLower === prodLower || (strippedLower && strippedLower === prodLower)) {
      return {
        cleanedName: cleaned,
        bestMatch: product,
        similarity: 1,
        autoMatch: true,
        suggestedMatch: false,
        matchedVia: 'exact'
      };
    }

    // Token-sorted exact match (e.g. "FALL LAXMI" vs "LAXMI FALL")
    const prodTokens = prodLower.replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');
    if (tokenSortedTarget && prodTokens && tokenSortedTarget === prodTokens) {
      if (0.98 > highestSimilarity) {
        highestSimilarity = 0.98;
        bestMatch = product;
        matchedVia = 'token_exact';
      }
      continue;
    }

    const simDirect = calculateSimilarity(cleaned, prodName);
    const simStripped = stripped && stripped !== cleaned ? calculateSimilarity(stripped, prodName) : 0;
    const sim = Math.max(simDirect, simStripped);

    if (sim > highestSimilarity) {
      highestSimilarity = sim;
      bestMatch = product;
      matchedVia = 'fuzzy';
    }
  }

  return {
    cleanedName: cleaned,
    bestMatch: highestSimilarity >= 0.55 ? bestMatch : null,
    similarity: highestSimilarity,
    autoMatch: highestSimilarity >= 0.80,
    suggestedMatch: highestSimilarity >= 0.55 && highestSimilarity < 0.80,
    matchedVia: highestSimilarity >= 0.55 ? matchedVia : null
  };
};

/**
 * Scan the catalog to detect pairs of duplicate or word-swapped products (similarity >= 0.70)
 */
export const detectCatalogDuplicates = (catalogProducts = []) => {
  if (!Array.isArray(catalogProducts) || catalogProducts.length < 2) {
    return [];
  }

  const duplicates = [];
  const seenPairs = new Set();

  for (let i = 0; i < catalogProducts.length; i++) {
    for (let j = i + 1; j < catalogProducts.length; j++) {
      const p1 = catalogProducts[i];
      const p2 = catalogProducts[j];

      const name1 = (p1.name || '').trim();
      const name2 = (p2.name || '').trim();
      if (!name1 || !name2) continue;

      const t1 = name1.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');
      const t2 = name2.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');
      const isWordSwap = Boolean(t1 && t1 === t2);

      const sim = isWordSwap ? 0.98 : calculateSimilarity(name1, name2);
      if (sim >= 0.70) {
        const pairKey = [p1.id, p2.id].sort().join(':::');
        if (!seenPairs.has(pairKey)) {
          seenPairs.add(pairKey);
          duplicates.push({
            product1: p1,
            product2: p2,
            similarity: Math.round(sim * 100),
            conflictType: name1.toLowerCase() === name2.toLowerCase()
              ? 'EXACT_DUP'
              : isWordSwap
                ? 'WORD_SWAP'
                : 'SIMILAR',
            priceDiff: Math.abs((parseFloat(p1.price) || 0) - (parseFloat(p2.price) || 0)) > 0.01,
            taxDiff: (parseFloat(p1.taxRate) || 0) !== (parseFloat(p2.taxRate) || 0),
            hsnDiff: (p1.hsnCode || '') !== (p2.hsnCode || '')
          });
        }
      }
    }
  }

  return duplicates.sort((a, b) => b.similarity - a.similarity);
};
