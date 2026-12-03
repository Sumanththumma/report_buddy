-- =========================================================================
-- RetailKhata (Report Buddy) - Complete Supabase Database Schema
-- Run this script in the Supabase SQL Editor (https://supabase.com/dashboard)
-- =========================================================================

-- 1. Users / Retail Shops Table
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  owner_name TEXT,
  store_category TEXT DEFAULT 'General Retail',
  tagline TEXT DEFAULT 'Your neighborhood retail shop',
  logo_icon TEXT DEFAULT 'Store',
  theme_color TEXT DEFAULT 'indigo',
  phone TEXT,
  address TEXT,
  receipt_footer TEXT DEFAULT 'Thank you for shopping with us! Please visit again.',
  gstin TEXT,
  currency TEXT DEFAULT '₹',
  gemini_api_key TEXT,
  gemini_preferred_model TEXT DEFAULT 'gemini-2.0-flash',
  dark_mode INTEGER DEFAULT 1,
  role TEXT DEFAULT 'owner',
  bank_name TEXT,
  bank_account_no TEXT,
  bank_ifsc TEXT,
  bank_branch TEXT,
  upi_id TEXT,
  invoice_terms TEXT DEFAULT 'Goods once sold will not be taken back or exchanged. Subject to local jurisdiction.',
  invoice_prefix TEXT DEFAULT 'INV',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safe column migrations for existing Supabase deployments
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bank_name TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bank_account_no TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bank_ifsc TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bank_branch TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS invoice_terms TEXT DEFAULT 'Goods once sold will not be taken back or exchanged. Subject to local jurisdiction.';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS invoice_prefix TEXT DEFAULT 'INV';

-- 2. Products Catalog Table
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  price NUMERIC NOT NULL,
  cost_price NUMERIC DEFAULT 0,
  tax_rate NUMERIC DEFAULT 18,
  unit TEXT DEFAULT 'pcs',
  category TEXT DEFAULT 'General',
  stock INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Daily Z-Reports Table
CREATE TABLE IF NOT EXISTS public.z_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  report_number TEXT,
  closing_time TEXT,
  store_name TEXT,
  register_id TEXT,
  gross_sales NUMERIC DEFAULT 0,
  net_sales NUMERIC DEFAULT 0,
  discount NUMERIC DEFAULT 0,
  tax_total NUMERIC DEFAULT 0,
  total_items_sold NUMERIC DEFAULT 0,
  payment_cash NUMERIC DEFAULT 0,
  payment_upi NUMERIC DEFAULT 0,
  payment_card NUMERIC DEFAULT 0,
  raw_image_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date)
);

-- 4. Z-Report Line Items Table
CREATE TABLE IF NOT EXISTS public.z_report_items (
  id TEXT PRIMARY KEY,
  z_report_id TEXT NOT NULL REFERENCES public.z_reports(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id TEXT,
  product_name TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  unit TEXT DEFAULT 'pcs',
  unit_price NUMERIC NOT NULL,
  line_total NUMERIC NOT NULL,
  tax_rate NUMERIC DEFAULT 18,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4b. Product Aliases Table (Deterministic OCR/Receipt -> Catalog Mapping)
CREATE TABLE IF NOT EXISTS public.product_aliases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  alias_name TEXT NOT NULL,
  normalized_alias TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, normalized_alias)
);

-- Safe column & type migrations for existing Supabase deployments
ALTER TABLE public.z_reports ALTER COLUMN total_items_sold TYPE NUMERIC USING total_items_sold::NUMERIC;
ALTER TABLE public.z_report_items ADD COLUMN IF NOT EXISTS product_id TEXT;
ALTER TABLE public.z_report_items ALTER COLUMN quantity TYPE NUMERIC USING quantity::NUMERIC;

