import db, { initDatabase } from './database.js';
import { supabase, isSupabaseEnabled } from './supabase.js';
import bcrypt from 'bcryptjs';
import {
  normalizeAliasKey,
  parseDecimalQty,
  roundQty
} from '../src/utils/productMatcher.js';
import {
  buildHistoricalAudit,
  roundMoney
} from '../src/utils/reconciliation.js';

const formatZReportItem = (i) => {
  const qty = parseDecimalQty(i.quantity ?? i.qty, 1);
  return {
    id: i.id,
    productId: i.product_id || null,
    name: i.product_name,
    productName: i.product_name,
    hsn: i.hsn_code,
    hsnCode: i.hsn_code,
    quantity: qty,
    qty,
    unit: i.unit || 'pcs',
    price: parseFloat(i.unit_price) || 0,
    unitPrice: parseFloat(i.unit_price) || 0,
    total: parseFloat(i.line_total) || 0,
    lineTotal: parseFloat(i.line_total) || 0,
    taxRate: i.tax_rate !== undefined && i.tax_rate !== null ? parseFloat(i.tax_rate) : 18
  };
};

const formatZReportRow = (r, items = []) => ({
  id: r.id,
  date: r.date,
  reportNumber: r.report_number,
  closingTime: r.closing_time,
  storeName: r.store_name,
  registerId: r.register_id,
  grossSales: parseFloat(r.gross_sales) || 0,
  netSales: parseFloat(r.net_sales) || 0,
  discount: parseFloat(r.discount) || 0,
  taxTotal: parseFloat(r.tax_total) || 0,
  totalItemsSold: roundQty(parseFloat(r.total_items_sold) || 0),
  paymentBreakdown: {
    cash: parseFloat(r.payment_cash) || 0,
    upi: parseFloat(r.payment_upi) || 0,
    card: parseFloat(r.payment_card) || 0
  },
  rawImageUrl: r.raw_image_url,
  notes: r.notes,
  items: (items || []).map(formatZReportItem)
});

export const isCloudDatabase = () => isSupabaseEnabled();

const isMissingSchemaError = (err) => {
  if (!err) return false;
  const code = err.code || '';
  const msg = err.message || '';
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    code === '42703' ||
    /schema cache|does not exist|could not find the table|could not find the '.*' column/i.test(msg)
  );
};

const isIntegerTypeError = (err) => {
  if (!err) return false;
  return err.code === '22P02' || /invalid input syntax for type integer/i.test(err.message || '');
};

const SUPABASE_MIGRATION_HINT =
  'Your Supabase database needs the latest schema migration (NUMERIC quantities, product_id & product_aliases). Run the migration SQL from supabase_schema.sql in your Supabase SQL Editor.';

export const getDbEngineName = () => {
  return isSupabaseEnabled()
    ? 'Supabase Cloud PostgreSQL (Multi-Device Persistent)'
    : 'SQLite WAL (Local Database)';
};

// -------------------------------------------------------------
// USER OPERATIONS
// -------------------------------------------------------------

export const getUserByEmail = async (email) => {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (error) throw error;
    return data;
  } else {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  }
};

const USER_PUBLIC_COLUMNS = 'id, email, shop_name, owner_name, store_category, tagline, logo_icon, theme_color, phone, address, receipt_footer, gstin, currency, role, gemini_api_key, gemini_preferred_model, dark_mode, bank_name, bank_account_no, bank_ifsc, bank_branch, upi_id, invoice_terms, invoice_prefix, created_at';

export const getUserById = async (id) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('users')
      .select(USER_PUBLIC_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  } else {
    return db.prepare(`
      SELECT ${USER_PUBLIC_COLUMNS}
      FROM users WHERE id = ?
    `).get(id);
  }
};

export const createUser = async (userData) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('users')
      .insert([userData])
      .select(USER_PUBLIC_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  } else {
    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, shop_name, owner_name, store_category,
        tagline, logo_icon, theme_color, phone, address, receipt_footer,
        gstin, currency, role, gemini_api_key, gemini_preferred_model, dark_mode
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userData.id,
      userData.email,
      userData.password_hash,
      userData.shop_name,
      userData.owner_name || null,
      userData.store_category || 'General Retail',
      userData.tagline || 'Your neighborhood retail shop',
      userData.logo_icon || 'Store',
      userData.theme_color || 'indigo',
      userData.phone || null,
      userData.address || null,
      userData.receipt_footer || 'Thank you for shopping with us! Please visit again.',
      userData.gstin || null,
      userData.currency || '₹',
      userData.role || 'owner',
      userData.gemini_api_key || null,
      userData.gemini_preferred_model || 'gemini-2.0-flash',
      userData.dark_mode ?? 1
    );

    return getUserById(userData.id);
  }
};

export const updateUserProfile = async (id, updates) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .select(USER_PUBLIC_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  } else {
    db.prepare(`
      UPDATE users
      SET shop_name = COALESCE(?, shop_name),
          owner_name = COALESCE(?, owner_name),
          store_category = COALESCE(?, store_category),
          tagline = COALESCE(?, tagline),
          logo_icon = COALESCE(?, logo_icon),
          theme_color = COALESCE(?, theme_color),
          phone = COALESCE(?, phone),
          address = COALESCE(?, address),
          receipt_footer = COALESCE(?, receipt_footer),
          gstin = COALESCE(?, gstin),
          currency = COALESCE(?, currency),
          gemini_api_key = COALESCE(?, gemini_api_key),
          gemini_preferred_model = COALESCE(?, gemini_preferred_model),
          dark_mode = COALESCE(?, dark_mode),
          bank_name = COALESCE(?, bank_name),
          bank_account_no = COALESCE(?, bank_account_no),
          bank_ifsc = COALESCE(?, bank_ifsc),
          bank_branch = COALESCE(?, bank_branch),
          upi_id = COALESCE(?, upi_id),
          invoice_terms = COALESCE(?, invoice_terms),
          invoice_prefix = COALESCE(?, invoice_prefix)
      WHERE id = ?
    `).run(
      updates.shop_name,
      updates.owner_name,
      updates.store_category,
      updates.tagline,
      updates.logo_icon,
      updates.theme_color,
      updates.phone,
      updates.address,
      updates.receipt_footer,
      updates.gstin,
      updates.currency,
      updates.gemini_api_key,
      updates.gemini_preferred_model,
      updates.dark_mode,
      updates.bank_name ?? null,
      updates.bank_account_no ?? null,
      updates.bank_ifsc ?? null,
      updates.bank_branch ?? null,
      updates.upi_id ?? null,
      updates.invoice_terms ?? null,
      updates.invoice_prefix ?? null,
      id
    );

    return getUserById(id);
  }
};

// -------------------------------------------------------------
// PRODUCTS OPERATIONS
// -------------------------------------------------------------

const getRawProducts = async (userId) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('user_id', userId)
      .order('name', { ascending: true });
    if (error) throw error;
    return (data || []).map(p => ({
      id: p.id,
      userId: p.user_id,
      name: p.name,
      hsnCode: p.hsn_code,
      price: parseFloat(p.price) || 0,
      costPrice: parseFloat(p.cost_price) || 0,
      taxRate: parseFloat(p.tax_rate) || 18,
      unit: p.unit || 'pcs',
      category: p.category || 'General',
      stock: parseInt(p.stock) || 0,
      createdAt: p.created_at,
      updatedAt: p.updated_at
    }));
  } else {
    return db.prepare('SELECT * FROM products WHERE user_id = ? ORDER BY name ASC')
      .all(userId)
      .map(p => ({
        id: p.id,
        userId: p.user_id,
        name: p.name,
        hsnCode: p.hsn_code,
        price: p.price,
        costPrice: p.cost_price,
        taxRate: p.tax_rate,
        unit: p.unit,
        category: p.category,
        stock: p.stock,
        createdAt: p.created_at,
        updatedAt: p.updated_at
      }));
  }
};

export const getProducts = async (userId) => {
  return getRawProducts(userId);
};

