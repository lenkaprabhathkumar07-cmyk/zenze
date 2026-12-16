import crypto from 'node:crypto';
import {
  getLevelDifficultyTier,
  MYSTERY_GAME_MAP,
  MYSTERY_GAMES_CATALOG,
  type MysteryGameDefinition,
} from '../shared/mysteryGames.ts';
import type {
  Mystery3DContainerSpec,
  Mystery3DDoorSpec,
  Mystery3DDocumentSpec,
  Mystery3DItemSpec,
  Mystery3DLandmarkSpec,
  Mystery3DNpcSpec,
  Mystery3DRoomSpec,
  Mystery3DSceneConfig,
  Mystery3DSecretPassageSpec,
  Mystery3DSwitchSpec,
  Mystery3DTrapSpec,
  Mystery3DWallSpec,
  MysteryDifficultyTier,
  MysteryLevelPublicConfig,
} from '../shared/types.ts';

export interface GeneratedMysteryLevel {
  game: MysteryGameDefinition;
  levelNumber: number;
  difficultyTier: MysteryDifficultyTier;
  missionSummary: string;
  solutionSummary: string;
  publicState: MysteryLevelPublicConfig;
  solution: Record<string, unknown>;
  hints: [string, string, string];
  runtimeState: Record<string, unknown>;
}

export interface ShuffledLevelAssignmentSlot {
  slotIndex: number; // 1..5
  gameId: number;
  levelNumber: number;
  difficultyTier: MysteryDifficultyTier;
}

// ==================== DETERMINISTIC PRNG ====================

