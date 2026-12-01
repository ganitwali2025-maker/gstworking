-- ==============================================================================
-- Migration: 001_working_steps_groups.sql
-- Purpose: Schema additions for Working Steps Groups (A - F)
-- SAKHT NIYAM: Purane tables aur columns ko change ya drop nahi kiya gaya hai.
-- Sirf optional columns aur naye tables add kiye gaye hain.
-- ==============================================================================

-- 1. Optional fields for Purchase Register (Rule 37, 37A, Section 17(5) Blocked Credit)
ALTER TABLE IF EXISTS purchase_register
  ADD COLUMN IF NOT EXISTS payment_date DATE NULL,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(15,2) NULL,
  ADD COLUMN IF NOT EXISTS is_blocked_17_5 BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS blocked_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS supplier_tax_unpaid_37a BOOLEAN DEFAULT FALSE;

-- 2. GSTR-9 Annual Return filing dates per Financial Year (for Section 16(4) time-limit)
CREATE TABLE IF NOT EXISTS gstr9_filing_dates (
  fy VARCHAR(20) PRIMARY KEY,
  gstr9_filed_date DATE NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Books-Returns Tie-out Ledger Balances (for Group D3)
CREATE TABLE IF NOT EXISTS ledger_balances (
  id VARCHAR(64) PRIMARY KEY,
  fy VARCHAR(20) NOT NULL,
  month VARCHAR(20) NOT NULL,
  account_name VARCHAR(100) NOT NULL,
  books_amount NUMERIC(15,2) DEFAULT 0,
  return_amount NUMERIC(15,2) DEFAULT 0,
  difference_amount NUMERIC(15,2) DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Electronic Credit / Cash Ledger Opening Balances (for Group E2)
CREATE TABLE IF NOT EXISTS electronic_ledger_balances (
  id VARCHAR(64) PRIMARY KEY,
  fy VARCHAR(20) NOT NULL,
  month VARCHAR(20) NOT NULL,
  igst_credit NUMERIC(15,2) DEFAULT 0,
  cgst_credit NUMERIC(15,2) DEFAULT 0,
  sgst_credit NUMERIC(15,2) DEFAULT 0,
  cess_credit NUMERIC(15,2) DEFAULT 0,
  cash_balance NUMERIC(15,2) DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Return Filing Tracker (for Group F1)
CREATE TABLE IF NOT EXISTS return_filing_tracker (
  id VARCHAR(64) PRIMARY KEY,
  fy VARCHAR(20) NOT NULL,
  month VARCHAR(20) NOT NULL,
  return_type VARCHAR(50) NOT NULL,
  due_date DATE NULL,
  filed_date DATE NULL,
  arn VARCHAR(50) NULL,
  status VARCHAR(20) DEFAULT 'Pending',
  days_late INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Audit Trail & Working Papers (for Group F3)
CREATE TABLE IF NOT EXISTS audit_trail_entries (
  id VARCHAR(64) PRIMARY KEY,
  date DATE NOT NULL,
  month VARCHAR(20) NOT NULL,
  inv_no VARCHAR(100),
  supplier VARCHAR(200),
  status VARCHAR(20) NOT NULL,
  note TEXT,
  author VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Rule 42 / 43 Reversals (Manual entry amounts)
CREATE TABLE IF NOT EXISTS rule_42_43_reversals (
  id VARCHAR(64) PRIMARY KEY,
  fy VARCHAR(20) NOT NULL,
  month VARCHAR(20) NOT NULL,
  rule_type VARCHAR(20) NOT NULL, -- 'Rule 42' or 'Rule 43'
  amount NUMERIC(15,2) DEFAULT 0,
  remarks TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
