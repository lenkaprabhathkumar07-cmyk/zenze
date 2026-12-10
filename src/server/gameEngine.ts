import crypto from 'node:crypto';
import { Type } from '@google/genai';
import { db } from './db.ts';
import type {
  ChallengeDifficulty,
  ColourSwatchOption,
  CoreChallengeType,
  CustomerChallengePublicConfig,
  GameAbandonmentStat,
  StylePairingOption,
  TaskGameConfig,
  TaskGameRecord,
  TaskGameType,
} from '../shared/types.ts';

export const ALL_CORE_CHALLENGE_TYPES: CoreChallengeType[] = [
  'word_intelligence',
  'memory_intelligence',
  'image_reconstruction',
  'fashion_intelligence',
  'number_intelligence',
  'colour_precision',
  'social_share',
  'style_opinion',
  'referral_challenge',
];

export const APPROVED_FASHION_IMAGES: string[] = [
  '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
  '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg',
  '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
  '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg',
  '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg',
  '/src/assets/images/hero_mens_editorial_1796642621215.jpg',
  '/src/assets/images/style_boy_mens_editorial_1796642620556.jpg',
  '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg',
  '/src/assets/images/womens_instant_order_1796642621650.jpg',
  '/src/assets/images/womens_stitch_atelier_1796642623268.jpg',
  '/src/assets/images/stitch_service_couture_1796642622465.jpg',
  '/src/assets/images/hero_zenkart_atelier_1796290087456.jpg',
];

export function normalizeCoreChallengeType(taskType: TaskGameType | string): CoreChallengeType {
  switch (taskType) {
    case 'word_intelligence':
    case 'word_jumble':
    case 'custom_game':
      return 'word_intelligence';
    case 'memory_intelligence':
      return 'memory_intelligence';
    case 'image_reconstruction':
      return 'image_reconstruction';
    case 'fashion_intelligence':
    case 'quiz':
      return 'fashion_intelligence';
    case 'number_intelligence':
    case 'puzzle':
      return 'number_intelligence';
    case 'colour_precision':
      return 'colour_precision';
    case 'social_share':
    case 'instagram_story':
    case 'instagram_follow':
    case 'screenshot_proof':
      return 'social_share';
    case 'style_opinion':
    case 'product_review':
    case 'custom_task':
      return 'style_opinion';
    case 'referral_challenge':
    case 'referral':
      return 'referral_challenge';
    default:
      return 'fashion_intelligence';
  }
}

export function fisherYatesShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function scrambleDistinctWord(word: string): string[] {
  const clean = word.toUpperCase().replace(/[^A-Z]/g, '');
  const letters = clean.split('');
  if (letters.length <= 1) return letters;
  for (let attempt = 0; attempt < 10; attempt++) {
    const shuffled = fisherYatesShuffle(letters);
    if (shuffled.join('') !== clean) return shuffled;
  }
  return [...letters.slice(1), letters[0]];
}

// ==================== CURATED HIGH-CRAFT FALLBACK POOLS ====================

interface WordEntry {
  word: string;
  hint: string;
  categoryClue: string;
  difficulty: ChallengeDifficulty;
}

const WORD_BANK: WordEntry[] = [
  { word: 'SILHOUETTE', hint: 'The architectural contour or outline of a garment on the body.', categoryClue: 'Couture Structure', difficulty: 'standard' },
  { word: 'HERRINGBONE', hint: 'A distinctive broken twill weave forming crisp V-shaped columns.', categoryClue: 'Suiting Weave', difficulty: 'expert' },
  { word: 'HABERDASHER', hint: 'Traditional purveyor of bespoke buttons, linings, and tailoring trim.', categoryClue: 'Atelier Craft', difficulty: 'expert' },
  { word: 'CHARMEUSE', hint: 'Silk weave lustrous on the face and subtly matte on the reverse.', categoryClue: 'Luxury Textile', difficulty: 'advanced' },
  { word: 'EMBROIDERY', hint: 'Decorative needlework applied directly onto woven textiles.', categoryClue: 'Surface Ornament', difficulty: 'standard' },
  { word: 'GABARDINE', hint: 'Tightly woven worsted twill prized for trench coats and crisp trousers.', categoryClue: 'Tailoring Cloth', difficulty: 'advanced' },
  { word: 'MONOCHROME', hint: 'Dressing across tonal values of a single unified hue.', categoryClue: 'Editorial Palette', difficulty: 'standard' },
  { word: 'COUTURIER', hint: 'Master designer overseeing made-to-measure atelier garments.', categoryClue: 'Bespoke Leadership', difficulty: 'advanced' },
  { word: 'INTERLINING', hint: 'Hidden structural layer fused or basted beneath lapels and collars.', categoryClue: 'Internal Tailoring', difficulty: 'expert' },
  { word: 'PROPORTION', hint: 'Balanced spatial relationship between bodice, waist, and hemline.', categoryClue: 'Design Theory', difficulty: 'advanced' },
  { word: 'SEERSUCKER', hint: 'Puckered cotton textile woven with alternating slack and taut warp threads.', categoryClue: 'Summer Weave', difficulty: 'advanced' },
  { word: 'JACQUARDED', hint: 'Loom-woven motif integrated directly into the fabric architecture.', categoryClue: 'Loom Technique', difficulty: 'expert' },
];

interface FashionQuizEntry {
  question: string;
  options: string[];
  correctIndex: number;
  categoryLabel: string;
  hint: string;
  difficulty: ChallengeDifficulty;
}

