-- Index idempotent : un produit fournisseur est identifié par nom + marque.
create unique index if not exists ingredient_supplier_products_name_brand_uq on public.ingredient_supplier_products(product_name,brand);

insert into public.ingredients(name,purchase_unit,purchase_price_eur,notes)
values ('Sauce d’assaisonnement Golden Mountain','portion',null,'Ingrédient créé pour rattacher le produit fournisseur et sa déclaration allergènes.'),('Assaisonnement porc RosDee','g',null,'Ingrédient créé pour rattacher le produit fournisseur et sa déclaration allergènes.')
on conflict(name) do nothing;

insert into public.ingredient_supplier_products
(ingredient_id,product_name,brand,supplier,supplier_importer,package_quantity,package_unit,purchase_price_eur,purchase_date,receipt_reference,label_ingredients,declared_trace_statement,label_verification_status,label_checked_at,notes)
values
((select id from public.ingredients where name='Sauce soja'),'Thin Soy Sauce — Dek Som Boon','Dek Som Boon','EXO STORE, 52 avenue de Choisy, 75013 Paris','PARIS STORE TC2N, 15–21 rue du Puits Dixme, 94320 Thiais',null,'bouteille',3.99,'2026-12-04','Ticket 45 0001 001 00104415','Eau 25,2 %, soja dégraissé 25 %, blé 25 %, sel 18 %, sucre 6,3 %, exhausteurs de goût E621 (0,15 %), E631, E627, conservateur E211 (0,1 %), colorant E150c (0,1 %), arôme (0,1 %).',null,'to_review',null,'Contenance non lisible sur les photos fournies ; à compléter. Prix d’achat TTC du ticket.'),
((select id from public.ingredients where name='Sauce d’assaisonnement Golden Mountain'),'Seasoning Sauce — Golden Mountain','Golden Mountain','EXO STORE, 52 avenue de Choisy, 75013 Paris','PARIS STORE SA, 94320 Thiais',600,'ml',2.79,'2026-12-04','Ticket 45 0001 001 00104415','Sauce soja (protéines 7 %) : soja, maïs, blé (gluten) 85 % ; sucres 6 %, eau 4,92 %, sel 4 %, benzoate de sodium E211 (0,06 %), exhausteur E635 (0,02 %).',null,'to_review',null,'Prix TTC. Informations retranscrites de l’étiquette photographiée.'),
((select id from public.ingredients where name='Sauce poisson tamarin'),'Fish Sauce — Squid Brand','Squid','EXO STORE, 52 avenue de Choisy, 75013 Paris','Asia Express Food, Kampen, Pays-Bas',725,'ml',2.59,'2026-12-04','Ticket 45 0001 001 00104415','Anchois (Encrasicholina spp.) 77 %, sel, sucre.','Cristaux de sel possibles ; mention de traces allergènes non visible sur la photo.','to_review',null,'Prix TTC. Dénomination sur le ticket : « SAUCE POISSON SE ».'),
((select id from public.ingredients where name='Assaisonnement porc RosDee'),'RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','EXO STORE, 52 avenue de Choisy, 75013 Paris','PARIS STORE TC2N, 15–21 rue du Puits Dixme, 94320 Thiais',400,'g',6.39,'2026-12-04','Ticket 45 0001 001 00104415','Sel iodé, glutamate monosodique E621, sucre, maltodextrine, arôme artificiel de porc, épices, arôme identique à la nature, huile de palme, 5’-ribonucléotide disodique E635, colorant caramel E150a.','Peut contenir des traces de crabe, crevette, poisson et lait (lecture de l’étiquette française ; à confirmer sur le sachet).','to_review',null,'Prix TTC. L’étiquette française mentionne blé et soja comme allergènes présents.')
on conflict(product_name,brand) do update set ingredient_id=excluded.ingredient_id,supplier=excluded.supplier,supplier_importer=excluded.supplier_importer,package_quantity=excluded.package_quantity,package_unit=excluded.package_unit,purchase_price_eur=excluded.purchase_price_eur,purchase_date=excluded.purchase_date,receipt_reference=excluded.receipt_reference,label_ingredients=excluded.label_ingredients,declared_trace_statement=excluded.declared_trace_statement,notes=excluded.notes,updated_at=now();

insert into public.ingredient_supplier_product_allergens(supplier_product_id,allergen_code,declaration_type,source_text)
select sp.id,x.code,x.declaration_type,x.source_text from public.ingredient_supplier_products sp
join (values
('Thin Soy Sauce — Dek Som Boon','Dek Som Boon','SOY','ingredient','Soja mentionné dans la liste des ingrédients'),
('Thin Soy Sauce — Dek Som Boon','Dek Som Boon','GLUTEN','ingredient','Blé mentionné dans la liste des ingrédients'),
('Seasoning Sauce — Golden Mountain','Golden Mountain','SOY','ingredient','Soja présent dans la sauce soja'),
('Seasoning Sauce — Golden Mountain','Golden Mountain','GLUTEN','ingredient','Blé / gluten mentionné dans la liste des ingrédients'),
('Fish Sauce — Squid Brand','Squid','FISH','ingredient','Anchois 77 % — ingrédient déclaré'),
('RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','SOY','ingredient','Soja mentionné sur l’étiquette française'),
('RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','GLUTEN','ingredient','Blé mentionné sur l’étiquette française'),
('RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','CRUSTACEANS','may_contain','Traces de crabe/crevette indiquées'),
('RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','FISH','may_contain','Traces de poisson indiquées'),
('RosDee Pork Flavour Seasoning Powder','Ajinomoto / RosDee','MILK','may_contain','Traces de lait indiquées')
) as x(product_name,brand,code,declaration_type,source_text)
on sp.product_name=x.product_name and sp.brand=x.brand
on conflict(supplier_product_id,allergen_code,declaration_type) do update set source_text=excluded.source_text;

insert into public.ingredient_purchase_lines(supplier_product_id,purchase_date,supplier,receipt_reference,quantity,unit_price_eur,total_price_eur,notes)
select sp.id,'2026-12-04','EXO STORE — 52 avenue de Choisy, 75013 Paris','Ticket 45 0001 001 00104415',1,sp.purchase_price_eur,sp.purchase_price_eur,'Prix TTC ; quantité 1 unité commerciale'
from public.ingredient_supplier_products sp where sp.receipt_reference='Ticket 45 0001 001 00104415'
and not exists(select 1 from public.ingredient_purchase_lines l where l.supplier_product_id=sp.id and l.receipt_reference=sp.receipt_reference);
