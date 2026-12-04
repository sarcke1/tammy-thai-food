-- Tammy Thai Food: catalogue fournisseur et déclarations allergènes des ingrédients.
-- Tables internes, accessibles aux administrateurs uniquement.

create table if not exists public.food_allergens (
  code text primary key,
  name_fr text not null,
  eu_order smallint not null unique
);
insert into public.food_allergens(code,name_fr,eu_order) values
('GLUTEN','Céréales contenant du gluten',1),('CRUSTACEANS','Crustacés',2),('EGGS','Œufs',3),('FISH','Poissons',4),('PEANUTS','Arachides',5),('SOY','Soja',6),('MILK','Lait',7),('NUTS','Fruits à coque',8),('CELERY','Céleri',9),('MUSTARD','Moutarde',10),('SESAME','Graines de sésame',11),('SULPHITES','Anhydride sulfureux et sulfites',12),('LUPIN','Lupin',13),('MOLLUSCS','Mollusques',14)
on conflict(code) do update set name_fr=excluded.name_fr,eu_order=excluded.eu_order;

create table if not exists public.ingredient_supplier_products (
 id uuid primary key default gen_random_uuid(),
 ingredient_id uuid references public.ingredients(id) on delete set null,
 product_name text not null,
 brand text not null,
 supplier text,
 supplier_importer text,
 package_quantity numeric check(package_quantity is null or package_quantity>0),
 package_unit text,
 purchase_price_eur numeric(10,2) check(purchase_price_eur is null or purchase_price_eur>=0),
 purchase_date date,
 receipt_reference text,
 label_ingredients text,
 declared_trace_statement text,
 label_verification_status text not null default 'to_review' check(label_verification_status in ('to_review','verified','needs_recheck')),
 label_checked_at date,
 notes text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.ingredient_supplier_product_allergens (
 supplier_product_id uuid not null references public.ingredient_supplier_products(id) on delete cascade,
 allergen_code text not null references public.food_allergens(code),
 declaration_type text not null check(declaration_type in ('ingredient','may_contain')),
 source_text text,
 primary key(supplier_product_id,allergen_code,declaration_type)
);
create table if not exists public.ingredient_purchase_lines (
 id uuid primary key default gen_random_uuid(),
 supplier_product_id uuid not null references public.ingredient_supplier_products(id) on delete restrict,
 purchase_date date not null,
 supplier text not null,
 receipt_reference text,
 quantity numeric not null default 1 check(quantity>0),
 unit_price_eur numeric(10,2) not null check(unit_price_eur>=0),
 total_price_eur numeric(10,2) not null check(total_price_eur>=0),
 notes text,
 created_at timestamptz not null default now()
);

alter table public.food_allergens enable row level security;
alter table public.ingredient_supplier_products enable row level security;
alter table public.ingredient_supplier_product_allergens enable row level security;
alter table public.ingredient_purchase_lines enable row level security;
drop policy if exists "Admins manage food allergens" on public.food_allergens;
create policy "Admins manage food allergens" on public.food_allergens for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "Admins manage supplier products" on public.ingredient_supplier_products;
create policy "Admins manage supplier products" on public.ingredient_supplier_products for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "Admins manage supplier product allergens" on public.ingredient_supplier_product_allergens;
create policy "Admins manage supplier product allergens" on public.ingredient_supplier_product_allergens for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "Admins manage ingredient purchase lines" on public.ingredient_purchase_lines;
create policy "Admins manage ingredient purchase lines" on public.ingredient_purchase_lines for all to authenticated using (is_admin()) with check (is_admin());
grant select,insert,update,delete on public.food_allergens,public.ingredient_supplier_products,public.ingredient_supplier_product_allergens,public.ingredient_purchase_lines to authenticated;