const FASHION_QUIZ_BANK: FashionQuizEntry[] = [
  {
    question: 'Why does a bias-cut silk satin gown contour along the body without rigid darting?',
    options: [
      'Cutting at 45° to warp and weft unlocks natural diagonal elasticity',
      'Heat-bonded elastane tape is sewn inside every vertical seam',
      'Warp threads inherently stretch 40% more than crosswise threads',
      'Steaming silk locks the fibres into a rigid sculptural shell',
    ],
    correctIndex: 0,
    categoryLabel: 'Drape Engineering',
    hint: 'Think of the geometry between warp and weft on the loom.',
    difficulty: 'advanced',
  },
  {
    question: 'What defines a true "Selvedge" edge on heritage shuttle-loom suiting or denim?',
    options: [
      'A self-finished woven edge where the weft thread loops back cleanly without unravelling',
      'A laser-cut synthetic hem coated in silicone',
      'Overlocked zig-zag stitching applied after garment assembly',
      'Doubled canvas binding sewn around trousers cuffs',
    ],
    correctIndex: 0,
    categoryLabel: 'Loom Craft',
    hint: 'Derived from "self-edge" produced continuously by a shuttle loom.',
    difficulty: 'standard',
  },
  {
    question: 'In a bespoke Bandhgala or blazer, what purpose does floating horsehair canvas serve?',
    options: [
      'Moulds to the wearer’s chest over time while maintaining crisp lapel roll',
      'Replaces the outer silk fabric along the sleeve head',
      'Makes the garment completely waterproof without lining',
      'Prevents colour transfer during dry cleaning',
    ],
    correctIndex: 0,
    categoryLabel: 'Bespoke Tailoring',
    hint: 'Compare fused glue interlining against traditional hand-basted chest structure.',
    difficulty: 'expert',
  },
  {
    question: 'How does pure Mulberry Silk differ visually from matte Tussar Raw Silk?',
    options: [
      'Mulberry produces smooth luminous uniformity; Tussar shows organic slub texture',
      'Tussar is always transparent sheer mesh; Mulberry is opaque canvas',
      'Mulberry cannot absorb natural dyes cleanly',
      'Tussar fibres are spun synthetically from viscose pulp',
    ],
    correctIndex: 0,
    categoryLabel: 'Silk Grading',
    hint: 'Cultivated silk vs wild heirloom silk fibres.',
    difficulty: 'advanced',
  },
  {
    question: 'What is "French seam" construction typically chosen for in sheer chiffon or organza couture?',
    options: [
      'Encloses raw fabric edges cleanly inside a neat double-stitched ridge',
      'Leaves exposed raw edges for distressed styling',
      'Uses metallic staples beneath embroidered borders',
      'Joins panels solely with fusible web tape',
    ],
    correctIndex: 0,
    categoryLabel: 'Couture Finishing',
    hint: 'Designed so no raw threads are visible even from the inside.',
    difficulty: 'advanced',
  },
  {
    question: 'Which weave geometry gives Satin its unmistakable liquid surface lustre?',
    options: [
      'Long floating warp threads crossing over multiple weft yarns before interlacing',
      'Equal 1-over-1 plain basket interlacing across heavy yarns',
      'Knitted jersey loops locked diagonally',
      'Compressed non-woven felted wool fibres',
    ],
    correctIndex: 0,
    categoryLabel: 'Textile Architecture',
    hint: 'Long uninterrupted floats reflect light smoothly.',
    difficulty: 'expert',
  },
];

interface NumberPuzzleEntry {
  prompt: string;
  sequence: Array<number | string>;
  answer: number;
  hint: string;
  unitLabel: string;
  difficulty: ChallengeDifficulty;
}

const NUMBER_PUZZLE_BANK: NumberPuzzleEntry[] = [
  {
    prompt: 'Identify the next atelier edition index in this geometric-offset progression:',
    sequence: [3, 8, 18, 38, 78, '?'],
    answer: 158,
    hint: 'Each number doubles the prior term and adds 2.',
    unitLabel: 'Next Index',
    difficulty: 'standard',
  },
  {
    prompt: 'Decode the bespoke pleat-spacing sequence (millimetres):',
    sequence: [5, 9, 17, 33, 65, '?'],
    answer: 129,
    hint: 'Observe how consecutive differences double: +4, +8, +16, +32...',
    unitLabel: 'Millimetres',
    difficulty: 'standard',
  },
  {
    prompt: 'Complete the alternating showroom trunk-allocation sequence:',
    sequence: [12, 36, 18, 54, 27, '?'],
    answer: 81,
    hint: 'Alternates between ×3 and ÷2 across consecutive steps.',
    unitLabel: 'Next Value',
    difficulty: 'advanced',
  },
  {
    prompt: 'Solve the couture kali-panel progression:',
    sequence: [2, 6, 14, 30, 62, '?'],
    answer: 126,
    hint: 'Double the previous term and add 2 (or 2^n - 2 shifted).',
    unitLabel: 'Panels',
    difficulty: 'standard',
  },
  {
    prompt: 'Determine the missing second-order archive weight index:',
    sequence: [4, 7, 13, 25, 49, '?'],
    answer: 97,
    hint: 'Multiply each term by 2 and subtract 1.',
    unitLabel: 'Archive Index',
    difficulty: 'advanced',
  },
  {
    prompt: 'Deduce the missing term in this interlaced dual-sequence:',
    sequence: [10, 15, 22, 33, 46, 65, '?'],
    answer: 86,
    hint: 'Inspect odd positions (+12, +24, +40) or differences (+5, +7, +11, +13, +19, ...). Actually try step primes: +5, +7, +11, +13, +19 -> +21? Wait — prefer clear pattern!',
    unitLabel: 'Next Term',
    difficulty: 'expert',
  },
];
// Replace ambiguous last item with crisp alternating + second-order verified entries:
NUMBER_PUZZLE_BANK[5] = {
  prompt: 'Complete this alternating tailoring ratio series:',
  sequence: [16, 24, 20, 30, 26, 39, '?'],
  answer: 35,
  hint: 'Alternates ×1.5 then −4 cleanly across each pair of steps.',
  unitLabel: 'Next Value',
  difficulty: 'expert',
};
NUMBER_PUZZLE_BANK.push({
  prompt: 'Solve this quadratic drape-ratio progression:',
  sequence: [6, 11, 21, 36, 56, '?'],
  answer: 81,
  hint: 'Differences increase consistently by +5 (+5, +10, +15, +20, +25).',
  unitLabel: 'Next Ratio',
  difficulty: 'advanced',
});

// ==================== COLOUR PRECISION ENGINE ====================

interface LuxuryToneBase {
  name: string;
  h: number;
  s: number;
  l: number;
}

