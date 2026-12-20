import type { DatabaseSync } from 'node:sqlite';

interface ReadyMadeGirlDressSeed {
  code: string;
  slug: string;
  name: string;
  categorySlug: string;
  collectionName: string;
  description: string;
  price: number;
  originalPrice: number;
  image: string;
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
  styleTags: string[];
  colorName: string;
  colorHex: string;
  isTrending: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  sizes: string[];
}

interface GirlsStitchingDesignSeed {
  designCode: string;
  title: string;
  tailorName: string;
  categoryName: string;
  dressType: string;
  description: string;
  fabricType: string;
  fabricInfo: string;
  fabricAvailability: string;
  stitchingDetails: string;
  fabricPrice: number;
  stitchingCharges: number;
  totalPrice: number;
  estimatedDeliveryDays: number;
  image: string;
}

const GIRLS_READY_MADE_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

export const GIRLS_TRADITIONAL_READY_MADE_DRESSES: ReadyMadeGirlDressSeed[] = [
  {
    code: 'ZNZ-GT-101',
    slug: 'anarkali-suit-crimson-zari',
    name: 'Anarkali Suit',
    categorySlug: 'party-wear',
    collectionName: 'ZENZE Girls Heritage',
    description:
      'Floor-length crimson silk-blend Anarkali suit crafted with flared kalis, antique gold zari yoke embroidery, and a coordinated sheer dupatta for festive occasions.',
    price: 2899,
    originalPrice: 3499,
    image: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
    fabricName: 'Chanderi Silk Blend',
    fabricComposition: '75% Mulberry Silk Viscose, 25% Cotton',
    fabricQuality: 'Festive Woven Silk-Blend · 160 GSM',
    dressMaterial: 'Silk Blend with Full Cotton Lining',
    dressLength: '54 inches',
    neckDesign: 'Embroidered Sweetheart Neck',
    sleeveType: 'Full Churidhar Sleeves',
    sleeveLength: '22 inches',
    fitType: 'Flared Anarkali Fit',
    pattern: 'Traditional Zari Border & Gota Trim',
    shoulderDetails: 'Structured Seamed Shoulder',
    waistDetails: 'Fitted Empire Waistline',
    liningDetails: '100% Breathable Shantoon Cotton Lining',
    embroideryDetails: 'Antique gold zari motif along neckline, cuffs, and flared hemline.',
    washingInstructions: 'Dry clean only. Steam press on low inside-out.',
    styleTags: ['Ethnic Wear', 'Party Wear', 'Wedding Wear', 'Traditional Wear'],
    colorName: 'Crimson Red',
    colorHex: '#8C1D2F',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-102',
    slug: 'floral-kurti-mint-chikankari',
    name: 'Floral Kurti',
    categorySlug: 'kurtis',
    collectionName: 'ZENZE Everyday Ethnic',
    description:
      'Breathable mint ivory pastel cotton-silk straight kurti highlighted with delicate white floral threadwork, side slits, and tailored 3/4 sleeves.',
    price: 1199,
    originalPrice: 1599,
    image: '/src/assets/images/floral_pastel_kurti_1797450979302.jpg',
    fabricName: 'Cotton Silk Cambric',
    fabricComposition: '80% Combed Cotton, 20% Silk',
    fabricQuality: 'Lightweight Breathable Weave · 125 GSM',
    dressMaterial: 'Soft Cotton Silk',
    dressLength: '44 inches',
    neckDesign: 'Keyhole Round Neck with Lace Placket',
    sleeveType: 'Three-Quarter Sleeves',
    sleeveLength: '17 inches',
    fitType: 'Straight Comfortable Fit',
    pattern: 'Botanical Floral Print & Chikankari Lace',
    shoulderDetails: 'Clean Natural Shoulder',
    waistDetails: 'Straight Cut with Side Slits',
    liningDetails: 'Soft Mulmul Bodice Slip Included',
    embroideryDetails: 'White tonal resham thread detailing across yoke and cuffs.',
    washingInstructions: 'Gentle cold hand wash separately.',
    styleTags: ['Kurtis', 'Ethnic Wear', 'Casual Wear'],
    colorName: 'Mint Ivory',
    colorHex: '#C8DFCE',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-103',
    slug: 'embroidered-kurta-set-dusty-rose',
    name: 'Embroidered Kurta Set',
    categorySlug: 'kurta-sets',
    collectionName: 'ZENZE Girls Heritage',
    description:
      'Regal dusty rose zari-embroidered Chanderi kurta paired with wide pleated palazzo trousers and a scalloped organza dupatta for timeless celebration styling.',
    price: 2499,
    originalPrice: 2999,
    image: '/src/assets/images/embroidered_kurta_set_1797450979853.jpg',
    fabricName: 'Chanderi Silk & Organza',
    fabricComposition: 'Silk Viscose Blend with Sheer Organza Dupatta',
    fabricQuality: 'Rich Handloom-Inspired Chanderi · 145 GSM',
    dressMaterial: 'Chanderi Kurta, Palazzo & Organza Dupatta',
    dressLength: 'Kurta 45" · Palazzo 39"',
    neckDesign: 'Zari Embroidered Notch V-Neck',
    sleeveType: 'Three-Quarter Sleeves',
    sleeveLength: '17.5 inches',
    fitType: 'Straight Kurta + Wide Palazzo',
    pattern: 'Gold Zari Yoke & Scallop Border',
    shoulderDetails: 'Reinforced Seam Finish',
    waistDetails: 'Comfort Half-Elasticated Palazzo Waist',
    liningDetails: 'Pure Cotton Breathable Lining',
    embroideryDetails: 'Champagne gold floral zari work on placket, sleeve borders, and dupatta.',
    washingInstructions: 'Dry clean recommended.',
    styleTags: ['Kurtis', 'Ethnic Wear', 'Wedding Wear', 'Party Wear'],
    colorName: 'Dusty Rose Gold',
    colorHex: '#C48B8E',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-104',
    slug: 'traditional-coord-set-sage-silk',
    name: 'Traditional Co-ord Set',
    categorySlug: 'co-ord-sets',
    collectionName: 'ZENZE Indo-Ethnic',
    description:
      'Crisp sage green handblock-inspired botanical tunic with Mandarin collar matched with flowing wide-leg silk-cotton trousers for effortless modern ethnic elegance.',
    price: 1999,
    originalPrice: 2499,
    image: '/src/assets/images/traditional_coord_set_1797450980452.jpg',
    fabricName: 'Modal Satin & Cotton Silk',
    fabricComposition: '70% Modal Silk, 30% Cotton',
    fabricQuality: 'Fluid Soft Satin Finish · 150 GSM',
    dressMaterial: 'Handblock-Printed Modal Silk',
    dressLength: 'Tunic 36" · Trouser 40"',
    neckDesign: 'Structured Mandarin Collar',
    sleeveType: 'Full Roll-Up Sleeves',
    sleeveLength: '22 inches',
    fitType: 'Tailored Tunic & Relaxed Wide Pant',
    pattern: 'Ivory Heritage Floral Block Motif',
    shoulderDetails: 'Clean Tailored Shoulder',
    waistDetails: 'High-Rise Relaxed Drawcord Trousers',
    liningDetails: 'Smooth Non-Sheer Weave',
    embroideryDetails: 'Fine pearl buttons along concealed front placket.',
    washingInstructions: 'Gentle cold wash or dry clean.',
    styleTags: ['Co-ord Sets', 'Ethnic Wear', 'Casual Wear'],
    colorName: 'Sage Leaf',
    colorHex: '#84A088',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: false,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-105',
    slug: 'ethnic-long-dress-rosewood-silk',
    name: 'Ethnic Long Dress',
    categorySlug: 'western-dresses',
    collectionName: 'ZENZE Girls Festive',
    description:
      'Graceful ankle-length traditional ethnic long dress styled in luminous woven silk with delicate gold border accents and a sweeping twirl flare.',
    price: 2299,
    originalPrice: 2899,
    image: '/src/assets/images/womens_instant_order_1796642621650.jpg',
    fabricName: 'Tussar Georgette Silk',
    fabricComposition: '100% Soft Silk-Touch Georgette with Cotton Lining',
    fabricQuality: 'Flowing Festive Drape · 140 GSM',
    dressMaterial: 'Lined Silk Georgette',
    dressLength: '55 inches',
    neckDesign: 'Round Keyhole Embroidered Neck',
    sleeveType: 'Three-Quarter Sleeves',
    sleeveLength: '17 inches',
    fitType: 'A-Line Flared Long Silhouette',
    pattern: 'Traditional Woven Foil & Thread Border',
    shoulderDetails: 'Contoured Shoulder Seam',
    waistDetails: 'Defined Empire Tie-Back Waist',
    liningDetails: 'Soft Breathable Cotton Crepe Lining',
    embroideryDetails: 'Minimal antique thread shimmer along bodice and border.',
    washingInstructions: 'Dry clean only.',
    styleTags: ['Ethnic Wear', 'Party Wear', 'Casual Wear'],
    colorName: 'Rosewood Ruby',
    colorHex: '#9A2E3F',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-106',
    slug: 'party-wear-anarkali-marigold-gota',
    name: 'Party Wear Anarkali',
    categorySlug: 'party-wear',
    collectionName: 'ZENZE Festive Couture',
    description:
      'Vibrant marigold yellow party wear Anarkali ensemble enriched with shimmering gota patti handwork, flared tiered hem, and bordered organza dupatta.',
    price: 3199,
    originalPrice: 3999,
    image: '/src/assets/images/festive_sharara_suit_1797450980293.jpg',
    fabricName: 'Art Silk & Net Dupatta',
    fabricComposition: 'Silk Jacquard Blend with Embellished Net Dupatta',
    fabricQuality: 'Heavy Festive Twirl Weave · 170 GSM',
    dressMaterial: 'Gota Patti Silk Ensemble',
    dressLength: '53 inches',
    neckDesign: 'Notched Royal V-Neck',
    sleeveType: 'Three-Quarter Sleeves',
    sleeveLength: '17 inches',
    fitType: 'Statement Flared Party Fit',
    pattern: 'Gota Patti Geometric & Floral Motifs',
    shoulderDetails: 'Clean Piped Finish',
    waistDetails: 'Sculpted High Waist with Flared Panel',
    liningDetails: 'Full Comfort Santoon Lining',
    embroideryDetails: 'Hand-applied gota patti, zari, and sequin accents on neckline and hem.',
    washingInstructions: 'Dry clean only.',
    styleTags: ['Party Wear', 'Ethnic Wear', 'Wedding Wear'],
    colorName: 'Marigold Gold',
    colorHex: '#E5A00D',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-107',
    slug: 'printed-maxi-dress-botanical-silk',
    name: 'Printed Maxi Dress',
    categorySlug: 'maxi-dresses',
    collectionName: 'ZENZE Contemporary Ethnic',
    description:
      'Effortless floor-skimming printed maxi dress crafted in smooth silk-crepe with heritage botanical prints, pleated drape, and waist tie detailing.',
    price: 1799,
    originalPrice: 2299,
    image: '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
    fabricName: 'Pure Crepe Silk Blend',
    fabricComposition: '85% Viscose Crepe, 15% Mulberry Silk',
    fabricQuality: 'Silky Fluid Drape · 135 GSM',
    dressMaterial: 'Lined Silk Crepe',
    dressLength: '54 inches',
    neckDesign: 'V-Neck Wrap Silhouette',
    sleeveType: 'Short Pleated Sleeves',
    sleeveLength: '10 inches',
    fitType: 'Flowing Maxi Fit',
    pattern: 'Delicate Ethnic Botanical Motif',
    shoulderDetails: 'Soft Pleated Shoulder',
    waistDetails: 'Self-Tie Sash Waist',
    liningDetails: 'Soft Poly-Crepe Underlayer',
    embroideryDetails: 'Subtle metallic thread piping at collar and waist.',
    washingInstructions: 'Cold gentle hand wash or dry clean.',
    styleTags: ['Casual Wear', 'Western Wear', 'Party Wear'],
    colorName: 'Midnight Onyx',
    colorHex: '#1A1A1E',
    isTrending: false,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-108',
    slug: 'lehenga-choli-emerald-zari',
    name: 'Lehenga Choli',
    categorySlug: 'lehengas',
    collectionName: 'ZENZE Bridal & Festive',
    description:
      'Rich emerald green Banarasi silk-brocade lehenga choli set featuring a tailored embroidered blouse, full-flare pleated skirt, and bordered dupatta.',
    price: 4499,
    originalPrice: 5499,
    image: '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
    fabricName: 'Banarasi Brocade Silk',
    fabricComposition: 'Artisan Banarasi Silk & Organza Dupatta',
    fabricQuality: 'Heirloom Bridal Brocade · 210 GSM',
    dressMaterial: 'Three-Piece Lehenga, Choli & Dupatta',
    dressLength: 'Skirt 42" · Choli 15"',
    neckDesign: 'Sweetheart Embroidered Choli Neck',
    sleeveType: 'Half Fitted Elbow Sleeves',
    sleeveLength: '11 inches',
    fitType: 'Structured Choli & Full-Flare Skirt',
    pattern: 'Woven Gold Zari Buttis & Broad Border',
    shoulderDetails: 'Reinforced Bridal Piping',
    waistDetails: 'Side-Zip Waistband with Latkan Tassels',
    liningDetails: 'Double-Layered Can-Can & Cotton Satin Lining',
    embroideryDetails: 'Zardozi & antique gold zari motifs around lehenga hem.',
    washingInstructions: 'Dry clean only. Store folded in muslin wrap.',
    styleTags: ['Wedding Wear', 'Ethnic Wear', 'Party Wear'],
    colorName: 'Emerald Green',
    colorHex: '#0F5132',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-109',
    slug: 'traditional-saree-peacock-kanjivaram',
    name: 'Traditional Saree',
    categorySlug: 'sarees',
    collectionName: 'ZENZE Heritage Silk',
    description:
      'Classic peacock blue and antique gold Kanjivaram-style silk saree with woven temple border, rich pallu, and matching unstitched contrast blouse piece.',
    price: 3899,
    originalPrice: 4799,
    image: '/src/assets/images/half_saree_lehenga_1797450981084.jpg',
    fabricName: 'Kanjivaram Pure Silk Blend',
    fabricComposition: '70% Mulberry Silk, 30% Zari Weave',
    fabricQuality: 'Lustrous Temple-Border Zari · 180 GSM',
    dressMaterial: '6.3m Saree with Contrast Blouse Piece',
    dressLength: '5.5m Saree + 0.8m Blouse Piece',
    neckDesign: 'Unstitched Blouse Customizable',
    sleeveType: 'Customizable Short / Elbow Sleeve',
    sleeveLength: 'Blouse piece 80 cm',
    fitType: 'Traditional Free-Size Saree Drape',
    pattern: 'Zari Woven Buttis & Temple Pallu',
    shoulderDetails: 'Finished Gold Zari Pallu Tassels',
    waistDetails: 'Crisp Easy-Pleat Silk Drape',
    liningDetails: 'Dense Pure Weave (No Lining Needed)',
    embroideryDetails: 'Pure antique gold zari jacquard woven motifs throughout border and pallu.',
    washingInstructions: 'Dry clean only.',
    styleTags: ['Sarees', 'Wedding Wear', 'Ethnic Wear'],
    colorName: 'Peacock Blue',
    colorHex: '#0D5C75',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: true,
    sizes: GIRLS_READY_MADE_SIZES,
  },
  {
    code: 'ZNZ-GT-110',
    slug: 'ethnic-jumpsuit-terracotta-cape',
    name: 'Ethnic Jumpsuit',
    categorySlug: 'jumpsuits',
    collectionName: 'ZENZE Modern Ethnic',
    description:
      'Contemporary terracotta Indo-western ethnic jumpsuit with dramatic cape sleeves, hand-embroidered bodice, belted waist, and flowing palazzo legs.',
    price: 2399,
    originalPrice: 2999,
    image: '/src/assets/images/ethnic_jumpsuit_indo_1797450980982.jpg',
    fabricName: 'Modal Crepe Silk',
    fabricComposition: '90% Modal Silk, 10% Georgette Trim',
    fabricQuality: 'Tailored Statement Drape · 160 GSM',
    dressMaterial: 'Embroidered Bodice with Wide Palazzo Leg',
    dressLength: '56 inches full jumpsuit',
    neckDesign: 'Asymmetric Embroidered Neckline',
    sleeveType: 'Flowing Cape Drape Sleeves',
    sleeveLength: '20 inches',
    fitType: 'Belted Wide-Leg Indo-Western Fit',
    pattern: 'Zari Hand-Embroidered Bodice & Belt',
    shoulderDetails: 'Structured Cape Shoulder',
    waistDetails: 'Detachable Embroidered Waist Belt',
    liningDetails: 'Full Soft Crepe Lining',
    embroideryDetails: 'Gold zardozi and resham floral embroidery across bodice and belt.',
    washingInstructions: 'Dry clean only.',
    styleTags: ['Party Wear', 'Ethnic Wear', 'Western Wear'],
    colorName: 'Rust Terracotta',
    colorHex: '#A64126',
    isTrending: true,
    isNewArrival: true,
    isBestSeller: false,
    sizes: GIRLS_READY_MADE_SIZES,
  },
];

