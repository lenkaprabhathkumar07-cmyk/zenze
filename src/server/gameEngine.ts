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

export const APPROVED_CHALLENGE_ART: string[] = [
  '/challenge-art/taj-mahal.svg',
  '/challenge-art/solar-system.svg',
  '/challenge-art/world-compass.svg',
  '/challenge-art/himalaya-peaks.svg',
  '/challenge-art/eiffel-paris.svg',
  '/challenge-art/wildlife-tiger.svg',
  '/challenge-art/science-atom.svg',
  '/challenge-art/olympic-torch.svg',
  '/challenge-art/world-flags.svg',
  '/challenge-art/culinary-spices.svg',
  '/challenge-art/cinema-reel.svg',
  '/challenge-art/currency-vault.svg',
];

export const APPROVED_PUZZLE_FRAMES: string[] = APPROVED_CHALLENGE_ART.slice(0, 8);

const FORBIDDEN_FASHION_REGEX =
  /\b(tailor|tailoring|stitch|stitching|dress|dresses|clothing|clothes|fabric|fabrics|fashion|silk|cotton|wool|linen|satin|velvet|chiffon|organza|zari|lehenga|anarkali|saree|bandhgala|kurti|blouse|garment|garments|couture|atelier|selvedge|warp|weft|bias-cut|pleat|pleats|hem|collar|lapel|embroidery|sew|sewing)\b/i;

export function containsForbiddenFashionTopic(text: string): boolean {
  return FORBIDDEN_FASHION_REGEX.test(String(text || ''));
}

export function normalizeDifficulty(_raw?: string | null): ChallengeDifficulty {
  return 'medium';
}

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

export function scrambleDistinctWord(word: string): string[] {
  const clean = word.toUpperCase().replace(/[^A-Z]/g, '');
  const letters = clean.split('');
  if (letters.length <= 1) return letters;
  for (let attempt = 0; attempt < 12; attempt++) {
    const shuffled = fisherYatesShuffle(letters);
    if (shuffled.join('') !== clean) return shuffled;
  }
  return [...letters.slice(1), letters[0]];
}

// ==================== MEDIUM GENERAL KNOWLEDGE BANKS ====================

export interface WordEntry {
  word: string;
  hint: string;
  categoryClue: string;
}

export const WORD_BANK: WordEntry[] = [
  { word: 'CANBERRA', hint: 'Planned inland city that serves as the capital of Australia.', categoryClue: 'World Capitals' },
  { word: 'OTTAWA', hint: 'Capital city of Canada, located in Ontario along a river.', categoryClue: 'World Capitals' },
  { word: 'PORTUGAL', hint: 'European country on the Iberian Peninsula known for Lisbon and pastel de nata.', categoryClue: 'Countries' },
  { word: 'SINGAPORE', hint: 'Island city-state in Southeast Asia famous for Marina Bay and strict cleanliness.', categoryClue: 'Countries' },
  { word: 'HIMALAYA', hint: 'Asian mountain range home to Mount Everest and Kanchenjunga.', categoryClue: 'Geography' },
  { word: 'GODAVARI', hint: 'Second-longest river flowing through India, often called Dakshin Ganga.', categoryClue: 'Indian Geography' },
  { word: 'KERALA', hint: 'Southern Indian state famous for serene backwaters and spice plantations.', categoryClue: 'Indian States' },
  { word: 'SIKKIM', hint: 'Northeastern Indian state bordering Bhutan, Tibet, and Nepal.', categoryClue: 'Indian States' },
  { word: 'RAJASTHAN', hint: 'India’s largest state by land area, home to Jaipur and the Thar Desert.', categoryClue: 'Indian States' },
  { word: 'COLOSSEUM', hint: 'Iconic ancient oval amphitheatre standing in the heart of Rome.', categoryClue: 'Monuments' },
  { word: 'PARTHENON', hint: 'Ancient Greek marble temple atop the Acropolis in Athens.', categoryClue: 'Monuments' },
  { word: 'PYRAMIDS', hint: 'Ancient Egyptian stone tombs standing at Giza near Cairo.', categoryClue: 'Monuments' },
  { word: 'NEPTUNE', hint: 'Eighth and farthest known major planet from the Sun in our solar system.', categoryClue: 'Space' },
  { word: 'TELESCOPE', hint: 'Optical or space instrument used by astronomers to observe distant stars and galaxies.', categoryClue: 'Space & Science' },
  { word: 'GRAVITY', hint: 'Fundamental force of attraction that keeps planets orbiting the Sun.', categoryClue: 'Science' },
  { word: 'NITROGEN', hint: 'Most abundant gas in Earth’s atmosphere, making up about 78 percent.', categoryClue: 'Science' },
  { word: 'SAMSUNG', hint: 'Major South Korean electronics brand known for Galaxy smartphones and displays.', categoryClue: 'International Brands' },
  { word: 'TOYOTA', hint: 'Global Japanese automotive brand celebrated for hybrid vehicles and reliability.', categoryClue: 'International Brands' },
  { word: 'BADMINTON', hint: 'Racket sport played with a feathered shuttlecock across a raised net.', categoryClue: 'Sports' },
  { word: 'OLYMPICS', hint: 'Quadrennial global multi-sport championship represented by five interlocking rings.', categoryClue: 'Sports' },
  { word: 'KANGAROO', hint: 'Australian marsupial famous for strong hind legs and carrying young in a pouch.', categoryClue: 'Wildlife' },
  { word: 'PENGUIN', hint: 'Flightless Southern Hemisphere bird adapted for swift underwater swimming.', categoryClue: 'Wildlife' },
  { word: 'SAFFRON', hint: 'World’s most precious spice harvested from crimson crocus stigmas.', categoryClue: 'Food & Culture' },
  { word: 'ESPRESSO', hint: 'Concentrated Italian coffee brewed by forcing hot water through fine grounds.', categoryClue: 'Food & Culture' },
  { word: 'INCEPTION', hint: 'Acclaimed 2010 sci-fi film directed by Christopher Nolan about shared dreams.', categoryClue: 'Movies' },
  { word: 'ALGORITHM', hint: 'Step-by-step logical procedure used by computers to solve problems.', categoryClue: 'Technology' },
  { word: 'SWISSFRANC', hint: 'Official currency used in Switzerland and Liechtenstein.', categoryClue: 'Currencies' },
  { word: 'BRAZIL', hint: 'South America’s largest nation, home to most of the Amazon rainforest.', categoryClue: 'Countries' },
];

export interface GkQuizEntry {
  question: string;
  options: string[];
  correctIndex: number;
  categoryLabel: string;
  hint: string;
}

