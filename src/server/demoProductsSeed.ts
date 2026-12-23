import type { DatabaseSync } from 'node:sqlite';

interface DemoReadyMadeSpec {
  slug: string;
  code: string;
  name: string;
  categorySlug: string;
  parentSection: 'Mens' | 'Womens';
  collectionName: string;
  description: string;
  dressType: string;
  fabricName: string;
  fabricComposition: string;
  fabricQuality: string;
  dressMaterial: string;
  dressLength: string;
  neckDesign: string;
  sleeveType: string;
  sleeveLength: string;
  fitType: string;
  pattern: string;
  shoulderDetails: string;
  waistDetails: string;
  liningDetails: string;
  embroideryDetails: string;
  washingInstructions: string;
  price: number;
  originalPrice: number;
  image: string;
  colors: Array<{ name: string; hex: string; adj?: number }>;
  sizes: string[];
  styleTags: string[];
}

interface DemoStitchingDesignSpec {
  designCode: string;
  title: string;
  tailorName: string;
  description: string;
  fabricType: string;
  fabricInfo: string;
  fabricAvailability: string;
  stitchingDetails: string;
  department: 'Womens';
  dressType: string;
  categoryName: string;
  fabricPrice: number;
  stitchingCharges: number;
  totalPrice: number;
  estimatedDeliveryDays: number;
  image: string;
}