const LUXURY_TONES: LuxuryToneBase[] = [
  { name: 'Obsidian Charcoal', h: 240, s: 8, l: 16 },
  { name: 'Bordeaux Wine', h: 348, s: 58, l: 33 },
  { name: 'Raw Tussar Ivory', h: 38, s: 36, l: 84 },
  { name: 'Emerald Zari', h: 152, s: 62, l: 24 },
  { name: 'Midnight Cobalt', h: 222, s: 64, l: 34 },
  { name: 'Warm Espresso Taupe', h: 28, s: 22, l: 32 },
  { name: 'Slate Mist', h: 215, s: 18, l: 56 },
  { name: 'Antique Ochre Gold', h: 42, s: 50, l: 50 },
];

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(4, Math.min(95, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ColourRoundInternal {
  roundNumber: number;
  targetHex: string;
  targetDescriptor: string;
  correctIndex: number;
  swatches: ColourSwatchOption[];
}

function buildColourPrecisionRounds(totalRounds = 4, difficulty: ChallengeDifficulty = 'advanced'): ColourRoundInternal[] {
  const chosenBases = fisherYatesShuffle(LUXURY_TONES).slice(0, totalRounds);
  const deltaByRound =
    difficulty === 'expert'
      ? [11, 7, 5, 3.2]
      : difficulty === 'standard'
        ? [18, 13, 9, 6]
        : [15, 10, 6.5, 4.2];

  return chosenBases.map((base, idx) => {
    const hJitter = crypto.randomInt(-4, 5);
    const lJitter = crypto.randomInt(-3, 4);
    const tH = base.h + hJitter;
    const tS = Math.max(6, Math.min(82, base.s + crypto.randomInt(-3, 4)));
    const tL = Math.max(12, Math.min(88, base.l + lJitter));
    const targetHex = hslToHex(tH, tS, tL);

    const step = deltaByRound[Math.min(idx, deltaByRound.length - 1)];
    const candidateSpecs = [
      { hex: targetHex, descriptor: `${base.name} · Calibrated Match`, isTarget: true },
      { hex: hslToHex(tH + step * 1.6, Math.max(6, tS - step * 0.5), Math.min(92, tL + step * 0.7)), descriptor: `Slightly warmer / lighter shift`, isTarget: false },
      { hex: hslToHex(tH - step * 1.7, Math.min(88, tS + step * 0.5), Math.max(10, tL - step * 0.65)), descriptor: `Slightly cooler / deeper shift`, isTarget: false },
      { hex: hslToHex(tH + step * 0.9, Math.min(88, tS + step * 0.9), Math.max(10, tL - step * 0.45)), descriptor: `Higher saturation undertone`, isTarget: false },
    ];
    const shuffled = fisherYatesShuffle(candidateSpecs);
    const correctIndex = shuffled.findIndex((c) => c.isTarget);
    return {
      roundNumber: idx + 1,
      targetHex,
      targetDescriptor: base.name,
      correctIndex,
      swatches: shuffled.map((item, sIdx) => ({
        index: sIdx,
        hex: item.hex,
        descriptor: `Swatch ${String.fromCharCode(65 + sIdx)}`,
      })),
    };
  });
}

// ==================== 6x6 MEMORY DECK BUILDER (18 PAIRS) ====================

interface MemoryDeckCard {
  index: number;
  pairId: string;
  label: string;
  subtitle: string;
  imageUrl: string;
  toneHex: string;
}

const MEMORY_PAIR_CONCEPTS: Array<{
  pairId: string;
  label: string;
  subtitle: string;
  imageUrl: string;
  toneHex: string;
}> = [
  { pairId: 'crimson-anarkali', label: 'Crimson Anarkali', subtitle: 'Zari Mulberry Silk', imageUrl: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg', toneHex: '#8C1D2F' },
  { pairId: 'emerald-lehenga', label: 'Emerald Lehenga', subtitle: 'Handloom Matka Silk', imageUrl: '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg', toneHex: '#0F5132' },
  { pairId: 'obsidian-midi', label: 'Obsidian Midi', subtitle: 'Triacetate Crepe', imageUrl: '/src/assets/images/dress_obsidian_midi_1796290088558.jpg', toneHex: '#141413' },
  { pairId: 'ivory-bandhgala', label: 'Ivory Bandhgala', subtitle: 'Tussar Raw Silk', imageUrl: '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg', toneHex: '#EAE4D7' },
  { pairId: 'cobalt-gown', label: 'Cobalt Saree Gown', subtitle: 'Crepe-Back Satin', imageUrl: '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg', toneHex: '#1E3A8A' },
  { pairId: 'mens-editorial', label: 'Savile Silhouette', subtitle: 'Tailored Menswear', imageUrl: '/src/assets/images/hero_mens_editorial_1796642621215.jpg', toneHex: '#2C2E33' },
  { pairId: 'boy-atelier', label: 'Structured Lapel', subtitle: 'Architectural Cut', imageUrl: '/src/assets/images/style_boy_mens_editorial_1796642620556.jpg', toneHex: '#3B3A36' },
  { pairId: 'girl-couture', label: 'Noir Drapery', subtitle: 'Womens Editorial', imageUrl: '/src/assets/images/style_girl_womens_editorial_1796642619911.jpg', toneHex: '#1F1D20' },
  { pairId: 'instant-edit', label: 'Ready Couture', subtitle: 'Signature Capsule', imageUrl: '/src/assets/images/womens_instant_order_1796642621650.jpg', toneHex: '#5C4033' },
  { pairId: 'stitch-atelier', label: 'Bespoke Pattern', subtitle: 'Master Draping', imageUrl: '/src/assets/images/womens_stitch_atelier_1796642623268.jpg', toneHex: '#6E1423' },
  { pairId: 'couture-craft', label: 'Hand Zardozi', subtitle: 'Atelier Detail', imageUrl: '/src/assets/images/stitch_service_couture_1796642622465.jpg', toneHex: '#9A7B3E' },
  { pairId: 'house-archive', label: 'House Archive', subtitle: 'Heritage Lookbook', imageUrl: '/src/assets/images/hero_zenkart_atelier_1796290087456.jpg', toneHex: '#262523' },
  { pairId: 'motif-selvedge', label: 'Shuttle Selvedge', subtitle: 'Weave Mark I', imageUrl: '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg', toneHex: '#D8CEBE' },
  { pairId: 'motif-bias', label: '45° Bias Cut', subtitle: 'Fluid Seam II', imageUrl: '/src/assets/images/dress_cobalt_draped_gown_1796290089178.jpg', toneHex: '#2B4C7E' },
  { pairId: 'motif-pleat', label: 'Sunray Knife Pleat', subtitle: 'Form Study III', imageUrl: '/src/assets/images/dress_obsidian_midi_1796290088558.jpg', toneHex: '#34363C' },
  { pairId: 'motif-zari', label: 'Antique Metallic', subtitle: 'Border Motif IV', imageUrl: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg', toneHex: '#7A1C2A' },
  { pairId: 'motif-kalis', label: 'Sixteen Kalis', subtitle: 'Flare Ratio V', imageUrl: '/src/assets/images/dress_emerald_lehenga_1796290088714.jpg', toneHex: '#184A35' },
  { pairId: 'motif-collar', label: 'Mandarin Stand', subtitle: 'Collar Block VI', imageUrl: '/src/assets/images/hero_mens_editorial_1796642621215.jpg', toneHex: '#464440' },
];

function buildMemoryDeck6x6(): MemoryDeckCard[] {
  const paired: Array<Omit<MemoryDeckCard, 'index'>> = [];
  for (const item of MEMORY_PAIR_CONCEPTS.slice(0, 18)) {
    paired.push({ ...item });
    paired.push({ ...item });
  }
  const shuffled = fisherYatesShuffle(paired);
  return shuffled.map((card, index) => ({
    index,
    ...card,
  }));
}

// ==================== 5x5 SOLVABLE SLIDING PUZZLE GENERATOR ====================

export function isSlidingBoardSolved(board: number[], gridSize = 5): boolean {
  const total = gridSize * gridSize;
  if (!Array.isArray(board) || board.length !== total) return false;
  for (let i = 0; i < total; i++) {
    if (board[i] !== i) return false;
  }
  return true;
}

export function isSlidingBoardSolvable(board: number[], gridSize = 5): boolean {
  const total = gridSize * gridSize;
  const blankVal = total - 1;
  let inversions = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === blankVal) continue;
    for (let j = i + 1; j < board.length; j++) {
      if (board[j] === blankVal) continue;
      if (board[i] > board[j]) inversions++;
    }
  }
  // For odd grid sizes (e.g. 5x5), a state is solvable iff inversion count is even
  if (gridSize % 2 === 1) {
    return inversions % 2 === 0;
  }
  const blankIdx = board.indexOf(blankVal);
  const blankRowFromBottom = gridSize - Math.floor(blankIdx / gridSize);
  return (inversions + blankRowFromBottom) % 2 === 1;
}

function generateSolvable5x5Board(difficulty: ChallengeDifficulty = 'expert'): number[] {
  const gridSize = 5;
  const total = gridSize * gridSize;
  const board = Array.from({ length: total }, (_, i) => i);
  let blankIdx = total - 1;
  let prevBlankIdx = -1;
  const scrambleSteps = difficulty === 'standard' ? 42 : difficulty === 'advanced' ? 70 : 105;

  for (let step = 0; step < scrambleSteps; step++) {
    const r = Math.floor(blankIdx / gridSize);
    const c = blankIdx % gridSize;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * gridSize + c);
    if (r < gridSize - 1) neighbors.push((r + 1) * gridSize + c);
    if (c > 0) neighbors.push(r * gridSize + (c - 1));
    if (c < gridSize - 1) neighbors.push(r * gridSize + (c + 1));
    const candidates = neighbors.filter((n) => n !== prevBlankIdx);
    const pickFrom = candidates.length > 0 ? candidates : neighbors;
    const chosen = pickFrom[crypto.randomInt(0, pickFrom.length)];
    board[blankIdx] = board[chosen];
    board[chosen] = total - 1;
    prevBlankIdx = blankIdx;
    blankIdx = chosen;
  }

  // Ensure nontrivial displacement and strict solvability
  if (isSlidingBoardSolved(board, gridSize) || !isSlidingBoardSolvable(board, gridSize)) {
    return generateSolvable5x5Board(difficulty);
  }
  return board;
}

export function replaySlidingPuzzleMoves(initialBoard: number[], moves: number[], gridSize = 5): {
  valid: boolean;
  solved: boolean;
  reason?: string;
} {
  const total = gridSize * gridSize;
  const blankVal = total - 1;
  if (!Array.isArray(initialBoard) || initialBoard.length !== total || !Array.isArray(moves)) {
    return { valid: false, solved: false, reason: 'Invalid board state or move sequence.' };
  }
  const board = [...initialBoard];
  let blankIdx = board.indexOf(blankVal);
  if (blankIdx < 0) return { valid: false, solved: false, reason: 'Missing blank tile slot.' };

  for (let i = 0; i < moves.length; i++) {
    const tilePos = Number(moves[i]);
    if (!Number.isInteger(tilePos) || tilePos < 0 || tilePos >= total) {
      return { valid: false, solved: false, reason: `Illegal move index at step ${i + 1}.` };
    }
    const r1 = Math.floor(tilePos / gridSize);
    const c1 = tilePos % gridSize;
    const r2 = Math.floor(blankIdx / gridSize);
    const c2 = blankIdx % gridSize;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) {
      return { valid: false, solved: false, reason: `Non-adjacent tile move at step ${i + 1}.` };
    }
    board[blankIdx] = board[tilePos];
    board[tilePos] = blankVal;
    blankIdx = tilePos;
  }

  const solved = isSlidingBoardSolved(board, gridSize);
  return { valid: true, solved };
}