export const GK_QUIZ_BANK: GkQuizEntry[] = [
  {
    question: 'Which city serves as the national capital of Australia?',
    options: ['Canberra', 'Sydney', 'Melbourne', 'Brisbane'],
    correctIndex: 0,
    categoryLabel: 'Countries & Capitals',
    hint: 'It was purpose-built inland as a compromise between Sydney and Melbourne.',
  },
  {
    question: 'Which national flag prominently displays a red 11-pointed maple leaf at its centre?',
    options: ['Canada', 'Switzerland', 'Austria', 'Denmark'],
    correctIndex: 0,
    categoryLabel: 'World Flags',
    hint: 'This North American country’s flag features red vertical bands flanking a white square.',
  },
  {
    question: 'Which planet in our solar system is easily recognized for its prominent icy ring system?',
    options: ['Saturn', 'Venus', 'Mars', 'Mercury'],
    correctIndex: 0,
    categoryLabel: 'Space',
    hint: 'It is the sixth planet from the Sun and second largest overall.',
  },
  {
    question: 'Which Indian state is home to Kaziranga National Park, famous for the one-horned rhinoceros?',
    options: ['Assam', 'Gujarat', 'Rajasthan', 'Himachal Pradesh'],
    correctIndex: 0,
    categoryLabel: 'Indian States & Wildlife',
    hint: 'It lies in Northeast India along the Brahmaputra valley.',
  },
  {
    question: 'What is the official currency used across Japan?',
    options: ['Yen', 'Won', 'Yuan', 'Baht'],
    correctIndex: 0,
    categoryLabel: 'Currencies',
    hint: 'Its symbol is ¥ and its three-letter code is JPY.',
  },
  {
    question: 'The global furniture and home brand IKEA was founded in which European country?',
    options: ['Sweden', 'Germany', 'Netherlands', 'Norway'],
    correctIndex: 0,
    categoryLabel: 'International Brands',
    hint: 'Its signature blue-and-yellow store palette matches this Nordic nation’s flag.',
  },
  {
    question: 'In which country does the ancient mountaintop Inca citadel of Machu Picchu stand?',
    options: ['Peru', 'Mexico', 'Chile', 'Colombia'],
    correctIndex: 0,
    categoryLabel: 'Monuments & History',
    hint: 'High in the Andes mountains above the Sacred Valley.',
  },
  {
    question: 'Which gas do green plants primarily absorb from the air during photosynthesis?',
    options: ['Carbon dioxide', 'Nitrogen', 'Helium', 'Argon'],
    correctIndex: 0,
    categoryLabel: 'Science',
    hint: 'Plants convert this gas and water into glucose using sunlight.',
  },
  {
    question: 'The prestigious Thomas Cup trophy is awarded to the world champions in which sport?',
    options: ['Men’s Badminton', 'Table Tennis', 'Field Hockey', 'Archery'],
    correctIndex: 0,
    categoryLabel: 'Sports',
    hint: 'It is played with rackets and a shuttlecock; the women’s counterpart is the Uber Cup.',
  },
  {
    question: 'Which Indian city is known as the "Pink City" and serves as the capital of Rajasthan?',
    options: ['Jaipur', 'Udaipur', 'Jodhpur', 'Bikaner'],
    correctIndex: 0,
    categoryLabel: 'Indian States & Heritage',
    hint: 'Home to Hawa Mahal and Amber Fort.',
  },
  {
    question: 'Which two natural continents are connected overland by the narrow Isthmus of Suez?',
    options: ['Africa and Asia', 'Europe and Africa', 'North and South America', 'Asia and Australia'],
    correctIndex: 0,
    categoryLabel: 'Geography',
    hint: 'Egypt’s Sinai Peninsula forms the land bridge here.',
  },
  {
    question: 'Which major Indian river flows westward into the Arabian Sea rather than eastward into the Bay of Bengal?',
    options: ['Narmada', 'Godavari', 'Kaveri', 'Mahanadi'],
    correctIndex: 0,
    categoryLabel: 'Indian Geography',
    hint: 'It runs through a rift valley in central India near Jabalpur and Bharuch.',
  },
  {
    question: 'In computing and mobile technology, what does the acronym "CPU" stand for?',
    options: ['Central Processing Unit', 'Core Power Utility', 'Connected Program User', 'Computer Protocol Unit'],
    correctIndex: 0,
    categoryLabel: 'Technology',
    hint: 'Often called the main brain of a computer that executes instructions.',
  },
  {
    question: 'Which South Korean film became the first non-English language movie to win Best Picture at the Academy Awards?',
    options: ['Parasite', 'Minari', 'Oldboy', 'Train to Busan'],
    correctIndex: 0,
    categoryLabel: 'Movies & Culture',
    hint: 'Directed by Bong Joon-ho in 2019.',
  },
  {
    question: 'Which world-famous Italian dish originated in Naples with tomato, mozzarella, and fresh basil?',
    options: ['Pizza Margherita', 'Risotto Milanese', 'Focaccia Genovese', 'Lasagna Bolognese'],
    correctIndex: 0,
    categoryLabel: 'Food & Culture',
    hint: 'Its red, white, and green toppings mirror the Italian flag.',
  },
  {
    question: 'Which continent contains the Sahara, the world’s largest hot desert?',
    options: ['Africa', 'Asia', 'Australia', 'South America'],
    correctIndex: 0,
    categoryLabel: 'Geography',
    hint: 'It stretches across northern countries such as Morocco, Algeria, and Egypt.',
  },
  {
    question: 'Which spice is famously obtained from the dried flower buds of an evergreen tree native to Indonesia?',
    options: ['Cloves', 'Turmeric', 'Cardamom', 'Fennel'],
    correctIndex: 0,
    categoryLabel: 'Food & Culture',
    hint: 'Shaped like tiny dark aromatic nails used in biryani and masala chai.',
  },
  {
    question: 'Who became the first human to step onto the surface of the Moon during the Apollo 11 mission in 1969?',
    options: ['Neil Armstrong', 'Buzz Aldrin', 'Yuri Gagarin', 'Michael Collins'],
    correctIndex: 0,
    categoryLabel: 'Space & History',
    hint: 'He spoke the words "That’s one small step for man..."',
  },
  {
    question: 'Which animal holds the title as the fastest diving bird—and fastest living creature—on Earth?',
    options: ['Peregrine Falcon', 'Golden Eagle', 'Cheetah', 'Sailfish'],
    correctIndex: 0,
    categoryLabel: 'Wildlife',
    hint: 'During high-altitude hunting stoops it reaches over 300 km/h.',
  },
  {
    question: 'What is the capital city of Brazil?',
    options: ['Brasília', 'Rio de Janeiro', 'São Paulo', 'Salvador'],
    correctIndex: 0,
    categoryLabel: 'Countries & Capitals',
    hint: 'Designed inland by Oscar Niemeyer and Lúcio Costa, inaugurated in 1960.',
  },
  {
    question: 'Which European tech and toy brand originally started in Billund, Denmark, in 1932 with interlocking bricks?',
    options: ['LEGO', 'Bosch', 'Philips', 'Nokia'],
    correctIndex: 0,
    categoryLabel: 'International Brands',
    hint: 'Its name comes from Danish "leg godt", meaning "play well".',
  },
  {
    question: 'The ancient rose-red rock-carved city of Petra is a UNESCO landmark in which country?',
    options: ['Jordan', 'Egypt', 'Greece', 'Morocco'],
    correctIndex: 0,
    categoryLabel: 'Monuments',
    hint: 'Located in the Middle East between the Red Sea and the Dead Sea.',
  },
  {
    question: 'At standard sea-level atmospheric pressure, at what temperature does pure water boil?',
    options: ['100°C', '80°C', '112°C', '150°C'],
    correctIndex: 0,
    categoryLabel: 'Science',
    hint: 'Equal to 212 degrees on the Fahrenheit scale.',
  },
  {
    question: 'How many minutes make up a standard regulation football (soccer) match excluding stoppage and extra time?',
    options: ['90 minutes', '80 minutes', '100 minutes', '60 minutes'],
    correctIndex: 0,
    categoryLabel: 'Sports',
    hint: 'Played across two equal halves of 45 minutes each.',
  },
  {
    question: 'Which Indian state’s coastline borders the Konkan region along with Maharashtra and houses Panaji as its capital?',
    options: ['Goa', 'Karnataka', 'Kerala', 'Odisha'],
    correctIndex: 0,
    categoryLabel: 'Indian States',
    hint: 'India’s smallest state by area, famed for coastal heritage.',
  },
  {
    question: 'If all roses in a garden are flowers, and some flowers fade quickly, which conclusion MUST be logically true?',
    options: [
      'All roses are flowers',
      'All roses fade quickly',
      'No flowers are roses',
      'Some roses are not flowers',
    ],
    correctIndex: 0,
    categoryLabel: 'Logical Reasoning',
    hint: 'Avoid assuming properties of "some flowers" necessarily apply to roses.',
  },
  {
    question: 'Which planet appears reddish in the night sky because of iron oxide dust covering its surface?',
    options: ['Mars', 'Jupiter', 'Uranus', 'Mercury'],
    correctIndex: 0,
    categoryLabel: 'Space',
    hint: 'Often nicknamed the Red Planet.',
  },
  {
    question: 'What is the currency of Switzerland?',
    options: ['Swiss Franc', 'Euro', 'Pound Sterling', 'Krona'],
    correctIndex: 0,
    categoryLabel: 'Currencies',
    hint: 'Abbreviated CHF.',
  },
];