const DEMO_READY_MADE_PRODUCTS: DemoReadyMadeSpec[] = [
  // Boys Ready-Made (2 items)
  {
    slug: 'demo-mens-shirt-1-crisp-white-classic-oxford-casual-shirt',
    code: 'DM-MS01',
    name: 'Crisp White Classic Oxford Casual Shirt',
    categorySlug: 'mens-shirts',
    parentSection: 'Mens',
    collectionName: 'ZENZE Mens',
    description:
      'Breathable 100% cotton Oxford shirt with a soft button-down collar, curved shirttail hem, and chest patch pocket.',
    dressType: 'Casual Shirt',
    fabricName: 'Pure Oxford Cotton',
    fabricComposition: '100% Long-Staple Cotton',
    fabricQuality: '160 GSM Combed Oxford Weave',
    dressMaterial: 'Pure Cotton',
    dressLength: 'Standard Hip Length',
    neckDesign: 'Button-Down Collar',
    sleeveType: 'Full Sleeve',
    sleeveLength: 'Long Sleeve with Adjustable Cuff',
    fitType: 'Regular Fit',
    pattern: 'Solid',
    shoulderDetails: 'Structured Box-Pleat Back Yoke',
    waistDetails: 'Curved Shirttail Hem',
    liningDetails: 'Unlined Breathable Weave',
    embroideryDetails: 'Minimalist Tonal Stitching',
    washingInstructions: 'Machine wash cold gentle cycle. Do not bleach.',
    price: 599,
    originalPrice: 899,
    image: '/demo-products/demo-mens-shirt-01.jpg',
    colors: [
      { name: 'Optic White', hex: '#F8F9FA', adj: 0 },
      { name: 'Ice Blue', hex: '#BFDBFE', adj: 0 },
    ],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    styleTags: ['Casual', 'Everyday', 'Classic'],
  },
  {
    slug: 'demo-mens-shirt-2-slate-indigo-handloom-linen-checked-shir',
    code: 'DM-MS02',
    name: 'Slate Indigo Handloom Linen Checked Shirt',
    categorySlug: 'mens-shirts',
    parentSection: 'Mens',
    collectionName: 'ZENZE Mens',
    description:
      'Airy linen-cotton woven windowpane check shirt tailored for effortless all-day layering and weekend dressing.',
    dressType: 'Checked Shirt',
    fabricName: 'Cotton Linen Blend',
    fabricComposition: '55% Linen, 45% Cotton',
    fabricQuality: '145 GSM Handloom Slub Weave',
    dressMaterial: 'Linen Blend',
    dressLength: 'Standard Hip Length',
    neckDesign: 'Spread Collar',
    sleeveType: 'Full Sleeve',
    sleeveLength: 'Long Sleeve with Roll-Tab',
    fitType: 'Tailored Fit',
    pattern: 'Windowpane Check',
    shoulderDetails: 'Natural Shoulder with Side Pleats',
    waistDetails: 'Slightly Tapered Curved Hem',
    liningDetails: 'Unlined',
    embroideryDetails: 'Contrast Cuff Placket',
    washingInstructions: 'Gentle cold wash. Line dry in shade.',
    price: 699,
    originalPrice: 999,
    image: '/demo-products/demo-mens-shirt-02.jpg',
    colors: [
      { name: 'Slate Indigo Check', hex: '#334155', adj: 0 },
      { name: 'Oatmeal Check', hex: '#D6D3CD', adj: 0 },
    ],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    styleTags: ['Checked', 'Smart Casual', 'Breathable'],
  },
  // Girls Ready-Made (2 items)
  {
    slug: 'anarkali-suit-crimson-zari',
    code: 'ZNZ-GT-101',
    name: 'Anarkali Suit',
    categorySlug: 'party-wear',
    parentSection: 'Womens',
    collectionName: 'ZENZE Girls Heritage',
    description:
      'Floor-length crimson silk-blend Anarkali suit crafted with flared kalis, antique gold zari yoke embroidery, and a coordinated sheer dupatta for festive occasions.',
    dressType: 'Anarkali Suit',
    fabricName: 'Chanderi Silk Blend',
    fabricComposition: 'Silk Blend with Soft Cotton Lining',
    fabricQuality: 'Festive Handloom Finish',
    dressMaterial: 'Chanderi Silk Blend',
    dressLength: '54 inches (Floor-Length)',
    neckDesign: 'Sweetheart Yoke Neck',
    sleeveType: 'Three-Quarter Sleeve',
    sleeveLength: '17 inches',
    fitType: 'Flared Anarkali Fit',
    pattern: 'Zari Embroidered',
    shoulderDetails: 'Tailored Set-in Shoulder',
    waistDetails: 'Fitted Empire Waist with Flared Kalis',
    liningDetails: 'Soft Breathable Cotton Lining',
    embroideryDetails: 'Antique Gold Zari Yoke & Hem Border',
    washingInstructions: 'Dry clean only to preserve zari sheen.',
    price: 2899,
    originalPrice: 3499,
    image: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
    colors: [{ name: 'Crimson Red', hex: '#8C1D2F', adj: 0 }],
    sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    styleTags: ['Festive', 'Traditional', 'Party Wear'],
  },
  {
    slug: 'floral-kurti-mint-chikankari',
    code: 'ZNZ-GT-102',
    name: 'Floral Kurti',
    categorySlug: 'kurtis',
    parentSection: 'Womens',
    collectionName: 'ZENZE Everyday Ethnic',
    description:
      'Breathable mint ivory pastel cotton-silk straight kurti highlighted with delicate white floral threadwork, side slits, and tailored 3/4 sleeves.',
    dressType: 'Floral Kurti',
    fabricName: 'Cotton Silk Cambric',
    fabricComposition: '70% Cotton, 30% Silk',
    fabricQuality: 'Lightweight Everyday Cambric',
    dressMaterial: 'Cotton Silk',
    dressLength: '44 inches (Mid-Calf)',
    neckDesign: 'Notched Round Neck',
    sleeveType: 'Three-Quarter Sleeve',
    sleeveLength: '16 inches',
    fitType: 'Straight Regular Fit',
    pattern: 'Floral Threadwork',
    shoulderDetails: 'Soft Tailored Shoulder',
    waistDetails: 'Straight Cut with Side Slits',
    liningDetails: 'Breathable Sheer-Free Body Lining',
    embroideryDetails: 'Delicate White Floral Chikankari-Style Work',
    washingInstructions: 'Hand wash cold separately. Do not wring.',
    price: 1199,
    originalPrice: 1599,
    image: '/src/assets/images/floral_pastel_kurti_1797450979302.jpg',
    colors: [{ name: 'Mint Ivory', hex: '#C8DFCE', adj: 0 }],
    sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    styleTags: ['Kurtis', 'Pastel', 'Everyday Ethnic'],
  },
];