export const GIRLS_STITCHING_DESIGNS: GirlsStitchingDesignSeed[] = [
  {
    designCode: 'TD-ZNZ-201',
    title: 'Bridal Lehenga',
    tailorName: 'Master Tailor Arjun Verma',
    categoryName: 'Lehenga',
    dressType: 'Bridal Lehenga',
    description:
      'Heavy bespoke bridal lehenga stitched to your exact proportions featuring multi-panel circular flare, intricate gold zardozi border, and custom blouse silhouette.',
    fabricType: 'Raw Silk & Organza',
    fabricInfo: 'Pure raw silk panels paired with silk-organza dupatta and double can-can lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Custom padded bridal choli, concealed side zipper, handcrafted latkans, and tailored waist.',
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
    categoryName: 'Gown',
    dressType: 'Party Wear Gown',
    description:
      'Sculpted floor-sweeping party wear gown tailored in luminous satin silk with draped bodice, pleated waistline, and flowing evening flare.',
    fabricType: 'Crepe Satin Silk',
    fabricInfo: 'High-sheen pure crepe silk satin with smooth breathable crepe inner lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Custom bust contour, invisible back zipper, custom heel-adjusted floor length.',
    fabricPrice: 3299,
    stitchingCharges: 2200,
    totalPrice: 5499,
    estimatedDeliveryDays: 10,
    image: '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
  },
  {
    designCode: 'TD-ZNZ-203',
    title: 'Designer Anarkali',
    tailorName: 'Master Tailor Karthik Naidu',
    categoryName: 'Anarkali',
    dressType: 'Designer Anarkali',
    description:
      'Graceful 16-kali designer Anarkali tailored to measure with fitted bodice, delicate embroidered neckline, and matching silk churidar & dupatta.',
    fabricType: 'Chanderi Silk & Georgette',
    fabricInfo: 'Handpicked festive Chanderi silk paired with light organza dupatta.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Hand-piped kalis, bespoke sleeve length (churidar or 3/4), custom neckline finishing.',
    fabricPrice: 2899,
    stitchingCharges: 1900,
    totalPrice: 4799,
    estimatedDeliveryDays: 10,
    image: '/src/assets/images/womens_stitch_atelier_1796642623268.jpg',
  },
  {
    designCode: 'TD-ZNZ-204',
    title: 'Wedding Function Dress',
    tailorName: 'Senior Couture Tailor Kavitha Devi',
    categoryName: 'Wedding Wear',
    dressType: 'Wedding Function Dress',
    description:
      'Richly layered sangeet and wedding function ethnic dress designed with bespoke flare, festive embroidery highlights, and graceful sleeve detailing.',
    fabricType: 'Banarasi Silk Blend',
    fabricInfo: 'Woven jacquard Banarasi silk with soft cotton-satin breathable lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Bespoke bodice tailoring, custom flare volume, concealed side zipper, custom length.',
    fabricPrice: 3799,
    stitchingCharges: 2500,
    totalPrice: 6299,
    estimatedDeliveryDays: 12,
    image: '/src/assets/images/stitch_service_couture_1796642622465.jpg',
  },
  {
    designCode: 'TD-ZNZ-205',
    title: 'Embroidered Long Dress',
    tailorName: 'Master Tailor Arjun Verma',
    categoryName: 'Ethnic Dress',
    dressType: 'Embroidered Long Dress',
    description:
      'Custom-fitted crimson festive embroidered long dress offering regal movement, artisan threadwork accents, and comfortable full cotton lining.',
    fabricType: 'Mulberry Silk Blend',
    fabricInfo: 'Soft drape silk-viscose enriched with fine antique gold zari border.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Tailored empire waistline, keyhole neck or sweetheart neck option, custom hem.',
    fabricPrice: 2599,
    stitchingCharges: 1700,
    totalPrice: 4299,
    estimatedDeliveryDays: 9,
    image: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
  },
  {
    designCode: 'TD-ZNZ-206',
    title: 'Traditional Half Saree Design',
    tailorName: 'Master Tailor Lakshmi Narayana',
    categoryName: 'Half Saree',
    dressType: 'Traditional Half Saree Design',
    description:
      'Authentic peacock blue and antique gold Kanjivaram silk half-saree (Langa Voni) custom-stitched with pleated skirt, designer blouse, and zari davani.',
    fabricType: 'Kanjivaram Pure Silk',
    fabricInfo: 'Traditional Kanjivaram temple-border silk skirt with matching davani & embroidered blouse.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Custom maggam-inspired blouse tailoring, exact waist-to-ankle pleated skirt finish.',
    fabricPrice: 3699,
    stitchingCharges: 2200,
    totalPrice: 5899,
    estimatedDeliveryDays: 11,
    image: '/src/assets/images/half_saree_lehenga_1797450981084.jpg',
  },
  {
    designCode: 'TD-ZNZ-207',
    title: 'Designer Kurta Set',
    tailorName: 'Senior Designer Meera Rao',
    categoryName: 'Kurta Set',
    dressType: 'Designer Kurta Set',
    description:
      'Made-to-measure dusty rose embroidered designer kurta paired with tailored wide-leg palazzos and scalloped organza dupatta.',
    fabricType: 'Chanderi Cotton Silk',
    fabricInfo: 'Crisp yet breathable Chanderi silk kurta with cotton lining and organza dupatta.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Custom trouser length, tailored shoulder & bust fit, choice of round or V-neck.',
    fabricPrice: 2099,
    stitchingCharges: 1400,
    totalPrice: 3499,
    estimatedDeliveryDays: 8,
    image: '/src/assets/images/embroidered_kurta_set_1797450979853.jpg',
  },
  {
    designCode: 'TD-ZNZ-208',
    title: 'Festive Sharara Suit',
    tailorName: 'Master Tailor Karthik Naidu',
    categoryName: 'Sharara Suit',
    dressType: 'Festive Sharara Suit',
    description:
      'Bespoke festive marigold yellow gota patti short kurta with dramatic double-flared sharara pants and embellished net dupatta.',
    fabricType: 'Silk Blend & Net',
    fabricInfo: 'Rich saffron-marigold festive silk with shimmering gota patti borders.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Tailored short kurti fit, custom high-waisted wide sharara flare, tassel dupatta.',
    fabricPrice: 2999,
    stitchingCharges: 2000,
    totalPrice: 4999,
    estimatedDeliveryDays: 10,
    image: '/src/assets/images/festive_sharara_suit_1797450980293.jpg',
  },
  {
    designCode: 'TD-ZNZ-209',
    title: 'Premium Ethnic Gown',
    tailorName: 'Senior Couture Tailor Kavitha Devi',
    categoryName: 'Gown',
    dressType: 'Premium Ethnic Gown',
    description:
      'Statement evening ethnic gown sculpted with fine pleating, artisan embroidered belt, and soft silk flare for receptions and festive nights.',
    fabricType: 'Pure Mulberry Silk',
    fabricInfo: 'Premium mulberry silk weave with delicate tonal thread accents and silk lining.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Precision bust darts, custom sleeve styling, tailored sweeping hem.',
    fabricPrice: 3199,
    stitchingCharges: 2000,
    totalPrice: 5199,
    estimatedDeliveryDays: 10,
    image: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  },
  {
    designCode: 'TD-ZNZ-210',
    title: 'Custom Party Wear Dress',
    tailorName: 'Senior Designer Meera Rao',
    categoryName: 'Party Wear',
    dressType: 'Custom Party Wear Dress',
    description:
      'Tailored Indo-western terracotta cape-sleeve party silhouette combining an embroidered bodice, cinched belt, and fluid draped palazzo cut.',
    fabricType: 'Modal Silk Crepe',
    fabricInfo: 'Lustrous modal silk crepe with fine gold zardozi embroidery border.',
    fabricAvailability: 'In Stock',
    stitchingDetails: 'Custom cape drape proportion, exact waist tailoring, ankle or full floor length.',
    fabricPrice: 2399,
    stitchingCharges: 1600,
    totalPrice: 3999,
    estimatedDeliveryDays: 9,
    image: '/src/assets/images/ethnic_jumpsuit_indo_1797450980982.jpg',
  },
];