export const createProduct = async (productData) => {
  if (isSupabaseEnabled()) {
    const row = {
      id: productData.id,
      user_id: productData.userId,
      name: productData.name.trim(),
      hsn_code: productData.hsnCode || '999999',
      price: parseFloat(productData.price) || 0,
      cost_price: parseFloat(productData.costPrice) || 0,
      tax_rate: parseFloat(productData.taxRate) || 18,
      unit: productData.unit || 'pcs',
      category: productData.category || 'General',
      stock: parseInt(productData.stock) || 0
    };
    const { data, error } = await supabase.from('products').insert([row]).select().single();
    if (error) throw error;
    return {
      id: data.id,
      name: data.name,
      hsnCode: data.hsn_code,
      price: parseFloat(data.price),
      costPrice: parseFloat(data.cost_price),
      taxRate: parseFloat(data.tax_rate),
      unit: data.unit,
      category: data.category,
      stock: data.stock
    };
  } else {
    db.prepare(`
      INSERT INTO products (id, user_id, name, hsn_code, price, cost_price, tax_rate, unit, category, stock)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      productData.id,
      productData.userId,
      productData.name.trim(),
      productData.hsnCode || '999999',
      parseFloat(productData.price) || 0,
      parseFloat(productData.costPrice) || 0,
      parseFloat(productData.taxRate) || 18,
      productData.unit || 'pcs',
      productData.category || 'General',
      parseInt(productData.stock) || 0
    );

    return productData;
  }
};

export const updateProduct = async (id, userId, updates) => {
  if (isSupabaseEnabled()) {
    const row = {
      name: updates.name,
      hsn_code: updates.hsnCode,
      price: updates.price,
      cost_price: updates.costPrice,
      tax_rate: updates.taxRate,
      unit: updates.unit,
      category: updates.category,
      stock: updates.stock,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await supabase
      .from('products')
      .update(row)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    return data;
  } else {
    db.prepare(`
      UPDATE products
      SET name = ?, hsn_code = ?, price = ?, cost_price = ?, tax_rate = ?, unit = ?, category = ?, stock = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `).run(
      updates.name,
      updates.hsnCode,
      updates.price,
      updates.costPrice,
      updates.taxRate,
      updates.unit,
      updates.category,
      updates.stock,
      id,
      userId
    );
    return { id, ...updates };
  }
};

export const deleteProduct = async (id, userId) => {
  if (isSupabaseEnabled()) {
    const { error } = await supabase.from('products').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  } else {
    db.prepare('DELETE FROM products WHERE id = ? AND user_id = ?').run(id, userId);
  }
};

export const mergeProducts = async (userId, sourceProductId, targetProductId, options = {}) => {
  if (!userId || !sourceProductId || !targetProductId) {
    throw new Error('User ID, source product ID, and target product ID are required');
  }
  if (sourceProductId === targetProductId) {
    throw new Error('Cannot merge a product into itself');
  }

  if (isSupabaseEnabled()) {
    // 1. Fetch both products
    const { data: prods, error: fetchErr } = await supabase
      .from('products')
      .select('*')
      .eq('user_id', userId)
      .in('id', [sourceProductId, targetProductId]);
    if (fetchErr) throw fetchErr;

    const source = (prods || []).find(p => p.id === sourceProductId);
    const target = (prods || []).find(p => p.id === targetProductId);
    if (!source || !target) {
      throw new Error('One or both products not found');
    }

    // 2. Resolve attributes and combined stock
    const combinedStock = (options.combineStock !== false)
      ? ((parseInt(target.stock, 10) || 0) + (parseInt(source.stock, 10) || 0))
      : (parseInt(target.stock, 10) || 0);

    const updatedTargetFields = {
      name: options.name || target.name,
      hsn_code: options.hsnCode || target.hsn_code,
      price: options.price !== undefined ? parseFloat(options.price) : target.price,
      cost_price: options.costPrice !== undefined ? parseFloat(options.costPrice) : target.cost_price,
      tax_rate: options.taxRate !== undefined ? parseFloat(options.taxRate) : target.tax_rate,
      unit: options.unit || target.unit,
      category: options.category || target.category,
      stock: combinedStock,
      updated_at: new Date().toISOString()
    };

    // Update target product in Supabase
    const { error: updErr } = await supabase
      .from('products')
      .update(updatedTargetFields)
      .eq('id', targetProductId)
      .eq('user_id', userId);
    if (updErr) throw updErr;

    // 3. Find historical sales items referencing source name
    const { data: sourceItems, error: itemsErr } = await supabase
      .from('z_report_items')
      .select('*')
      .eq('user_id', userId)
      .ilike('product_name', source.name.trim());
    if (itemsErr) throw itemsErr;

    const affectedReportIds = Array.from(new Set((sourceItems || []).map(i => i.z_report_id)));

    // Reassign all source items to target product id, name, HSN, and tax rate
    if (sourceItems && sourceItems.length > 0) {
      const { error: updItemsErr } = await supabase
        .from('z_report_items')
        .update({
          product_id: targetProductId,
          product_name: updatedTargetFields.name,
          hsn_code: updatedTargetFields.hsn_code,
          tax_rate: updatedTargetFields.tax_rate
        })
        .eq('user_id', userId)
        .ilike('product_name', source.name.trim());
      if (updItemsErr && isMissingSchemaError(updItemsErr)) {
        await supabase
          .from('z_report_items')
          .update({
            product_name: updatedTargetFields.name,
            hsn_code: updatedTargetFields.hsn_code,
            tax_rate: updatedTargetFields.tax_rate
          })
          .eq('user_id', userId)
          .ilike('product_name', source.name.trim());
      } else if (updItemsErr) {
        throw updItemsErr;
      }
    }

    // Consolidate same-day line items in affected reports
    for (const repId of affectedReportIds) {
      const { data: repItems } = await supabase
        .from('z_report_items')
        .select('*')
        .eq('z_report_id', repId)
        .ilike('product_name', updatedTargetFields.name.trim());

      if (repItems && repItems.length > 1) {
        const first = repItems[0];
        const remaining = repItems.slice(1);
        const totalQty = roundQty(repItems.reduce((acc, it) => acc + parseDecimalQty(it.quantity, 1), 0));
        const totalVal = roundMoney(repItems.reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0));

        const { error: consErr } = await supabase
          .from('z_report_items')
          .update({
            product_id: targetProductId,
            quantity: totalQty,
            line_total: totalVal,
            unit_price: totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : first.unit_price
          })
          .eq('id', first.id);
        if (consErr && isMissingSchemaError(consErr)) {
          await supabase
            .from('z_report_items')
            .update({
              quantity: totalQty,
              line_total: totalVal,
              unit_price: totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : first.unit_price
            })
            .eq('id', first.id);
        } else if (consErr && isIntegerTypeError(consErr)) {
          throw new Error(SUPABASE_MIGRATION_HINT);
        } else if (consErr) {
          throw consErr;
        }

        const idsToDelete = remaining.map(r => r.id);
        await supabase
          .from('z_report_items')
          .delete()
          .in('id', idsToDelete);
      }
    }

    // Persist alias so future scans of source name resolve automatically
    await upsertProductAlias(userId, targetProductId, source.name);

    // Reassign any existing aliases pointing to sourceProductId (skip safely if Supabase table not yet created)
    const { error: aliasUpdErr } = await supabase
      .from('product_aliases')
      .update({ product_id: targetProductId })
      .eq('user_id', userId)
      .eq('product_id', sourceProductId);
    if (aliasUpdErr && !isMissingSchemaError(aliasUpdErr)) {
      console.warn('Supabase alias reassignment warning:', aliasUpdErr.message);
    }
    try {
      db.prepare('UPDATE product_aliases SET product_id = ? WHERE user_id = ? AND product_id = ?')
        .run(targetProductId, userId, sourceProductId);
    } catch {}

    // 4. Delete source product
    await supabase.from('products').delete().eq('id', sourceProductId).eq('user_id', userId);

    return {
      success: true,
      targetProduct: { id: targetProductId, userId, ...updatedTargetFields },
      affectedReportsCount: affectedReportIds.length,
      affectedItemsCount: (sourceItems || []).length
    };
  } else {
    // SQLite implementation
    const target = db.prepare('SELECT * FROM products WHERE id = ? AND user_id = ?').get(targetProductId, userId);
    const source = db.prepare('SELECT * FROM products WHERE id = ? AND user_id = ?').get(sourceProductId, userId);

    if (!target || !source) {
      throw new Error('One or both products not found');
    }

    const combinedStock = (options.combineStock !== false)
      ? ((parseInt(target.stock, 10) || 0) + (parseInt(source.stock, 10) || 0))
      : (parseInt(target.stock, 10) || 0);

    const finalName = options.name || target.name;
    const finalHsn = options.hsnCode || target.hsn_code;
    const finalPrice = options.price !== undefined ? parseFloat(options.price) : target.price;
    const finalCost = options.costPrice !== undefined ? parseFloat(options.costPrice) : target.cost_price;
    const finalTax = options.taxRate !== undefined ? parseFloat(options.taxRate) : target.tax_rate;
    const finalUnit = options.unit || target.unit;
    const finalCat = options.category || target.category;

    // 1. Update target product
    db.prepare(`
      UPDATE products
      SET name = ?, hsn_code = ?, price = ?, cost_price = ?, tax_rate = ?, unit = ?, category = ?, stock = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `).run(
      finalName,
      finalHsn,
      finalPrice,
      finalCost,
      finalTax,
      finalUnit,
      finalCat,
      combinedStock,
      targetProductId,
      userId
    );

    // 2. Find historical sales items referencing source name
    const sourceItems = db.prepare(`
      SELECT * FROM z_report_items 
      WHERE user_id = ? AND LOWER(TRIM(product_name)) = LOWER(TRIM(?))
    `).all(userId, source.name);

    const affectedReportIds = Array.from(new Set(sourceItems.map(i => i.z_report_id)));

    // Reassign all source items
    db.prepare(`
      UPDATE z_report_items
      SET product_id = ?, product_name = ?, hsn_code = ?, tax_rate = ?
      WHERE user_id = ? AND (product_id = ? OR LOWER(TRIM(product_name)) = LOWER(TRIM(?)))
    `).run(targetProductId, finalName, finalHsn, finalTax, userId, sourceProductId, source.name);

    // Consolidate same-day line items
    for (const repId of affectedReportIds) {
      const repItems = db.prepare(`
        SELECT * FROM z_report_items
        WHERE z_report_id = ? AND (product_id = ? OR LOWER(TRIM(product_name)) = LOWER(TRIM(?)))
      `).all(repId, targetProductId, finalName);

      if (repItems.length > 1) {
        const first = repItems[0];
        const remaining = repItems.slice(1);
        const totalQty = roundQty(repItems.reduce((acc, it) => acc + parseDecimalQty(it.quantity, 1), 0));
        const totalVal = roundMoney(repItems.reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0));
        const resolvedUnitPrice = totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : first.unit_price;

        db.prepare(`
          UPDATE z_report_items
          SET product_id = ?, quantity = ?, line_total = ?, unit_price = ?
          WHERE id = ?
        `).run(targetProductId, totalQty, totalVal, resolvedUnitPrice, first.id);

        for (const rem of remaining) {
          db.prepare('DELETE FROM z_report_items WHERE id = ?').run(rem.id);
        }
      }
    }

    // Reassign aliases pointing to source & save source name as alias
    db.prepare('UPDATE product_aliases SET product_id = ? WHERE user_id = ? AND product_id = ?')
      .run(targetProductId, userId, sourceProductId);
    await upsertProductAlias(userId, targetProductId, source.name);

    // 3. Delete source product
    db.prepare('DELETE FROM products WHERE id = ? AND user_id = ?').run(sourceProductId, userId);

    return {
      success: true,
      targetProduct: {
        id: targetProductId,
        userId,
        name: finalName,
        hsnCode: finalHsn,
        price: finalPrice,
        costPrice: finalCost,
        taxRate: finalTax,
        unit: finalUnit,
        category: finalCat,
        stock: combinedStock
      },
      affectedReportsCount: affectedReportIds.length,
      affectedItemsCount: sourceItems.length
    };
  }
};

// -------------------------------------------------------------
// Z-REPORTS OPERATIONS
// -------------------------------------------------------------

export const getZReports = async (userId, month = null, limit = 100) => {
  const parsedLimit = parseInt(limit, 10) || 100;
  const isMonthFilter = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month.trim());

  if (isSupabaseEnabled()) {
    let query = supabase
      .from('z_reports')
      .select('*')
      .eq('user_id', userId);

    if (isMonthFilter) {
      const cleanMonth = month.trim();
      const startOfMonth = `${cleanMonth}-01`;
      const [year, m] = cleanMonth.split('-').map(Number);
      const lastDay = new Date(year, m, 0).getDate();
      const endOfMonth = `${cleanMonth}-${String(lastDay).padStart(2, '0')}`;
      query = query.gte('date', startOfMonth).lte('date', endOfMonth);
    }

    const { data: reports, error: repErr } = await query
      .order('date', { ascending: false })
      .limit(parsedLimit);
    if (repErr) {
      if (isIntegerTypeError(repErr)) throw new Error(SUPABASE_MIGRATION_HINT);
      throw repErr;
    }

    const reportIds = (reports || []).map(r => r.id);
    let items = [];
    if (reportIds.length > 0) {
      const { data: itemData, error: itemErr } = await supabase
        .from('z_report_items')
        .select('*')
        .in('z_report_id', reportIds);
      if (itemErr) throw itemErr;
      items = itemData || [];
    }

    return (reports || []).map(r =>
      formatZReportRow(r, items.filter(i => i.z_report_id === r.id))
    );
  } else {
    let reports;
    if (isMonthFilter) {
      reports = db.prepare(`
        SELECT * FROM z_reports 
        WHERE user_id = ? AND date LIKE ? 
        ORDER BY date DESC 
        LIMIT ?
      `).all(userId, `${month.trim()}%`, parsedLimit);
    } else {
      reports = db.prepare(`
        SELECT * FROM z_reports 
        WHERE user_id = ? 
        ORDER BY date DESC 
        LIMIT ?
      `).all(userId, parsedLimit);
    }

    const getItems = db.prepare('SELECT * FROM z_report_items WHERE z_report_id = ?');

    return (reports || []).map(r => formatZReportRow(r, getItems.all(r.id)));
  }
};

export const getZReportByDate = async (userId, date) => {
  if (isSupabaseEnabled()) {
    const { data: reports, error } = await supabase
      .from('z_reports')
      .select('*')
      .eq('user_id', userId)
      .eq('date', date)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw error;
    if (!reports || reports.length === 0) return null;
    const report = reports[0];

    const { data: items, error: itemErr } = await supabase
      .from('z_report_items')
      .select('*')
      .eq('z_report_id', report.id);
    if (itemErr) throw itemErr;

    return formatZReportRow(report, items || []);
  } else {
    const r = db.prepare('SELECT * FROM z_reports WHERE user_id = ? AND date = ?').get(userId, date);
    if (!r) return null;
    const items = db.prepare('SELECT * FROM z_report_items WHERE z_report_id = ?').all(r.id);
    return formatZReportRow(r, items);
  }
};

const RECEIPT_NOISE_TERMS = new Set([
  'subtotal', 'sub total', 'total', 'grand total', 'net total', 'gross total',
  'gross sales', 'net sales', 'net amount', 'total sales', 'total amount',
  'cash', 'upi', 'card', 'change', 'discount', 'gst', 'tax', 'cgst', 'sgst', 'igst',
  'vat', 'round off', 'round', 'balance', 'items', 'item count', 'tender',
  'taxable', 'bill no', 'invoice', 'thank you', 'date', 'time', 'plu',
  'dept', 'department', 'void', 'refund', 'no sale', 'pos', 'register',
  'summary', 'report', 'operator', 'cashier', 'terminal', 'customer', 'item', 'credit', 'debit'
]);

const isNoiseName = (name) => {
  if (!name || typeof name !== 'string') return true;
  const clean = name.trim().toLowerCase();
  if (clean.length < 2) return true;
  if (RECEIPT_NOISE_TERMS.has(clean)) return true;
  return Array.from(RECEIPT_NOISE_TERMS).some(term => {
    const regex = new RegExp(`^${term}$|^${term}\\s+|\\s+${term}$`, 'i');
    return regex.test(clean);
  });
};

export const createZReport = async (reportData, items = [], newProducts = []) => {
  const configuredProducts = (newProducts && newProducts.length > 0)
    ? newProducts
    : (reportData.newProducts || []);

  const targetDate = reportData.date || new Date().toISOString().split('T')[0];
  let reportId = reportData.id || `z-${targetDate}-${Date.now().toString().slice(-4)}`;

  // Persist any explicit aliases provided during review
  if (Array.isArray(reportData.aliasesToSave)) {
    for (const al of reportData.aliasesToSave) {
      if (al?.productId && al?.aliasName) {
        await upsertProductAlias(reportData.userId, al.productId, al.aliasName);
      }
    }
  }

  let workingItems = [...(items || [])];
  let paymentCash = parseFloat(reportData.paymentBreakdown?.cash ?? reportData.paymentCash) || 0;
  let paymentUpi = parseFloat(reportData.paymentBreakdown?.upi ?? reportData.paymentUpi) || 0;
  let paymentCard = parseFloat(reportData.paymentBreakdown?.card ?? reportData.paymentCard) || 0;
  let grossSales = parseFloat(reportData.grossSales) || 0;
  let netSales = parseFloat(reportData.netSales) || 0;
  let discount = parseFloat(reportData.discount) || 0;
  let taxTotal = parseFloat(reportData.taxTotal) || 0;
  let reportNumber = reportData.reportNumber || 'Z-Report';

  const aliases = await getProductAliases(reportData.userId);
  const aliasMap = new Map(aliases.map(a => [a.normalizedAlias, a.productId]));

  // Preload catalog lookup so mergeMode resolves product_id consistently between existing and incoming lines
  let catalogRows = [];
  if (isSupabaseEnabled()) {
    const { data } = await supabase
      .from('products')
      .select('id, name, price, stock, hsn_code, category, unit, tax_rate')
      .eq('user_id', reportData.userId);
    catalogRows = data || [];
  } else {
    catalogRows = db.prepare('SELECT id, name, price, stock, hsn_code, category, unit, tax_rate FROM products WHERE user_id = ?').all(reportData.userId);
  }
  const catalogByNamePre = new Map();
  const catalogByIdPre = new Map();
  catalogRows.forEach(p => {
    catalogByNamePre.set(normalizeAliasKey(p.name), p);
    catalogByIdPre.set(p.id, p);
  });

  // Same-date merge mode: combine incoming slip/bill into existing day's Z-Report
  if (reportData.mergeMode === 'merge') {
    const existing = await getZReportByDate(reportData.userId, targetDate);
    if (existing) {
      reportId = existing.id;
      reportNumber = existing.reportNumber || reportNumber;
      paymentCash = roundMoney((existing.paymentBreakdown?.cash || 0) + paymentCash);
      paymentUpi = roundMoney((existing.paymentBreakdown?.upi || 0) + paymentUpi);
      paymentCard = roundMoney((existing.paymentBreakdown?.card || 0) + paymentCard);
      grossSales = roundMoney((existing.grossSales || 0) + grossSales);
      discount = roundMoney((existing.discount || 0) + discount);
      netSales = roundMoney((existing.netSales || 0) + netSales);
      taxTotal = roundMoney((existing.taxTotal || 0) + taxTotal);

      const mergedMap = new Map();
      const pushMerged = (it) => {
        const normName = normalizeAliasKey(it.productName || it.name);
        const resolvedId = it.productId || aliasMap.get(normName) || catalogByNamePre.get(normName)?.id || null;
        const key = resolvedId ? `id:${resolvedId}` : `name:${normName}`;
        if (!key || key === 'name:') return;
        const qty = parseDecimalQty(it.quantity ?? it.qty, 1);
        const lTotal = parseFloat(it.lineTotal ?? it.total) || 0;
        const uPrice = parseFloat(it.unitPrice ?? it.price) || 0;

        if (!mergedMap.has(key)) {
          mergedMap.set(key, {
            ...it,
            productId: resolvedId,
            quantity: qty,
            unitPrice: uPrice,
            lineTotal: lTotal
          });
        } else {
          const cur = mergedMap.get(key);
          const nextQty = roundQty(cur.quantity + qty);
          const nextTotal = roundMoney(cur.lineTotal + lTotal);
          const samePrice = Math.abs((cur.unitPrice || 0) - uPrice) < 0.01;
          mergedMap.set(key, {
            ...cur,
            productId: resolvedId || cur.productId,
            quantity: nextQty,
            lineTotal: nextTotal,
            unitPrice: samePrice ? cur.unitPrice : (nextQty > 0 ? roundMoney(nextTotal / nextQty) : cur.unitPrice)
          });
        }
      };

      (existing.items || []).forEach(pushMerged);
      workingItems.forEach(pushMerged);
      workingItems = Array.from(mergedMap.values());
    }
  }

  const computedItemQty = roundQty(workingItems.reduce((acc, i) => acc + parseDecimalQty(i.quantity ?? i.qty, 1), 0));
  const totalItemsSold = reportData.mergeMode === 'merge'
    ? computedItemQty
    : (parseDecimalQty(reportData.totalItemsSold, 0) || computedItemQty);

  if (isSupabaseEnabled()) {
    // 1. Atomically purge any existing report and items for this date OR with this ID to prevent unique constraint collision
    const { data: dateReps } = await supabase
      .from('z_reports')
      .select('id')
      .eq('user_id', reportData.userId)
      .eq('date', targetDate);

    const purgeSet = new Set();
    (dateReps || []).forEach(r => purgeSet.add(r.id));
    if (reportId) purgeSet.add(reportId);

    const idsToPurge = Array.from(purgeSet);
    if (idsToPurge.length > 0) {
      await supabase.from('z_report_items').delete().in('z_report_id', idsToPurge);
      await supabase.from('z_reports').delete().in('id', idsToPurge);
    }
    await supabase.from('z_reports').delete().eq('user_id', reportData.userId).eq('date', targetDate);

    try {
      db.prepare('DELETE FROM z_reports_trash WHERE user_id = ? AND date = ?').run(reportData.userId, targetDate);
    } catch (e) {}

    // 2. Insert fresh report record
    const { error: repErr } = await supabase.from('z_reports').insert([{
      id: reportId,
      user_id: reportData.userId,
      date: targetDate,
      report_number: reportNumber,
      closing_time: reportData.closingTime || '21:30',
      store_name: reportData.storeName || 'Retail Store',
      register_id: reportData.registerId || 'REG-01',
      gross_sales: grossSales,
      net_sales: netSales,
      discount: discount,
      tax_total: taxTotal,
      total_items_sold: totalItemsSold,
      payment_cash: paymentCash,
      payment_upi: paymentUpi,
      payment_card: paymentCard,
      raw_image_url: reportData.rawImageUrl || null,
      notes: reportData.notes || null
    }]);
    if (repErr) {
      if (isIntegerTypeError(repErr)) throw new Error(SUPABASE_MIGRATION_HINT);
      throw repErr;
    }

    // 3. Fetch existing catalog products to uphold the Holy Grail principle
    const { data: existingProds } = await supabase
      .from('products')
      .select('id, name, price, stock, hsn_code, category, unit, tax_rate')
      .eq('user_id', reportData.userId);

    const prodMap = new Map();
    const prodById = new Map();
    (existingProds || []).forEach(p => {
      prodMap.set((p.name || '').toLowerCase().trim(), p);
      prodById.set(p.id, p);
    });

    // 4. Process user-reviewed / manually categorized new products first so new items can link product_id
    if (configuredProducts.length > 0) {
      for (const prod of configuredProducts) {
        if (prod.addToCatalog === false || prod.action === 'merge') continue;
        const prodName = (prod.name || prod.productName || '').trim();
        if (!prodName || isNoiseName(prodName)) continue;
        const key = prodName.toLowerCase();
        if (prodMap.has(key)) continue;

        const uPrice = parseFloat(prod.price || prod.unitPrice) || 0;
        const cPrice = parseFloat(prod.costPrice) || Math.round(uPrice * 0.7);
        const hsn = prod.hsnCode || prod.hsn || '999999';
        const tax = prod.taxRate !== undefined && prod.taxRate !== null ? parseFloat(prod.taxRate) : 5;
        const unit = prod.unit || 'pcs';
        const category = (prod.category || 'General').trim();
        const stock = parseInt(prod.stock, 10) || 50;

        const newProdId = prod.id && !prod.id.startsWith('new-prod-')
          ? prod.id
          : `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        await supabase.from('products').insert([{
          id: newProdId,
          user_id: reportData.userId,
          name: prodName,
          hsn_code: hsn,
          price: uPrice,
          cost_price: cPrice,
          tax_rate: tax,
          unit,
          category,
          stock
        }]);
        const newProdObj = { id: newProdId, name: prodName, price: uPrice, hsn_code: hsn, category, unit, tax_rate: tax };
        prodMap.set(key, newProdObj);
        prodById.set(newProdId, newProdObj);
      }
    }

    // 5. Insert line items with product_id and decimal quantities
    if (workingItems.length > 0) {
      const formattedItems = workingItems.map((i, idx) => {
        const rawName = (i.productName || i.name || '').trim();
        const key = normalizeAliasKey(rawName);
        const aliasTargetId = aliasMap.get(key);
        const catalogMatch = (i.productId && prodById.get(i.productId)) ||
          (aliasTargetId && prodById.get(aliasTargetId)) ||
          prodMap.get(key);

        const resolvedProductId = catalogMatch?.id || i.productId || null;
        const resolvedName = catalogMatch ? catalogMatch.name : (rawName || 'Item');
        const resolvedHsn = catalogMatch?.hsn_code || i.hsnCode || i.hsn || '999999';
        const resolvedTax = catalogMatch?.tax_rate ?? (i.taxRate !== undefined && i.taxRate !== null ? parseFloat(i.taxRate) : 18);
        const resolvedUnit = catalogMatch?.unit || i.unit || 'pcs';

        return {
          id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 9)}`,
          z_report_id: reportId,
          user_id: reportData.userId,
          product_id: resolvedProductId,
          product_name: resolvedName,
          hsn_code: resolvedHsn,
          quantity: parseDecimalQty(i.quantity ?? i.qty, 1),
          unit: resolvedUnit,
          unit_price: parseFloat(i.unitPrice ?? i.price) || 0,
          line_total: parseFloat(i.lineTotal ?? i.total) || 0,
          tax_rate: resolvedTax
        };
      });
      const { error: itemErr } = await supabase.from('z_report_items').insert(formattedItems);
      if (itemErr && isMissingSchemaError(itemErr)) {
        const legacyItems = formattedItems.map(({ product_id, ...rest }) => rest);
        const { error: legacyErr } = await supabase.from('z_report_items').insert(legacyItems);
        if (legacyErr) {
          if (isIntegerTypeError(legacyErr)) throw new Error(SUPABASE_MIGRATION_HINT);
          throw legacyErr;
        }
      } else if (itemErr) {
        if (isIntegerTypeError(itemErr)) throw new Error(SUPABASE_MIGRATION_HINT);
        throw itemErr;
      }
    }

    return getZReportByDate(reportData.userId, targetDate);
  } else {
    // SQLite: Clean up any existing reports for this date or ID
    const existingReps = db.prepare(`
      SELECT id FROM z_reports WHERE user_id = ? AND (date = ? OR id = ?)
    `).all(reportData.userId, targetDate, reportId);

    for (const r of existingReps) {
      db.prepare('DELETE FROM z_report_items WHERE z_report_id = ?').run(r.id);
      db.prepare('DELETE FROM z_reports WHERE id = ?').run(r.id);
    }
    db.prepare('DELETE FROM z_report_items WHERE z_report_id = ?').run(reportId);
    db.prepare('DELETE FROM z_reports WHERE id = ? AND user_id = ?').run(reportId, reportData.userId);

    db.prepare(`
      INSERT INTO z_reports (
        id, user_id, date, report_number, closing_time, store_name, register_id,
        gross_sales, net_sales, discount, tax_total, total_items_sold,
        payment_cash, payment_upi, payment_card, raw_image_url, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      reportId,
      reportData.userId,
      targetDate,
      reportNumber,
      reportData.closingTime || '21:30',
      reportData.storeName || 'Retail Store',
      reportData.registerId || 'REG-01',
      grossSales,
      netSales,
      discount,
      taxTotal,
      totalItemsSold,
      paymentCash,
      paymentUpi,
      paymentCard,
      reportData.rawImageUrl || null,
      reportData.notes || null
    );

    const existingProds = db.prepare('SELECT id, name, price, stock, hsn_code, category, unit, tax_rate FROM products WHERE user_id = ?').all(reportData.userId);
    const prodMap = new Map();
    const prodById = new Map();
    existingProds.forEach(p => {
      prodMap.set((p.name || '').toLowerCase().trim(), p);
      prodById.set(p.id, p);
    });

    // Process new catalog products first so items can link product_id
    if (configuredProducts.length > 0) {
      const insertNewProd = db.prepare(`
        INSERT INTO products (id, user_id, name, hsn_code, price, cost_price, tax_rate, unit, category, stock)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const prod of configuredProducts) {
        if (prod.addToCatalog === false || prod.action === 'merge') continue;
        const prodName = (prod.name || prod.productName || '').trim();
        if (!prodName || isNoiseName(prodName)) continue;
        const key = prodName.toLowerCase();
        if (prodMap.has(key)) continue;

        const uPrice = parseFloat(prod.price || prod.unitPrice) || 0;
        const cPrice = parseFloat(prod.costPrice) || Math.round(uPrice * 0.7);
        const hsn = prod.hsnCode || prod.hsn || '999999';
        const tax = prod.taxRate !== undefined && prod.taxRate !== null ? parseFloat(prod.taxRate) : 5;
        const unit = prod.unit || 'pcs';
        const category = (prod.category || 'General').trim();
        const stock = parseInt(prod.stock, 10) || 50;

        const newId = prod.id && !prod.id.startsWith('new-prod-')
          ? prod.id
          : `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        insertNewProd.run(newId, reportData.userId, prodName, hsn, uPrice, cPrice, tax, unit, category, stock);
        const newProdObj = { id: newId, name: prodName, price: uPrice, hsn_code: hsn, category, unit, tax_rate: tax };
        prodMap.set(key, newProdObj);
        prodById.set(newId, newProdObj);
      }
    }

    const insertItem = db.prepare(`
      INSERT INTO z_report_items (id, z_report_id, user_id, product_id, product_name, hsn_code, quantity, unit, unit_price, line_total, tax_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    workingItems.forEach((item, idx) => {
      const rawName = (item.productName || item.name || '').trim();
      const key = normalizeAliasKey(rawName);
      const aliasTargetId = aliasMap.get(key);
      const catalogMatch = (item.productId && prodById.get(item.productId)) ||
        (aliasTargetId && prodById.get(aliasTargetId)) ||
        prodMap.get(key);

      const resolvedProductId = catalogMatch?.id || item.productId || null;
      const resolvedName = catalogMatch ? catalogMatch.name : (rawName || 'Item');
      const resolvedHsn = catalogMatch?.hsn_code || item.hsnCode || item.hsn || '999999';
      const resolvedTax = catalogMatch?.tax_rate ?? (item.taxRate !== undefined && item.taxRate !== null ? parseFloat(item.taxRate) : 18);
      const resolvedUnit = catalogMatch?.unit || item.unit || 'pcs';
      const uPrice = parseFloat(item.unitPrice ?? item.price) || 0;
      const qty = parseDecimalQty(item.quantity ?? item.qty, 1);
      const lTotal = parseFloat(item.lineTotal ?? item.total) || 0;

      insertItem.run(
        `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 9)}`,
        reportId,
        reportData.userId,
        resolvedProductId,
        resolvedName,
        resolvedHsn,
        qty,
        resolvedUnit,
        uPrice,
        lTotal,
        resolvedTax
      );
    });

    return getZReportByDate(reportData.userId, targetDate);
  }
};

export const deleteZReport = async (idOrDate, userId) => {
  if (!idOrDate || !userId) return null;

  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(idOrDate);
  let archivedReport = null;

  if (isSupabaseEnabled()) {
    // 1. Fetch full report before deletion for trash preservation
    let query = supabase.from('z_reports').select('*').eq('user_id', userId);
    if (isDate) {
      query = query.eq('date', idOrDate);
    } else {
      query = query.or(`id.eq.${idOrDate},date.eq.${idOrDate}`);
    }
    const { data: existingReps } = await query;
    const rep = existingReps?.[0];

    if (rep) {
      const { data: existingItems } = await supabase
        .from('z_report_items')
        .select('*')
        .eq('z_report_id', rep.id);

      archivedReport = {
        id: rep.id,
        date: rep.date,
        reportNumber: rep.report_number,
        closingTime: rep.closing_time,
        storeName: rep.store_name,
        registerId: rep.register_id,
        grossSales: parseFloat(rep.gross_sales) || 0,
        netSales: parseFloat(rep.net_sales) || 0,
        discount: parseFloat(rep.discount) || 0,
        taxTotal: parseFloat(rep.tax_total) || 0,
        totalItemsSold: roundQty(parseFloat(rep.total_items_sold) || 0),
        paymentBreakdown: {
          cash: parseFloat(rep.payment_cash) || 0,
          upi: parseFloat(rep.payment_upi) || 0,
          card: parseFloat(rep.payment_card) || 0
        },
        rawImageUrl: rep.raw_image_url,
        notes: rep.notes,
        items: (existingItems || []).map(formatZReportItem)
      };

      // Also persist to SQLite trash table as server-side safety net
      try {
        db.prepare('DELETE FROM z_reports_trash WHERE user_id = ? AND date = ?').run(userId, rep.date);
        db.prepare(`
          INSERT INTO z_reports_trash (id, user_id, date, report_data)
          VALUES (?, ?, ?, ?)
        `).run(
          `trash-${rep.id}-${Date.now()}`,
          userId,
          rep.date,
          JSON.stringify(archivedReport)
        );
      } catch (e) {
        console.warn('Could not archive to local SQLite trash table:', e.message);
      }
    }

    const repIds = (existingReps || []).map(r => r.id);
    if (!repIds.includes(idOrDate) && !isDate) {
      repIds.push(idOrDate);
    }

    if (repIds.length > 0) {
      await supabase.from('z_report_items').delete().in('z_report_id', repIds);
      await supabase.from('z_reports').delete().in('id', repIds);
    }

    if (isDate) {
      await supabase.from('z_reports').delete().eq('user_id', userId).eq('date', idOrDate);
    }
  } else {
    // SQLite mode
    const reports = db.prepare(`
      SELECT * FROM z_reports WHERE user_id = ? AND (id = ? OR date = ?)
    `).all(userId, idOrDate, idOrDate);

    for (const r of reports) {
      const items = db.prepare('SELECT * FROM z_report_items WHERE z_report_id = ?').all(r.id);
      archivedReport = {
        id: r.id,
        date: r.date,
        reportNumber: r.report_number,
        closingTime: r.closing_time,
        storeName: r.store_name,
        registerId: r.register_id,
        grossSales: parseFloat(r.gross_sales) || 0,
        netSales: parseFloat(r.net_sales) || 0,
        discount: parseFloat(r.discount) || 0,
        taxTotal: parseFloat(r.tax_total) || 0,
        totalItemsSold: roundQty(parseFloat(r.total_items_sold) || 0),
        paymentBreakdown: {
          cash: parseFloat(r.payment_cash) || 0,
          upi: parseFloat(r.payment_upi) || 0,
          card: parseFloat(r.payment_card) || 0
        },
        rawImageUrl: r.raw_image_url,
        notes: r.notes,
        items: items.map(formatZReportItem)
      };

      try {
        db.prepare('DELETE FROM z_reports_trash WHERE user_id = ? AND date = ?').run(userId, r.date);
        db.prepare(`
          INSERT INTO z_reports_trash (id, user_id, date, report_data)
          VALUES (?, ?, ?, ?)
        `).run(
          `trash-${r.id}-${Date.now()}`,
          userId,
          r.date,
          JSON.stringify(archivedReport)
        );
      } catch (e) {}

      db.prepare('DELETE FROM z_report_items WHERE z_report_id = ?').run(r.id);
      db.prepare('DELETE FROM z_reports WHERE id = ?').run(r.id);
    }

    if (reports.length === 0 && !isDate) {
      db.prepare('DELETE FROM z_report_items WHERE z_report_id = ?').run(idOrDate);
      db.prepare('DELETE FROM z_reports WHERE id = ? AND user_id = ?').run(idOrDate, userId);
    }
  }

  return archivedReport;
};

export const restoreZReportFromTrash = async (date, userId) => {
  if (!date || !userId) return null;

  // Check SQLite trash table for archived snapshot
  const trashRow = db.prepare('SELECT report_data FROM z_reports_trash WHERE user_id = ? AND date = ? ORDER BY deleted_at DESC LIMIT 1').get(userId, date);
  if (!trashRow || !trashRow.report_data) return null;

  const reportData = JSON.parse(trashRow.report_data);
  const items = reportData.items || [];

  const restored = await createZReport({
    ...reportData,
    userId
  }, items);

  // Remove from trash once restored
  try {
    db.prepare('DELETE FROM z_reports_trash WHERE user_id = ? AND date = ?').run(userId, date);
  } catch (e) {}

  return restored;
};

// -------------------------------------------------------------
// B2B CUSTOMERS (PARTIES) OPERATIONS
// -------------------------------------------------------------

const mapCustomerRow = (c) => ({
  id: c.id,
  userId: c.user_id,
  businessName: c.business_name,
  gstin: c.gstin || '',
  stateCode: c.state_code || '',
  phone: c.phone || '',
  email: c.email || '',
  billingAddress: c.billing_address || '',
  shippingAddress: c.shipping_address || '',
  notes: c.notes || '',
  createdAt: c.created_at,
  updatedAt: c.updated_at
});

export const getB2BCustomers = async (userId) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('b2b_customers')
      .select('*')
      .eq('user_id', userId)
      .order('business_name', { ascending: true });
    if (error) throw error;
    return (data || []).map(mapCustomerRow);
  }
  return db
    .prepare('SELECT * FROM b2b_customers WHERE user_id = ? ORDER BY business_name ASC')
    .all(userId)
    .map(mapCustomerRow);
};

export const createB2BCustomer = async (customerData) => {
  const row = {
    id: customerData.id,
    user_id: customerData.userId,
    business_name: (customerData.businessName || '').trim(),
    gstin: customerData.gstin ? customerData.gstin.trim().toUpperCase() : '',
    state_code: customerData.stateCode || '',
    phone: customerData.phone || '',
    email: customerData.email || '',
    billing_address: customerData.billingAddress || '',
    shipping_address: customerData.shippingAddress || '',
    notes: customerData.notes || ''
  };

  if (isSupabaseEnabled()) {
    const { data, error } = await supabase.from('b2b_customers').insert([row]).select().single();
    if (error) throw error;
    return mapCustomerRow(data);
  }

  db.prepare(`
    INSERT INTO b2b_customers (
      id, user_id, business_name, gstin, state_code, phone, email, billing_address, shipping_address, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.id,
    row.user_id,
    row.business_name,
    row.gstin,
    row.state_code,
    row.phone,
    row.email,
    row.billing_address,
    row.shipping_address,
    row.notes
  );
  const created = db.prepare('SELECT * FROM b2b_customers WHERE id = ?').get(row.id);
  return mapCustomerRow(created);
};

export const updateB2BCustomer = async (id, userId, updates) => {
  if (isSupabaseEnabled()) {
    const row = {
      business_name: updates.businessName,
      gstin: updates.gstin !== undefined ? (updates.gstin || '').trim().toUpperCase() : undefined,
      state_code: updates.stateCode,
      phone: updates.phone,
      email: updates.email,
      billing_address: updates.billingAddress,
      shipping_address: updates.shippingAddress,
      notes: updates.notes,
      updated_at: new Date().toISOString()
    };
    Object.keys(row).forEach(k => row[k] === undefined && delete row[k]);
    const { data, error } = await supabase
      .from('b2b_customers')
      .update(row)
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    return mapCustomerRow(data);
  }

  db.prepare(`
    UPDATE b2b_customers
    SET business_name = COALESCE(?, business_name),
        gstin = COALESCE(?, gstin),
        state_code = COALESCE(?, state_code),
        phone = COALESCE(?, phone),
        email = COALESCE(?, email),
        billing_address = COALESCE(?, billing_address),
        shipping_address = COALESCE(?, shipping_address),
        notes = COALESCE(?, notes),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND user_id = ?
  `).run(
    updates.businessName ?? null,
    updates.gstin !== undefined ? (updates.gstin || '').trim().toUpperCase() : null,
    updates.stateCode ?? null,
    updates.phone ?? null,
    updates.email ?? null,
    updates.billingAddress ?? null,
    updates.shippingAddress ?? null,
    updates.notes ?? null,
    id,
    userId
  );
  const updated = db.prepare('SELECT * FROM b2b_customers WHERE id = ? AND user_id = ?').get(id, userId);
  return updated ? mapCustomerRow(updated) : null;
};

export const deleteB2BCustomer = async (id, userId) => {
  if (isSupabaseEnabled()) {
    const { error } = await supabase.from('b2b_customers').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
    return { deleted: true };
  }
  db.prepare('DELETE FROM b2b_customers WHERE id = ? AND user_id = ?').run(id, userId);
  return { deleted: true };
};

// -------------------------------------------------------------
// B2B INVOICES & LINE ITEMS OPERATIONS
// -------------------------------------------------------------

const mapInvoiceItemRow = (it) => ({
  id: it.id,
  invoiceId: it.invoice_id,
  productId: it.product_id || null,
  productName: it.product_name,
  hsnCode: it.hsn_code,
  quantity: parseFloat(it.quantity) || 0,
  unit: it.unit || 'pcs',
  unitPrice: parseFloat(it.unit_price) || 0,
  discountPercent: parseFloat(it.discount_percent) || 0,
  taxRate: parseFloat(it.tax_rate) || 0,
  taxableValue: parseFloat(it.taxable_value) || 0,
  cgstAmount: parseFloat(it.cgst_amount) || 0,
  sgstAmount: parseFloat(it.sgst_amount) || 0,
  igstAmount: parseFloat(it.igst_amount) || 0,
  lineTotal: parseFloat(it.line_total) || 0
});

const mapInvoiceRow = (inv, items = []) => ({
  id: inv.id,
  userId: inv.user_id,
  customerId: inv.customer_id || null,
  invoiceNumber: inv.invoice_number,
  invoiceDate: inv.invoice_date,
  dueDate: inv.due_date || '',
  poNumber: inv.po_number || '',
  buyerName: inv.buyer_name,
  buyerGstin: inv.buyer_gstin || '',
  buyerPhone: inv.buyer_phone || '',
  buyerEmail: inv.buyer_email || '',
  buyerAddress: inv.buyer_address || '',
  placeOfSupply: inv.place_of_supply || '',
  supplyType: inv.supply_type || 'INTRA',
  pricingMode: inv.pricing_mode || 'EXCLUSIVE',
  subtotalTaxable: parseFloat(inv.subtotal_taxable) || 0,
  discountTotal: parseFloat(inv.discount_total) || 0,
  shippingCharge: parseFloat(inv.shipping_charge) || 0,
  cgstTotal: parseFloat(inv.cgst_total) || 0,
  sgstTotal: parseFloat(inv.sgst_total) || 0,
  igstTotal: parseFloat(inv.igst_total) || 0,
  taxTotal: parseFloat(inv.tax_total) || 0,
  roundOff: parseFloat(inv.round_off) || 0,
  grandTotal: parseFloat(inv.grand_total) || 0,
  paidAmount: parseFloat(inv.paid_amount) || 0,
  paymentMode: inv.payment_mode || 'Credit',
  status: inv.status || 'Draft',
  deductStock: Boolean(inv.deduct_stock),
  stockDeducted: Boolean(inv.stock_deducted),
  notes: inv.notes || '',
  terms: inv.terms || '',
  items,
  createdAt: inv.created_at,
  updatedAt: inv.updated_at
});

const adjustCatalogStockForItems = async (userId, items = [], direction = -1) => {
  for (const item of items) {
    const prodId = item.productId || item.product_id;
    const qty = Math.round(parseFloat(item.quantity) || 0);
    if (!prodId || qty <= 0) continue;
    const delta = direction * qty;

    if (isSupabaseEnabled()) {
      const { data: prod } = await supabase
        .from('products')
        .select('id, stock')
        .eq('id', prodId)
        .eq('user_id', userId)
        .maybeSingle();
      if (prod) {
        const nextStock = Math.max(0, (parseInt(prod.stock, 10) || 0) + delta);
        await supabase.from('products').update({ stock: nextStock }).eq('id', prodId).eq('user_id', userId);
      }
    } else {
      db.prepare('UPDATE products SET stock = MAX(0, stock + ?), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?')
        .run(delta, prodId, userId);
    }
  }
};

export const getB2BInvoices = async (userId, month = null) => {
  if (isSupabaseEnabled()) {
    let query = supabase
      .from('b2b_invoices')
      .select('*')
      .eq('user_id', userId)
      .order('invoice_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (month) {
      query = query.like('invoice_date', `${month}%`);
    }
    const { data: invoices, error } = await query;
    if (error) throw error;
    if (!invoices || invoices.length === 0) return [];

    const invoiceIds = invoices.map(inv => inv.id);
    const { data: allItems, error: itemsErr } = await supabase
      .from('b2b_invoice_items')
      .select('*')
      .in('invoice_id', invoiceIds);
    if (itemsErr) throw itemsErr;

    const itemMap = new Map();
    (allItems || []).forEach(it => {
      if (!itemMap.has(it.invoice_id)) itemMap.set(it.invoice_id, []);
      itemMap.get(it.invoice_id).push(mapInvoiceItemRow(it));
    });
    return invoices.map(inv => mapInvoiceRow(inv, itemMap.get(inv.id) || []));
  }

  let sql = 'SELECT * FROM b2b_invoices WHERE user_id = ?';
  const params = [userId];
  if (month) {
    sql += ' AND invoice_date LIKE ?';
    params.push(`${month}%`);
  }
  sql += ' ORDER BY invoice_date DESC, created_at DESC';
  const invoices = db.prepare(sql).all(...params);
  const itemStmt = db.prepare('SELECT * FROM b2b_invoice_items WHERE invoice_id = ?');
  return invoices.map(inv => {
    const items = itemStmt.all(inv.id).map(mapInvoiceItemRow);
    return mapInvoiceRow(inv, items);
  });
};

export const getB2BInvoiceById = async (id, userId) => {
  if (isSupabaseEnabled()) {
    const { data: inv, error } = await supabase
      .from('b2b_invoices')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!inv) return null;
    const { data: items } = await supabase.from('b2b_invoice_items').select('*').eq('invoice_id', inv.id);
    return mapInvoiceRow(inv, (items || []).map(mapInvoiceItemRow));
  }

  const inv = db.prepare('SELECT * FROM b2b_invoices WHERE id = ? AND user_id = ?').get(id, userId);
  if (!inv) return null;
  const items = db.prepare('SELECT * FROM b2b_invoice_items WHERE invoice_id = ?').all(inv.id).map(mapInvoiceItemRow);
  return mapInvoiceRow(inv, items);
};

