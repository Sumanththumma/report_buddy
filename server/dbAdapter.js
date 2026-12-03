import db, { initDatabase } from './database.js';
import { supabase, isSupabaseEnabled } from './supabase.js';
import bcrypt from 'bcryptjs';

export const isCloudDatabase = () => isSupabaseEnabled();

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

    // Reassign all source items to target product name, HSN, and tax rate
    if (sourceItems && sourceItems.length > 0) {
      await supabase
        .from('z_report_items')
        .update({
          product_name: updatedTargetFields.name,
          hsn_code: updatedTargetFields.hsn_code,
          tax_rate: updatedTargetFields.tax_rate
        })
        .eq('user_id', userId)
        .ilike('product_name', source.name.trim());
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
        const totalQty = repItems.reduce((acc, it) => acc + (parseInt(it.quantity, 10) || 1), 0);
        const totalVal = repItems.reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0);

        await supabase
          .from('z_report_items')
          .update({
            quantity: totalQty,
            line_total: totalVal,
            unit_price: totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : first.unit_price
          })
          .eq('id', first.id);

        const idsToDelete = remaining.map(r => r.id);
        await supabase
          .from('z_report_items')
          .delete()
          .in('id', idsToDelete);
      }
    }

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
      SET product_name = ?, hsn_code = ?, tax_rate = ?
      WHERE user_id = ? AND LOWER(TRIM(product_name)) = LOWER(TRIM(?))
    `).run(finalName, finalHsn, finalTax, userId, source.name);

    // Consolidate same-day line items
    for (const repId of affectedReportIds) {
      const repItems = db.prepare(`
        SELECT * FROM z_report_items
        WHERE z_report_id = ? AND LOWER(TRIM(product_name)) = LOWER(TRIM(?))
      `).all(repId, finalName);

      if (repItems.length > 1) {
        const first = repItems[0];
        const remaining = repItems.slice(1);
        const totalQty = repItems.reduce((acc, it) => acc + (parseInt(it.quantity, 10) || 1), 0);
        const totalVal = repItems.reduce((acc, it) => acc + (parseFloat(it.line_total) || 0), 0);
        const resolvedUnitPrice = totalQty > 0 ? Math.round((totalVal / totalQty) * 100) / 100 : first.unit_price;

        db.prepare(`
          UPDATE z_report_items
          SET quantity = ?, line_total = ?, unit_price = ?
          WHERE id = ?
        `).run(totalQty, totalVal, resolvedUnitPrice, first.id);

        for (const rem of remaining) {
          db.prepare('DELETE FROM z_report_items WHERE id = ?').run(rem.id);
        }
      }
    }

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
    if (repErr) throw repErr;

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

    return (reports || []).map(r => ({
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
      totalItemsSold: parseInt(r.total_items_sold, 10) || 0,
      paymentBreakdown: {
        cash: parseFloat(r.payment_cash) || 0,
        upi: parseFloat(r.payment_upi) || 0,
        card: parseFloat(r.payment_card) || 0
      },
      rawImageUrl: r.raw_image_url,
      notes: r.notes,
      items: items.filter(i => i.z_report_id === r.id).map(i => ({
        id: i.id,
        name: i.product_name,
        productName: i.product_name,
        hsn: i.hsn_code,
        hsnCode: i.hsn_code,
        quantity: i.quantity,
        qty: i.quantity,
        unit: i.unit || 'pcs',
        price: parseFloat(i.unit_price) || 0,
        unitPrice: parseFloat(i.unit_price) || 0,
        total: parseFloat(i.line_total) || 0,
        lineTotal: parseFloat(i.line_total) || 0,
        taxRate: parseFloat(i.tax_rate) || 18
      }))
    }));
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

    return (reports || []).map(r => ({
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
      totalItemsSold: parseInt(r.total_items_sold, 10) || 0,
      paymentBreakdown: {
        cash: parseFloat(r.payment_cash) || 0,
        upi: parseFloat(r.payment_upi) || 0,
        card: parseFloat(r.payment_card) || 0
      },
      rawImageUrl: r.raw_image_url,
      notes: r.notes,
      items: getItems.all(r.id).map(i => ({
        id: i.id,
        name: i.product_name,
        productName: i.product_name,
        hsn: i.hsn_code,
        hsnCode: i.hsn_code,
        quantity: i.quantity,
        qty: i.quantity,
        unit: i.unit || 'pcs',
        price: parseFloat(i.unit_price) || 0,
        unitPrice: parseFloat(i.unit_price) || 0,
        total: parseFloat(i.line_total) || 0,
        lineTotal: parseFloat(i.line_total) || 0,
        taxRate: parseFloat(i.tax_rate) || 18
      }))
    }));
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

    return {
      id: report.id,
      date: report.date,
      reportNumber: report.report_number,
      closingTime: report.closing_time,
      storeName: report.store_name,
      registerId: report.register_id,
      grossSales: parseFloat(report.gross_sales) || 0,
      netSales: parseFloat(report.net_sales) || 0,
      discount: parseFloat(report.discount) || 0,
      taxTotal: parseFloat(report.tax_total) || 0,
      totalItemsSold: parseInt(report.total_items_sold, 10) || 0,
      paymentBreakdown: {
        cash: parseFloat(report.payment_cash) || 0,
        upi: parseFloat(report.payment_upi) || 0,
        card: parseFloat(report.payment_card) || 0
      },
      rawImageUrl: report.raw_image_url,
      notes: report.notes,
      items: (items || []).map(i => ({
        id: i.id,
        name: i.product_name,
        productName: i.product_name,
        hsn: i.hsn_code,
        hsnCode: i.hsn_code,
        quantity: i.quantity,
        qty: i.quantity,
        unit: i.unit || 'pcs',
        price: parseFloat(i.unit_price) || 0,
        unitPrice: parseFloat(i.unit_price) || 0,
        total: parseFloat(i.line_total) || 0,
        lineTotal: parseFloat(i.line_total) || 0,
        taxRate: parseFloat(i.tax_rate) || 18
      }))
    };
  } else {
    const r = db.prepare('SELECT * FROM z_reports WHERE user_id = ? AND date = ?').get(userId, date);
    if (!r) return null;
    const items = db.prepare('SELECT * FROM z_report_items WHERE z_report_id = ?').all(r.id);
    return {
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
      totalItemsSold: parseInt(r.total_items_sold, 10) || 0,
      paymentBreakdown: {
        cash: parseFloat(r.payment_cash) || 0,
        upi: parseFloat(r.payment_upi) || 0,
        card: parseFloat(r.payment_card) || 0
      },
      rawImageUrl: r.raw_image_url,
      notes: r.notes,
      items: items.map(i => ({
        id: i.id,
        name: i.product_name,
        productName: i.product_name,
        hsn: i.hsn_code,
        hsnCode: i.hsn_code,
        quantity: i.quantity,
        qty: i.quantity,
        unit: i.unit || 'pcs',
        price: parseFloat(i.unit_price) || 0,
        unitPrice: parseFloat(i.unit_price) || 0,
        total: parseFloat(i.line_total) || 0,
        lineTotal: parseFloat(i.line_total) || 0,
        taxRate: parseFloat(i.tax_rate) || 18
      }))
    };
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
  const reportId = reportData.id || `z-${targetDate}-${Date.now().toString().slice(-4)}`;

  const paymentCash = parseFloat(reportData.paymentBreakdown?.cash ?? reportData.paymentCash) || 0;
  const paymentUpi = parseFloat(reportData.paymentBreakdown?.upi ?? reportData.paymentUpi) || 0;
  const paymentCard = parseFloat(reportData.paymentBreakdown?.card ?? reportData.paymentCard) || 0;
  const grossSales = parseFloat(reportData.grossSales) || 0;
  const netSales = parseFloat(reportData.netSales) || 0;
  const discount = parseFloat(reportData.discount) || 0;
  const taxTotal = parseFloat(reportData.taxTotal) || 0;
  const totalItemsSold = parseInt(reportData.totalItemsSold, 10) || 
    (items.reduce((acc, i) => acc + (parseInt(i.quantity || i.qty, 10) || 1), 0));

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
    // Delete any remaining report for this date
    await supabase.from('z_reports').delete().eq('user_id', reportData.userId).eq('date', targetDate);

    // Also clean up any trash entry for this date
    try {
      db.prepare('DELETE FROM z_reports_trash WHERE user_id = ? AND date = ?').run(reportData.userId, targetDate);
    } catch (e) {}

    // 2. Insert fresh report record
    const { error: repErr } = await supabase.from('z_reports').insert([{
      id: reportId,
      user_id: reportData.userId,
      date: targetDate,
      report_number: reportData.reportNumber || 'Z-Report',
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
    if (repErr) throw repErr;

    // 3. Fetch existing catalog products to uphold the Holy Grail principle
    const { data: existingProds } = await supabase
      .from('products')
      .select('id, name, price, stock, hsn_code, category, unit, tax_rate')
      .eq('user_id', reportData.userId);

    const prodMap = new Map();
    (existingProds || []).forEach(p => prodMap.set((p.name || '').toLowerCase().trim(), p));

    // 4. Insert line items with guaranteed unique primary keys
    if (items.length > 0) {
      const formattedItems = items.map((i, idx) => {
        const rawName = (i.productName || i.name || '').trim();
        const key = rawName.toLowerCase();
        // Holy Grail: Inherit curated details (HSN, GST rate, Unit) from catalog if product matches
        const catalogMatch = prodMap.get(key);
        const resolvedName = catalogMatch ? catalogMatch.name : (rawName || 'Item');
        const resolvedHsn = catalogMatch?.hsn_code || i.hsnCode || i.hsn || '999999';
        const resolvedTax = catalogMatch?.tax_rate ?? (parseFloat(i.taxRate) || 18);
        const resolvedUnit = catalogMatch?.unit || i.unit || 'pcs';

        return {
          id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 9)}`,
          z_report_id: reportId,
          user_id: reportData.userId,
          product_name: resolvedName,
          hsn_code: resolvedHsn,
          quantity: parseInt(i.quantity || i.qty, 10) || 1,
          unit: resolvedUnit,
          unit_price: parseFloat(i.unitPrice || i.price) || 0,
          line_total: parseFloat(i.lineTotal || i.total) || 0,
          tax_rate: resolvedTax
        };
      });
      const { error: itemErr } = await supabase.from('z_report_items').insert(formattedItems);
      if (itemErr) throw itemErr;
    }

    // 5. Process user-reviewed / manually categorized new products
    // Holy Grail Principle: Existing catalog products must never be overwritten or modified by receipt scans!
    // Only genuinely new items (not merged into existing varieties) get inserted into the catalog.
    if (configuredProducts.length > 0) {
      for (const prod of configuredProducts) {
        if (prod.addToCatalog === false || prod.action === 'merge') continue;
        const prodName = (prod.name || prod.productName || '').trim();
        if (!prodName || isNoiseName(prodName)) continue;
        const key = prodName.toLowerCase();

        // If it already exists in the catalog, DO NOT alter its details (Holy Grail)
        if (prodMap.has(key)) continue;

        const uPrice = parseFloat(prod.price || prod.unitPrice) || 0;
        const cPrice = parseFloat(prod.costPrice) || Math.round(uPrice * 0.7);
        const hsn = prod.hsnCode || prod.hsn || '999999';
        const tax = parseFloat(prod.taxRate) || 18;
        const unit = prod.unit || 'pcs';
        const category = (prod.category || 'General').trim();
        const stock = parseInt(prod.stock, 10) || 50;

        const newProdId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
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
        prodMap.set(key, { id: newProdId, name: prodName, price: uPrice, hsn_code: hsn, category, unit, tax_rate: tax });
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
      reportData.reportNumber || 'Z-Report',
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

    // Fetch existing catalog products for SQLite to uphold Holy Grail
    const existingProds = db.prepare('SELECT id, name, price, stock, hsn_code, category, unit, tax_rate FROM products WHERE user_id = ?').all(reportData.userId);
    const prodMap = new Map();
    existingProds.forEach(p => prodMap.set((p.name || '').toLowerCase().trim(), p));

    const insertItem = db.prepare(`
      INSERT INTO z_report_items (id, z_report_id, user_id, product_name, hsn_code, quantity, unit, unit_price, line_total, tax_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    items.forEach((item, idx) => {
      const rawName = (item.productName || item.name || '').trim();
      const key = rawName.toLowerCase();
      const catalogMatch = prodMap.get(key);
      const resolvedName = catalogMatch ? catalogMatch.name : (rawName || 'Item');
      const resolvedHsn = catalogMatch?.hsn_code || item.hsnCode || item.hsn || '999999';
      const resolvedTax = catalogMatch?.tax_rate ?? (parseFloat(item.taxRate) || 18);
      const resolvedUnit = catalogMatch?.unit || item.unit || 'pcs';
      const uPrice = parseFloat(item.unitPrice || item.price) || 0;
      const qty = parseInt(item.quantity || item.qty, 10) || 1;
      const lTotal = parseFloat(item.lineTotal || item.total) || 0;

      insertItem.run(
        `item-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 9)}`,
        reportId,
        reportData.userId,
        resolvedName,
        resolvedHsn,
        qty,
        resolvedUnit,
        uPrice,
        lTotal,
        resolvedTax
      );
    });

    // Process user-reviewed / manually categorized new products for SQLite
    // Holy Grail: DO NOT overwrite existing products. Only insert genuinely new items.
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
        if (prodMap.has(key)) continue; // Holy Grail: Existing product remains untouched

        const uPrice = parseFloat(prod.price || prod.unitPrice) || 0;
        const cPrice = parseFloat(prod.costPrice) || Math.round(uPrice * 0.7);
        const hsn = prod.hsnCode || prod.hsn || '999999';
        const tax = parseFloat(prod.taxRate) || 18;
        const unit = prod.unit || 'pcs';
        const category = (prod.category || 'General').trim();
        const stock = parseInt(prod.stock, 10) || 50;

        const newId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        insertNewProd.run(
          newId,
          reportData.userId,
          prodName,
          hsn,
          uPrice,
          cPrice,
          tax,
          unit,
          category,
          stock
        );
        prodMap.set(key, { id: newId, name: prodName, price: uPrice, hsn_code: hsn, category, unit, tax_rate: tax });
      }
    }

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
        totalItemsSold: parseInt(rep.total_items_sold, 10) || 0,
        paymentBreakdown: {
          cash: parseFloat(rep.payment_cash) || 0,
          upi: parseFloat(rep.payment_upi) || 0,
          card: parseFloat(rep.payment_card) || 0
        },
        rawImageUrl: rep.raw_image_url,
        notes: rep.notes,
        items: (existingItems || []).map(i => ({
          id: i.id,
          name: i.product_name,
          productName: i.product_name,
          hsn: i.hsn_code,
          hsnCode: i.hsn_code,
          quantity: i.quantity,
          qty: i.quantity,
          unit: i.unit || 'pcs',
          price: parseFloat(i.unit_price) || 0,
          unitPrice: parseFloat(i.unit_price) || 0,
          total: parseFloat(i.line_total) || 0,
          lineTotal: parseFloat(i.line_total) || 0,
          taxRate: parseFloat(i.tax_rate) || 18
        }))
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
        totalItemsSold: parseInt(r.total_items_sold, 10) || 0,
        paymentBreakdown: {
          cash: parseFloat(r.payment_cash) || 0,
          upi: parseFloat(r.payment_upi) || 0,
          card: parseFloat(r.payment_card) || 0
        },
        rawImageUrl: r.raw_image_url,
        notes: r.notes,
        items: items.map(i => ({
          id: i.id,
          name: i.product_name,
          productName: i.product_name,
          hsn: i.hsn_code,
          hsnCode: i.hsn_code,
          quantity: i.quantity,
          qty: i.quantity,
          unit: i.unit || 'pcs',
          price: parseFloat(i.unit_price) || 0,
          unitPrice: parseFloat(i.unit_price) || 0,
          total: parseFloat(i.line_total) || 0,
          lineTotal: parseFloat(i.line_total) || 0,
          taxRate: parseFloat(i.tax_rate) || 18
        }))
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