export function seedGirlsTraditionalCatalog(db: DatabaseSync): void {
  // Ensure girls 10 Ready-Made traditional dresses exist idempotently
  const readySeeded = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'girls_10_traditional_dresses_v1_seeded'`)
    .get();

  if (!readySeeded) {
    const categoryRows = db.prepare(`SELECT id, slug FROM categories`).all() as Array<{ id: number; slug: string }>;
    const catBySlug = new Map(categoryRows.map((c) => [c.slug.toLowerCase(), Number(c.id)]));

    const findExistingProduct = db.prepare(`SELECT id FROM products WHERE slug = ? OR product_code = ? LIMIT 1`);
    const insertProduct = db.prepare(`
      INSERT INTO products (
        slug, product_code, supplier_name, supplier_contact,
        name, product_type, category_id, collection_name, description,
        dress_type, seo_title, search_keywords, product_tags_json,
        tasks_enabled, task_completion_price,
        is_published, is_trending, is_new_arrival, is_best_seller,
        four_day_guarantee_enabled,
        style_tags_json, estimated_stitching_days,
        approval_status, approved_by, approved_at,
        fabric_name, fabric_composition, fabric_quality, dress_material,
        dress_length, neck_design, sleeve_type, sleeve_length, fit_type, pattern,
        shoulder_details, waist_details, lining_details, embroidery_details,
        customization_options_json, washing_instructions, country_of_origin,
        preparation_or_stitching_time, return_policy, advance_percentage,
        is_demo, created_at, updated_at
      ) VALUES (
        ?, ?, 'ZENZE Heritage Studio', '',
        ?, 'ready_to_ship', ?, ?, ?,
        ?, ?, ?, ?,
        0, NULL,
        1, ?, ?, ?,
        1,
        ?, 4,
        'approved', 'system_girls_traditional_seed', ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        '[]', ?, 'India',
        'Ships within 24–48 hours', '7-day easy size exchange on unworn garments.', 30,
        0, ?, ?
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

    const insertProductImage = db.prepare(`
      INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary)
      VALUES (?, ?, ?, 0, 1)
    `);

    const insertVariant = db.prepare(`
      INSERT INTO product_variants (product_id, color_name, color_hex, price_adjustment, is_enabled, is_out_of_stock, sort_order)
      VALUES (?, ?, ?, 0, 1, 0, 0)
    `);

    const insertVariantImage = db.prepare(`
      INSERT INTO variant_images (variant_id, image_url, sort_order, is_primary)
      VALUES (?, ?, 0, 1)
    `);

    const insertInventory = db.prepare(`
      INSERT INTO inventory (product_id, variant_id, size_code, stock_qty, sku)
      VALUES (?, ?, ?, ?, ?)
    `);

    const nowMs = Date.now();
    db.exec('BEGIN IMMEDIATE;');
    try {
      GIRLS_TRADITIONAL_READY_MADE_DRESSES.forEach((item, idx) => {
        const exists = findExistingProduct.get(item.slug, item.code) as { id: number } | undefined;
        if (exists) return;

        const categoryId =
          catBySlug.get(item.categorySlug.toLowerCase()) ||
          catBySlug.get('kurtis') ||
          catBySlug.get('anarkali-festive') ||
          1;

        const createdIso = new Date(nowMs - idx * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
        const keywords = [item.name, item.collectionName, item.fabricName, ...item.styleTags].join(', ');
        const metaTags = ['Indian Traditional', item.name, ...item.styleTags];

        const prodRes = insertProduct.run(
          item.slug,
          item.code,
          item.name,
          categoryId,
          item.collectionName,
          item.description,
          item.name,
          `${item.name} | ZENZE`,
          keywords,
          JSON.stringify(metaTags),
          item.isTrending ? 1 : 0,
          item.isNewArrival ? 1 : 0,
          item.isBestSeller ? 1 : 0,
          JSON.stringify(item.styleTags),
          createdIso,
          item.fabricName,
          item.fabricComposition,
          item.fabricQuality,
          item.dressMaterial,
          item.dressLength,
          item.neckDesign,
          item.sleeveType,
          item.sleeveLength,
          item.fitType,
          item.pattern,
          item.shoulderDetails,
          item.waistDetails,
          item.liningDetails,
          item.embroideryDetails,
          item.washingInstructions,
          createdIso,
          createdIso
        );
        const productId = Number(prodRes.lastInsertRowid);

        const mrp = item.originalPrice > item.price ? item.originalPrice : item.price;
        const discountType = item.originalPrice > item.price ? 'flat' : 'none';
        const discountVal = item.originalPrice > item.price ? mrp - item.price : 0;
        const estCost = Math.round(item.price * 0.48);
        const commission = Math.max(25, item.price - estCost - 90);

        insertPricing.run(productId, estCost, commission, mrp, discountType, discountVal);
        insertProductImage.run(productId, item.image, item.name);

        const varRes = insertVariant.run(productId, item.colorName, item.colorHex);
        const variantId = Number(varRes.lastInsertRowid);
        insertVariantImage.run(variantId, item.image);

        for (const size of item.sizes) {
          insertInventory.run(productId, variantId, size, 12, `${item.code}-${size}`);
        }
      });

      db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
        'girls_10_traditional_dresses_v1_seeded',
        JSON.stringify({ seededAt: new Date().toISOString(), count: GIRLS_TRADITIONAL_READY_MADE_DRESSES.length })
      );
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    }
  }

  // Ensure 10 Indian traditional stitching dress designs exist idempotently
  const stitchSeeded = db
    .prepare(`SELECT key FROM admin_settings WHERE key = 'girls_10_stitching_designs_v1_seeded'`)
    .get();

  if (!stitchSeeded) {
    const findExistingDesign = db.prepare(`SELECT id FROM tailor_designs WHERE design_code = ? OR LOWER(title) = LOWER(?) LIMIT 1`);
    const insertDesign = db.prepare(`
      INSERT INTO tailor_designs (
        design_code, title, tailor_staff_id, tailor_name, description,
        fabric_type, fabric_info, fabric_availability, stitching_details,
        department, dress_type, category_name,
        fabric_price, starting_price, stitching_charges, total_price,
        estimated_delivery_days, customization_available, other_details,
        images_json, approval_status, approval_notes, is_active,
        tasks_enabled, task_completion_price
      ) VALUES (
        ?, ?, NULL, ?, ?,
        ?, ?, ?, ?,
        'Womens', ?, ?,
        ?, ?, ?, ?,
        ?, 1, 'Custom tailored to your submitted measurements and preferences.',
        ?, 'approved', 'Approved signature ZENZE Girls stitching collection', 1,
        0, NULL
      )
    `);

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const d of GIRLS_STITCHING_DESIGNS) {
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

      db.prepare(`INSERT OR REPLACE INTO admin_settings (key, value_json, updated_at) VALUES (?, ?, datetime('now'))`).run(
        'girls_10_stitching_designs_v1_seeded',
        JSON.stringify({ seededAt: new Date().toISOString(), count: GIRLS_STITCHING_DESIGNS.length })
      );
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
      throw err;
    }
  }
}