-- 5. B2B Buyers / Parties Directory
CREATE TABLE IF NOT EXISTS public.b2b_customers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  gstin TEXT,
  state_code TEXT,
  phone TEXT,
  email TEXT,
  billing_address TEXT,
  shipping_address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. B2B GST Tax Invoices
CREATE TABLE IF NOT EXISTS public.b2b_invoices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  customer_id TEXT,
  invoice_number TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT,
  po_number TEXT,
  buyer_name TEXT NOT NULL,
  buyer_gstin TEXT,
  buyer_phone TEXT,
  buyer_email TEXT,
  buyer_address TEXT,
  place_of_supply TEXT,
  supply_type TEXT DEFAULT 'INTRA',
  pricing_mode TEXT DEFAULT 'EXCLUSIVE',
  subtotal_taxable NUMERIC DEFAULT 0,
  discount_total NUMERIC DEFAULT 0,
  shipping_charge NUMERIC DEFAULT 0,
  cgst_total NUMERIC DEFAULT 0,
  sgst_total NUMERIC DEFAULT 0,
  igst_total NUMERIC DEFAULT 0,
  tax_total NUMERIC DEFAULT 0,
  round_off NUMERIC DEFAULT 0,
  grand_total NUMERIC DEFAULT 0,
  paid_amount NUMERIC DEFAULT 0,
  payment_mode TEXT DEFAULT 'Credit',
  status TEXT DEFAULT 'Draft',
  deduct_stock INTEGER DEFAULT 1,
  stock_deducted INTEGER DEFAULT 0,
  notes TEXT,
  terms TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, invoice_number)
);

-- 7. B2B Invoice Line Items
CREATE TABLE IF NOT EXISTS public.b2b_invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES public.b2b_invoices(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id TEXT,
  product_name TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  unit TEXT DEFAULT 'pcs',
  unit_price NUMERIC NOT NULL,
  discount_percent NUMERIC DEFAULT 0,
  tax_rate NUMERIC DEFAULT 5,
  taxable_value NUMERIC NOT NULL,
  cgst_amount NUMERIC DEFAULT 0,
  sgst_amount NUMERIC DEFAULT 0,
  igst_amount NUMERIC DEFAULT 0,
  line_total NUMERIC NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- High-speed indexes
CREATE INDEX IF NOT EXISTS idx_products_user ON public.products(user_id);
CREATE INDEX IF NOT EXISTS idx_product_aliases_user ON public.product_aliases(user_id, normalized_alias);
CREATE INDEX IF NOT EXISTS idx_zreports_user_date ON public.z_reports(user_id, date);
CREATE INDEX IF NOT EXISTS idx_zreport_items_report ON public.z_report_items(z_report_id);
CREATE INDEX IF NOT EXISTS idx_b2b_customers_user ON public.b2b_customers(user_id);
CREATE INDEX IF NOT EXISTS idx_b2b_invoices_user_date ON public.b2b_invoices(user_id, invoice_date);
CREATE INDEX IF NOT EXISTS idx_b2b_invoice_items_inv ON public.b2b_invoice_items(invoice_id);

-- Row Level Security (RLS) - Permissive for authenticated server / service role
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.z_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.z_report_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_invoice_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Full access for backend server" ON public.users;
CREATE POLICY "Full access for backend server" ON public.users FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.products;
CREATE POLICY "Full access for backend server" ON public.products FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.product_aliases;
CREATE POLICY "Full access for backend server" ON public.product_aliases FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.z_reports;
CREATE POLICY "Full access for backend server" ON public.z_reports FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.z_report_items;
CREATE POLICY "Full access for backend server" ON public.z_report_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.b2b_customers;
CREATE POLICY "Full access for backend server" ON public.b2b_customers FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.b2b_invoices;
CREATE POLICY "Full access for backend server" ON public.b2b_invoices FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Full access for backend server" ON public.b2b_invoice_items;
CREATE POLICY "Full access for backend server" ON public.b2b_invoice_items FOR ALL USING (true) WITH CHECK (true);