export interface NumberPuzzleEntry {
  prompt: string;
  sequence: Array<number | string>;
  answer: number;
  hint: string;
  unitLabel: string;
}

export const NUMBER_PUZZLE_BANK: NumberPuzzleEntry[] = [
  {
    prompt: 'A train leaves Station A at 2, 6, 14, 30, 62 km markers. What is the next marker in this pattern?',
    sequence: [2, 6, 14, 30, 62, '?'],
    answer: 126,
    hint: 'Each consecutive gap doubles: +4, +8, +16, +32, ...',
    unitLabel: 'Next Marker',
  },
  {
    prompt: 'Analyze the stadium attendance logic across 5 matches and find the 6th match value:',
    sequence: [3, 8, 18, 38, 78, '?'],
    answer: 158,
    hint: 'Double the previous number and add 2 at every step.',
    unitLabel: 'Next Number',
  },
  {
    prompt: 'Complete this planetary orbit calibration series:',
    sequence: [5, 9, 17, 33, 65, '?'],
    answer: 129,
    hint: 'Multiply by 2 and subtract 1 at each step (or gaps +4, +8, +16, +32).',
    unitLabel: 'Next Value',
  },
  {
    prompt: 'Find the missing value in this alternating airport gate numbering sequence:',
    sequence: [12, 36, 18, 54, 27, '?'],
    answer: 81,
    hint: 'The rule alternates between ×3 and ÷2.',
    unitLabel: 'Next Gate',
  },
  {
    prompt: 'A quiz tournament awards rising bonus points per round. Find the 6th round score:',
    sequence: [6, 11, 21, 36, 56, '?'],
    answer: 81,
    hint: 'The differences grow by +5 each step: +5, +10, +15, +20, +25.',
    unitLabel: 'Points',
  },
  {
    prompt: 'Decode this alternating museum gallery visitor sequence:',
    sequence: [16, 24, 20, 30, 26, 39, '?'],
    answer: 35,
    hint: 'Alternates ×1.5 followed by −4 across every pair of steps.',
    unitLabel: 'Next Count',
  },
  {
    prompt: 'Solve the missing number in this square-growth logic sequence:',
    sequence: [4, 7, 13, 25, 49, '?'],
    answer: 97,
    hint: 'Double each term and subtract 1.',
    unitLabel: 'Next Value',
  },
  {
    prompt: 'Determine the missing number in this prime-offset milestone series:',
    sequence: [10, 12, 15, 20, 27, 38, '?'],
    answer: 51,
    hint: 'Add consecutive prime numbers starting from 2: +2, +3, +5, +7, +11, +13.',
    unitLabel: 'Next Milestone',
  },
  {
    prompt: 'Logical Ratio: If 4 identical water pumps fill a tank in 18 minutes, how many minutes will 6 pumps take?',
    sequence: ['4 pumps -> 18 min', '6 pumps -> ? min'],
    answer: 12,
    hint: 'Total work equals 4 × 18 = 72 pump-minutes. Divide by 6 pumps.',
    unitLabel: 'Minutes',
  },
  {
    prompt: 'Clock Reasoning: If a flight lasts 145 minutes and departs at 10:25 AM, how many minutes past noon does it land?',
    sequence: ['Depart 10:25', '+145 min', 'Minutes past 12:00 = ?'],
    answer: 50,
    hint: '145 minutes equals 2 hours and 25 minutes.',
    unitLabel: 'Minutes past 12:00',
  },
  {
    prompt: 'Currency Logic: A café sells 3 espressos and 2 croissants for 540. If 1 croissant costs 90, what is 1 espresso?',
    sequence: ['3E + 2C = 540', 'C = 90', 'E = ?'],
    answer: 120,
    hint: 'Subtract 2 × 90 from 540, then divide evenly by 3.',
    unitLabel: 'Price',
  },
  {
    prompt: 'Distance Reasoning: A cyclist rides at 18 km/h for 2 hours 30 minutes. How many kilometres are covered?',
    sequence: ['18 km/h', '2.5 hrs', 'Distance (km) = ?'],
    answer: 45,
    hint: 'Multiply speed by 2.5 hours.',
    unitLabel: 'km',
  },
  {
    prompt: 'Calendar Logic: Today is Wednesday. What number day of a 7-day cycle (Sun=1..Sat=7) will it be 10 days from now?',
    sequence: ['Wed = 4', '+10 days', 'Day Index (1–7) = ?'],
    answer: 7,
    hint: '10 days after Wednesday is Saturday (7).',
    unitLabel: 'Day (1–7)',
  },
  {
    prompt: 'Complete this alternating Fibonacci-style climate index series:',
    sequence: [2, 3, 5, 8, 13, 21, '?'],
    answer: 34,
    hint: 'Each term equals the sum of the two numbers before it.',
    unitLabel: 'Next Index',
  },
];

// ==================== WORLD & FLAG COLOUR PRECISION ENGINE ====================

interface PaletteToneBase {
  name: string;
  h: number;
  s: number;
  l: number;
}