// ==================== REFERRAL HELPERS ====================

export function hashSignal(raw: string): string {
  return crypto.createHash('sha256').update(String(raw || '')).digest('hex').slice(0, 24);
}

export function buildDeterministicReferralCode(sessionKey: string, productId: number, taskId: number): string {
  const digest = crypto
    .createHash('sha256')
    .update(`zenze-ref:${sessionKey}:${productId}:${taskId}`)
    .digest('hex')
    .toUpperCase()
    .slice(0, 8);
  return `ZENZE-${digest}`;
}

export function getReferralProgressForSession(params: {
  sessionKey: string;
  productId: number;
  taskId: number;
  requiredCount: number;
}): {
  referralCode: string;
  visitCount: number;
  qualifiedCount: number;
  met: boolean;
} {
  const referralCode = buildDeterministicReferralCode(params.sessionKey, params.productId, params.taskId);
  const rows = db
    .prepare(`SELECT status, COUNT(*) AS cnt FROM referral_events WHERE referral_code = ? GROUP BY status`)
    .all(referralCode) as Array<{ status: string; cnt: number }>;

  let visitCount = 0;
  let qualifiedCount = 0;
  for (const r of rows) {
    if (r.status === 'visited') visitCount += Number(r.cnt || 0);
    if (r.status === 'qualified') {
      qualifiedCount += Number(r.cnt || 0);
      visitCount += Number(r.cnt || 0);
    }
  }
  return {
    referralCode,
    visitCount,
    qualifiedCount,
    met: qualifiedCount >= Math.max(1, params.requiredCount),
  };
}

// ==================== SESSION CHALLENGE INSTANCE BUILDER ====================

export interface ChallengeInstanceRow {
  id: number;
  instance_id: string;
  session_key: string;
  product_id: number;
  task_id: number;
  core_type: CoreChallengeType;
  difficulty: ChallengeDifficulty;
  public_config_json: string;
  solution_json: string;
  runtime_state_json: string;
  attempts_used: number;
  max_attempts: number;
  time_limit_sec: number;
  started_at: string | null;
  completed_at: string | null;
  ai_generated: number;
}

export function getDefaultDifficultyAndTiming(coreType: CoreChallengeType, cfg: TaskGameConfig): {
  difficulty: ChallengeDifficulty;
  estimatedTimeSec: number;
  timeLimitSec: number;
  maxAttempts: number;
} {
  const difficulty: ChallengeDifficulty =
    cfg.difficulty === 'standard' || cfg.difficulty === 'expert' ? cfg.difficulty : 'advanced';
  const defaults: Record<CoreChallengeType, { est: number; limit: number; attempts: number }> = {
    word_intelligence: { est: 60, limit: 120, attempts: 4 },
    memory_intelligence: { est: 140, limit: 240, attempts: 1 },
    image_reconstruction: { est: 150, limit: 300, attempts: 1 },
    fashion_intelligence: { est: 45, limit: 90, attempts: 2 },
    number_intelligence: { est: 60, limit: 120, attempts: 3 },
    colour_precision: { est: 55, limit: 120, attempts: 3 },
    social_share: { est: 90, limit: 0, attempts: 3 },
    style_opinion: { est: 50, limit: 0, attempts: 3 },
    referral_challenge: { est: 120, limit: 0, attempts: 10 },
  };
  const d = defaults[coreType];
  return {
    difficulty,
    estimatedTimeSec: cfg.estimatedTimeSec && cfg.estimatedTimeSec > 0 ? Number(cfg.estimatedTimeSec) : d.est,
    timeLimitSec: cfg.timeLimitSec !== undefined && cfg.timeLimitSec >= 0 ? Number(cfg.timeLimitSec) : d.limit,
    maxAttempts: cfg.maxAttempts && cfg.maxAttempts > 0 ? Number(cfg.maxAttempts) : d.attempts,
  };
}