const DEMO_STITCHING_DESIGNS: DemoStitchingDesignSpec[] = [
  {
    designCode: 'TD-ZNZ-201',
    title: 'Bridal Lehenga',
    tailorName: 'Master Tailor Arjun Verma',
    description:
      'Heavy bespoke bridal lehenga stitched to your exact proportions featuring multi-panel circular flare, intricate gold zardozi border, and custom blouse silhouette.',
    fabricType: 'Raw Silk & Organza',
    fabricInfo: 'Pure raw silk panels paired with silk-organza dupatta and double can-can lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails:
      'Custom padded bridal choli, concealed side zipper, handcrafted latkans, and tailored waist.',
    department: 'Womens',
    dressType: 'Bridal Lehenga',
    categoryName: 'Lehenga',
    fabricPrice: 5499,
    stitchingCharges: 3500,
    totalPrice: 8999,
    estimatedDeliveryDays: 14,
    image: '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
  },
  {
    designCode: 'TD-ZNZ-202',
    title: 'Party Wear Gown',
    tailorName: 'Senior Designer Meera Rao',
    description:
      'Sculpted floor-sweeping party wear gown tailored in luminous satin silk with draped bodice, pleated waistline, and flowing evening flare.',
    fabricType: 'Crepe Satin Silk',
    fabricInfo: 'High-sheen pure crepe silk satin with smooth breathable crepe inner lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails:
      'Custom bust contour, invisible back zipper, custom heel-adjusted floor length.',
    department: 'Womens',
    dressType: 'Party Wear Gown',
    categoryName: 'Gown',
    fabricPrice: 3299,
    stitchingCharges: 2200,
    totalPrice: 5499,
    estimatedDeliveryDays: 10,
    image: '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
  },
];

export const DEMO_READY_MADE_CODES = DEMO_READY_MADE_PRODUCTS.map((p) => p.code);
export const DEMO_STITCHING_CODES = DEMO_STITCHING_DESIGNS.map((d) => d.designCode);

/**
 * Seeds exactly 6 demo items idempotently:
 *  - Boys Ready-Made: 2 products (DM-MS01, DM-MS02)
 *  - Girls Ready-Made: 2 products (ZNZ-GT-101, ZNZ-GT-102)
 *  - Stitching Designs: 2 approved active designs (TD-ZNZ-201, TD-ZNZ-202)
 *
 * Safe on repeated runs: checks by explicit product_code / slug / design_code.
 * Never deletes genuine admin-uploaded products, customer orders, reviews, or accounts.
 */
