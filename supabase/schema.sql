-- Savora FDMS — Supabase PostgreSQL Schema
-- Run this script once in your Supabase SQL Editor before connecting SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY.

CREATE TABLE IF NOT EXISTS kitchens (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  locality TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  description TEXT NOT NULL,
  prep_minutes INTEGER NOT NULL DEFAULT 25,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 4.80,
  review_count INTEGER NOT NULL DEFAULT 1,
  capacity_status TEXT NOT NULL DEFAULT 'open',
  image_url TEXT NOT NULL,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id BIGSERIAL PRIMARY KEY,
  kitchen_id BIGINT NOT NULL REFERENCES kitchens(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  price_inr INTEGER NOT NULL,
  allergens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  dietary_tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_signature BOOLEAN NOT NULL DEFAULT FALSE,
  prep_minutes INTEGER NOT NULL DEFAULT 20,
  image_url TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS customer_profiles (
  id BIGSERIAL PRIMARY KEY,
  customer_key TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  allergies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  strict_guardrail BOOLEAN NOT NULL DEFAULT TRUE,
  dietary_preference TEXT NOT NULL DEFAULT 'No preference',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS saved_addresses (
  id BIGSERIAL PRIMARY KEY,
  customer_key TEXT NOT NULL,
  label TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  street_line TEXT NOT NULL,
  locality TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  landmark TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS favorites (
  id BIGSERIAL PRIMARY KEY,
  customer_key TEXT NOT NULL,
  kitchen_id BIGINT NOT NULL REFERENCES kitchens(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (customer_key, kitchen_id)
);

CREATE TABLE IF NOT EXISTS accounts (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  status TEXT NOT NULL DEFAULT 'active',
  assigned_kitchen_name TEXT,
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  customer_key TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  kitchen_id BIGINT NOT NULL REFERENCES kitchens(id),
  kitchen_name TEXT NOT NULL,
  locality TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'placed',
  delivery_pin TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL DEFAULT 30,
  subtotal_inr INTEGER NOT NULL,
  delivery_fee_inr INTEGER NOT NULL,
  discount_inr INTEGER NOT NULL DEFAULT 0,
  total_inr INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'COD',
  coupon_code TEXT,
  eco_delivery BOOLEAN NOT NULL DEFAULT TRUE,
  allergy_notes TEXT NOT NULL DEFAULT '',
  group_order_code TEXT,
  split_mode TEXT,
  rating INTEGER,
  feedback_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id BIGINT NOT NULL,
  item_name TEXT NOT NULL,
  unit_price_inr INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  participant_name TEXT,
  allergens_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS group_orders (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  kitchen_id BIGINT NOT NULL REFERENCES kitchens(id),
  host_name TEXT NOT NULL,
  split_mode TEXT NOT NULL DEFAULT 'itemized',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_order_items (
  id BIGSERIAL PRIMARY KEY,
  group_order_id BIGINT NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
  participant_name TEXT NOT NULL,
  menu_item_id BIGINT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1,
  allergy_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_customer_key ON orders(customer_key);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_group_orders_created_at ON group_orders(created_at DESC);