export const saveB2BInvoice = async (invoiceData, items = []) => {
  const userId = invoiceData.userId;
  const invoiceId = invoiceData.id;
  const existing = await getB2BInvoiceById(invoiceId, userId);

  // Restore previously deducted stock first so edits & cancellations are always idempotent
  if (existing && existing.stockDeducted) {
    await adjustCatalogStockForItems(userId, existing.items || [], +1);
  }

  const status = invoiceData.status || 'Draft';
  const deductStock = invoiceData.deductStock !== undefined ? Boolean(invoiceData.deductStock) : true;
  const isActiveInvoice = status !== 'Draft' && status !== 'Cancelled';
  const shouldDeductNow = deductStock && isActiveInvoice;

  const row = {
    id: invoiceId,
    user_id: userId,
    customer_id: invoiceData.customerId || null,
    invoice_number: invoiceData.invoiceNumber.trim(),
    invoice_date: invoiceData.invoiceDate,
    due_date: invoiceData.dueDate || null,
    po_number: invoiceData.poNumber || '',
    buyer_name: invoiceData.buyerName.trim(),
    buyer_gstin: invoiceData.buyerGstin ? invoiceData.buyerGstin.trim().toUpperCase() : '',
    buyer_phone: invoiceData.buyerPhone || '',
    buyer_email: invoiceData.buyerEmail || '',
    buyer_address: invoiceData.buyerAddress || '',
    place_of_supply: invoiceData.placeOfSupply || '',
    supply_type: invoiceData.supplyType || 'INTRA',
    pricing_mode: invoiceData.pricingMode || 'EXCLUSIVE',
    subtotal_taxable: parseFloat(invoiceData.subtotalTaxable) || 0,
    discount_total: parseFloat(invoiceData.discountTotal) || 0,
    shipping_charge: parseFloat(invoiceData.shippingCharge) || 0,
    cgst_total: parseFloat(invoiceData.cgstTotal) || 0,
    sgst_total: parseFloat(invoiceData.sgstTotal) || 0,
    igst_total: parseFloat(invoiceData.igstTotal) || 0,
    tax_total: parseFloat(invoiceData.taxTotal) || 0,
    round_off: parseFloat(invoiceData.roundOff) || 0,
    grand_total: parseFloat(invoiceData.grandTotal) || 0,
    paid_amount: parseFloat(invoiceData.paidAmount) || 0,
    payment_mode: invoiceData.paymentMode || 'Credit',
    status,
    deduct_stock: deductStock ? 1 : 0,
    stock_deducted: shouldDeductNow ? 1 : 0,
    notes: invoiceData.notes || '',
    terms: invoiceData.terms || ''
  };

  const itemRows = (items || []).map((it, idx) => ({
    id: it.id || `b2bi-${invoiceId}-${idx}-${Date.now()}`,
    invoice_id: invoiceId,
    user_id: userId,
    product_id: it.productId || null,
    product_name: (it.productName || 'Item').trim(),
    hsn_code: (it.hsnCode || '999999').toString().trim(),
    quantity: parseFloat(it.quantity) || 1,
    unit: it.unit || 'pcs',
    unit_price: parseFloat(it.unitPrice) || 0,
    discount_percent: parseFloat(it.discountPercent) || 0,
    tax_rate: parseFloat(it.taxRate) || 0,
    taxable_value: parseFloat(it.taxableValue) || 0,
    cgst_amount: parseFloat(it.cgstAmount) || 0,
    sgst_amount: parseFloat(it.sgstAmount) || 0,
    igst_amount: parseFloat(it.igstAmount) || 0,
    line_total: parseFloat(it.lineTotal) || 0
  }));

  if (isSupabaseEnabled()) {
    const { error: invErr } = await supabase
      .from('b2b_invoices')
      .upsert([{ ...row, updated_at: new Date().toISOString() }], { onConflict: 'id' });
    if (invErr) throw invErr;

    await supabase.from('b2b_invoice_items').delete().eq('invoice_id', invoiceId).eq('user_id', userId);
    if (itemRows.length > 0) {
      const { error: itemsErr } = await supabase.from('b2b_invoice_items').insert(itemRows);
      if (itemsErr) throw itemsErr;
    }
  } else {
    db.transaction(() => {
      if (existing) {
        db.prepare(`
          UPDATE b2b_invoices SET
            customer_id = ?, invoice_number = ?, invoice_date = ?, due_date = ?, po_number = ?,
            buyer_name = ?, buyer_gstin = ?, buyer_phone = ?, buyer_email = ?, buyer_address = ?,
            place_of_supply = ?, supply_type = ?, pricing_mode = ?,
            subtotal_taxable = ?, discount_total = ?, shipping_charge = ?,
            cgst_total = ?, sgst_total = ?, igst_total = ?, tax_total = ?,
            round_off = ?, grand_total = ?, paid_amount = ?, payment_mode = ?,
            status = ?, deduct_stock = ?, stock_deducted = ?, notes = ?, terms = ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND user_id = ?
        `).run(
          row.customer_id, row.invoice_number, row.invoice_date, row.due_date, row.po_number,
          row.buyer_name, row.buyer_gstin, row.buyer_phone, row.buyer_email, row.buyer_address,
          row.place_of_supply, row.supply_type, row.pricing_mode,
          row.subtotal_taxable, row.discount_total, row.shipping_charge,
          row.cgst_total, row.sgst_total, row.igst_total, row.tax_total,
          row.round_off, row.grand_total, row.paid_amount, row.payment_mode,
          row.status, row.deduct_stock, row.stock_deducted, row.notes, row.terms,
          invoiceId, userId
        );
      } else {
        db.prepare(`
          INSERT INTO b2b_invoices (
            id, user_id, customer_id, invoice_number, invoice_date, due_date, po_number,
            buyer_name, buyer_gstin, buyer_phone, buyer_email, buyer_address,
            place_of_supply, supply_type, pricing_mode,
            subtotal_taxable, discount_total, shipping_charge,
            cgst_total, sgst_total, igst_total, tax_total,
            round_off, grand_total, paid_amount, payment_mode,
            status, deduct_stock, stock_deducted, notes, terms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          row.id, row.user_id, row.customer_id, row.invoice_number, row.invoice_date, row.due_date, row.po_number,
          row.buyer_name, row.buyer_gstin, row.buyer_phone, row.buyer_email, row.buyer_address,
          row.place_of_supply, row.supply_type, row.pricing_mode,
          row.subtotal_taxable, row.discount_total, row.shipping_charge,
          row.cgst_total, row.sgst_total, row.igst_total, row.tax_total,
          row.round_off, row.grand_total, row.paid_amount, row.payment_mode,
          row.status, row.deduct_stock, row.stock_deducted, row.notes, row.terms
        );
      }

      db.prepare('DELETE FROM b2b_invoice_items WHERE invoice_id = ?').run(invoiceId);
      const insertItem = db.prepare(`
        INSERT INTO b2b_invoice_items (
          id, invoice_id, user_id, product_id, product_name, hsn_code,
          quantity, unit, unit_price, discount_percent, tax_rate,
          taxable_value, cgst_amount, sgst_amount, igst_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of itemRows) {
        insertItem.run(
          it.id, it.invoice_id, it.user_id, it.product_id, it.product_name, it.hsn_code,
          it.quantity, it.unit, it.unit_price, it.discount_percent, it.tax_rate,
          it.taxable_value, it.cgst_amount, it.sgst_amount, it.igst_amount, it.line_total
        );
      }
    })();
  }

  if (shouldDeductNow) {
    await adjustCatalogStockForItems(userId, itemRows.map(mapInvoiceItemRow), -1);
  }

  return getB2BInvoiceById(invoiceId, userId);
};

export const recordB2BInvoicePayment = async (id, userId, { paidAmount, paymentMode }) => {
  const existing = await getB2BInvoiceById(id, userId);
  if (!existing) return null;
  if (existing.status === 'Cancelled') {
    throw new Error('Cannot record payment for a cancelled invoice.');
  }

  const nextPaid = Math.max(0, Math.min(existing.grandTotal, parseFloat(paidAmount) || 0));
  let nextStatus = existing.status;
  if (nextPaid >= existing.grandTotal - 0.01 && existing.grandTotal > 0) {
    nextStatus = 'Paid';
  } else if (nextPaid > 0) {
    nextStatus = 'Partially Paid';
  } else if (existing.status === 'Paid' || existing.status === 'Partially Paid') {
    nextStatus = 'Issued';
  }

  // If invoice was Draft and payment is recorded, issue it & handle stock deduction
  if (existing.status === 'Draft' && nextPaid > 0) {
    return saveB2BInvoice(
      { ...existing, userId, paidAmount: nextPaid, paymentMode: paymentMode || existing.paymentMode, status: nextStatus },
      existing.items
    );
  }

  if (isSupabaseEnabled()) {
    await supabase
      .from('b2b_invoices')
      .update({
        paid_amount: nextPaid,
        payment_mode: paymentMode || existing.paymentMode,
        status: nextStatus,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .eq('user_id', userId);
  } else {
    db.prepare(`
      UPDATE b2b_invoices
      SET paid_amount = ?, payment_mode = ?, status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `).run(nextPaid, paymentMode || existing.paymentMode, nextStatus, id, userId);
  }

  return getB2BInvoiceById(id, userId);
};

export const cancelB2BInvoice = async (id, userId) => {
  const existing = await getB2BInvoiceById(id, userId);
  if (!existing) return null;

  if (existing.stockDeducted) {
    await adjustCatalogStockForItems(userId, existing.items || [], +1);
  }

  if (isSupabaseEnabled()) {
    await supabase
      .from('b2b_invoices')
      .update({ status: 'Cancelled', stock_deducted: 0, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId);
  } else {
    db.prepare(`
      UPDATE b2b_invoices
      SET status = 'Cancelled', stock_deducted = 0, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?
    `).run(id, userId);
  }

  return getB2BInvoiceById(id, userId);
};

export const deleteB2BInvoice = async (id, userId) => {
  const existing = await getB2BInvoiceById(id, userId);
  if (!existing) return { deleted: false };

  if (existing.stockDeducted) {
    await adjustCatalogStockForItems(userId, existing.items || [], +1);
  }

  if (isSupabaseEnabled()) {
    await supabase.from('b2b_invoices').delete().eq('id', id).eq('user_id', userId);
  } else {
    db.prepare('DELETE FROM b2b_invoices WHERE id = ? AND user_id = ?').run(id, userId);
  }

  return { deleted: true };
};

// -------------------------------------------------------------
// BACKUP & STATUS
// -------------------------------------------------------------

export const getDatabaseStatus = async (userId) => {
  if (isSupabaseEnabled()) {
    const { count: prodCount } = await supabase.from('products').select('*', { count: 'exact', head: true }).eq('user_id', userId);
    const { count: repCount } = await supabase.from('z_reports').select('*', { count: 'exact', head: true }).eq('user_id', userId);
    const { count: invCount } = await supabase.from('b2b_invoices').select('*', { count: 'exact', head: true }).eq('user_id', userId);
    const { data: revData } = await supabase.from('z_reports').select('net_sales').eq('user_id', userId);
    const totalRev = (revData || []).reduce((acc, r) => acc + (parseFloat(r.net_sales) || 0), 0);

    return {
      persistent: true,
      cloud: true,
      engine: 'Supabase Cloud PostgreSQL (Multi-Device Active)',
      totalProducts: prodCount || 0,
      totalZReports: repCount || 0,
      totalB2BInvoices: invCount || 0,
      totalRevenue: totalRev,
      lastSynced: new Date().toISOString()
    };
  } else {
    const prodCount = db.prepare('SELECT COUNT(*) as count FROM products WHERE user_id = ?').get(userId).count;
    const repCount = db.prepare('SELECT COUNT(*) as count FROM z_reports WHERE user_id = ?').get(userId).count;
    const invCount = db.prepare('SELECT COUNT(*) as count FROM b2b_invoices WHERE user_id = ?').get(userId).count;
    const totalRev = db.prepare('SELECT SUM(net_sales) as total FROM z_reports WHERE user_id = ?').get(userId).total || 0;

    return {
      persistent: true,
      cloud: false,
      engine: 'SQLite WAL (Local Database)',
      totalProducts: prodCount,
      totalZReports: repCount,
      totalB2BInvoices: invCount,
      totalRevenue: totalRev,
      lastSynced: new Date().toISOString()
    };
  }
};

export const exportBackupData = async (userId) => {
  const user = await getUserById(userId);
  const products = await getProducts(userId);
  const zReports = await getZReports(userId, null, 1000);
  const b2bCustomers = await getB2BCustomers(userId);
  const b2bInvoices = await getB2BInvoices(userId);
  return {
    app: 'RetailKhata',
    version: '2.1.0',
    exportedAt: new Date().toISOString(),
    user,
    products,
    zReports,
    b2bCustomers,
    b2bInvoices
  };
};

export const importBackupData = async (userId, backupData) => {
  let importedProducts = 0;
  let importedReports = 0;
  let importedCustomers = 0;
  let importedInvoices = 0;

  if (backupData.user) {
    await updateUserProfile(userId, backupData.user);
  }

  if (Array.isArray(backupData.products)) {
    for (const p of backupData.products) {
      await createProduct({
        id: p.id || `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId,
        name: p.name,
        hsnCode: p.hsnCode || p.hsn_code,
        price: p.price,
        costPrice: p.costPrice || p.cost_price,
        taxRate: p.taxRate || p.tax_rate,
        unit: p.unit,
        category: p.category,
        stock: p.stock
      });
      importedProducts++;
    }
  }

  if (Array.isArray(backupData.zReports)) {
    for (const r of backupData.zReports) {
      await createZReport({
        id: r.id || `z-${r.date}-${Date.now().toString().slice(-4)}`,
        userId,
        date: r.date,
        reportNumber: r.reportNumber,
        closingTime: r.closingTime,
        storeName: r.storeName,
        registerId: r.registerId,
        grossSales: r.grossSales,
        netSales: r.netSales,
        discount: r.discount,
        taxTotal: r.taxTotal,
        totalItemsSold: r.totalItemsSold,
        paymentCash: r.paymentBreakdown?.cash ?? r.paymentCash ?? r.cash,
        paymentUpi: r.paymentBreakdown?.upi ?? r.paymentUpi ?? r.upi,
        paymentCard: r.paymentBreakdown?.card ?? r.paymentCard ?? r.card,
        paymentBreakdown: r.paymentBreakdown || {
          cash: parseFloat(r.paymentCash ?? r.cash) || 0,
          upi: parseFloat(r.paymentUpi ?? r.upi) || 0,
          card: parseFloat(r.paymentCard ?? r.card) || 0
        },
        rawImageUrl: r.rawImageUrl,
        notes: r.notes
      }, r.items || []);
      importedReports++;
    }
  }

  if (Array.isArray(backupData.b2bCustomers)) {
    for (const c of backupData.b2bCustomers) {
      await createB2BCustomer({
        id: c.id || `b2bc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId,
        businessName: c.businessName || c.business_name,
        gstin: c.gstin,
        stateCode: c.stateCode || c.state_code,
        phone: c.phone,
        email: c.email,
        billingAddress: c.billingAddress || c.billing_address,
        shippingAddress: c.shippingAddress || c.shipping_address,
        notes: c.notes
      });
      importedCustomers++;
    }
  }

  if (Array.isArray(backupData.b2bInvoices)) {
    for (const inv of backupData.b2bInvoices) {
      await saveB2BInvoice({
        ...inv,
        id: inv.id || `b2bi-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId,
        deductStock: false // Do not double-deduct stock on backup restore
      }, inv.items || []);
      importedInvoices++;
    }
  }

  return { importedProducts, importedReports, importedCustomers, importedInvoices };
};

export const bulkSync = async (userId, products = [], zReports = []) => {
  let addedProducts = 0;
  let addedReports = 0;

  const currentProducts = await getProducts(userId);
  const currentProdsByName = new Set(currentProducts.map(p => (p.name || '').toLowerCase().trim()));

  const DEMO_NAMES = new Set([
    'cotton polo t-shirt',
    'wireless bluetooth earbuds',
    'usb-c braided fast cable 65w',
    'wireless optical mouse',
    'organic wildflower honey 500g',
    'ceramic designer coffee mug',
    'premium basmati rice 5kg',
    'fast charging power bank 20000mah',
    'cotton crew t-shirt',
    'slim fit denim jeans',
    'casual cotton shirt',
    'fleece zipper hoodie',
    'ankle cotton socks 3-pack',
    'ergonomic optical mouse',
    'hdmi 2.1 ultra high speed cable',
    'cold pressed sunflower oil 1l',
    'organic raw honey 500g',
    'roasted cashew nuts 500g',
    'whole wheat atta 10kg',
    'smart led bulb 12w b22',
    '4-socket spike extension board',
    'pvc insulation electrical tape',
    'precision screwdriver set 8-in-1',
    'designer silk scarf',
    'handcrafted leather belt'
  ]);
  const DEMO_IDS = new Set([
    'prod-1', 'prod-2', 'prod-3', 'prod-4',
    'p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'p-7', 'p-8'
  ]);

  if (Array.isArray(products)) {
    for (const p of products) {
      if (!p || !p.name) continue;
      const lowerName = p.name.toLowerCase().trim();
      if (DEMO_NAMES.has(lowerName) || DEMO_IDS.has(p.id) || p.id?.startsWith('p-') || isNoiseName(lowerName)) continue;

      if (!currentProdsByName.has(lowerName)) {
        await createProduct({
          id: p.id || `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          userId,
          name: p.name,
          hsnCode: p.hsnCode || '999999',
          price: p.price,
          costPrice: p.costPrice,
          taxRate: p.taxRate,
          unit: p.unit,
          category: p.category,
          stock: p.stock
        });
        currentProdsByName.add(lowerName);
        addedProducts++;
      }
    }
  }

  if (Array.isArray(zReports)) {
    for (const r of zReports) {
      const existing = await getZReportByDate(userId, r.date);
      if (!existing && r.date) {
        await createZReport({
          id: r.id || `z-${r.date}-${Date.now().toString().slice(-4)}`,
          userId,
          date: r.date,
          reportNumber: r.reportNumber || 'Z-Report',
          closingTime: r.closingTime || '21:30',
          storeName: r.storeName || 'Retail Store',
          registerId: r.registerId || 'REG-01',
          grossSales: r.grossSales,
          netSales: r.netSales,
          discount: r.discount,
          taxTotal: r.taxTotal,
          totalItemsSold: r.totalItemsSold,
          paymentCash: r.paymentBreakdown?.cash ?? r.cash,
          paymentUpi: r.paymentBreakdown?.upi ?? r.upi,
          paymentCard: r.paymentBreakdown?.card ?? r.card,
          rawImageUrl: r.rawImageUrl,
          notes: r.notes
        }, r.items || []);
        addedReports++;
      }
    }
  }

  const updatedProducts = await getProducts(userId);
  const updatedReports = await getZReports(userId);

  return {
    stats: { addedProducts, addedReports },
    products: updatedProducts,
    zReports: updatedReports
  };
};

// -------------------------------------------------------------
// PRODUCT ALIASES & HISTORICAL RECONCILIATION
// -------------------------------------------------------------

const formatAliasRow = (a) => ({
  id: a.id,
  userId: a.user_id,
  productId: a.product_id,
  aliasName: a.alias_name,
  normalizedAlias: a.normalized_alias,
  createdAt: a.created_at
});

const sqliteGetAliases = (userId) => {
  const rows = db.prepare('SELECT * FROM product_aliases WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  return rows.map(formatAliasRow);
};

const sqliteUpsertAlias = (userId, productId, cleanAlias, norm, id) => {
  const existing = db.prepare('SELECT * FROM product_aliases WHERE user_id = ? AND normalized_alias = ?').get(userId, norm);
  if (existing) {
    db.prepare('UPDATE product_aliases SET product_id = ?, alias_name = ? WHERE id = ?')
      .run(productId, cleanAlias, existing.id);
    return formatAliasRow({ ...existing, product_id: productId, alias_name: cleanAlias });
  }
  db.prepare(`
    INSERT INTO product_aliases (id, user_id, product_id, alias_name, normalized_alias)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, userId, productId, cleanAlias, norm);
  return formatAliasRow({
    id,
    user_id: userId,
    product_id: productId,
    alias_name: cleanAlias,
    normalized_alias: norm,
    created_at: new Date().toISOString()
  });
};

export const getProductAliases = async (userId) => {
  if (!userId) return [];
  if (isSupabaseEnabled()) {
    const { data, error } = await supabase
      .from('product_aliases')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      if (isMissingSchemaError(error)) {
        return sqliteGetAliases(userId);
      }
      console.warn('Supabase product_aliases query warning:', error.message);
      return [];
    }
    return (data || []).map(formatAliasRow);
  } else {
    return sqliteGetAliases(userId);
  }
};

export const upsertProductAlias = async (userId, productId, aliasName) => {
  const cleanAlias = (aliasName || '').trim();
  const norm = normalizeAliasKey(cleanAlias);
  if (!userId || !productId || !norm) return null;

  const id = `alias-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  if (isSupabaseEnabled()) {
    const { data: existing, error: selErr } = await supabase
      .from('product_aliases')
      .select('*')
      .eq('user_id', userId)
      .eq('normalized_alias', norm)
      .maybeSingle();

    if (selErr && isMissingSchemaError(selErr)) {
      console.warn('Supabase product_aliases table missing — storing alias in local SQLite cache.');
      return sqliteUpsertAlias(userId, productId, cleanAlias, norm, id);
    }

    if (existing) {
      const { data, error } = await supabase
        .from('product_aliases')
        .update({ product_id: productId, alias_name: cleanAlias })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error && isMissingSchemaError(error)) {
        return sqliteUpsertAlias(userId, productId, cleanAlias, norm, id);
      }
      if (error) throw error;
      return formatAliasRow(data);
    }

    const { data, error } = await supabase
      .from('product_aliases')
      .insert([{
        id,
        user_id: userId,
        product_id: productId,
        alias_name: cleanAlias,
        normalized_alias: norm
      }])
      .select('*')
      .single();
    if (error && isMissingSchemaError(error)) {
      console.warn('Supabase product_aliases table missing — storing alias in local SQLite cache.');
      return sqliteUpsertAlias(userId, productId, cleanAlias, norm, id);
    }
    if (error) throw error;
    return formatAliasRow(data);
  } else {
    return sqliteUpsertAlias(userId, productId, cleanAlias, norm, id);
  }
};

export const deleteProductAlias = async (id, userId) => {
  if (!id || !userId) return;
  if (isSupabaseEnabled()) {
    const { error } = await supabase.from('product_aliases').delete().eq('id', id).eq('user_id', userId);
    if (error && isMissingSchemaError(error)) {
      db.prepare('DELETE FROM product_aliases WHERE id = ? AND user_id = ?').run(id, userId);
      return;
    }
    if (error) throw error;
  } else {
    db.prepare('DELETE FROM product_aliases WHERE id = ? AND user_id = ?').run(id, userId);
  }
};

export const auditReconciliation = async (userId) => {
  const [products, zReports, aliases] = await Promise.all([
    getProducts(userId),
    getZReports(userId, null, 500),
    getProductAliases(userId)
  ]);
  return buildHistoricalAudit(products, zReports, aliases);
};

export const applyReconciliation = async (userId, { duplicateMerges = [], aliasLinks = [], itemFixIds = [] } = {}) => {
  let mergedCount = 0;
  let aliasedCount = 0;
  let fixedItemsCount = 0;

  // 1. Merge selected duplicate products
  for (const m of (duplicateMerges || [])) {
    if (m?.sourceProductId && m?.targetProductId && m.sourceProductId !== m.targetProductId) {
      await mergeProducts(userId, m.sourceProductId, m.targetProductId, m.options || { combineStock: true });
      mergedCount++;
    }
  }

  // 2. Link selected unlinked OCR/receipt aliases & optionally update historical items
  const products = await getProducts(userId);
  const prodById = new Map(products.map(p => [p.id, p]));

  for (const al of (aliasLinks || [])) {
    if (!al?.aliasName || !al?.productId) continue;
    const targetProd = prodById.get(al.productId);
    if (!targetProd) continue;

    await upsertProductAlias(userId, targetProd.id, al.aliasName);
    aliasedCount++;

    if (al.reassignHistorical !== false) {
      if (isSupabaseEnabled()) {
        const { error: alUpdErr } = await supabase
          .from('z_report_items')
          .update({
            product_id: targetProd.id,
            product_name: targetProd.name,
            hsn_code: targetProd.hsnCode,
            tax_rate: targetProd.taxRate,
            unit: targetProd.unit
          })
          .eq('user_id', userId)
          .ilike('product_name', al.aliasName.trim());
        if (alUpdErr && isMissingSchemaError(alUpdErr)) {
          const { error: legacyAlErr } = await supabase
            .from('z_report_items')
            .update({
              product_name: targetProd.name,
              hsn_code: targetProd.hsnCode,
              tax_rate: targetProd.taxRate,
              unit: targetProd.unit
            })
            .eq('user_id', userId)
            .ilike('product_name', al.aliasName.trim());
          if (legacyAlErr) throw legacyAlErr;
        } else if (alUpdErr) {
          throw alUpdErr;
        }
      } else {
        db.prepare(`
          UPDATE z_report_items
          SET product_id = ?, product_name = ?, hsn_code = ?, tax_rate = ?, unit = ?
          WHERE user_id = ? AND LOWER(TRIM(product_name)) = LOWER(TRIM(?))
        `).run(targetProd.id, targetProd.name, targetProd.hsnCode, targetProd.taxRate, targetProd.unit, userId, al.aliasName);
      }
    }
  }

  // 3. Apply selected historical price / decimal-quantity item fixes
  if (Array.isArray(itemFixIds) && itemFixIds.length > 0) {
    const audit = await auditReconciliation(userId);
    const fixSet = new Set(itemFixIds);
    const fixesToApply = (audit.itemFixes || []).filter(f => fixSet.has(f.id));
    const affectedReportIds = new Set();

    for (const fix of fixesToApply) {
      if (!fix.itemId) continue;
      if (isSupabaseEnabled()) {
        const { error: fixErr } = await supabase
          .from('z_report_items')
          .update({
            product_id: fix.productId,
            product_name: fix.productName,
            hsn_code: fix.after.hsnCode,
            quantity: fix.after.quantity,
            unit_price: fix.after.unitPrice,
            line_total: fix.after.lineTotal,
            tax_rate: fix.after.taxRate
          })
          .eq('id', fix.itemId)
          .eq('user_id', userId);
        if (fixErr && isMissingSchemaError(fixErr)) {
          const { error: legacyFixErr } = await supabase
            .from('z_report_items')
            .update({
              product_name: fix.productName,
              hsn_code: fix.after.hsnCode,
              quantity: fix.after.quantity,
              unit_price: fix.after.unitPrice,
              line_total: fix.after.lineTotal,
              tax_rate: fix.after.taxRate
            })
            .eq('id', fix.itemId)
            .eq('user_id', userId);
          if (legacyFixErr) {
            if (isIntegerTypeError(legacyFixErr)) throw new Error(SUPABASE_MIGRATION_HINT);
            throw legacyFixErr;
          }
        } else if (fixErr) {
          if (isIntegerTypeError(fixErr)) throw new Error(SUPABASE_MIGRATION_HINT);
          throw fixErr;
        }
      } else {
        db.prepare(`
          UPDATE z_report_items
          SET product_id = ?, product_name = ?, hsn_code = ?, quantity = ?, unit_price = ?, line_total = ?, tax_rate = ?
          WHERE id = ? AND user_id = ?
        `).run(
          fix.productId,
          fix.productName,
          fix.after.hsnCode,
          fix.after.quantity,
          fix.after.unitPrice,
          fix.after.lineTotal,
          fix.after.taxRate,
          fix.itemId,
          userId
        );
      }
      affectedReportIds.add(fix.reportId);
      fixedItemsCount++;
    }

    // Recalculate parent report totals cleanly when items changed
    for (const repId of affectedReportIds) {
      if (isSupabaseEnabled()) {
        const { data: repItems } = await supabase
          .from('z_report_items')
          .select('quantity, line_total')
          .eq('z_report_id', repId);
        const { data: rep } = await supabase
          .from('z_reports')
          .select('discount')
          .eq('id', repId)
          .maybeSingle();

        const totalQty = roundQty((repItems || []).reduce((acc, it) => acc + parseDecimalQty(it.quantity, 1), 0));
        const gross = roundMoney((repItems || []).reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0));
        const net = Math.max(0, roundMoney(gross - (parseFloat(rep?.discount) || 0)));

        const { error: repUpdErr } = await supabase
          .from('z_reports')
          .update({ total_items_sold: totalQty, gross_sales: gross, net_sales: net })
          .eq('id', repId)
          .eq('user_id', userId);
        if (repUpdErr) {
          if (isIntegerTypeError(repUpdErr)) throw new Error(SUPABASE_MIGRATION_HINT);
          throw repUpdErr;
        }
      } else {
        const repItems = db.prepare('SELECT quantity, line_total FROM z_report_items WHERE z_report_id = ?').all(repId);
        const rep = db.prepare('SELECT discount FROM z_reports WHERE id = ?').get(repId);
        const totalQty = roundQty(repItems.reduce((acc, it) => acc + parseDecimalQty(it.quantity, 1), 0));
        const gross = roundMoney(repItems.reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0));
        const net = Math.max(0, roundMoney(gross - (parseFloat(rep?.discount) || 0)));

        db.prepare('UPDATE z_reports SET total_items_sold = ?, gross_sales = ?, net_sales = ? WHERE id = ? AND user_id = ?')
          .run(totalQty, gross, net, repId, userId);
      }
    }
  }

  return {
    stats: { mergedCount, aliasedCount, fixedItemsCount },
    products: await getProducts(userId),
    zReports: await getZReports(userId),
    aliases: await getProductAliases(userId),
    audit: await auditReconciliation(userId)
  };
};