export function seedDemo6ProductsIfNeeded(db: DatabaseSync): void {
  // Ensure required categories exist without touching existing categories
  const ensureCat = db.prepare(
    `INSERT OR IGNORE INTO categories (name, slug, description, parent_section, image_url, display_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  );
  ensureCat.run(
    "Men's Shirts",
    'mens-shirts',
    'Casual, formal, linen, denim, oversized, checked, and party shirts for boys & men.',
    'Mens',
    '/demo-products/demo-mens-shirt-01.jpg',
    10
  );
  ensureCat.run(
    'Party Wear',
    'party-wear',
    'Festive and evening party wear dresses for girls.',
    'Womens',
    '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
    5
  );
  ensureCat.run(
    'Kurtis',
    'kurtis',
    'Everyday ethnic and embroidered kurtis for girls.',
    'Womens',
    '/src/assets/images/floral_pastel_kurti_1797450979302.jpg',
    1
  );

  // Flag known demo rows explicitly so existing databases stay accurately labeled
  const prodPlaceholders = DEMO_READY_MADE_CODES.map(() => '?').join(',');
  db.prepare(`UPDATE products SET is_demo = 1 WHERE product_code IN (${prodPlaceholders})`).run(
    ...DEMO_READY_MADE_CODES
  );
  const designPlaceholders = DEMO_STITCHING_CODES.map(() => '?').join(',');
  db.prepare(`UPDATE tailor_designs SET is_demo = 1 WHERE design_code IN (${designPlaceholders})`).run(
    ...DEMO_STITCHING_CODES
  );

  const alreadySeeded = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'zenze_demo_6_products_v2_seeded'`)
    .get();
  if (alreadySeeded) {
    return;
  }

  const catRows = db.prepare(`SELECT id, slug FROM categories`).all() as Array<{ id: number; slug: string }>;
  const catMap = new Map(catRows.map((c) => [String(c.slug).toLowerCase(), Number(c.id)]));

  const existingProdCount = Number(
    (db.prepare(`SELECT COUNT(*) AS cnt FROM products`).get() as { cnt: number }).cnt || 0
  );
  const existingDesignCount = Number(
    (db.prepare(`SELECT COUNT(*) AS cnt FROM tailor_designs`).get() as { cnt: number }).cnt || 0
  );

  const findExistingProduct = db.prepare(
    `SELECT id FROM products WHERE product_code = ? OR slug = ? LIMIT 1`
  );
  const insertProd = db.prepare(`
    INSERT INTO products (
      slug, product_code, supplier_name, supplier_contact,
      name, product_type, category_id, collection_name, description,
      dress_type, seo_title, search_keywords, product_tags_json,
      tasks_enabled, task_completion_price,
      is_published, is_trending, is_new_arrival, is_best_seller,
      style_tags_json, estimated_stitching_days,
      approval_status, approved_by, approved_at,
      fabric_name, fabric_composition, fabric_quality, dress_material,
      dress_length, neck_design, sleeve_type, sleeve_length, fit_type, pattern,
      shoulder_details, waist_details, lining_details, embroidery_details,
      customization_options_json, washing_instructions, country_of_origin,
      preparation_or_stitching_time, return_policy, advance_percentage,
      is_demo, created_at, updated_at
    ) VALUES (
      ?, ?, 'ZENZE Demo Supplier', '',
      ?, 'ready_to_ship', ?, ?, ?,
      ?, ?, ?, ?,
      0, NULL,
      1, 1, 1, 1,
      ?, 4,
      'approved', 'system_demo_seed', ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      '[]', ?, 'India',
      'Ships within 24–48 hours', 'Customers can request a return within 3 calendar days from the date of delivery. Return requests submitted after the deadline will not be accepted.', 30,
      1, ?, ?
    )
  `);
  const insertPricing = db.prepare(`
    INSERT INTO product_pricing (
      product_id, dress_cost, fabric_cost, stitching_cost, design_cost,
      embroidery_cost, customization_cost, additional_material_cost,
      packaging_expense, delivery_expense, other_expenses, company_commission,
      gst_rate, gst_mode, gst_amount,
      selling_price, discount_type, discount_value, tax_type, tax_value,
      override_packaging_charge, override_delivery_charge, override_convenience_charge, override_urgent_stitching_charge
    ) VALUES (?, ?, 0, 0, 0, 0, 0, 0, 40, 50, 0, ?, 0, 'exclusive', 0, ?, ?, ?, 'global', 0, 0, 0, 0, 0)
  `);
  const insertProdImg = db.prepare(
    `INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, 0, 1)`
  );
  const insertVar = db.prepare(
    `INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, sort_order) VALUES (?, ?, ?, ?, 1, ?)`
  );
  const insertVarImg = db.prepare(
    `INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary) VALUES (?, ?, 0, 1)`
  );
  const insertInv = db.prepare(
    `INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku) VALUES (?, ?, ?, ?, ?)`
  );

  const findExistingDesign = db.prepare(
    `SELECT id FROM tailor_designs WHERE design_code = ? OR LOWER(title) = LOWER(?) LIMIT 1`
  );
  const insertDesign = db.prepare(`
    INSERT INTO tailor_designs (
      design_code, title, tailor_staff_id, tailor_name, description,
      fabric_type, fabric_info, fabric_availability, stitching_details,
      department, dress_type, category_name,
      fabric_price, starting_price, stitching_charges, total_price,
      estimated_delivery_days, customization_available, other_details,
      images_json, approval_status, approval_notes, is_active,
      tasks_enabled, task_completion_price, is_demo
    ) VALUES (
      ?, ?, NULL, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?,
      ?, 1, 'Custom tailored to your submitted measurements and preferences.',
      ?, 'approved', 'Approved signature ZENZE Girls stitching collection', 1,
      0, NULL, 1
    )
  `);

  const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
  db.exec('BEGIN IMMEDIATE;');
  try {
    // Only seed missing demo Ready-Made products when DB is fresh (avoid recreating items an admin intentionally deleted on an existing store)
    if (existingProdCount === 0) {
      for (const spec of DEMO_READY_MADE_PRODUCTS) {
        const exists = findExistingProduct.get(spec.code, spec.slug) as { id: number } | undefined;
        if (exists) continue;
        const catId = catMap.get(spec.categorySlug.toLowerCase()) || 1;
        const tagsMeta = ['DEMO / TEST PRODUCT', spec.dressType, ...spec.styleTags];
        const keywords = [spec.name, spec.dressType, spec.fabricName, spec.fitType, ...spec.styleTags, 'DEMO'].join(', ');

        const pRes = insertProd.run(
          spec.slug,
          spec.code,
          spec.name,
          catId,
          spec.collectionName,
          spec.description,
          spec.dressType,
          `${spec.name} | ZENZE`,
          keywords,
          JSON.stringify(tagsMeta),
          JSON.stringify(spec.styleTags),
          nowIso,
          spec.fabricName,
          spec.fabricComposition,
          spec.fabricQuality,
          spec.dressMaterial,
          spec.dressLength,
          spec.neckDesign,
          spec.sleeveType,
          spec.sleeveLength,
          spec.fitType,
          spec.pattern,
          spec.shoulderDetails,
          spec.waistDetails,
          spec.liningDetails,
          spec.embroideryDetails,
          spec.washingInstructions,
          nowIso,
          nowIso
        );
        const productId = Number(pRes.lastInsertRowid);
        const mrp = spec.originalPrice;
        const discountValue = Math.max(0, mrp - spec.price);
        const estCost = Math.round(spec.price * 0.48);
        const alloc = Math.max(25, spec.price - estCost - 90);
        insertPricing.run(productId, estCost, alloc, mrp, discountValue > 0 ? 'flat' : 'none', discountValue);
        insertProdImg.run(productId, spec.image, spec.name);

        spec.colors.forEach((col, cIdx) => {
          const vRes = insertVar.run(productId, col.name, col.hex, col.adj ?? 0, cIdx);
          const variantId = Number(vRes.lastInsertRowid);
          insertVarImg.run(variantId, spec.image);
          spec.sizes.forEach((sz) => {
            insertInv.run(productId, variantId, sz, 12, `${spec.code}-C${cIdx + 1}-${sz}`);
          });
        });
      }
    }

    // Only seed missing demo Stitching Designs when table is empty
    if (existingDesignCount === 0) {
      for (const d of DEMO_STITCHING_DESIGNS) {
        const exists = findExistingDesign.get(d.designCode, d.title) as { id: number } | undefined;
        if (exists) continue;
        insertDesign.run(
          d.designCode,
          d.title,
          d.tailorName,
          d.description,
          d.fabricType,
          d.fabricInfo,
          d.fabricAvailability,
          d.stitchingDetails,
          d.department,
          d.dressType,
          d.categoryName,
          d.fabricPrice,
          d.fabricPrice,
          d.stitchingCharges,
          d.totalPrice,
          d.estimatedDeliveryDays,
          JSON.stringify([d.image])
        );
      }
    }

    db.prepare(
      `INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES ('zenze_demo_6_products_v2_seeded', ?, datetime('now'))`
    ).run(
      JSON.stringify({
        seededAt: new Date().toISOString(),
        boysReadyMade: 2,
        girlsReadyMade: 2,
        stitchingDesigns: 2,
        totalDemoItems: 6,
      })
    );
    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

// Keep legacy export name pointed at the 6-item seeder in case anything references it externally
export const seedDemo100ProductsIfNeeded = seedDemo6ProductsIfNeeded;