export function getOrCreateChallengeInstance(params: {
  task: TaskGameRecord;
  sessionKey: string;
  productRow: Record<string, unknown>;
  primaryImageUrl: string;
}): ChallengeInstanceRow {
  const productId = Number(params.productRow.id);
  const existing = db
    .prepare(`SELECT * FROM session_challenge_instances WHERE session_key = ? AND product_id = ? AND task_id = ?`)
    .get(params.sessionKey, productId, params.task.id) as ChallengeInstanceRow | undefined;

  if (existing) {
    return existing;
  }

  const coreType = normalizeCoreChallengeType(params.task.taskType);
  const cfg = params.task.config || {};
  const timing = getDefaultDifficultyAndTiming(coreType, cfg);
  const instanceId = `zsc_${crypto.randomBytes(8).toString('hex')}`;

  let publicConfig: CustomerChallengePublicConfig = {};
  let solution: Record<string, unknown> = {};
  let runtimeState: Record<string, unknown> = {};

  if (coreType === 'word_intelligence') {
    const rawAdminAnswer = String(cfg.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
    // Pick session-unique word from curated bank if admin wants varied words, or use admin-specified word when customized
    const picked =
      rawAdminAnswer.length >= 7 && rawAdminAnswer.length <= 12 && !WORD_BANK.some((w) => w.word === rawAdminAnswer)
        ? {
            word: rawAdminAnswer,
            hint: cfg.hint || 'Decode this curated ZENZE fashion term.',
            categoryClue: cfg.categoryClue || 'Atelier Vocabulary',
          }
        : WORD_BANK[crypto.randomInt(0, WORD_BANK.length)];

    const scrambledLetters = scrambleDistinctWord(picked.word);
    publicConfig = {
      scrambledLetters,
      scrambledWord: scrambledLetters.join(''),
      wordLength: picked.word.length,
      categoryLabel: picked.categoryClue,
      hint: picked.hint,
      hintsRevealed: [],
    };
    solution = {
      answer: picked.word,
      hint: picked.hint,
      firstLastHint: `Starts with "${picked.word[0]}" and ends with "${picked.word[picked.word.length - 1]}" (${picked.word.length} letters).`,
    };
  } else if (coreType === 'memory_intelligence') {
    const maxMoves = Math.max(36, Number(cfg.maxMoves || 56));
    const deck = buildMemoryDeck6x6();
    publicConfig = {
      gridSize: 6,
      totalCards: 36,
      totalPairs: 18,
      maxMoves,
      movesUsed: 0,
      matchedPairs: 0,
      matchedCards: [],
    };
    solution = { deck, maxMoves };
    runtimeState = {
      movesUsed: 0,
      matchedPairIds: [],
      matchedIndices: [],
      openIndices: [],
    };
  } else if (coreType === 'image_reconstruction') {
    const maxMoves = Math.max(80, Number(cfg.maxMoves || 220));
    const pool = [
      cfg.imageUrl,
      params.primaryImageUrl,
      ...APPROVED_FASHION_IMAGES,
    ].filter((u): u is string => Boolean(u && (u.startsWith('/src/assets/') || u.startsWith('/uploads/'))));
    const chosenImg = pool.length > 0 ? pool[crypto.randomInt(0, Math.min(pool.length, 6))] : APPROVED_FASHION_IMAGES[0];
    const initialBoard = generateSolvable5x5Board(timing.difficulty);
    publicConfig = {
      gridSize: 5,
      initialBoard,
      imageUrl: chosenImg,
      maxMoves,
    };
    solution = {
      gridSize: 5,
      initialBoard,
      maxMoves,
    };
  } else if (coreType === 'fashion_intelligence') {
    const hasCustomQuestion =
      Boolean(cfg.question && Array.isArray(cfg.options) && cfg.options.length >= 2) &&
      !FASHION_QUIZ_BANK.some((q) => q.question === cfg.question);
    const chosen = hasCustomQuestion
      ? {
          question: String(cfg.question),
          options: cfg.options!.map(String),
          correctIndex: Number(cfg.correctOptionIndex ?? 0),
          categoryLabel: cfg.categoryLabel || 'Maison Craft',
          hint: cfg.hint || 'Consider textile behaviour and atelier structure.',
        }
      : FASHION_QUIZ_BANK[crypto.randomInt(0, FASHION_QUIZ_BANK.length)];

    const indexed = chosen.options.map((text, idx) => ({
      text,
      isCorrect: idx === Math.max(0, Math.min(chosen.options.length - 1, chosen.correctIndex)),
    }));
    const shuffledOptions = fisherYatesShuffle(indexed);
    const shuffledCorrectIdx = shuffledOptions.findIndex((o) => o.isCorrect);

    publicConfig = {
      question: chosen.question,
      options: shuffledOptions.map((o) => o.text),
      categoryLabel: chosen.categoryLabel,
      hint: chosen.hint,
    };
    solution = {
      correctOptionIndex: shuffledCorrectIdx,
    };
  } else if (coreType === 'number_intelligence') {
    const hasCustomNumeric =
      Boolean(cfg.puzzlePrompt && cfg.answer && Array.isArray(cfg.sequence) && cfg.sequence.length >= 3) &&
      !NUMBER_PUZZLE_BANK.some((n) => n.prompt === cfg.puzzlePrompt && String(n.answer) === String(cfg.answer));
    const chosen = hasCustomNumeric
      ? {
          prompt: String(cfg.puzzlePrompt),
          sequence: cfg.sequence!,
          answer: Number(cfg.answer),
          hint: cfg.hint || 'Analyse ratio and difference jumps across consecutive terms.',
          unitLabel: cfg.unitLabel || 'Exact Value',
        }
      : NUMBER_PUZZLE_BANK[crypto.randomInt(0, NUMBER_PUZZLE_BANK.length)];

    publicConfig = {
      puzzlePrompt: chosen.prompt,
      sequence: chosen.sequence,
      hint: chosen.hint,
      unitLabel: chosen.unitLabel,
    };
    solution = {
      answer: chosen.answer,
    };
  } else if (coreType === 'colour_precision') {
    const totalRounds = Math.max(3, Math.min(6, Number(cfg.colourRounds || 4)));
    const rounds = buildColourPrecisionRounds(totalRounds, timing.difficulty);
    const first = rounds[0];
    publicConfig = {
      currentRound: 1,
      totalRounds,
      targetHex: first.targetHex,
      targetDescriptor: first.targetDescriptor,
      roundSwatches: first.swatches,
    };
    solution = {
      rounds,
    };
    runtimeState = {
      currentRound: 1,
      completedRounds: [],
    };
  } else if (coreType === 'social_share') {
    const slug = String(params.productRow.slug || '');
    const name = String(params.productRow.name || 'ZENZE Couture');
    publicConfig = {
      productTitle: name,
      productUrl: `/product/${encodeURIComponent(slug)}`,
      productImageUrl: params.primaryImageUrl || APPROVED_FASHION_IMAGES[0],
      accountHandle: cfg.accountHandle || '@zenze.fashion',
      targetUrl: cfg.targetUrl || 'https://instagram.com/zenze.fashion',
      shareCaption:
        cfg.shareCaption ||
        `Exploring "${name}" from ZENZE Atelier — minimal silhouettes crafted with intention. @zenze.fashion`,
      proofInstructions:
        cfg.proofInstructions ||
        'Share this garment using the share actions above, then upload a clear screenshot for verification.',
    };
  } else if (coreType === 'style_opinion') {
    const defaultOptions: StylePairingOption[] = [
      {
        id: 'monochrome-silk',
        title: 'Tone-on-Tone Charcoal Silk & Satin Edge',
        subtitle: 'Architectural minimalism balancing matte crepe with deep sheen',
        fabricNote: 'Matte suiting crepe paired with mulberry silk trim',
        imageUrl: '/src/assets/images/dress_obsidian_midi_1796290088558.jpg',
      },
      {
        id: 'ivory-contrast',
        title: 'Warm Ivory Tussar Layering & Horn Detail',
        subtitle: 'Crisp high-contrast tailoring rooted in bandhgala geometry',
        fabricNote: 'Handloom tussar raw silk with clean mandarin collar',
        imageUrl: '/src/assets/images/dress_ivory_bandhgala_1796290088754.jpg',
      },
      {
        id: 'crimson-accent',
        title: 'Deep Wine Zari Border & Sculpted Cuff',
        subtitle: 'Disciplined dark ground anchored by delicate metallic craft',
        fabricNote: 'Fine zari threadwork framed along collar and hem',
        imageUrl: '/src/assets/images/dress_crimson_anarkali_1796290088819.jpg',
      },
    ];
    publicConfig = {
      scenarioPrompt:
        cfg.scenarioPrompt ||
        `When styling "${String(params.productRow.name || 'this ZENZE piece')}" for an evening gallery preview, which direction preserves refined balance?`,
      pairingOptions:
        Array.isArray(cfg.pairingOptions) && cfg.pairingOptions.length >= 2 ? cfg.pairingOptions : defaultOptions,
      followUpQuestion: cfg.followUpQuestion || 'Briefly share what detail draws you to this pairing (optional).',
    };
  } else if (coreType === 'referral_challenge') {
    const requiredQualifiedCount = Math.max(1, Number(cfg.requiredQualifiedReferrals || 1));
    const stats = getReferralProgressForSession({
      sessionKey: params.sessionKey,
      productId,
      taskId: params.task.id,
      requiredCount: requiredQualifiedCount,
    });
    const slug = String(params.productRow.slug || '');
    publicConfig = {
      referralCode: stats.referralCode,
      referralUrl: `/product/${encodeURIComponent(slug)}?ref=${encodeURIComponent(stats.referralCode)}`,
      requiredQualifiedCount,
      qualifiedCount: stats.qualifiedCount,
      visitCount: stats.visitCount,
      ruleDescription:
        'Share your private invitation link with a friend. Completion unlocks automatically once a genuinely distinct guest visits via your link and signs up or engages on ZENZE.',
    };
  }

  db.prepare(
    `INSERT OR IGNORE INTO session_challenge_instances (
      instance_id, session_key, product_id, task_id, core_type, difficulty,
      public_config_json, solution_json, runtime_state_json, attempts_used, max_attempts, time_limit_sec, ai_generated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0)`
  ).run(
    instanceId,
    params.sessionKey,
    productId,
    params.task.id,
    coreType,
    timing.difficulty,
    JSON.stringify(publicConfig),
    JSON.stringify(solution),
    JSON.stringify(runtimeState),
    timing.maxAttempts,
    timing.timeLimitSec
  );

  return db
    .prepare(`SELECT * FROM session_challenge_instances WHERE session_key = ? AND product_id = ? AND task_id = ?`)
    .get(params.sessionKey, productId, params.task.id) as unknown as ChallengeInstanceRow;
}

export function refreshPublicConfigForInstance(params: {
  instance: ChallengeInstanceRow;
  task: TaskGameRecord;
}): CustomerChallengePublicConfig {
  let pub: CustomerChallengePublicConfig = {};
  try {
    pub = JSON.parse(params.instance.public_config_json || '{}') as CustomerChallengePublicConfig;
  } catch {
    pub = {};
  }

  let runtime: Record<string, unknown> = {};
  try {
    runtime = JSON.parse(params.instance.runtime_state_json || '{}') as Record<string, unknown>;
  } catch {
    runtime = {};
  }

  let sol: Record<string, unknown> = {};
  try {
    sol = JSON.parse(params.instance.solution_json || '{}') as Record<string, unknown>;
  } catch {
    sol = {};
  }

  if (params.instance.core_type === 'memory_intelligence') {
    const deck = Array.isArray(sol.deck) ? (sol.deck as MemoryDeckCard[]) : [];
    const matchedIndices = Array.isArray(runtime.matchedIndices) ? (runtime.matchedIndices as number[]) : [];
    const matchedSet = new Set(matchedIndices);
    pub.movesUsed = Number(runtime.movesUsed || 0);
    pub.matchedPairs = Array.isArray(runtime.matchedPairIds) ? (runtime.matchedPairIds as string[]).length : 0;
    pub.matchedCards = deck
      .filter((c) => matchedSet.has(c.index))
      .map((c) => ({
        index: c.index,
        pairId: c.pairId,
        label: c.label,
        subtitle: c.subtitle,
        imageUrl: c.imageUrl,
        toneHex: c.toneHex,
      }));
  } else if (params.instance.core_type === 'colour_precision') {
    const rounds = Array.isArray(sol.rounds) ? (sol.rounds as ColourRoundInternal[]) : [];
    const currRound = Math.max(1, Math.min(rounds.length || 1, Number(runtime.currentRound || 1)));
    const activeR = rounds[currRound - 1];
    if (activeR) {
      pub.currentRound = currRound;
      pub.totalRounds = rounds.length;
      pub.targetHex = activeR.targetHex;
      pub.targetDescriptor = activeR.targetDescriptor;
      pub.roundSwatches = activeR.swatches;
    }
  } else if (params.instance.core_type === 'referral_challenge') {
    const reqCnt = Math.max(1, Number(params.task.config.requiredQualifiedReferrals || pub.requiredQualifiedCount || 1));
    const stats = getReferralProgressForSession({
      sessionKey: params.instance.session_key,
      productId: params.instance.product_id,
      taskId: params.instance.task_id,
      requiredCount: reqCnt,
    });
    pub.referralCode = stats.referralCode;
    pub.qualifiedCount = stats.qualifiedCount;
    pub.visitCount = stats.visitCount;
    pub.requiredQualifiedCount = reqCnt;
  }

  return pub;
}

/**
 * Selects up to 6 unique core challenge types from eligible active tasks (Random 6-from-9 engine),
 * avoiding immediate repetition across recent sessions for the same user/session when possible.
 */
export function selectSixFromNineTasks(params: {
  activeTasks: TaskGameRecord[];
  sessionKey: string;
  productId: number;
  userId?: number | null;
}): number[] {
  if (params.activeTasks.length === 0) return [];

  // Group active tasks by coreType
  const byCoreType = new Map<CoreChallengeType, TaskGameRecord[]>();
  for (const t of params.activeTasks) {
    const core = normalizeCoreChallengeType(t.taskType);
    const list = byCoreType.get(core) || [];
    list.push(t);
    byCoreType.set(core, list);
  }

  // Find types already seen recently by this session or user across other products so variety stays crisp
  const recentCoreTypes = new Set<string>();
  const recentRows = db
    .prepare(
      `SELECT core_type FROM session_challenge_instances
       WHERE (session_key = ? OR (? IS NOT NULL AND session_key IN (
         SELECT session_key FROM customer_task_sessions WHERE user_id = ?
       )))
       AND product_id != ?
       ORDER BY id DESC LIMIT 6`
    )
    .all(params.sessionKey, params.userId ?? null, params.userId ?? null, params.productId) as Array<{
    core_type: string;
  }>;
  for (const r of recentRows) recentCoreTypes.add(r.core_type);

  const availableTypes = Array.from(byCoreType.keys());
  const freshTypes = fisherYatesShuffle(availableTypes.filter((t) => !recentCoreTypes.has(t)));
  const seenTypes = fisherYatesShuffle(availableTypes.filter((t) => recentCoreTypes.has(t)));

  const targetCount = Math.min(6, availableTypes.length);
  const chosenTypes = [...freshTypes, ...seenTypes].slice(0, targetCount);
  const finalShuffledTypes = fisherYatesShuffle(chosenTypes);

  const selectedIds: number[] = [];
  for (const cType of finalShuffledTypes) {
    const candidates = byCoreType.get(cType) || [];
    if (candidates.length > 0) {
      const pick = candidates[crypto.randomInt(0, candidates.length)];
      selectedIds.push(pick.id);
    }
  }
  return selectedIds;
}

// ==================== GAME ANALYTICS FOR ADMIN & AI ASSISTANT ====================

export function computeGameAbandonmentAnalytics(): {
  summary: {
    totalSessions: number;
    unlockedSessions: number;
    unlockRate: number;
    totalInstances: number;
    completedInstances: number;
  };
  games: GameAbandonmentStat[];
} {
  const sessAgg = db
    .prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN unlocked_special_price = 1 THEN 1 ELSE 0 END) AS unlocked
       FROM customer_task_sessions`
    )
    .get() as { total: number; unlocked: number | null };

  const tasks = db.prepare(`SELECT * FROM tasks_and_games ORDER BY id ASC`).all() as Array<Record<string, unknown>>;
  const games: GameAbandonmentStat[] = [];
  let totalInstances = 0;
  let completedInstances = 0;

  for (const t of tasks) {
    const taskId = Number(t.id);
    let cfg: TaskGameConfig = {};
    try {
      cfg = JSON.parse(String(t.config_json || '{}')) as TaskGameConfig;
    } catch {
      cfg = {};
    }
    const coreType = normalizeCoreChallengeType(String(t.task_type) as TaskGameType);
    const difficulty = cfg.difficulty === 'standard' || cfg.difficulty === 'expert' ? cfg.difficulty : 'advanced';

    const subRows = db
      .prepare(`SELECT status, COUNT(*) AS cnt FROM customer_task_submissions WHERE task_id = ? GROUP BY status`)
      .all(taskId) as Array<{ status: string; cnt: number }>;

    let inProgressCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let pendingReviewCount = 0;
    for (const r of subRows) {
      const c = Number(r.cnt || 0);
      if (r.status === 'In Progress') inProgressCount += c;
      else if (r.status === 'Approved') approvedCount += c;
      else if (r.status === 'Rejected') rejectedCount += c;
      else if (r.status === 'Admin Review' || r.status === 'AI Verification' || r.status === 'Submitted') {
        pendingReviewCount += c;
      }
    }

    const startedRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM session_challenge_instances WHERE task_id = ? AND started_at IS NOT NULL`)
      .get(taskId) as { cnt: number };
    const startedCount = Math.max(Number(startedRow.cnt || 0), inProgressCount + approvedCount + rejectedCount + pendingReviewCount);
    const abandonedCount = Math.max(0, startedCount - approvedCount - pendingReviewCount);

    totalInstances += startedCount;
    completedInstances += approvedCount;

    const abandonmentRate = startedCount > 0 ? Math.round((abandonedCount / startedCount) * 100) : 0;
    const completionRate = startedCount > 0 ? Math.round((approvedCount / startedCount) * 100) : 0;

    games.push({
      taskId,
      title: String(t.title),
      coreType,
      difficulty,
      startedCount,
      completedCount: approvedCount,
      rejectedCount,
      pendingReviewCount,
      abandonedCount,
      abandonmentRate,
      completionRate,
    });
  }

  const totalSessions = Number(sessAgg?.total || 0);
  const unlockedSessions = Number(sessAgg?.unlocked || 0);
  return {
    summary: {
      totalSessions,
      unlockedSessions,
      unlockRate: totalSessions > 0 ? Math.round((unlockedSessions / totalSessions) * 100) : 0,
      totalInstances,
      completedInstances,
    },
    games: games.sort((a, b) => b.abandonmentRate - a.abandonmentRate || b.startedCount - a.startedCount),
  };
}