function hashSeed(gameId: number, levelNumber: number, salt = 'ZENZE_3D_MYSTERY_V2'): number {
  const digest = crypto.createHash('sha256').update(`${salt}:${gameId}:${levelNumber}`).digest();
  return digest.readUInt32BE(0) || 1;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngInt(rng: () => number, min: number, maxInclusive: number): number {
  if (maxInclusive <= min) return min;
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

function rngPick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function clampLevel(lvl: number): number {
  const n = Math.round(Number(lvl) || 1);
  return Math.max(1, Math.min(50, n));
}

// ==================== CIPHER & WORD BANKS ====================

const TUTORIAL_WORDS = ['VELVET', 'SILVER', 'CIPHER', 'VAULT', 'CROWN', 'MIRROR', 'BEACON', 'ATELIER'];
const CHALLENGE_WORDS = [
  'OBSIDIAN', 'LABYRINTH', 'PENDULUM', 'CHRONICLE', 'SILHOUETTE', 'SANCTUARY',
  'ALCHEMIST', 'CATACOMB', 'TELEGRAPH', 'NOCTURNE', 'SOVEREIGN', 'ASTROLABE',
  'VERITAS', 'QUICKSILVER', 'KEYSTONE', 'RELIQUARY', 'WATERMARK', 'MASQUERADE',
  'BLUEPRINT', 'TIMEPIECE', 'CONSTELLATION', 'HARMONICS', 'CONSPIRACY', 'SENTINEL',
];

function caesarShift(word: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return word
    .toUpperCase()
    .split('')
    .map((c) => {
      const code = c.charCodeAt(0) - 65;
      if (code < 0 || code > 25) return c;
      return String.fromCharCode(65 + ((code + s) % 26));
    })
    .join('');
}

function atbashWord(word: string): string {
  return word
    .toUpperCase()
    .split('')
    .map((c) => {
      const code = c.charCodeAt(0) - 65;
      if (code < 0 || code > 25) return c;
      return String.fromCharCode(90 - code);
    })
    .join('');
}

// ==================== 3D LEVEL GENERATOR (ALL 50 GAMES x 50 LEVELS) ====================

export function generateMysteryLevel(
  gameId: number,
  rawLevelNumber: number,
  overrideHints?: string[] | null
): GeneratedMysteryLevel {
  const game = MYSTERY_GAME_MAP.get(gameId) || MYSTERY_GAMES_CATALOG[0];
  const levelNumber = clampLevel(rawLevelNumber);
  const difficultyTier = getLevelDifficultyTier(levelNumber);
  const rng = createRng(hashSeed(game.id, levelNumber));

  // Level tier feature flags
  const hasWestWing = levelNumber >= 11;
  const hasEastSecret = levelNumber >= 2;
  const trapCount =
    levelNumber === 1
      ? 0
      : levelNumber <= 10
        ? 1
        : levelNumber <= 20
          ? 2
          : levelNumber <= 35
            ? 3
            : 4;

  // Chapter narrative framing
  const chapterActs = [
    'Threshold Discovery',
    'The Locked Archive',
    'Concealed Passage',
    'Trap Gauntlet',
    'Grand Sanctum Finale',
  ];
  const actLabel =
    levelNumber === 1
      ? chapterActs[0]
      : levelNumber <= 10
        ? chapterActs[1]
        : levelNumber <= 20
          ? chapterActs[2]
          : levelNumber <= 35
            ? chapterActs[3]
            : chapterActs[4];

  const rooms: Mystery3DRoomSpec[] = [
    {
      id: 'room_main',
      name: `${game.title.replace(/^\d+\.\s*/, '')} — Entry Hall`,
      x: 0,
      z: 0,
      w: 12,
      d: 12,
      h: 4.3,
    },
    {
      id: 'room_vault',
      name: 'Inner Sanctum & Exit Vault',
      x: 0,
      z: -11,
      w: 10,
      d: 10,
      h: 4.3,
    },
  ];
  if (hasEastSecret) {
    rooms.push({
      id: 'room_secret_east',
      name: 'Concealed Alcove',
      x: 9.5,
      z: 0,
      w: 7,
      d: 8,
      h: 4.0,
    });
  }
  if (hasWestWing) {
    rooms.push({
      id: 'room_west_wing',
      name: 'West Investigation Wing',
      x: -9.5,
      z: -2,
      w: 7,
      d: 10,
      h: 4.0,
    });
  }

  // Parametric airtight walls with clean 2.4m doorway openings
  const H = 4.3;
  const walls: Mystery3DWallSpec[] = [
    // Main Room South Wall (behind spawn)
    { id: 'w_main_s', x: 0, y: 0, z: 6, w: 12.4, h: H, d: 0.35 },
    // Main Room North / Vault South dividing wall with 2.4m central doorway at x in [-1.2, 1.2]
    { id: 'w_div_n_l', x: -3.6, y: 0, z: -6, w: 4.8, h: H, d: 0.35 },
    { id: 'w_div_n_r', x: 3.6, y: 0, z: -6, w: 4.8, h: H, d: 0.35 },
    // Vault Room outer perimeter
    { id: 'w_vault_n', x: 0, y: 0, z: -16, w: 10.4, h: H, d: 0.35 },
    { id: 'w_vault_w', x: -5, y: 0, z: -11, w: 0.35, h: H, d: 10.2 },
    { id: 'w_vault_e', x: 5, y: 0, z: -11, w: 0.35, h: H, d: 10.2 },
  ];

  // East wall of Main Room: solid if L1, or 2.6m secret gap at z in [-1.3, 1.3] if L>=2
  if (hasEastSecret) {
    walls.push(
      { id: 'w_main_e_n', x: 6, y: 0, z: -3.65, w: 0.35, h: H, d: 4.7 },
      { id: 'w_main_e_s', x: 6, y: 0, z: 3.65, w: 0.35, h: H, d: 4.7 },
      { id: 'w_sec_e', x: 13, y: 0, z: 0, w: 0.35, h: 4.0, d: 8.2 },
      { id: 'w_sec_n', x: 9.5, y: 0, z: -4, w: 7.2, h: 4.0, d: 0.35 },
      { id: 'w_sec_s', x: 9.5, y: 0, z: 4, w: 7.2, h: 4.0, d: 0.35 }
    );
  } else {
    walls.push({ id: 'w_main_e_full', x: 6, y: 0, z: 0, w: 0.35, h: H, d: 12.2 });
  }

  // West wall of Main Room: solid if L<11, or 2.4m doorway at z in [-1.2, 1.2] if L>=11
  if (hasWestWing) {
    walls.push(
      { id: 'w_main_w_n', x: -6, y: 0, z: -3.6, w: 0.35, h: H, d: 4.8 },
      { id: 'w_main_w_s', x: -6, y: 0, z: 3.6, w: 0.35, h: H, d: 4.8 },
      { id: 'w_west_w', x: -13, y: 0, z: -2, w: 0.35, h: 4.0, d: 10.2 },
      { id: 'w_west_n', x: -9.5, y: 0, z: -7, w: 7.2, h: 4.0, d: 0.35 },
      { id: 'w_west_s', x: -9.5, y: 0, z: 3, w: 7.2, h: 4.0, d: 0.35 }
    );
  } else {
    walls.push({ id: 'w_main_w_full', x: -6, y: 0, z: 0, w: 0.35, h: H, d: 12.2 });
  }

  // Landmark inside Main Hall (positioned cleanly to avoid spawn->doorway sightline obstruction; off-center or elevated)
  const landmarks: Mystery3DLandmarkSpec[] = [
    {
      id: 'lm_main',
      landmarkType: game.landmarkType,
      x: game.landmarkType === 'chandelier' ? 0 : -3.2,
      y: 0,
      z: game.landmarkType === 'chandelier' ? -1.5 : 2.2,
      rotY: 0.4,
      scale: 0.9,
    },
  ];

  // Keys & Items progression
  const items: Mystery3DItemSpec[] = [];
  const documents: Mystery3DDocumentSpec[] = [];
  const containers: Mystery3DContainerSpec[] = [];
  const doors: Mystery3DDoorSpec[] = [];
  const secretPassages: Mystery3DSecretPassageSpec[] = [];
  const switches: Mystery3DSwitchSpec[] = [];
  const traps: Mystery3DTrapSpec[] = [];
  const npcs: Mystery3DNpcSpec[] = [];

  // Key 1: Brass Key inside Desk Drawer (always accessible in Entry Hall)
  const deskKeyId = 'key_brass';
  const doc1Id = 'doc_clue_1';
  items.push({
    id: deskKeyId,
    label: game.artifactMotif,
    itemType: 'brass_key',
    x: -4.2,
    y: 0.92,
    z: -3.2,
    colorHex: game.palette.accentHex,
    parentContainerId: 'cont_desk',
    collected: false,
    loreNote: `Recovers access inside ${game.title}.`,
  });

  // Desk in North-West corner of Main Hall
  containers.push({
    id: 'cont_desk',
    label: 'Antique Investigator Desk Drawer',
    containerType: 'drawer_desk',
    x: -4.2,
    y: 0,
    z: -3.6,
    rotY: 0,
    opened: false,
    lockedByItemId: null,
    insideItemIds: [deskKeyId],
    insideDocIds: [doc1Id],
  });

  // Cupboard in North-East corner of Main Hall (unlocked at L1, locked by deskKey at L>=2)
  const cupKeyId = 'key_vault_silver';
  const doc2Id = 'doc_clue_2';
  items.push({
    id: cupKeyId,
    label: levelNumber >= 11 ? 'Vault Wing Passkey' : 'Sanctum Gate Key',
    itemType: levelNumber >= 21 ? 'emerald_key' : 'silver_key',
    x: 4.1,
    y: 1.05,
    z: -3.5,
    colorHex: '#38BDF8',
    parentContainerId: 'cont_cupboard',
    collected: false,
    loreNote: 'Unlocks the Inner Sanctum Vault Door.',
  });

  containers.push({
    id: 'cont_cupboard',
    label: levelNumber === 1 ? 'Oak Supply Cupboard' : `Locked Cupboard (Requires ${game.artifactMotif})`,
    containerType: 'cupboard',
    x: 4.1,
    y: 0,
    z: -3.8,
    rotY: 0,
    opened: false,
    lockedByItemId: levelNumber === 1 ? null : deskKeyId,
    lockedByItemLabel: levelNumber === 1 ? null : game.artifactMotif,
    insideItemIds: [cupKeyId],
    insideDocIds: levelNumber >= 2 ? [doc2Id] : [],
  });

  // Door #1 into Inner Vault Chamber
  doors.push({
    id: 'door_vault',
    label: levelNumber === 1 ? 'Inner Vault Door (Requires Brass Key)' : 'Armored Sanctum Door',
    x: 0,
    y: 0,
    z: -6,
    rotY: 0,
    width: 2.3,
    height: 2.8,
    lockedByItemId: levelNumber === 1 ? deskKeyId : cupKeyId,
    lockedByItemLabel: levelNumber === 1 ? game.artifactMotif : levelNumber >= 11 ? 'Vault Wing Passkey' : 'Sanctum Gate Key',
    isOpen: false,
  });

  // Secret Passage (L >= 2) leading to East Alcove
  if (hasEastSecret) {
    const facadeTypes = ['bookcase', 'mirror', 'tapestry', 'brick_wall'] as const;
    const facade =
      game.biome === 'palazzo'
        ? 'mirror'
        : game.biome === 'tomb' || game.biome === 'catacomb'
          ? 'brick_wall'
          : game.biome === 'manor'
            ? 'bookcase'
            : facadeTypes[game.id % facadeTypes.length];

    const needsLever = levelNumber >= 11;
    secretPassages.push({
      id: 'secret_east',
      label: needsLever ? 'Concealed Passage (Pull Wall Lever)' : `Concealed ${facade.replace('_', ' ')} Passage`,
      facadeType: facade,
      x: 6,
      y: 0,
      z: 0,
      rotY: Math.PI / 2,
      w: 2.55,
      h: 3.1,
      d: 0.42,
      triggerSwitchId: needsLever ? 'sw_secret' : null,
      revealed: false,
      clueText: needsLever
        ? 'An internal latch blocks this hidden wall. Find and pull the Concealed Wall Lever!'
        : 'Press Interact to slide aside the hidden passage!',
    });

    if (needsLever) {
      switches.push({
        id: 'sw_secret',
        label: 'Concealed Wall Lever',
        switchType: 'lever',
        x: 5.75,
        y: 1.35,
        z: 3.8,
        rotY: -Math.PI / 2,
        colorHex: '#F59E0B',
        toggled: false,
        revealsSecretId: 'secret_east',
      });
    }
  }

  // West Wing Door + Safe Box (L >= 11)
  const doc3Id = 'doc_clue_3';
  const relicId = 'relic_master';
  if (hasWestWing) {
    doors.push({
      id: 'door_west',
      label: `West Wing Door (Requires ${game.artifactMotif})`,
      x: -6,
      y: 0,
      z: 0,
      rotY: Math.PI / 2,
      width: 2.3,
      height: 2.7,
      lockedByItemId: deskKeyId,
      lockedByItemLabel: game.artifactMotif,
      isOpen: false,
    });

    items.push({
      id: relicId,
      label: 'Encoded Master Relic',
      itemType: 'crystal',
      x: -10.8,
      y: 0.9,
      z: -4.2,
      colorHex: '#A78BFA',
      parentContainerId: 'cont_safe',
      collected: false,
      loreNote: 'Confirms final chamber evidence.',
    });

    containers.push({
      id: 'cont_safe',
      label: 'Iron Evidence Chest',
      containerType: levelNumber >= 21 ? 'safe_box' : 'chest',
      x: -10.8,
      y: 0,
      z: -4.6,
      rotY: 0,
      opened: false,
      lockedByItemId: null,
      insideItemIds: [relicId],
      insideDocIds: [doc3Id],
    });
  }

  // Traps & Disarm Switches
  const trapPositions: Array<{ x: number; z: number; axis: 'x' | 'z'; range: number; type: Mystery3DTrapSpec['trapType'] }> = [
    { x: 0, z: -8.6, axis: 'x', range: 2.8, type: 'laser_sweep' },
    { x: 9.2, z: -1.6, axis: 'z', range: 1.5, type: 'pendulum_blade' },
    { x: -8.8, z: -2.0, axis: 'z', range: 2.2, type: 'laser_sweep' },
    { x: 0, z: -13.2, axis: 'x', range: 2.6, type: 'spike_plate' },
  ];

  for (let i = 0; i < trapCount; i++) {
    const tp = trapPositions[i];
    // Ensure west wing trap only spawns if west wing exists
    if (i === 2 && !hasWestWing) continue;
    const trapId = `trap_${i + 1}`;
    traps.push({
      id: trapId,
      label: tp.type === 'pendulum_blade' ? 'Swinging Pendulum Trap' : tp.type === 'spike_plate' ? 'Pressure Spike Hazard' : 'Sweeping Security Laser',
      trapType: tp.type,
      x: tp.x,
      y: 0,
      z: tp.z,
      axis: tp.axis,
      range: tp.range,
      speed: 1.2 + Math.min(2.2, levelNumber * 0.035) + i * 0.2,
      phase: i * 1.4,
      active: true,
    });

    // Disarm valve/lever inside East Secret Alcove for Trap #1 (and Trap #4 on brutal)
    if (hasEastSecret && i === 0) {
      switches.push({
        id: 'sw_disarm_1',
        label: 'Security Laser Disarm Switch',
        switchType: game.biome === 'submarine' ? 'valve' : 'lever',
        x: 11.4,
        y: 1.35,
        z: 0,
        rotY: -Math.PI / 2,
        colorHex: '#EF4444',
        toggled: false,
        disarmsTrapId: trapId,
      });
    }
  }

  // ==================== PUZZLE GENERATION (TAILORED PER GAME MECHANIC & LEVEL DIFFICULTY) ====================

  let mechanismMode: Mystery3DSceneConfig['mechanism']['inputMode'] = 'code_digits';
  let mechanismPrompt = '';
  let dialCount = 4;
  let solutionAnswer = '';
  let verdictOptions: Array<{ id: string; label: string }> | undefined;
  let hint1 = '';
  let hint2 = '';
  let hint3 = '';

  const [npcAName, npcBName, npcCName] = game.npcCast;

  if (levelNumber === 1) {
    // Tutorial Easy level: Straightforward 3-digit vault code directly readable in the desk blueprint photo + NPC hint
    const d1 = rngInt(rng, 2, 9);
    const d2 = rngInt(rng, 1, 8);
    const d3 = rngInt(rng, 2, 9);
    solutionAnswer = `${d1}${d2}${d3}`;
    mechanismMode = 'code_digits';
    dialCount = 3;
    mechanismPrompt = `Enter the 3-digit ${game.title.replace(/^\d+\.\s*/, '')} tutorial code found inside the Entry Desk.`;

    documents.push({
      id: doc1Id,
      title: 'Entry Blueprint Note',
      docType: 'blueprint',
      x: -4.2,
      y: 0.9,
      z: -3.2,
      rotY: 0.2,
      parentContainerId: 'cont_desk',
      headline: `SANCTUM CODE: ${d1} - ${d2} - ${d3}`,
      bodyLines: [
        `1. Pick up ${game.artifactMotif} from this drawer.`,
        `2. Unlock the North Vault Door.`,
        `3. Enter ${solutionAnswer} on the Mechanism Plinth.`,
      ],
      inspected: false,
    });

    npcs.push({
      id: 'npc_1',
      name: npcAName,
      role: 'Guide & Curator',
      x: 3.1,
      y: 0,
      z: 1.8,
      rotY: -0.65,
      coatColor: '#2B2523',
      accentColor: game.palette.accentHex,
      hatStyle: 'fedora',
      dialogueLines: [
        `Welcome to ${game.title.replace(/^\d+\.\s*/, '')}. Check the Antique Desk drawer on your left to collect the ${game.artifactMotif} and inspect the blueprint.`,
        `Once you unlock the North Door, dial the 3-digit combination onto the glowing Vault Plinth!`,
      ],
      suspiciousNote: 'Ally — provides initial briefing for this wing.',
      talked: false,
    });

    hint1 = 'Walk to the Antique Desk on the northwest side of the Entry Hall and press E / Click to open its drawer.';
    hint2 = `Pick up ${game.artifactMotif} and inspect the Entry Blueprint Note inside the open drawer.`;
    hint3 = `Unlock the North Door with your key, then enter ${solutionAnswer} on the Vault Mechanism.`;
  } else if (game.mechanic === 'cipher_decode') {
    const word = rngPick(levelNumber <= 10 ? TUTORIAL_WORDS : CHALLENGE_WORDS, rng);
    const isAtbash = levelNumber >= 21 && (game.variantKey.includes('atbash') || game.variantKey.includes('mirror') || levelNumber % 2 === 0);
    const shift = rngInt(rng, 2, 7);
    const cipherText = isAtbash ? atbashWord(word) : caesarShift(word, shift);
    solutionAnswer = word;
    mechanismMode = 'code_word';
    mechanismPrompt = isAtbash
      ? `Decode the Mirror Atbash inscription ("${cipherText}") and enter the true English passphrase.`
      : `Decode the Shifted Cipher ("${cipherText}") recovered from the evidence documents.`;

    const half = Math.ceil(cipherText.length / 2);
    documents.push(
      {
        id: doc1Id,
        title: 'Encrypted Fragment Sheet',
        docType: 'letter',
        x: -4.2,
        y: 0.9,
        z: -3.2,
        rotY: 0.1,
        parentContainerId: 'cont_desk',
        headline: isAtbash ? 'MIRROR CIPHER INTERCEPT' : `SHIFTED CIPHER (-${shift})`,
        bodyLines: [
          `PART A: ${cipherText.slice(0, half)}...`,
          isAtbash ? 'RULE: Mirror alphabet (A↔Z, B↔Y, C↔X...)' : `RULE: Shift each letter BACK by ${shift} places.`,
          'Open the Locked Cupboard for Part B.',
        ],
        inspected: false,
      },
      {
        id: doc2Id,
        title: 'Custody Ledger Photo',
        docType: 'photo',
        x: 4.1,
        y: 1.0,
        z: -3.5,
        rotY: 0,
        parentContainerId: 'cont_cupboard',
        headline: 'CIPHER COMPLETION PLATE',
        bodyLines: [
          `FULL CIPHERTEXT: ${cipherText}`,
          isAtbash ? 'Apply A↔Z reversal to all letters.' : `Reverse Caesar offset (-${shift}).`,
          `Suspect codename points to ${game.culpritMotif}.`,
        ],
        inspected: false,
      }
    );

    if (hasWestWing) {
      documents.push({
        id: doc3Id,
        title: 'Cipher Checksum Note',
        docType: 'telegram',
        x: -10.8,
        y: 0.9,
        z: -4.2,
        rotY: 0,
        parentContainerId: 'cont_safe',
        headline: 'VERIFICATION CHECKSUM',
        bodyLines: [
          `Plaintext length: ${word.length} letters.`,
          `Starts with "${word[0]}" and ends with "${word[word.length - 1]}".`,
        ],
        inspected: false,
      });
    }

    npcs.push({
      id: 'npc_1',
      name: npcAName,
      role: 'Cryptographer Witness',
      x: 2.9,
      y: 0,
      z: 2.1,
      rotY: -0.7,
      coatColor: '#1E293B',
      accentColor: game.palette.accentHex,
      hatStyle: 'fedora',
      dialogueLines: [
        isAtbash
          ? `${game.culpritMotif} left a mirror-reversed word inside the Locked Cupboard. Use A↔Z substitution!`
          : `I saw ${npcBName} hiding a cipher key inside the Locked Cupboard. Every letter was pushed forward by ${shift} steps.`,
      ],
      suspiciousNote: `Check the Desk Drawer first for ${game.artifactMotif}, then unlock the Cupboard.`,
      talked: false,
    });

    if (levelNumber >= 11) {
      npcs.push({
        id: 'npc_2',
        name: npcBName,
        role: 'Prime Suspect',
        x: -9.0,
        y: 0,
        z: 1.2,
        rotY: 1.1,
        coatColor: '#3B1D26',
        accentColor: '#E06D7E',
        hatStyle: 'hood',
        dialogueLines: [
          `You'll never disarm the East Secret Alcove levers or read the full ${word.length}-letter cipher before the Vault seals.`,
        ],
        suspiciousNote: `Guards access near the West Wing safe chest.`,
        talked: false,
      });
    }

    hint1 = `Open the Desk Drawer to claim ${game.artifactMotif}, then unlock the Oak Cupboard to inspect the full ciphertext "${cipherText}".`;
    hint2 = isAtbash
      ? `Mirror rule: A=Z, B=Y, C=X, D=W... Apply it to "${cipherText}".`
      : `Shift every letter in "${cipherText}" backward by ${shift} letters in the alphabet (e.g. ${cipherText[0]} → ${word[0]}).`;
    hint3 = `The decoded ${word.length}-letter vault passphrase is ${word}.`;
  } else if (game.mechanic === 'truth_tribunal') {
    // 3-Suspect Interrogation Verdict deduced by inspecting documents & talking to NPCs
    const culpritIdx = rngInt(rng, 0, 2);
    const suspects = [
      { id: 'suspect_1', name: npcAName, role: 'Curator', alibiTime: '11:10 PM', badge: 'A-104' },
      { id: 'suspect_2', name: npcBName, role: 'Appraiser', alibiTime: '11:45 PM', badge: 'B-209' },
      { id: 'suspect_3', name: npcCName, role: 'Archivist', alibiTime: '12:05 AM', badge: 'C-317' },
    ];
    const culprit = suspects[culpritIdx];
    solutionAnswer = culprit.id;
    mechanismMode = 'suspect_verdict';
    verdictOptions = suspects.map((s) => ({
      id: s.id,
      label: `${s.name} (${s.role} · Badge ${s.badge})`,
    }));
    mechanismPrompt = `Cross-examine the witnesses and physical receipts, then indict the true culprit behind ${game.culpritMotif}'s heist.`;

    documents.push(
      {
        id: doc1Id,
        title: 'Security Gate Entry Log',
        docType: 'ledger',
        x: -4.2,
        y: 0.9,
        z: -3.2,
        rotY: 0,
        parentContainerId: 'cont_desk',
        headline: 'VAULT ENTRY TIMESTAMP LOG',
        bodyLines: [
          'Theft occurred strictly between 11:30 PM & 12:15 AM.',
          `Only Badge ${culprit.badge} bypassed the East Alcove after 11:30 PM.`,
        ],
        inspected: false,
      },
      {
        id: doc2Id,
        title: 'Forged Receipt Photograph',
        docType: 'photo',
        x: 4.1,
        y: 1.0,
        z: -3.5,
        rotY: 0,
        parentContainerId: 'cont_cupboard',
        headline: `EVIDENCE PHOTO: BADGE ${culprit.badge}`,
        bodyLines: [
          `Surveillance captures Badge ${culprit.badge} beside the broken seal.`,
          'Match the badge number against suspect testimonies!',
        ],
        inspected: false,
      }
    );

    if (hasWestWing) {
      documents.push({
        id: doc3Id,
        title: 'Forensic Fiber Report',
        docType: 'blueprint',
        x: -10.8,
        y: 0.9,
        z: -4.2,
        rotY: 0,
        parentContainerId: 'cont_safe',
        headline: `ROLE CONFIRMED: ${culprit.role.toUpperCase()}`,
        bodyLines: [
          `Fibers match the ${culprit.role} coat worn at ${culprit.alibiTime}.`,
        ],
        inspected: false,
      });
    }

    npcs.push(
      {
        id: 'npc_1',
        name: suspects[0].name,
        role: `${suspects[0].role} (Badge ${suspects[0].badge})`,
        x: 2.9,
        y: 0,
        z: 2.2,
        rotY: -0.7,
        coatColor: '#1E293B',
        accentColor: game.palette.accentHex,
        hatStyle: 'fedora',
        dialogueLines: [
          `My badge is ${suspects[0].badge}. I left my post at ${suspects[0].alibiTime}.`,
        ],
        suspiciousNote: culpritIdx === 0 ? 'Statement conflicts with Gate Entry Log!' : 'Matches outer lobby log.',
        talked: false,
      },
      {
        id: 'npc_2',
        name: suspects[1].name,
        role: `${suspects[1].role} (Badge ${suspects[1].badge})`,
        x: -3.1,
        y: 0,
        z: 1.9,
        rotY: 0.8,
        coatColor: '#3B1D26',
        accentColor: '#E06D7E',
        hatStyle: 'hood',
        dialogueLines: [
          `Check my badge ${suspects[1].badge} — I swear I never stepped into the East Alcove after ${suspects[1].alibiTime}!`,
        ],
        suspiciousNote: culpritIdx === 1 ? 'Nervous glance toward the Evidence Photo.' : 'Alibi backed by doorman.',
        talked: false,
      }
    );
    if (hasEastSecret) {
      npcs.push({
        id: 'npc_3',
        name: suspects[2].name,
        role: `${suspects[2].role} (Badge ${suspects[2].badge})`,
        x: 9.8,
        y: 0,
        z: 1.8,
        rotY: -1.4,
        coatColor: '#28362D',
        accentColor: '#6EE7B7',
        hatStyle: 'crown',
        dialogueLines: [
          `I carry Badge ${suspects[2].badge}. I was cataloguing artifacts at ${suspects[2].alibiTime}.`,
        ],
        suspiciousNote: culpritIdx === 2 ? 'Concealing mud prints matching East Alcove!' : 'Ledger records match.',
        talked: false,
      });
    }

    hint1 = 'Collect the Desk Key and inspect BOTH the Security Gate Entry Log (Desk) and Surveillance Photo (Cupboard).';
    hint2 = `The Evidence Photo isolates Badge ${culprit.badge}. Question the 3D figures to match that exact badge.`;
    hint3 = `The true culprit behind the heist is ${culprit.name} (${culprit.role} · Badge ${culprit.badge}).`;
  } else {
    // Code Cracker / Sequence / Laser / Logic multi-clue Vault Code (4 digits at L2..20, 5 digits at L21..50)
    dialCount = levelNumber >= 21 ? 5 : 4;
    const baseA = rngInt(rng, 12, 48);
    const multB = rngInt(rng, 2, 5);
    const part1 = baseA + multB * 3; // two digits
    const part2 = rngInt(rng, 15, 89);
    const extraDigit = rngInt(rng, 1, 9);
    solutionAnswer =
      dialCount === 5
        ? `${String(part1).padStart(2, '0')}${String(part2).padStart(2, '0')}${extraDigit}`
        : `${String(part1).padStart(2, '0')}${String(part2).padStart(2, '0')}`;
    mechanismMode = 'code_digits';
    mechanismPrompt = `Synthesize the ${dialCount}-digit Sanctum Combination from the room's physical ledgers, hidden alcove blueprints, and witness testimonies.`;

    documents.push(
      {
        id: doc1Id,
        title: 'First Ledger Fragment (Digits 1–2)',
        docType: 'ledger',
        x: -4.2,
        y: 0.9,
        z: -3.2,
        rotY: 0,
        parentContainerId: 'cont_desk',
        headline: 'CHAMBER PREFIX FORMULA',
        bodyLines: [
          `Base Seal Count = ${baseA}`,
          `Multiplier Offset = ${multB} × 3`,
          `First 2 Digits = Base + Offset`,
        ],
        inspected: false,
      },
      {
        id: doc2Id,
        title: 'Vault Blueprint (Digits 3–4)',
        docType: 'blueprint',
        x: 4.1,
        y: 1.0,
        z: -3.5,
        rotY: 0,
        parentContainerId: 'cont_cupboard',
        headline: `SECONDARY PAIR: ${String(part2).padStart(2, '0')}`,
        bodyLines: [
          `Middle/Last pair locked at ${String(part2).padStart(2, '0')}.`,
          levelNumber >= 21
            ? 'For the 5th Master Digit, check the West Wing Evidence Chest!'
            : 'Combine Prefix Pair + Secondary Pair on the Vault Dial.',
        ],
        inspected: false,
      }
    );

    if (hasWestWing) {
      documents.push({
        id: doc3Id,
        title: 'Master Override Seal (5th Digit)',
        docType: 'photo',
        x: -10.8,
        y: 0.9,
        z: -4.2,
        rotY: 0,
        parentContainerId: 'cont_safe',
        headline: `FINAL MASTER DIGIT: ${extraDigit}`,
        bodyLines: [
          `Append ${extraDigit} as the 5th tumbler digit.`,
          `Verify no sweeping trap alarms trigger on entry.`,
        ],
        inspected: false,
      });
    }

    // Also place an open floor clue inside East Secret Alcove
    if (hasEastSecret) {
      documents.push({
        id: 'doc_secret_alcove',
        title: 'Hidden Alcove Telemetry Plate',
        docType: 'telegram',
        x: 9.5,
        y: 1.0,
        z: -2.4,
        rotY: 0,
        parentContainerId: null,
        headline: `PREFIX CHECK: ${String(part1).padStart(2, '0')}`,
        bodyLines: [
          `Sanctum prefix verified at ${String(part1).padStart(2, '0')}.`,
          trapCount > 0 ? 'Pull the red Disarm Switch on the East Wall to drop Entrance Lasers!' : 'Safe route confirmed.',
        ],
        inspected: false,
      });
    }

    npcs.push({
      id: 'npc_1',
      name: npcAName,
      role: 'Watchman',
      x: 2.8,
      y: 0,
      z: 2.0,
      rotY: -0.75,
      coatColor: '#1E293B',
      accentColor: game.palette.accentHex,
      hatStyle: 'fedora',
      dialogueLines: [
        `The Desk Drawer hides the first ledger and ${game.artifactMotif}. Unlock the Cupboard for the Blueprint!`,
        hasEastSecret ? `Behind the hidden East Wall lies the Trap Disarm Switch and prefix verification.` : '',
      ].filter(Boolean),
      suspiciousNote: 'Hints at the hidden East Passage and Trap Disarm mechanism.',
      talked: false,
    });

    if (levelNumber >= 11) {
      npcs.push({
        id: 'npc_2',
        name: npcBName,
        role: 'Suspicious Appraiser',
        x: -8.6,
        y: 0,
        z: 1.4,
        rotY: 1.0,
        coatColor: '#3B1D26',
        accentColor: '#E06D7E',
        hatStyle: 'hood',
        dialogueLines: [
          `Careful near the sweeping beam! The Iron Chest behind me carries the final ${dialCount}-digit seal.`,
        ],
        suspiciousNote: `Spotted pacing near ${game.culpritMotif}'s contraband chest.`,
        talked: false,
      });
    }

    hint1 = `Open the Desk Drawer (${game.artifactMotif} + Ledger Formula: ${baseA} + ${multB}×3), then use the key on the Locked Cupboard.`;
    hint2 = `First two digits are ${String(part1).padStart(2, '0')}. Next two digits from the Vault Blueprint are ${String(part2).padStart(2, '0')}.${
      hasEastSecret ? ' Open the East Secret Passage to disarm the Vault Laser!' : ''
    }`;
    hint3 = `The complete ${dialCount}-digit Sanctum Mechanism code is ${solutionAnswer}.`;
  }

  // Ending epilogue unique to game & level
  const endingSummary =
    levelNumber === 50
      ? `MASTER MYSTERY CONCLUDED! Inside ${game.title}, you bypassed every trap, unmasked ${game.culpritMotif}, recovered the ${game.artifactMotif}, and sealed ZENZE’s supreme archive.`
      : `Chapter Cleared (${actLabel} · Level ${levelNumber}/50)! You unlocked the ${game.title} sanctum mechanism, secured the ${game.artifactMotif}, and advanced deeper into the mystery.`;

  const scene3d: Mystery3DSceneConfig = {
    biome: game.biome,
    worldTitle: `${game.title} — ${actLabel}`,
    storyHook: game.tagline,
    chapterObjective:
      levelNumber === 1
        ? `Open the Desk Drawer, collect ${game.artifactMotif}, unlock North Door, and solve the 3-Digit Tutorial Lock.`
        : `Search Desk & Cupboard, uncover the Secret Alcove, evade ${trapCount} trap(s), and crack the Vault Mechanism.`,
    endingSummary,
    musicProfile: game.musicProfile,
    theme: {
      wallHex: game.palette.wallHex,
      floorHex: game.palette.floorHex,
      ceilingHex: game.palette.ceilingHex,
      accentHex: game.palette.accentHex,
      fogHex: game.palette.fogHex,
      fogDensity: Math.min(0.055, 0.022 + levelNumber * 0.0005),
      ambientHex: game.palette.ambientHex,
      keyLightHex: game.palette.keyLightHex,
      floorPattern: game.floorPattern,
    },
    spawn: { x: 0, y: 1.65, z: 4.3, yaw: 0 },
    checkpoint: { x: 0, y: 1.65, z: -3.2 },
    rooms,
    walls,
    doors,
    secretPassages,
    containers,
    items,
    documents,
    npcs,
    switches,
    traps,
    landmarks,
    mechanism: {
      id: 'mech_vault',
      label: `${game.title.replace(/^\d+\.\s*/, '')} Mechanism Lock`,
      x: 0,
      y: 0,
      z: -11.5,
      rotY: 0,
      inputMode: mechanismMode,
      prompt: mechanismPrompt,
      dialCount,
      wordLength: mechanismMode === 'code_word' ? solutionAnswer.length : undefined,
      options: verdictOptions,
      solved: false,
    },
    exitPortal: {
      id: 'exit_sanctum',
      label: 'Sanctum Exit Portal',
      x: 0,
      y: 0,
      z: -15.35,
      rotY: 0,
      unlocked: false,
    },
  };

  const defaultHints: [string, string, string] = [hint1, hint2, hint3];
  const finalHints: [string, string, string] = [
    overrideHints?.[0]?.trim() || defaultHints[0],
    overrideHints?.[1]?.trim() || defaultHints[1],
    overrideHints?.[2]?.trim() || defaultHints[2],
  ];

  const missionSummary = `${actLabel} · ${rooms.length} 3D Rooms · ${containers.length} Containers · ${trapCount} Traps · ${secretPassages.length} Secret Passages`;

  const publicState: MysteryLevelPublicConfig = {
    gameId: game.id,
    gameSlug: game.slug,
    gameTitle: game.title,
    category: game.category,
    mechanic: game.mechanic,
    variantKey: game.variantKey,
    levelNumber,
    difficultyTier,
    promptTitle: `${game.title} · Level ${levelNumber} (${difficultyTier})`,
    promptText: `${game.tagline} ${scene3d.chapterObjective}`,
    rulesSummary: game.rulesSummary,
    scene3d,
    collectedItemIds: [],
    openedContainerIds: [],
    openedDoorIds: [],
    revealedSecretIds: [],
    inspectedDocIds: [],
    talkedNpcIds: [],
    toggledSwitchIds: [],
    disarmedTrapIds: [],
    mechanismSolved: false,
    trapHits: 0,
    hintsTotal: 3,
    hintsUsed: 0,
    hintsRevealed: [],
    attemptsUsed: 0,
    maxAttempts: levelNumber === 1 ? 12 : 10,
    estimatedTimeSec: levelNumber === 1 ? 90 : 180 + levelNumber * 4,
  };

  return {
    game,
    levelNumber,
    difficultyTier,
    missionSummary,
    solutionSummary: `${mechanismMode === 'suspect_verdict' ? 'Verdict' : 'Code'}: ${solutionAnswer}`,
    publicState,
    solution: {
      answer: solutionAnswer,
      mode: mechanismMode,
      hints: finalHints,
    },
    hints: finalHints,
    runtimeState: {
      collectedItemIds: [],
      openedContainerIds: [],
      openedDoorIds: [],
      revealedSecretIds: [],
      inspectedDocIds: [],
      talkedNpcIds: [],
      toggledSwitchIds: [],
      disarmedTrapIds: [],
      mechanismSolved: false,
      trapHits: 0,
      hintsUsed: 0,
      hintsRevealed: [],
    },
  };
}

// ==================== CONNECTED 5-LEVEL ASSIGNMENT (ONE SHUFFLED GAME PER DRESS) ====================

export function selectFiveShuffledMysteryLevels(params: {
  activeGameIds: number[];
  recentGameIds?: number[];
  levelOverridesByGame?: Map<number, Set<number>>;
}): ShuffledLevelAssignmentSlot[] {
  const pool =
    params.activeGameIds.length > 0
      ? [...params.activeGameIds]
      : MYSTERY_GAMES_CATALOG.map((g) => g.id);

  // Prefer games not recently assigned to other dresses in this customer's session
  const recentSet = new Set(params.recentGameIds || []);
  const freshPool = pool.filter((id) => !recentSet.has(id));
  const candidatePool = freshPool.length > 0 ? freshPool : pool;

  const pickedGameId =
    candidatePool[crypto.randomInt(0, candidatePool.length)] || MYSTERY_GAMES_CATALOG[0].id;
  const disabledSet = params.levelOverridesByGame?.get(pickedGameId) || new Set<number>();

  const pickFromRange = (minLvl: number, maxLvl: number, preferredFallback: number): number => {
    const enabled: number[] = [];
    for (let l = minLvl; l <= maxLvl; l++) {
      if (!disabledSet.has(l)) enabled.push(l);
    }
    if (enabled.length > 0) {
      return enabled[crypto.randomInt(0, enabled.length)];
    }
    for (let l = 1; l <= 50; l++) {
      if (!disabledSet.has(l)) return l;
    }
    return preferredFallback;
  };

  // Connected 5-level chapter arc from ONE randomly assigned 3D Mystery Game:
  // Slot 1: Easy L1 (Tutorial)
  // Slot 2: Hard L2..10
  // Slot 3: Very Hard L11..20
  // Slot 4: Extremely Hard L21..35
  // Slot 5: Brutal L36..49 or L50 Master Mystery (35% chance for L50 Grand Finale!)
  const slot5Level =
    !disabledSet.has(50) && crypto.randomInt(0, 100) < 35
      ? 50
      : pickFromRange(36, 50, 50);

  const chosenLevels = [
    !disabledSet.has(1) ? 1 : pickFromRange(1, 10, 1),
    pickFromRange(2, 10, 5),
    pickFromRange(11, 20, 15),
    pickFromRange(21, 35, 28),
    slot5Level,
  ];

  return chosenLevels.map((lvl, idx) => ({
    slotIndex: idx + 1,
    gameId: pickedGameId,
    levelNumber: lvl,
    difficultyTier: getLevelDifficultyTier(lvl),
  }));
}

// ==================== SERVER-SIDE INTERACTIVE 3D ACTIONS & HINTS ====================

export function applyMysteryHint(params: {
  levelData: GeneratedMysteryLevel;
  runtimeState: Record<string, unknown>;
}): {
  revealedNow: string | null;
  hintsUsed: number;
  hintsRevealed: string[];
  runtimeState: Record<string, unknown>;
  error?: string;
} {
  const prevRevealed = Array.isArray(params.runtimeState.hintsRevealed)
    ? (params.runtimeState.hintsRevealed as string[])
    : [];

  if (prevRevealed.length >= 3) {
    return {
      revealedNow: null,
      hintsUsed: prevRevealed.length,
      hintsRevealed: prevRevealed,
      runtimeState: params.runtimeState,
      error: 'All 3 free progressive hints have already been revealed for this chapter.',
    };
  }

  const nextIndex = prevRevealed.length;
  const nextHint = params.levelData.hints[nextIndex] || params.levelData.hints[0];
  const nextRevealed = [...prevRevealed, nextHint];
  return {
    revealedNow: nextHint,
    hintsUsed: nextRevealed.length,
    hintsRevealed: nextRevealed,
    runtimeState: {
      ...params.runtimeState,
      hintsUsed: nextRevealed.length,
      hintsRevealed: nextRevealed,
    },
  };
}

function asStringSet(val: unknown): Set<string> {
  return new Set(Array.isArray(val) ? val.map((v) => String(v)) : []);
}

export function applyMysteryInteractiveAction(params: {
  levelData: GeneratedMysteryLevel;
  runtimeState: Record<string, unknown>;
  action: string;
  payload: Record<string, unknown>;
}): {
  ok: boolean;
  solved: boolean;
  feedback: string;
  runtimeState: Record<string, unknown>;
  error?: string;
} {
  const scene = params.levelData.publicState.scene3d!;
  const collected = asStringSet(params.runtimeState.collectedItemIds);
  const openedContainers = asStringSet(params.runtimeState.openedContainerIds);
  const openedDoors = asStringSet(params.runtimeState.openedDoorIds);
  const revealedSecrets = asStringSet(params.runtimeState.revealedSecretIds);
  const inspectedDocs = asStringSet(params.runtimeState.inspectedDocIds);
  const talkedNpcs = asStringSet(params.runtimeState.talkedNpcIds);
  const toggledSwitches = asStringSet(params.runtimeState.toggledSwitchIds);
  const disarmedTraps = asStringSet(params.runtimeState.disarmedTrapIds);
  const mechanismSolved = Boolean(params.runtimeState.mechanismSolved);
  let trapHits = Number(params.runtimeState.trapHits || 0);

  const act = String(params.action || '').trim();
  const p = params.payload || {};
  let feedback = 'Updated exploration state.';

  if (act === 'pickup_item') {
    const itemId = String(p.itemId || '');
    const spec = scene.items.find((i) => i.id === itemId);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Item not found.' };
    if (spec.parentContainerId && !openedContainers.has(spec.parentContainerId)) {
      return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Open its drawer or cupboard first!' };
    }
    collected.add(itemId);
    feedback = `Picked up ${spec.label}.`;
  } else if (act === 'open_container') {
    const cid = String(p.containerId || '');
    const spec = scene.containers.find((c) => c.id === cid);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Container not found.' };
    if (spec.lockedByItemId && !collected.has(spec.lockedByItemId)) {
      return {
        ok: false,
        solved: false,
        feedback: '',
        runtimeState: params.runtimeState,
        error: `Locked! Requires ${spec.lockedByItemLabel || 'Key'}.`,
      };
    }
    openedContainers.add(cid);
    feedback = `Opened ${spec.label}.`;
  } else if (act === 'open_door') {
    const did = String(p.doorId || '');
    const spec = scene.doors.find((d) => d.id === did);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Door not found.' };
    if (spec.lockedByMechanism && !mechanismSolved) {
      return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Locked by Vault Mechanism.' };
    }
    if (spec.lockedBySwitchId && !toggledSwitches.has(spec.lockedBySwitchId)) {
      return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Door requires activating a wall switch.' };
    }
    if (spec.lockedByItemId && !collected.has(spec.lockedByItemId)) {
      return {
        ok: false,
        solved: false,
        feedback: '',
        runtimeState: params.runtimeState,
        error: `Door is locked! Requires ${spec.lockedByItemLabel || 'Key'}.`,
      };
    }
    openedDoors.add(did);
    feedback = `Unlocked & opened ${spec.label}.`;
  } else if (act === 'reveal_secret') {
    const sid = String(p.secretId || '');
    const spec = scene.secretPassages.find((s) => s.id === sid);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Secret passage not found.' };
    if (spec.triggerSwitchId && !toggledSwitches.has(spec.triggerSwitchId)) {
      return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: spec.clueText };
    }
    revealedSecrets.add(sid);
    feedback = `Revealed ${spec.label}!`;
  } else if (act === 'inspect_doc') {
    const docId = String(p.docId || '');
    const spec = scene.documents.find((d) => d.id === docId);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Document not found.' };
    if (spec.parentContainerId && !openedContainers.has(spec.parentContainerId)) {
      return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Open its container first!' };
    }
    inspectedDocs.add(docId);
    feedback = `Inspected ${spec.title}.`;
  } else if (act === 'talk_npc') {
    const npcId = String(p.npcId || '');
    const spec = scene.npcs.find((n) => n.id === npcId);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Witness not found.' };
    talkedNpcs.add(npcId);
    feedback = `Spoke with ${spec.name}.`;
  } else if (act === 'toggle_switch') {
    const swId = String(p.switchId || '');
    const spec = scene.switches.find((s) => s.id === swId);
    if (!spec) return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Switch not found.' };
    toggledSwitches.add(swId);
    if (spec.disarmsTrapId) disarmedTraps.add(spec.disarmsTrapId);
    if (spec.revealsSecretId) revealedSecrets.add(spec.revealsSecretId);
    feedback = `Activated ${spec.label}!`;
  } else if (act === 'trap_hit') {
    trapHits += 1;
    feedback = 'Triggered security trap — returned to safe wing checkpoint.';
  } else {
    return { ok: false, solved: false, feedback: '', runtimeState: params.runtimeState, error: 'Unknown 3D interaction.' };
  }

  return {
    ok: true,
    solved: false,
    feedback,
    runtimeState: {
      ...params.runtimeState,
      collectedItemIds: Array.from(collected),
      openedContainerIds: Array.from(openedContainers),
      openedDoorIds: Array.from(openedDoors),
      revealedSecretIds: Array.from(revealedSecrets),
      inspectedDocIds: Array.from(inspectedDocs),
      talkedNpcIds: Array.from(talkedNpcs),
      toggledSwitchIds: Array.from(toggledSwitches),
      disarmedTrapIds: Array.from(disarmedTraps),
      trapHits,
    },
  };
}

export function evaluateMysterySubmission(params: {
  levelData: GeneratedMysteryLevel;
  runtimeState: Record<string, unknown>;
  body: Record<string, unknown>;
}): {
  passed: boolean;
  mechanismUnlocked?: boolean;
  summary: string;
  feedback: string;
  runtimeState: Record<string, unknown>;
} {
  const phase = String(params.body.phase || 'mechanism');
  const expected = String(params.levelData.solution.answer || '').trim().toUpperCase();
  const mode = String(params.levelData.solution.mode || 'code_digits');

  if (phase === 'complete_exit') {
    if (!params.runtimeState.mechanismSolved) {
      return {
        passed: false,
        summary: '',
        feedback: 'Solve the Sanctum Mechanism Lock before entering the Exit Portal.',
        runtimeState: params.runtimeState,
      };
    }
    return {
      passed: true,
      mechanismUnlocked: true,
      summary: params.levelData.publicState.scene3d?.endingSummary || 'Chapter Completed!',
      feedback: params.levelData.publicState.scene3d?.endingSummary || 'Chapter Completed!',
      runtimeState: { ...params.runtimeState },
    };
  }

  const submittedRaw = String(
    params.body.answer || params.body.selectedOptionId || params.body.code || ''
  )
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  const expectedNorm = expected.replace(/\s+/g, '');
  if (!submittedRaw) {
    return {
      passed: false,
      summary: '',
      feedback: mode === 'suspect_verdict' ? 'Select a suspect before submitting.' : 'Enter your solution code.',
      runtimeState: params.runtimeState,
    };
  }

  if (submittedRaw === expectedNorm) {
    return {
      passed: false,
      mechanismUnlocked: true,
      summary: '',
      feedback: 'Mechanism Unlocked! Proceed into the glowing green Exit Portal to complete this chapter.',
      runtimeState: {
        ...params.runtimeState,
        mechanismSolved: true,
      },
    };
  }

  return {
    passed: false,
    summary: '',
    feedback: 'Incorrect combination or verdict. Inspect documents, open chests, and question witnesses carefully.',
    runtimeState: params.runtimeState,
  };
}