const WORLD_PALETTE_TONES: PaletteToneBase[] = [
  { name: 'Mediterranean Azure', h: 210, s: 72, l: 44 },
  { name: 'Indian Saffron', h: 28, s: 88, l: 54 },
  { name: 'Amazon Emerald', h: 148, s: 64, l: 32 },
  { name: 'Canadian Maple Red', h: 355, s: 76, l: 46 },
  { name: 'Sahara Ochre', h: 40, s: 64, l: 52 },
  { name: 'Pacific Teal', h: 184, s: 60, l: 36 },
  { name: 'Nordic Cobalt', h: 224, s: 68, l: 38 },
  { name: 'Alpine Slate', h: 215, s: 22, l: 48 },
  { name: 'Canyon Terracotta', h: 14, s: 62, l: 46 },
  { name: 'Polar Mint', h: 162, s: 45, l: 64 },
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

function buildColourPrecisionRounds(totalRounds = 6): ColourRoundInternal[] {
  const chosenBases = fisherYatesShuffle(WORLD_PALETTE_TONES).slice(0, totalRounds);
  // Fair Medium contrast steps across 6 rounds
  const deltaByRound = [18, 15, 12.5, 10.5, 8.5, 7];

  return chosenBases.map((base, idx) => {
    const hJitter = crypto.randomInt(-4, 5);
    const lJitter = crypto.randomInt(-3, 4);
    const tH = base.h + hJitter;
    const tS = Math.max(10, Math.min(86, base.s + crypto.randomInt(-3, 4)));
    const tL = Math.max(16, Math.min(82, base.l + lJitter));
    const targetHex = hslToHex(tH, tS, tL);

    const step = deltaByRound[Math.min(idx, deltaByRound.length - 1)];
    const candidateSpecs = [
      { hex: targetHex, descriptor: `${base.name} · Exact Match`, isTarget: true },
      { hex: hslToHex(tH + step * 1.6, Math.max(8, tS - step * 0.45), Math.min(90, tL + step * 0.7)), descriptor: 'Shifted lighter tone', isTarget: false },
      { hex: hslToHex(tH - step * 1.7, Math.min(88, tS + step * 0.45), Math.max(12, tL - step * 0.65)), descriptor: 'Shifted deeper tone', isTarget: false },
      { hex: hslToHex(tH + step * 0.95, Math.min(88, tS + step * 0.85), Math.max(12, tL - step * 0.45)), descriptor: 'Altered hue tint', isTarget: false },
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

// ==================== 4x5 MEMORY DECK BUILDER (10 PAIRS = 20 CARDS) ====================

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
  { pairId: 'taj-mahal', label: 'Taj Mahal', subtitle: 'Agra, India', imageUrl: '/challenge-art/taj-mahal.svg', toneHex: '#9A5B25' },
  { pairId: 'solar-system', label: 'Solar System', subtitle: 'Space & Planets', imageUrl: '/challenge-art/solar-system.svg', toneHex: '#1D264D' },
  { pairId: 'world-compass', label: 'World Compass', subtitle: 'Global Geography', imageUrl: '/challenge-art/world-compass.svg', toneHex: '#2B4C7E' },
  { pairId: 'himalaya-peaks', label: 'Himalayas', subtitle: 'Mountain Range', imageUrl: '/challenge-art/himalaya-peaks.svg', toneHex: '#023E8A' },
  { pairId: 'eiffel-paris', label: 'Eiffel Tower', subtitle: 'Paris, France', imageUrl: '/challenge-art/eiffel-paris.svg', toneHex: '#5A189A' },
  { pairId: 'wildlife-tiger', label: 'Bengal Tiger', subtitle: 'Indian Wildlife', imageUrl: '/challenge-art/wildlife-tiger.svg', toneHex: '#B45309' },
  { pairId: 'science-atom', label: 'Atomic Model', subtitle: 'Physics & Science', imageUrl: '/challenge-art/science-atom.svg', toneHex: '#0F766E' },
  { pairId: 'olympic-torch', label: 'Olympic Torch', subtitle: 'World Sports', imageUrl: '/challenge-art/olympic-torch.svg', toneHex: '#1E293B' },
  { pairId: 'world-flags', label: 'World Flags', subtitle: 'Nations & Emblems', imageUrl: '/challenge-art/world-flags.svg', toneHex: '#1E3A8A' },
  { pairId: 'culinary-spices', label: 'Spice Heritage', subtitle: 'Food & Culture', imageUrl: '/challenge-art/culinary-spices.svg', toneHex: '#78350F' },
  { pairId: 'cinema-reel', label: 'World Cinema', subtitle: 'Movies & Arts', imageUrl: '/challenge-art/cinema-reel.svg', toneHex: '#27272A' },
  { pairId: 'currency-vault', label: 'Global Currencies', subtitle: 'Finance & Trade', imageUrl: '/challenge-art/currency-vault.svg', toneHex: '#064E3B' },
];

function buildMemoryDeck4x5(): MemoryDeckCard[] {
  const chosen = fisherYatesShuffle(MEMORY_PAIR_CONCEPTS).slice(0, 10);
  const paired: Array<Omit<MemoryDeckCard, 'index'>> = [];
  for (const item of chosen) {
    paired.push({ ...item });
    paired.push({ ...item });
  }
  const shuffled = fisherYatesShuffle(paired);
  return shuffled.map((card, index) => ({
    index,
    ...card,
  }));
}

// ==================== WORLD KNOWLEDGE MATCH ROUNDS (coreType: style_opinion) ====================

interface KnowledgeMatchRound {
  roundId: string;
  scenarioPrompt: string;
  followUpQuestion: string;
  correctOptionId: string;
  options: StylePairingOption[];
}

const KNOWLEDGE_MATCH_BANK: KnowledgeMatchRound[] = [
  {
    roundId: 'monument-agra',
    scenarioPrompt: 'Round: Identify the UNESCO white-marble monument located on the southern bank of the Yamuna River in Agra, India.',
    followUpQuestion: 'Which region/fact connects with this monument?',
    correctOptionId: 'taj-mahal',
    options: [
      { id: 'taj-mahal', title: 'Taj Mahal', subtitle: 'Commissioned in 1632, Agra', fabricNote: 'Monument · India', imageUrl: '/challenge-art/taj-mahal.svg' },
      { id: 'eiffel-paris', title: 'Eiffel Tower', subtitle: 'Champ de Mars, Paris', fabricNote: 'Monument · France', imageUrl: '/challenge-art/eiffel-paris.svg' },
      { id: 'himalaya-peaks', title: 'Himalayan Range', subtitle: 'Northern Mountain Barrier', fabricNote: 'Geography · Asia', imageUrl: '/challenge-art/himalaya-peaks.svg' },
    ],
  },
  {
    roundId: 'space-rings',
    scenarioPrompt: 'Round: Select the visual illustrating the planetary system containing Saturn, Mars, Jupiter, and Earth orbiting the Sun.',
    followUpQuestion: 'Verify the Astronomy card above.',
    correctOptionId: 'solar-system',
    options: [
      { id: 'solar-system', title: 'The Solar System', subtitle: 'Eight planets orbiting the Sun', fabricNote: 'Space & Astronomy', imageUrl: '/challenge-art/solar-system.svg' },
      { id: 'science-atom', title: 'Atomic Structure', subtitle: 'Protons, neutrons & electron orbits', fabricNote: 'Physics & Chemistry', imageUrl: '/challenge-art/science-atom.svg' },
      { id: 'world-compass', title: 'Global Navigation', subtitle: 'Cardinal points N, S, E, W', fabricNote: 'Geography & Maps', imageUrl: '/challenge-art/world-compass.svg' },
    ],
  },
  {
    roundId: 'india-national-animal',
    scenarioPrompt: 'Round: Match India’s National Animal, protected under Project Tiger across reserves like Jim Corbett and Ranthambore.',
    followUpQuestion: 'Select the matching Wildlife card.',
    correctOptionId: 'wildlife-tiger',
    options: [
      { id: 'wildlife-tiger', title: 'Royal Bengal Tiger', subtitle: 'Panthera tigris tigris', fabricNote: 'Wildlife Conservation', imageUrl: '/challenge-art/wildlife-tiger.svg' },
      { id: 'culinary-spices', title: 'Aromatic Spices', subtitle: 'Saffron, star anise & cardamom', fabricNote: 'Food & Culture', imageUrl: '/challenge-art/culinary-spices.svg' },
      { id: 'olympic-torch', title: 'Olympic Flame', subtitle: 'Five-ring international games', fabricNote: 'Global Sports', imageUrl: '/challenge-art/olympic-torch.svg' },
    ],
  },
  {
    roundId: 'currency-japan-euro',
    scenarioPrompt: 'Round: Identify the card representing official global currencies including the Indian Rupee (₹), Euro (€), Dollar ($), and Japanese Yen (¥).',
    followUpQuestion: 'Select the matching Finance & Trade card.',
    correctOptionId: 'currency-vault',
    options: [
      { id: 'currency-vault', title: 'World Currencies', subtitle: 'INR, EUR, USD, JPY crests', fabricNote: 'Currencies & Trade', imageUrl: '/challenge-art/currency-vault.svg' },
      { id: 'world-flags', title: 'National Flags', subtitle: 'Japan, India, France & Brazil', fabricNote: 'Countries & Flags', imageUrl: '/challenge-art/world-flags.svg' },
      { id: 'cinema-reel', title: 'Motion Pictures', subtitle: 'Classic 35mm cinema archive', fabricNote: 'Movies & Arts', imageUrl: '/challenge-art/cinema-reel.svg' },
    ],
  },
  {
    roundId: 'france-landmark',
    scenarioPrompt: 'Round: Pick the landmark engineered by Gustave Eiffel in 1889 overlooking the Seine River in Paris.',
    followUpQuestion: 'Select the matching World Monument card.',
    correctOptionId: 'eiffel-paris',
    options: [
      { id: 'eiffel-paris', title: 'Eiffel Tower', subtitle: '330m wrought-iron lattice tower', fabricNote: 'Paris · France', imageUrl: '/challenge-art/eiffel-paris.svg' },
      { id: 'taj-mahal', title: 'Taj Mahal', subtitle: 'Ivory-white marble mausoleum', fabricNote: 'Agra · India', imageUrl: '/challenge-art/taj-mahal.svg' },
      { id: 'world-compass', title: 'Cartography Compass', subtitle: 'Meridians and latitudes', fabricNote: 'World Geography', imageUrl: '/challenge-art/world-compass.svg' },
    ],
  },
  {
    roundId: 'sports-five-rings',
    scenarioPrompt: 'Round: Match the international athletic symbol featuring five interlocking rings representing the inhabited continents.',
    followUpQuestion: 'Select the matching Sports card.',
    correctOptionId: 'olympic-torch',
    options: [
      { id: 'olympic-torch', title: 'Olympic Games', subtitle: 'Summer & Winter Championships', fabricNote: 'Sports & Athletics', imageUrl: '/challenge-art/olympic-torch.svg' },
      { id: 'cinema-reel', title: 'Academy Cinema', subtitle: 'Global filmmaking heritage', fabricNote: 'Movies & Culture', imageUrl: '/challenge-art/cinema-reel.svg' },
      { id: 'science-atom', title: 'Particle Physics', subtitle: 'Subatomic orbital motion', fabricNote: 'Science & Tech', imageUrl: '/challenge-art/science-atom.svg' },
    ],
  },
  {
    roundId: 'flags-tricolor-sun',
    scenarioPrompt: 'Round: Select the graphic featuring the flags of Japan, India, France, Brazil, and Switzerland.',
    followUpQuestion: 'Select the matching World Flags card.',
    correctOptionId: 'world-flags',
    options: [
      { id: 'world-flags', title: 'Flags of Nations', subtitle: 'Emblems of sovereign countries', fabricNote: 'Flags & Capitals', imageUrl: '/challenge-art/world-flags.svg' },
      { id: 'currency-vault', title: 'Exchange Reserve', subtitle: 'Global currency symbols', fabricNote: 'Economics', imageUrl: '/challenge-art/currency-vault.svg' },
      { id: 'culinary-spices', title: 'Spice Route', subtitle: 'Traditional herbs & spices', fabricNote: 'Culinary Heritage', imageUrl: '/challenge-art/culinary-spices.svg' },
    ],
  },
  {
    roundId: 'cinema-movies',
    scenarioPrompt: 'Round: Match the card depicting classic film projection reels used in world cinema.',
    followUpQuestion: 'Select the matching Movies card.',
    correctOptionId: 'cinema-reel',
    options: [
      { id: 'cinema-reel', title: 'World Cinema', subtitle: 'Film reels & theater spotlight', fabricNote: 'Movies & Culture', imageUrl: '/challenge-art/cinema-reel.svg' },
      { id: 'himalaya-peaks', title: 'Alpine Peaks', subtitle: 'Highest mountains on Earth', fabricNote: 'Geography', imageUrl: '/challenge-art/himalaya-peaks.svg' },
      { id: 'wildlife-tiger', title: 'Tiger Reserve', subtitle: 'Protected forest habitat', fabricNote: 'Wildlife', imageUrl: '/challenge-art/wildlife-tiger.svg' },
    ],
  },
];

// ==================== 4x4 SOLVABLE SLIDING PUZZLE GENERATOR ====================

export function isSlidingBoardSolved(board: number[], gridSize = 4): boolean {
  const total = gridSize * gridSize;
  if (!Array.isArray(board) || board.length !== total) return false;
  for (let i = 0; i < total; i++) {
    if (board[i] !== i) return false;
  }
  return true;
}

export function isSlidingBoardSolvable(board: number[], gridSize = 4): boolean {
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
  if (gridSize % 2 === 1) {
    return inversions % 2 === 0;
  }
  const blankIdx = board.indexOf(blankVal);
  const blankRowFromBottom = gridSize - Math.floor(blankIdx / gridSize);
  // For even grid sizes (e.g. 4x4): solvable iff (inversions + blankRowFromBottom) is odd
  return (inversions + blankRowFromBottom) % 2 === 1;
}

function generateSolvable4x4Board(): number[] {
  const gridSize = 4;
  const total = gridSize * gridSize;
  const board = Array.from({ length: total }, (_, i) => i);
  let blankIdx = total - 1;
  let prevBlankIdx = -1;
  // 34 genuine random non-backtracking moves => fair Medium ~60–75s solve time
  const scrambleSteps = 34;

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

  // Ensure non-trivial displacement (at least 6 tiles displaced) and strict solvability
  const displaced = board.filter((v, idx) => v !== idx).length;
  if (displaced < 6 || isSlidingBoardSolved(board, gridSize) || !isSlidingBoardSolvable(board, gridSize)) {
    return generateSolvable4x4Board();
  }
  return board;
}

export function replaySlidingPuzzleMoves(initialBoard: number[], moves: number[], gridSize = 4): {
  valid: boolean;
  solved: boolean;
  finalBoard?: number[];
  reason?: string;
} {
  const total = gridSize * gridSize;
  const blankVal = total - 1;
  if (!Array.isArray(initialBoard) || initialBoard.length !== total || !Array.isArray(moves)) {
    return { valid: false, solved: false, reason: 'Invalid board state or move sequence.' };
  }
  const board = [...initialBoard];
  let blankIdx = board.indexOf(blankVal);
  if (blankIdx < 0) return { valid: false, solved: false, reason: 'Missing open puzzle slot.' };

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
  return { valid: true, solved, finalBoard: board };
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
  product_id?: number;
  tailor_design_id?: number;
  task_id: number;
  core_type: CoreChallengeType;
  difficulty: ChallengeDifficulty;
  public_config_json: string;
  solution_json: string;
  runtime_state_json: string;
  attempts_used: number;
  max_attempts: number;
  time_limit_sec: number;
  min_completion_sec: number;
  completion_duration_sec: number | null;
  started_at: string | null;
  completed_at: string | null;
  ai_generated: number;
}

export function getDefaultDifficultyAndTiming(coreType: CoreChallengeType, cfg: TaskGameConfig): {
  difficulty: ChallengeDifficulty;
  estimatedTimeSec: number;
  minCompletionSec: number;
  timeLimitSec: number;
  maxAttempts: number;
} {
  // Enforce Medium difficulty across all challenges
  const difficulty: ChallengeDifficulty = 'medium';
  const defaults: Record<CoreChallengeType, { est: number; minSec: number; limit: number; attempts: number }> = {
    word_intelligence: { est: 65, minSec: 14, limit: 240, attempts: 6 },
    memory_intelligence: { est: 70, minSec: 18, limit: 240, attempts: 1 },
    image_reconstruction: { est: 70, minSec: 15, limit: 270, attempts: 1 },
    fashion_intelligence: { est: 65, minSec: 15, limit: 240, attempts: 5 },
    number_intelligence: { est: 65, minSec: 15, limit: 240, attempts: 5 },
    colour_precision: { est: 65, minSec: 12, limit: 210, attempts: 4 },
    social_share: { est: 70, minSec: 8, limit: 0, attempts: 3 },
    style_opinion: { est: 65, minSec: 12, limit: 240, attempts: 5 },
    referral_challenge: { est: 70, minSec: 5, limit: 0, attempts: 10 },
  };
  const d = defaults[coreType];
  return {
    difficulty,
    estimatedTimeSec: cfg.estimatedTimeSec && cfg.estimatedTimeSec >= 55 && cfg.estimatedTimeSec <= 85 ? Number(cfg.estimatedTimeSec) : d.est,
    minCompletionSec: cfg.minCompletionSec && cfg.minCompletionSec >= 5 ? Number(cfg.minCompletionSec) : d.minSec,
    timeLimitSec: cfg.timeLimitSec !== undefined && cfg.timeLimitSec >= 0 ? Number(cfg.timeLimitSec) : d.limit,
    maxAttempts: cfg.maxAttempts && cfg.maxAttempts > 0 ? Number(cfg.maxAttempts) : d.attempts,
  };
}

export function getOrCreateChallengeInstance(params: {
  task: TaskGameRecord;
  sessionKey: string;
  productRow: Record<string, unknown>;
  primaryImageUrl: string;
  targetType?: 'product' | 'tailor_design';
}): ChallengeInstanceRow {
  const targetType = params.targetType === 'tailor_design' ? 'tailor_design' : 'product';
  const entityId = Number(params.productRow.id);
  const instanceTable =
    targetType === 'tailor_design' ? 'tailor_design_challenge_instances' : 'session_challenge_instances';
  const idColumn = targetType === 'tailor_design' ? 'tailor_design_id' : 'product_id';
  const referralScopeId = targetType === 'tailor_design' ? -entityId : entityId;

  const existing = db
    .prepare(`SELECT * FROM ${instanceTable} WHERE session_key = ? AND ${idColumn} = ? AND task_id = ?`)
    .get(params.sessionKey, entityId, params.task.id) as ChallengeInstanceRow | undefined;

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
    const customAllowed =
      rawAdminAnswer.length >= 6 &&
      rawAdminAnswer.length <= 12 &&
      !containsForbiddenFashionTopic(rawAdminAnswer) &&
      !containsForbiddenFashionTopic(cfg.hint || '') &&
      !WORD_BANK.some((w) => w.word === rawAdminAnswer);

    const bankPool = fisherYatesShuffle(WORD_BANK);
    const selectedEntries: WordEntry[] = customAllowed
      ? [
          {
            word: rawAdminAnswer,
            hint: cfg.hint || 'Unscramble this general knowledge term.',
            categoryClue: cfg.categoryClue || 'General Knowledge',
          },
          ...bankPool.filter((w) => w.word !== rawAdminAnswer).slice(0, 3),
        ]
      : bankPool.slice(0, 4);

    const rounds = selectedEntries.map((entry, idx) => {
      const scrambledLetters = scrambleDistinctWord(entry.word);
      return {
        roundNumber: idx + 1,
        answer: entry.word,
        scrambledLetters,
        scrambledWord: scrambledLetters.join(''),
        wordLength: entry.word.length,
        categoryLabel: entry.categoryClue,
        hint: entry.hint,
        firstLastHint: `Starts with "${entry.word[0]}" and ends with "${entry.word[entry.word.length - 1]}" (${entry.word.length} letters).`,
      };
    });

    const first = rounds[0];
    publicConfig = {
      currentStep: 1,
      totalSteps: rounds.length,
      scrambledLetters: first.scrambledLetters,
      scrambledWord: first.scrambledWord,
      wordLength: first.wordLength,
      categoryLabel: first.categoryLabel,
      hint: first.hint,
      hintsRevealed: [],
    };
    solution = { rounds };
    runtimeState = { currentRound: 1, solvedWords: [], hintsByRound: {} };
  } else if (coreType === 'memory_intelligence') {
    const maxMoves = Math.max(24, Number(cfg.maxMoves || 30));
    const deck = buildMemoryDeck4x5();
    publicConfig = {
      gridSize: 5,
      totalCards: 20,
      totalPairs: 10,
      maxMoves,
      movesUsed: 0,
      matchedPairs: 0,
      matchedCards: [],
    };
    solution = { deck, maxMoves, totalPairs: 10 };
    runtimeState = {
      movesUsed: 0,
      matchedPairIds: [],
      matchedIndices: [],
      openIndices: [],
    };
  } else if (coreType === 'image_reconstruction') {
    const maxMoves = Math.max(80, Number(cfg.maxMoves || 140));
    const safeCfgImg =
      typeof cfg.imageUrl === 'string' && cfg.imageUrl.startsWith('/challenge-art/') ? cfg.imageUrl : null;
    const chosenImg = safeCfgImg || APPROVED_PUZZLE_FRAMES[crypto.randomInt(0, APPROVED_PUZZLE_FRAMES.length)];
    const initialBoard = generateSolvable4x4Board();
    publicConfig = {
      gridSize: 4,
      initialBoard,
      currentBoard: initialBoard,
      movesHistory: [],
      imageUrl: chosenImg,
      maxMoves,
    };
    solution = {
      gridSize: 4,
      initialBoard,
      maxMoves,
    };
    runtimeState = {
      currentBoard: initialBoard,
      movesHistory: [],
    };
  } else if (coreType === 'fashion_intelligence') {
    const hasCustomQuestion =
      Boolean(cfg.question && Array.isArray(cfg.options) && cfg.options.length >= 2) &&
      !containsForbiddenFashionTopic(cfg.question || '') &&
      !cfg.options!.some((o) => containsForbiddenFashionTopic(o));

    const bankPool = fisherYatesShuffle(GK_QUIZ_BANK);
    const rawSelection: GkQuizEntry[] = hasCustomQuestion
      ? [
          {
            question: String(cfg.question),
            options: cfg.options!.map(String),
            correctIndex: Number(cfg.correctOptionIndex ?? 0),
            categoryLabel: cfg.categoryLabel || 'General Knowledge',
            hint: cfg.hint || 'Think logically using everyday general knowledge.',
          },
          ...bankPool.filter((q) => q.question !== cfg.question).slice(0, 4),
        ]
      : bankPool.slice(0, 5);

    const rounds = rawSelection.map((chosen, qIdx) => {
      const indexed = chosen.options.map((text, idx) => ({
        text,
        isCorrect: idx === Math.max(0, Math.min(chosen.options.length - 1, chosen.correctIndex)),
      }));
      const shuffledOptions = fisherYatesShuffle(indexed);
      return {
        roundNumber: qIdx + 1,
        question: chosen.question,
        options: shuffledOptions.map((o) => o.text),
        correctOptionIndex: shuffledOptions.findIndex((o) => o.isCorrect),
        categoryLabel: chosen.categoryLabel,
        hint: chosen.hint,
      };
    });

    const first = rounds[0];
    publicConfig = {
      currentStep: 1,
      totalSteps: rounds.length,
      question: first.question,
      options: first.options,
      categoryLabel: first.categoryLabel,
      hint: first.hint,
      hintsRevealed: [],
    };
    solution = { rounds };
    runtimeState = { currentRound: 1, solvedRounds: [], hintsByRound: {} };
  } else if (coreType === 'number_intelligence') {
    const hasCustomNumeric =
      Boolean(cfg.puzzlePrompt && cfg.answer && Array.isArray(cfg.sequence) && cfg.sequence.length >= 2) &&
      !containsForbiddenFashionTopic(cfg.puzzlePrompt || '');

    const bankPool = fisherYatesShuffle(NUMBER_PUZZLE_BANK);
    const selectedEntries: NumberPuzzleEntry[] = hasCustomNumeric
      ? [
          {
            prompt: String(cfg.puzzlePrompt),
            sequence: cfg.sequence!,
            answer: Number(cfg.answer),
            hint: cfg.hint || 'Check consecutive differences or ratios carefully.',
            unitLabel: cfg.unitLabel || 'Exact Value',
          },
          ...bankPool.slice(0, 2),
        ]
      : bankPool.slice(0, 3);

    const rounds = selectedEntries.map((entry, idx) => ({
      roundNumber: idx + 1,
      puzzlePrompt: entry.prompt,
      sequence: entry.sequence,
      answer: entry.answer,
      hint: entry.hint,
      unitLabel: entry.unitLabel,
    }));

    const first = rounds[0];
    publicConfig = {
      currentStep: 1,
      totalSteps: rounds.length,
      puzzlePrompt: first.puzzlePrompt,
      sequence: first.sequence,
      hint: first.hint,
      unitLabel: first.unitLabel,
      hintsRevealed: [],
    };
    solution = { rounds };
    runtimeState = { currentRound: 1, solvedAnswers: [], hintsByRound: {} };
  } else if (coreType === 'colour_precision') {
    const totalRounds = Math.max(5, Math.min(8, Number(cfg.colourRounds || 6)));
    const rounds = buildColourPrecisionRounds(totalRounds);
    const first = rounds[0];
    publicConfig = {
      currentRound: 1,
      totalRounds,
      targetHex: first.targetHex,
      targetDescriptor: first.targetDescriptor,
      roundSwatches: first.swatches,
    };
    solution = { rounds };
    runtimeState = { currentRound: 1, completedRounds: [] };
  } else if (coreType === 'social_share') {
    const slug = String(params.productRow.slug || '');
    const name = String(params.productRow.name || params.productRow.title || 'ZENZE Collection');
    const targetUrlPath = targetType === 'tailor_design' ? '/stitch-my-dress' : `/product/${encodeURIComponent(slug)}`;
    publicConfig = {
      productTitle: name,
      productUrl: targetUrlPath,
      productImageUrl: params.primaryImageUrl || APPROVED_CHALLENGE_ART[0],
      accountHandle: cfg.accountHandle || '@zenze.fashion',
      targetUrl: cfg.targetUrl || 'https://instagram.com/zenze.fashion',
      shareCaption:
        cfg.shareCaption ||
        `Check out "${name}" on ZENZE — ${cfg.accountHandle || '@zenze.fashion'}`,
      proofInstructions:
        cfg.proofInstructions ||
        'Share this product using the controls above, then upload a clear screenshot for verification.',
    };
  } else if (coreType === 'style_opinion') {
    const pickedRounds = fisherYatesShuffle(KNOWLEDGE_MATCH_BANK).slice(0, 4).map((r, idx) => ({
      roundNumber: idx + 1,
      roundId: r.roundId,
      scenarioPrompt: r.scenarioPrompt,
      followUpQuestion: r.followUpQuestion,
      correctOptionId: r.correctOptionId,
      options: fisherYatesShuffle(r.options),
    }));
    const first = pickedRounds[0];
    publicConfig = {
      currentStep: 1,
      totalSteps: pickedRounds.length,
      scenarioPrompt: first.scenarioPrompt,
      pairingOptions: first.options,
      followUpQuestion: first.followUpQuestion,
    };
    solution = { rounds: pickedRounds };
    runtimeState = { currentRound: 1, matchedRoundIds: [] };
  } else if (coreType === 'referral_challenge') {
    const requiredQualifiedCount = Math.max(1, Number(cfg.requiredQualifiedReferrals || 1));
    const stats = getReferralProgressForSession({
      sessionKey: params.sessionKey,
      productId: referralScopeId,
      taskId: params.task.id,
      requiredCount: requiredQualifiedCount,
    });
    const slug = String(params.productRow.slug || '');
    const targetUrlBase =
      targetType === 'tailor_design' ? '/stitch-my-dress' : `/product/${encodeURIComponent(slug)}`;
    publicConfig = {
      referralCode: stats.referralCode,
      referralUrl: `${targetUrlBase}?ref=${encodeURIComponent(stats.referralCode)}`,
      requiredQualifiedCount,
      qualifiedCount: stats.qualifiedCount,
      visitCount: stats.visitCount,
      ruleDescription:
        'Share your private invitation link with a friend. Completion unlocks automatically once a genuinely distinct guest visits via your link and signs up or engages.',
    };
  }

  db.prepare(
    `INSERT OR IGNORE INTO ${instanceTable} (
      instance_id, session_key, ${idColumn}, task_id, core_type, difficulty,
      public_config_json, solution_json, runtime_state_json, attempts_used, max_attempts, time_limit_sec, min_completion_sec, ai_generated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0)`
  ).run(
    instanceId,
    params.sessionKey,
    entityId,
    params.task.id,
    coreType,
    timing.difficulty,
    JSON.stringify(publicConfig),
    JSON.stringify(solution),
    JSON.stringify(runtimeState),
    timing.maxAttempts,
    timing.timeLimitSec,
    timing.minCompletionSec
  );

  return db
    .prepare(`SELECT * FROM ${instanceTable} WHERE session_key = ? AND ${idColumn} = ? AND task_id = ?`)
    .get(params.sessionKey, entityId, params.task.id) as unknown as ChallengeInstanceRow;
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

  if (params.instance.core_type === 'word_intelligence') {
    const rounds = Array.isArray(sol.rounds)
      ? (sol.rounds as Array<{
          roundNumber: number;
          scrambledLetters: string[];
          scrambledWord: string;
          wordLength: number;
          categoryLabel: string;
          hint: string;
        }>)
      : [];
    if (rounds.length > 0) {
      const curr = Math.max(1, Math.min(rounds.length, Number(runtime.currentRound || 1)));
      const active = rounds[curr - 1];
      const hintsByRound = (runtime.hintsByRound || {}) as Record<string, string[]>;
      pub.currentStep = curr;
      pub.totalSteps = rounds.length;
      pub.scrambledLetters = active.scrambledLetters;
      pub.scrambledWord = active.scrambledWord;
      pub.wordLength = active.wordLength;
      pub.categoryLabel = active.categoryLabel;
      pub.hint = active.hint;
      pub.hintsRevealed = Array.isArray(hintsByRound[String(curr)]) ? hintsByRound[String(curr)] : [];
    }
  } else if (params.instance.core_type === 'fashion_intelligence') {
    const rounds = Array.isArray(sol.rounds)
      ? (sol.rounds as Array<{
          roundNumber: number;
          question: string;
          options: string[];
          categoryLabel: string;
          hint: string;
        }>)
      : [];
    if (rounds.length > 0) {
      const curr = Math.max(1, Math.min(rounds.length, Number(runtime.currentRound || 1)));
      const active = rounds[curr - 1];
      const hintsByRound = (runtime.hintsByRound || {}) as Record<string, string[]>;
      pub.currentStep = curr;
      pub.totalSteps = rounds.length;
      pub.question = active.question;
      pub.options = active.options;
      pub.categoryLabel = active.categoryLabel;
      pub.hint = active.hint;
      pub.hintsRevealed = Array.isArray(hintsByRound[String(curr)]) ? hintsByRound[String(curr)] : [];
    }
  } else if (params.instance.core_type === 'number_intelligence') {
    const rounds = Array.isArray(sol.rounds)
      ? (sol.rounds as Array<{
          roundNumber: number;
          puzzlePrompt: string;
          sequence: Array<number | string>;
          hint: string;
          unitLabel: string;
        }>)
      : [];
    if (rounds.length > 0) {
      const curr = Math.max(1, Math.min(rounds.length, Number(runtime.currentRound || 1)));
      const active = rounds[curr - 1];
      const hintsByRound = (runtime.hintsByRound || {}) as Record<string, string[]>;
      pub.currentStep = curr;
      pub.totalSteps = rounds.length;
      pub.puzzlePrompt = active.puzzlePrompt;
      pub.sequence = active.sequence;
      pub.hint = active.hint;
      pub.unitLabel = active.unitLabel;
      pub.hintsRevealed = Array.isArray(hintsByRound[String(curr)]) ? hintsByRound[String(curr)] : [];
    }
  } else if (params.instance.core_type === 'image_reconstruction') {
    if (Array.isArray(runtime.currentBoard) && runtime.currentBoard.length === 16) {
      pub.currentBoard = runtime.currentBoard as number[];
    }
    if (Array.isArray(runtime.movesHistory)) {
      pub.movesHistory = runtime.movesHistory as number[];
    }
  } else if (params.instance.core_type === 'style_opinion') {
    const rounds = Array.isArray(sol.rounds)
      ? (sol.rounds as Array<{
          roundNumber: number;
          scenarioPrompt: string;
          followUpQuestion: string;
          options: StylePairingOption[];
        }>)
      : [];
    if (rounds.length > 0) {
      const curr = Math.max(1, Math.min(rounds.length, Number(runtime.currentRound || 1)));
      const active = rounds[curr - 1];
      pub.currentStep = curr;
      pub.totalSteps = rounds.length;
      pub.scenarioPrompt = active.scenarioPrompt;
      pub.pairingOptions = active.options;
      pub.followUpQuestion = active.followUpQuestion;
    }
  } else if (params.instance.core_type === 'memory_intelligence') {
    const deck = Array.isArray(sol.deck) ? (sol.deck as MemoryDeckCard[]) : [];
    const matchedIndices = Array.isArray(runtime.matchedIndices) ? (runtime.matchedIndices as number[]) : [];
    const matchedSet = new Set(matchedIndices);
    pub.totalCards = deck.length || 20;
    pub.totalPairs = Number(sol.totalPairs || 10);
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
    const scopeId =
      params.instance.tailor_design_id !== undefined && params.instance.tailor_design_id !== null
        ? -Number(params.instance.tailor_design_id)
        : Number(params.instance.product_id || 0);
    const stats = getReferralProgressForSession({
      sessionKey: params.instance.session_key,
      productId: scopeId,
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

  const byCoreType = new Map<CoreChallengeType, TaskGameRecord[]>();
  for (const t of params.activeTasks) {
    const core = normalizeCoreChallengeType(t.taskType);
    const list = byCoreType.get(core) || [];
    list.push(t);
    byCoreType.set(core, list);
  }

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
  const deterministicTypes = availableTypes.filter((cType) =>
    (byCoreType.get(cType) || []).some((t) => t.verificationMode === 'deterministic')
  );
  const nonDeterministicTypes = availableTypes.filter((cType) => !deterministicTypes.includes(cType));

  const freshDeterministic = fisherYatesShuffle(deterministicTypes.filter((t) => !recentCoreTypes.has(t)));
  const seenDeterministic = fisherYatesShuffle(deterministicTypes.filter((t) => recentCoreTypes.has(t)));
  const fallbackOther = fisherYatesShuffle(nonDeterministicTypes);

  const targetCount = Math.min(6, availableTypes.length);
  const chosenTypes = [...freshDeterministic, ...seenDeterministic, ...fallbackOther].slice(0, targetCount);
  const finalShuffledTypes = fisherYatesShuffle(chosenTypes);

  const selectedIds: number[] = [];
  for (const cType of finalShuffledTypes) {
    const candidates = byCoreType.get(cType) || [];
    const deterministicCandidates = candidates.filter((t) => t.verificationMode === 'deterministic');
    const pool = deterministicCandidates.length > 0 ? deterministicCandidates : candidates;
    if (pool.length > 0) {
      const pick = pool[crypto.randomInt(0, pool.length)];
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
    const coreType = normalizeCoreChallengeType(String(t.task_type) as TaskGameType);
    const difficulty: ChallengeDifficulty = 'medium';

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

export function validateAndSanitizeChallengeCandidate(
  raw: Record<string, unknown>,
  targetType: CoreChallengeType,
  _difficulty: ChallengeDifficulty = 'medium'
): GeneratedChallengeCandidate | null {
  const difficulty: ChallengeDifficulty = 'medium';
  const combinedRawText = JSON.stringify(raw || {});
  if (containsForbiddenFashionTopic(combinedRawText)) {
    return null;
  }

  if (targetType === 'word_intelligence') {
    const cleanWord = String(raw.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (cleanWord.length < 6 || cleanWord.length > 12) return null;
    const scrambled = scrambleDistinctWord(cleanWord).join('');
    return {
      title: String(raw.title || `Word Intelligence: ${cleanWord.slice(0, 3)}···`).trim(),
      kind: 'game',
      taskType: 'word_intelligence',
      description: String(raw.description || 'Unscramble 4 general knowledge terms across geography, science, and culture.'),
      instructions: 'Tap letter tiles in sequence to reconstruct all 4 general knowledge words (~60–75s).',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 65,
        minCompletionSec: 14,
        timeLimitSec: 240,
        maxAttempts: 6,
        answer: cleanWord,
        scrambledWord: scrambled,
        hint: String(raw.hint || 'General knowledge vocabulary clue.'),
        categoryClue: String(raw.categoryClue || 'General Knowledge'),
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
      title: String(raw.title || 'General Knowledge Quiz').trim(),
      kind: 'game',
      taskType: 'fashion_intelligence',
      description: String(raw.description || 'Answer 5 medium general knowledge trivia questions.'),
      instructions: 'Read carefully and answer all 5 multi-topic questions (~60–75s).',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 65,
        minCompletionSec: 15,
        timeLimitSec: 240,
        maxAttempts: 5,
        question,
        options,
        correctOptionIndex: correctIdx,
        categoryLabel: String(raw.categoryLabel || 'General Knowledge'),
        hint: String(raw.hint || 'Consider everyday geography, science, or history.'),
      },
    };
  }

  if (targetType === 'number_intelligence') {
    const seq = Array.isArray(raw.sequence) ? raw.sequence : [];
    const ans = Number(raw.answer);
    if (seq.length < 2 || !Number.isFinite(ans)) return null;
    return {
      title: String(raw.title || 'Logical & Number Reasoning').trim(),
      kind: 'game',
      taskType: 'number_intelligence',
      description: String(raw.description || 'Solve 3 progressive medium logical & number reasoning puzzles.'),
      instructions: 'Deduce the pattern or ratio and solve all 3 reasoning steps (~60–75s).',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 65,
        minCompletionSec: 15,
        timeLimitSec: 240,
        maxAttempts: 5,
        puzzlePrompt: String(raw.puzzlePrompt || 'Find the exact missing value in this series:'),
        sequence: seq.map((v) => (String(v) === '?' ? '?' : Number.isFinite(Number(v)) ? Number(v) : String(v))),
        answer: String(Math.round(ans)),
        hint: String(raw.hint || 'Compare differences or ratios step by step.'),
        unitLabel: String(raw.unitLabel || 'Next Value'),
      },
    };
  }

  if (targetType === 'image_reconstruction') {
    const pickedImg = APPROVED_PUZZLE_FRAMES[crypto.randomInt(0, APPROVED_PUZZLE_FRAMES.length)];
    return {
      title: String(raw.title || 'Picture Puzzle Reconstruction').trim(),
      kind: 'game',
      taskType: 'image_reconstruction',
      description: String(raw.description || 'Restore a scrambled 4×4 landmark, space, or wildlife picture.'),
      instructions: 'Slide tiles into the open slot to restore the 4×4 image (~60–75s).',
      verificationMode: 'deterministic',
      config: {
        difficulty,
        estimatedTimeSec: 70,
        minCompletionSec: 15,
        timeLimitSec: 270,
        maxMoves: 140,
        gridSize: 4,
        imageUrl: typeof raw.imageUrl === 'string' && APPROVED_PUZZLE_FRAMES.includes(raw.imageUrl) ? raw.imageUrl : pickedImg,
      },
    };
  }

  return null;
}

export function buildBatchFallbackChallenges(params: {
  count: number;
  coreType: CoreChallengeType;
  difficulty?: ChallengeDifficulty;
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
        'medium'
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'fashion_intelligence') {
      const entry = GK_QUIZ_BANK[i % GK_QUIZ_BANK.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `General Knowledge · ${entry.categoryLabel}`,
          question: entry.question,
          options: entry.options,
          correctOptionIndex: entry.correctIndex,
          categoryLabel: entry.categoryLabel,
          hint: entry.hint,
        },
        'fashion_intelligence',
        'medium'
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'number_intelligence') {
      const entry = NUMBER_PUZZLE_BANK[i % NUMBER_PUZZLE_BANK.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Logical & Number Reasoning #${i + 1}`,
          puzzlePrompt: entry.prompt,
          sequence: entry.sequence,
          answer: entry.answer,
          hint: entry.hint,
          unitLabel: entry.unitLabel,
        },
        'number_intelligence',
        'medium'
      );
      if (cand) out.push(cand);
    } else if (params.coreType === 'image_reconstruction') {
      const img = APPROVED_PUZZLE_FRAMES[i % APPROVED_PUZZLE_FRAMES.length];
      const cand = validateAndSanitizeChallengeCandidate(
        {
          title: `Picture Puzzle Reconstruction #${i + 1}`,
          imageUrl: img,
        },
        'image_reconstruction',
        'medium'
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