// ==================== GEMINI AI BATCH CHALLENGE VALIDATION & FALLBACK ====================

export interface GeneratedChallengeCandidate {
  title: string;
  kind: 'game' | 'task';
  taskType: CoreChallengeType;
  description: string;
  instructions: string;
  verificationMode: 'deterministic' | 'ai_vision';
  config: TaskGameConfig;
}

export function validateAndSanitizeChallengeCandidate(raw: Record<string, unknown>, targetType: CoreChallengeType, difficulty: ChallengeDifficulty): GeneratedChallengeCandidate | null {
  if (targetType === 'word_intelligence') {
    const cleanWord = String(raw.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (cleanWord.length < 7 || cleanWord.length > 12) return null;
    const scrambled = scrambleDistinctWord(cleanWord).join('');
    return {
      title: String(raw.title || `Word Intelligence: ${cleanWord.slice(0, 3)}···`).trim(),
      kind: 'game',
      taskType: 'word_intelligence',
      description: String(raw.description || 'Decode curated haute-couture textile vocabulary.'),
      instructions: 'Tap letter tiles in sequence to reconstruct the original 7–12 letter fashion term.',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 60,
        timeLimitSec: difficulty === 'expert' ? 90 : 120,
        maxAttempts: difficulty === 'expert' ? 3 : 4,
        answer: cleanWord,
        scrambledWord: scrambled,
        hint: String(raw.hint || 'Atelier tailoring and luxury garment terminology.'),
        categoryClue: String(raw.categoryClue || 'Fashion Craft'),
      },
    };
  }

  if (targetType === 'fashion_intelligence') {
    const question = String(raw.question || '').trim();
    const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o).trim()).filter(Boolean) : [];
    const correctIdx = Number(raw.correctOptionIndex ?? 0);
    if (question.length < 15 || options.length !== 4 || new Set(options).size !== 4) return null;
    if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) return null;
    return {
      title: String(raw.title || 'Fashion Intelligence').trim(),
      kind: 'game',
      taskType: 'fashion_intelligence',
      description: String(raw.description || 'Evaluate textile physics, drape, and couture construction.'),
      instructions: 'Select the single accurate answer before attempts run out.',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 45,
        timeLimitSec: difficulty === 'expert' ? 60 : 90,
        maxAttempts: difficulty === 'expert' ? 1 : 2,
        question,
        options,
        correctOptionIndex: correctIdx,
        categoryLabel: String(raw.categoryLabel || 'Atelier Craft'),
        hint: String(raw.hint || 'Analyse thread geometry and tailoring structure.'),
      },
    };
  }

  if (targetType === 'number_intelligence') {
    const seq = Array.isArray(raw.sequence) ? raw.sequence : [];
    const ans = Number(raw.answer);
    if (seq.length < 4 || !Number.isFinite(ans)) return null;
    return {
      title: String(raw.title || 'Number Intelligence').trim(),
      kind: 'game',
      taskType: 'number_intelligence',
      description: String(raw.description || 'Solve a multi-step logical tailoring & archive series.'),
      instructions: 'Identify the rule governing the sequence and enter the exact missing value.',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 60,
        timeLimitSec: 120,
        maxAttempts: 3,
        puzzlePrompt: String(raw.puzzlePrompt || 'Find the next exact number in the ZENZE sequence:'),
        sequence: seq.map((v) => (String(v) === '?' ? '?' : Number(v))),
        answer: String(Math.round(ans)),
        hint: String(raw.hint || 'Compare ratios and step differences between consecutive terms.'),
        unitLabel: String(raw.unitLabel || 'Next Value'),
      },
    };
  }

  if (targetType === 'image_reconstruction') {
    const pickedImg = APPROVED_FASHION_IMAGES[crypto.randomInt(0, APPROVED_FASHION_IMAGES.length)];
    return {
      title: String(raw.title || 'The Image Reconstruction').trim(),
      kind: 'game',
      taskType: 'image_reconstruction',
      description: String(raw.description || 'Restore a scrambled 5×5 ZENZE fashion portrait.'),
      instructions: 'Slide tiles into the open space to reconstruct the original portrait.',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 150,
        timeLimitSec: 300,
        maxMoves: difficulty === 'expert' ? 180 : 220,
        gridSize: 5,
        imageUrl: typeof raw.imageUrl === 'string' && APPROVED_FASHION_IMAGES.includes(raw.imageUrl) ? raw.imageUrl : pickedImg,
      },
    };
  }

  return null;
}

export function buildBatchFallbackChallenges(params: {
  count: number;
  coreType: CoreChallengeType;
  difficulty: ChallengeDifficulty;
}): GeneratedChallengeCandidate[] {
  const out: GeneratedChallengeCandidate[] = [];
  const targetCount = Math.max(1, Math.min(25, params.count));

  for (let i = 0; i < targetCount; i++) {
    if (params.coreType === 'word_intelligence') {
      const entry = WORD_BANK[i % WORD_BANK.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Word Intelligence · ${entry.categoryClue}`,
          answer: entry.word,
          hint: entry.hint,
          categoryClue: entry.categoryClue,
        },
        'word_intelligence',
        params.difficulty
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'fashion_intelligence') {
      const entry = FASHION_QUIZ_BANK[i % FASHION_QUIZ_BANK.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Fashion Intelligence · ${entry.categoryLabel}`,
          question: entry.question,
          options: entry.options,
          correctOptionIndex: entry.correctIndex,
          categoryLabel: entry.categoryLabel,
          hint: entry.hint,
        },
        'fashion_intelligence',
        params.difficulty
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'number_intelligence') {
      const entry = NUMBER_PUZZLE_BANK[i % NUMBER_PUZZLE_BANK.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Number Intelligence #${i + 1}`,
          puzzlePrompt: entry.prompt,
          sequence: entry.sequence,
          answer: entry.answer,
          hint: entry.hint,
          unitLabel: entry.unitLabel,
        },
        'number_intelligence',
        params.difficulty
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'image_reconstruction') {
      const img = APPROVED_FASHION_IMAGES[i % APPROVED_FASHION_IMAGES.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Editorial Frame Reconstruction #${i + 1}`,
          imageUrl: img,
        },
        'image_reconstruction',
        params.difficulty
      );
      if (cand) out.push(cand);
    }
  }
  return out;
}

export const AI_BATCH_CHALLENGE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    challenges: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          answer: { type: Type.STRING, nullable: true },
          hint: { type: Type.STRING, nullable: true },
          categoryClue: { type: Type.STRING, nullable: true },
          question: { type: Type.STRING, nullable: true },
          options: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
          correctOptionIndex: { type: Type.INTEGER, nullable: true },
          categoryLabel: { type: Type.STRING, nullable: true },
          puzzlePrompt: { type: Type.STRING, nullable: true },
          sequence: { type: Type.ARRAY, nullable: true, items: { type: Type.STRING } },
          unitLabel: { type: Type.STRING, nullable: true },
        },
        required: ['title'],
      },
    },
  },
  required: ['challenges'],
};
