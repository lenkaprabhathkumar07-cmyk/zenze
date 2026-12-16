import type {
  Mystery3DFloorPattern,
  Mystery3DMusicProfile,
  MysteryDifficultyTier,
  MysteryMechanicType,
  MysteryWorldBiome,
} from './types';

export type MysteryMechanicFamily = MysteryMechanicType;

export interface MysteryGameDefinition {
  id: number;
  slug: string;
  title: string;
  category: string;
  mechanic: MysteryMechanicType;
  variantKey: string;
  biome: MysteryWorldBiome;
  landmarkType:
    | 'chandelier'
    | 'fountain'
    | 'sarcophagus'
    | 'turbine'
    | 'clock_pendulum'
    | 'telescope'
    | 'alembic'
    | 'train_berth'
    | 'vault_wheel'
    | 'masquerade_mirror';
  musicProfile: Mystery3DMusicProfile;
  floorPattern: Mystery3DFloorPattern;
  palette: {
    wallHex: string;
    floorHex: string;
    ceilingHex: string;
    accentHex: string;
    fogHex: string;
    ambientHex: string;
    keyLightHex: string;
  };
  tagline: string;
  rulesSummary: string;
  npcCast: [string, string, string];
  artifactMotif: string;
  culpritMotif: string;
  totalLevels: 50;
}

export const MYSTERY_MECHANIC_LABELS: Record<MysteryMechanicType, string> = {
  cipher_decode: 'Cryptex & Cipher Chambers',
  code_cracker: 'Vault & Tumbler Locks',
  grid_puzzle: 'Relay & Lever Switches',
  logic_deduction: 'Witness & Dossier Wing',
  mines_deduction: 'Laser & Trap Gauntlet',
  sequence_vault: 'Clockwork & Sequence Core',
  truth_tribunal: 'Suspect Interrogation',
  path_pattern: 'Secret Passage & Relic Trail',
};

export const MYSTERY_BIOME_LABELS: Record<MysteryWorldBiome, string> = {
  manor: 'Couture Manor & Gallery',
  submarine: 'Deep-Sea Bathysphere',
  tomb: 'Sunken Sandstone Tomb',
  station: 'Orbital Observatory Ring',
  train: 'Midnight Sleeper Express',
  clocktower: 'Brass Clocktower Belfry',
  apothecary: 'Alchemist Apothecary Wing',
  catacomb: 'Candlelit Stone Catacombs',
  palazzo: 'Venetian Masquerade Palazzo',
  conservatory: 'Moonlit Glass Conservatory',
};

const BIOME_DEFAULTS: Record<
  MysteryWorldBiome,
  {
    landmarkType: MysteryGameDefinition['landmarkType'];
    musicProfile: Mystery3DMusicProfile;
    floorPattern: Mystery3DFloorPattern;
    wallHex: string;
    floorHex: string;
    ceilingHex: string;
    accentHex: string;
    fogHex: string;
    ambientHex: string;
    keyLightHex: string;
  }
> = {
  manor: {
    landmarkType: 'chandelier',
    musicProfile: 'manor',
    floorPattern: 'wood',
    wallHex: '#251D1B',
    floorHex: '#3A2820',
    ceilingHex: '#181312',
    accentHex: '#D8BA73',
    fogHex: '#130F0E',
    ambientHex: '#6E5A4C',
    keyLightHex: '#FFE2B3',
  },
  submarine: {
    landmarkType: 'turbine',
    musicProfile: 'nautical',
    floorPattern: 'steel',
    wallHex: '#192630',
    floorHex: '#1D2932',
    ceilingHex: '#111A21',
    accentHex: '#38BDF8',
    fogHex: '#0C161D',
    ambientHex: '#436478',
    keyLightHex: '#BAE6FD',
  },
  tomb: {
    landmarkType: 'sarcophagus',
    musicProfile: 'ancient',
    floorPattern: 'sandstone',
    wallHex: '#3B2F21',
    floorHex: '#4F3E2A',
    ceilingHex: '#241C14',
    accentHex: '#EAB308',
    fogHex: '#1C140C',
    ambientHex: '#7A6345',
    keyLightHex: '#FDE68A',
  },
  station: {
    landmarkType: 'telescope',
    musicProfile: 'scifi',
    floorPattern: 'tile',
    wallHex: '#1B1F2B',
    floorHex: '#222836',
    ceilingHex: '#12151F',
    accentHex: '#22D3EE',
    fogHex: '#0B0F19',
    ambientHex: '#4B5E82',
    keyLightHex: '#E0F2FE',
  },
  train: {
    landmarkType: 'train_berth',
    musicProfile: 'clockwork',
    floorPattern: 'wood',
    wallHex: '#2B1A1E',
    floorHex: '#442429',
    ceilingHex: '#1C1013',
    accentHex: '#F59E0B',
    fogHex: '#160C0E',
    ambientHex: '#734B4F',
    keyLightHex: '#FDE68A',
  },
  clocktower: {
    landmarkType: 'clock_pendulum',
    musicProfile: 'clockwork',
    floorPattern: 'stone',
    wallHex: '#262320',
    floorHex: '#332E29',
    ceilingHex: '#171513',
    accentHex: '#D97706',
    fogHex: '#12100E',
    ambientHex: '#695C4C',
    keyLightHex: '#FED7AA',
  },
  apothecary: {
    landmarkType: 'alembic',
    musicProfile: 'ancient',
    floorPattern: 'tile',
    wallHex: '#1B2822',
    floorHex: '#27382F',
    ceilingHex: '#111A16',
    accentHex: '#34D399',
    fogHex: '#0C1712',
    ambientHex: '#476E5A',
    keyLightHex: '#A7F3D0',
  },
  catacomb: {
    landmarkType: 'vault_wheel',
    musicProfile: 'ancient',
    floorPattern: 'stone',
    wallHex: '#26272B',
    floorHex: '#313237',
    ceilingHex: '#16171A',
    accentHex: '#F87171',
    fogHex: '#101114',
    ambientHex: '#595962',
    keyLightHex: '#FECACA',
  },
  palazzo: {
    landmarkType: 'masquerade_mirror',
    musicProfile: 'manor',
    floorPattern: 'marble',
    wallHex: '#2B1B28',
    floorHex: '#3E2D3A',
    ceilingHex: '#1A1118',
    accentHex: '#F472B6',
    fogHex: '#150B14',
    ambientHex: '#6E4C67',
    keyLightHex: '#FBCFE8',
  },
  conservatory: {
    landmarkType: 'fountain',
    musicProfile: 'manor',
    floorPattern: 'marble',
    wallHex: '#1C2926',
    floorHex: '#2A3B36',
    ceilingHex: '#111B18',
    accentHex: '#6EE7B7',
    fogHex: '#0D1714',
    ambientHex: '#4E7065',
    keyLightHex: '#D1FAE5',
  },
};

function makeGame(input: {
  id: number;
  slug: string;
  title: string;
  category: string;
  mechanic: MysteryMechanicType;
  variantKey: string;
  biome: MysteryWorldBiome;
  accentHex?: string;
  wallHex?: string;
  tagline: string;
  rulesSummary: string;
  npcCast: [string, string, string];
  artifactMotif: string;
  culpritMotif: string;
}): MysteryGameDefinition {
  const base = BIOME_DEFAULTS[input.biome];
  return {
    id: input.id,
    slug: input.slug,
    title: input.title,
    category: input.category,
    mechanic: input.mechanic,
    variantKey: input.variantKey,
    biome: input.biome,
    landmarkType: base.landmarkType,
    musicProfile: base.musicProfile,
    floorPattern: base.floorPattern,
    palette: {
      wallHex: input.wallHex || base.wallHex,
      floorHex: base.floorHex,
      ceilingHex: base.ceilingHex,
      accentHex: input.accentHex || base.accentHex,
      fogHex: base.fogHex,
      ambientHex: base.ambientHex,
      keyLightHex: base.keyLightHex,
    },
    tagline: input.tagline,
    rulesSummary: input.rulesSummary,
    npcCast: input.npcCast,
    artifactMotif: input.artifactMotif,
    culpritMotif: input.culpritMotif,
    totalLevels: 50,
  };
}

export const MYSTERY_GAMES_CATALOG: MysteryGameDefinition[] = [
  // 01..05: Couture Manor & Vault Mystery Series
  makeGame({
    id: 1,
    slug: 'velvet-atelier-vault',
    title: '01. The Velvet Atelier Vault',
    category: 'Manor Heist',
    mechanic: 'code_cracker',
    variantKey: 'atelier_vault_3d',
    biome: 'manor',
    accentHex: '#D8BA73',
    tagline: 'Explore the candlelit Parisian couture wing to recover the stolen Ruby Thread.',
    rulesSummary:
      'Walk through the atelier chambers, search drawers & cupboards for keys, inspect pattern blueprints, slide open the hidden bookcase, dodge security lasers, and crack the Vault Dial.',
    npcCast: ['Madame Mireille', 'Julian Vane', 'Clara Moreau'],
    artifactMotif: 'Crimson Silk Seal',
    culpritMotif: 'the Midnight Seamster',
  }),
  makeGame({
    id: 2,
    slug: 'obsidian-drawing-room',
    title: '02. Obsidian Drawing Room',
    category: 'Cryptogram Wing',
    mechanic: 'cipher_decode',
    variantKey: 'caesar_manor_3d',
    biome: 'manor',
    wallHex: '#1F1B24',
    accentHex: '#E06D7E',
    tagline: 'Decode letter-shifted ciphers hidden inside antique parlor desks.',
    rulesSummary:
      'Open parlor cupboards, examine cipher portraits on the walls, question the butler, and enter the decoded keyword at the Brass Cryptex.',
    npcCast: ['Butler Ashford', 'Lady Evelyn', 'Inspector Reid'],
    artifactMotif: 'Onyx Wax Signet',
    culpritMotif: 'the Forged Heir',
  }),
  makeGame({
    id: 3,
    slug: 'crimson-gallery-heist',
    title: '03. The Crimson Gallery Heist',
    category: 'Sensor Gauntlet',
    mechanic: 'mines_deduction',
    variantKey: 'gallery_laser_3d',
    biome: 'manor',
    wallHex: '#2D171B',
    accentHex: '#F43F5E',
    tagline: 'Outmaneuver armed gallery lasers and isolate the true frame thief.',
    rulesSummary:
      'Time your footsteps past sweeping gallery beams, locate wall disarmament levers behind portraits, and unlock the vault easel.',
    npcCast: ['Curator Valen', 'Sora Vance', 'Guard Kestrel'],
    artifactMotif: 'Gilded Canvas Key',
    culpritMotif: 'the Phantom Appraiser',
  }),
  makeGame({
    id: 4,
    slug: 'silk-library-secret',
    title: '04. Secret of the Silk Library',
    category: 'Secret Passages',
    mechanic: 'path_pattern',
    variantKey: 'library_passage_3d',
    biome: 'manor',
    wallHex: '#262018',
    accentHex: '#FBBF24',
    tagline: 'Reveal sliding mahogany bookcases leading into the founder’s sub-vault.',
    rulesSummary:
      'Collect brass library keys from locked study desks, read chronology ledgers, pull hidden wall sconces, and enter the hidden sanctum.',
    npcCast: ['Archivist Corinne', 'Prof. Beaumont', 'Nadia Holt'],
    artifactMotif: 'Ivory Folio Emblem',
    culpritMotif: 'the Ink Smuggler',
  }),
  makeGame({
    id: 5,
    slug: 'grand-staircase-alibi',
    title: '05. Grand Staircase Alibi',
    category: 'Suspect Tribunal',
    mechanic: 'truth_tribunal',
    variantKey: 'staircase_tribunal_3d',
    biome: 'manor',
    wallHex: '#202229',
    accentHex: '#C084FC',
    tagline: 'Cross-examine three house guests whose alibis clash against physical evidence.',
    rulesSummary:
      'Question every 3D guest in person, inspect torn coat receipts in drawers, find the secret alcove, and accuse the sole liar.',
    npcCast: ['Countess Solis', 'Dorian Blake', 'Chef Gaston'],
    artifactMotif: 'Silver Cameo Brooch',
    culpritMotif: 'the Masquerade Thief',
  }),

  // 06..10: Deep-Sea Bathysphere & Abyssal Labs
  makeGame({
    id: 6,
    slug: 'abyssal-bathysphere-9',
    title: '06. Abyssal Bathysphere 9',
    category: 'Deep-Sea Vault',
    mechanic: 'code_cracker',
    variantKey: 'abyssal_code_3d',
    biome: 'submarine',
    accentHex: '#38BDF8',
    tagline: 'Restore bulkhead pressure locks 4,000 meters beneath the Atlantic trench.',
    rulesSummary:
      'Search riveted crew lockers, turn pressure valves, read sonar logs, avoid arc traps, and input the ballast override code.',
    npcCast: ['Captain Hale', 'Dr. Linnea', 'Sonar Tech Vance'],
    artifactMotif: 'Titanium Hydro Key',
    culpritMotif: 'the Saboteur Diver',
  }),
  makeGame({
    id: 7,
    slug: 'sunken-turbine-deck',
    title: '07. Sunken Turbine Deck',
    category: 'Relay Matrix',
    mechanic: 'grid_puzzle',
    variantKey: 'turbine_switch_3d',
    biome: 'submarine',
    wallHex: '#18242C',
    accentHex: '#06B6D4',
    tagline: 'Synchronize watertight bulkhead valves before flooded corridors seal shut.',
    rulesSummary:
      'Explore engine compartments, pick up turbine fuse keys, activate wall valves in the exact order noted on blueprints, and escape.',
    npcCast: ['Chief Engineer Orlov', 'Mate Kira', 'Lt. Mercer'],
    artifactMotif: 'Copper Valve Core',
    culpritMotif: 'the Bilge Ghost',
  }),
  makeGame({
    id: 8,
    slug: 'sonar-cipher-hull',
    title: '08. Sonar Cipher Hull',
    category: 'Naval Cryptogram',
    mechanic: 'cipher_decode',
    variantKey: 'sonar_morse_3d',
    biome: 'submarine',
    wallHex: '#171E2E',
    accentHex: '#818CF8',
    tagline: 'Translate hydrophone Morse dispatches echoed off the hull plates.',
    rulesSummary:
      'Check chart drawers for keycards, open the captain’s cupboard, inspect intercepted Morse strips, and unlock the radio hatch.',
    npcCast: ['Comms Officer Pike', 'Navigator Yves', 'Diver Mara'],
    artifactMotif: 'Quartz Beacon',
    culpritMotif: 'the Rogue Operator',
  }),
  makeGame({
    id: 9,
    slug: 'nautilus-archive-bay',
    title: '09. Nautilus Archive Bay',
    category: 'Underwater Mystery',
    mechanic: 'logic_deduction',
    variantKey: 'nautilus_dossier_3d',
    biome: 'submarine',
    wallHex: '#16282A',
    accentHex: '#2DD4BF',
    tagline: 'Cross-check dive suit lockers to prove who raided the pearl specimen safe.',
    rulesSummary:
      'Inspect watertight chests, talk to the marine team, deduce the tampered lock combination, and open the decompression portal.',
    npcCast: ['Biologist Aria', 'Quartermaster Cole', 'Medic Flynn'],
    artifactMotif: 'Abyssal Pearl',
    culpritMotif: 'the Treasure Smuggler',
  }),
  makeGame({
    id: 10,
    slug: 'trench-reactor-gauntlet',
    title: '10. Trench Reactor Gauntlet',
    category: 'Sensor Sweep',
    mechanic: 'mines_deduction',
    variantKey: 'trench_trap_3d',
    biome: 'submarine',
    wallHex: '#221C29',
    accentHex: '#FB7185',
    tagline: 'Bypass thermal steam vents and electrified grates in the deep sea core.',
    rulesSummary:
      'Dodge rhythmic reactor hazards, pull coolant levers behind hidden bulkheads, and shut down the lockdown.',
    npcCast: ['Reactor Lead Jett', 'Technician Maya', 'Skipper Drake'],
    artifactMotif: 'Cobalt Coolant Rod',
    culpritMotif: 'the Core Saboteur',
  }),

  // 11..15: Sunken Sandstone Tomb & Pharaoh Chambers
  makeGame({
    id: 11,
    slug: 'pharaohs-amber-chamber',
    title: '11. Pharaoh’s Amber Chamber',
    category: 'Ancient Tomb',
    mechanic: 'sequence_vault',
    variantKey: 'amber_tomb_3d',
    biome: 'tomb',
    accentHex: '#EAB308',
    tagline: 'Explore torch-lit sandstone halls to align the sun-dial obelisk locks.',
    rulesSummary:
      'Search carved stone chests, inspect hieroglyphic tablets, uncover false brick walls, evade swinging pendulum blades, and solve the Sun Seal.',
    npcCast: ['Excavator Tariq', 'Dr. Amira', 'Guide Rashid'],
    artifactMotif: 'Golden Scarab Key',
    culpritMotif: 'the Tomb Raider',
  }),
  makeGame({
    id: 12,
    slug: 'scarab-vault-inscription',
    title: '12. Scarab Vault Inscription',
    category: 'Hieroglyph Cipher',
    mechanic: 'cipher_decode',
    variantKey: 'scarab_cipher_3d',
    biome: 'tomb',
    wallHex: '#42301F',
    accentHex: '#F59E0B',
    tagline: 'Break mirror-glyph cartouches carved inside the lower burial antechamber.',
    rulesSummary:
      'Open relic urn cupboards, transcribe cartouche photographs, consult the archaeologist, and enter the sacred passphrase.',
    npcCast: ['Epigrapher Layla', 'Patron Khalid', 'Watchman Sami'],
    artifactMotif: 'Lapis Cartouche',
    culpritMotif: 'the Relic Forger',
  }),
  makeGame({
    id: 13,
    slug: 'sands-of-anubis-gauntlet',
    title: '13. Sands of Anubis Gauntlet',
    category: 'Pendulum Traps',
    mechanic: 'mines_deduction',
    variantKey: 'anubis_trap_3d',
    biome: 'tomb',
    wallHex: '#332419',
    accentHex: '#EF4444',
    tagline: 'Weave beneath bronze pendulum axes guarding the sarcophagus chamber.',
    rulesSummary:
      'Slip past timed blade traps, twist hidden wall scarab runes to expose secret sandstone corridors, and open the exit gate.',
    npcCast: ['Curator Nadia', 'Surveyor Omar', 'Scholar Bennett'],
    artifactMotif: 'Obsidian Ankh',
    culpritMotif: 'the Cursed Collector',
  }),
  makeGame({
    id: 14,
    slug: 'valley-of-mirrors-tomb',
    title: '14. Valley of Mirrors Tomb',
    category: 'Reflection Puzzle',
    mechanic: 'grid_puzzle',
    variantKey: 'mirror_rune_3d',
    biome: 'tomb',
    wallHex: '#382E25',
    accentHex: '#FDE047',
    tagline: 'Activate ancient sandstone rune pillars to redirect sunlight across the crypt.',
    rulesSummary:
      'Collect jade seals from sunken drawers, toggle rune pillars matching mural diagrams, and unseal the pyramid sanctum.',
    npcCast: ['Historian Zayd', 'Artisan Farah', 'Captain Lennox'],
    artifactMotif: 'Sunbeam Prism',
    culpritMotif: 'the Shadow Thief',
  }),
  makeGame({
    id: 15,
    slug: 'curse-of-the-scribe',
    title: '15. Curse of the Royal Scribe',
    category: 'Ancient Tribunal',
    mechanic: 'truth_tribunal',
    variantKey: 'scribe_verdict_3d',
    biome: 'tomb',
    wallHex: '#2F251C',
    accentHex: '#FB923C',
    tagline: 'Uncover which expedition member swapped the royal papyrus scroll.',
    rulesSummary:
      'Question suspects beside the sarcophagus, inspect ledger papyri in locked chests, and enter the true culprit verdict.',
    npcCast: ['Scribe Hassan', 'Restorer Chloe', 'Patron Vikram'],
    artifactMotif: 'Papyrus Cylinder',
    culpritMotif: 'the Scroll Swapper',
  }),

  // 16..20: Orbital Observatory Station Ring
  makeGame({
    id: 16,
    slug: 'orbital-observatory-7',
    title: '16. Orbital Observatory 7',
    category: 'Sci-Fi Mystery',
    mechanic: 'code_cracker',
    variantKey: 'orbital_pin_3d',
    biome: 'station',
    accentHex: '#22D3EE',
    tagline: 'Restore airlock telemetry aboard an abandoned high-orbit star observatory.',
    rulesSummary:
      'Inspect zero-g desk drawers, pick up security keycards, examine star-chart tablets, evade plasma beams, and override the airlock dial.',
    npcCast: ['Commander Reyes', 'Astrophysicist Lin', 'AI Node Vesper'],
    artifactMotif: 'Quantum Keycard',
    culpritMotif: 'the Rogue Flight Officer',
  }),
  makeGame({
    id: 17,
    slug: 'zenith-starlight-cipher',
    title: '17. Zenith Starlight Cipher',
    category: 'Telemetry Code',
    mechanic: 'cipher_decode',
    variantKey: 'starlight_vigenere_3d',
    biome: 'station',
    wallHex: '#181B2C',
    accentHex: '#A78BFA',
    tagline: 'Decrypt deep-space beacon logs locked inside the observatory telescope dome.',
    rulesSummary:
      'Open lab cabinets, scan encrypted starlight readouts, align dome switches, and transmit the unlock key.',
    npcCast: ['Optics Lead Mara', 'Telemetry Tech Sato', 'Pilot Thorne'],
    artifactMotif: 'Pulsar Core',
    culpritMotif: 'the Signal Hijacker',
  }),
  makeGame({
    id: 18,
    slug: 'cryo-corridor-breach',
    title: '18. Cryo Corridor Breach',
    category: 'Security Matrix',
    mechanic: 'grid_puzzle',
    variantKey: 'cryo_relay_3d',
    biome: 'station',
    wallHex: '#152232',
    accentHex: '#38BDF8',
    tagline: 'Isolate malfunctioning plasma relays along the orbital research ring.',
    rulesSummary:
      'Collect passkeys from cryo lockers, flip wall power switches in blueprint sequence, reveal service ducts, and open the shuttle dock.',
    npcCast: ['Cryo Lead Petrov', 'Medic Elena', 'Engineer Kael'],
    artifactMotif: 'Cryo Seal Module',
    culpritMotif: 'the Stowaway Hacker',
  }),
  makeGame({
    id: 19,
    slug: 'lunar-eclipse-dossier',
    title: '19. Lunar Eclipse Dossier',
    category: 'Station Deduction',
    mechanic: 'logic_deduction',
    variantKey: 'lunar_log_3d',
    biome: 'station',
    wallHex: '#1E1D2D',
    accentHex: '#60A5FA',
    tagline: 'Audit crew boarding logs to expose who tampered with the telescope array.',
    rulesSummary:
      'Compare crew keycard logs, talk to witnesses beneath the dome telescope, and unlock the command bridge.',
    npcCast: ['Director Vance', 'Analyst Priya', 'Guard Mercer'],
    artifactMotif: 'Eclipse Lens Filter',
    culpritMotif: 'the Corporate Spy',
  }),
  makeGame({
    id: 20,
    slug: 'singularity-laser-core',
    title: '20. Singularity Laser Core',
    category: 'High-Orbit Trap',
    mechanic: 'mines_deduction',
    variantKey: 'singularity_laser_3d',
    biome: 'station',
    wallHex: '#1B1526',
    accentHex: '#F472B6',
    tagline: 'Thread through sweeping containment lasers protecting the singularity core.',
    rulesSummary:
      'Slip past sweeping defense lasers, trigger hidden wall bulkheads, recover diagnostic data, and neutralize the core lock.',
    npcCast: ['Physicist Solaris', 'Officer Rourke', 'Cadet Jin'],
    artifactMotif: 'Antimatter Token',
    culpritMotif: 'the Defector Scientist',
  }),

  // 21..25: Midnight Sleeper Express Train
  makeGame({
    id: 21,
    slug: 'midnight-orient-sleeper',
    title: '21. Midnight Sleeper Express',
    category: 'Train Mystery',
    mechanic: 'logic_deduction',
    variantKey: 'express_berth_3d',
    biome: 'train',
    accentHex: '#F59E0B',
    tagline: 'Investigate mahogany sleeper cars aboard a snowbound alpine express.',
    rulesSummary:
      'Search velvet berth drawers, unlock dining cupboards, read conductor telegrams, question passengers, and identify the jewel thief.',
    npcCast: ['Conductor Moreau', 'Baroness Ilyana', 'Reporter Finch'],
    artifactMotif: 'Brass Berth Key',
    culpritMotif: 'the Cabin Phantom',
  }),
  makeGame({
    id: 22,
    slug: 'velvet-dining-car-cipher',
    title: '22. Velvet Dining Car Cipher',
    category: 'Telegram Code',
    mechanic: 'cipher_decode',
    variantKey: 'rail_cipher_3d',
    biome: 'train',
    wallHex: '#2F191E',
    accentHex: '#FB7185',
    tagline: 'Crack railway telegraph intercepts hidden inside brass menu cases.',
    rulesSummary:
      'Pick up luggage keys, open hidden wall panels between cabins, decode the station telegram, and unlatch the caboose vault.',
    npcCast: ['Steward Henri', 'Opera Star Camille', 'Major Thorne'],
    artifactMotif: 'Silver Whistle Key',
    culpritMotif: 'the Counterfeit Courier',
  }),
  makeGame({
    id: 23,
    slug: 'locomotive-valve-heist',
    title: '23. Locomotive Valve Heist',
    category: 'Steam Mechanics',
    mechanic: 'grid_puzzle',
    variantKey: 'steam_valve_3d',
    biome: 'train',
    wallHex: '#251D1B',
    accentHex: '#F97316',
    tagline: 'Re-route boiler steam valves while dodging pressurized steam floor jets.',
    rulesSummary:
      'Grab engineer wrenches from tool chests, pull brake levers behind secret luggage walls, and unlock the engine room.',
    npcCast: ['Driver Kowalski', 'Fireman Tomas', 'Inspector Gray'],
    artifactMotif: 'Iron Throttle Key',
    culpritMotif: 'the Track Saboteur',
  }),
  makeGame({
    id: 24,
    slug: 'alpine-baggage-vault',
    title: '24. Alpine Baggage Vault',
    category: 'Safe Cracker',
    mechanic: 'code_cracker',
    variantKey: 'baggage_safe_3d',
    biome: 'train',
    wallHex: '#281F23',
    accentHex: '#FBBF24',
    tagline: 'Break into the armored baggage car strongbox before the border crossing.',
    rulesSummary:
      'Inspect customs manifests, collect trunk keys, bypass tripwire traps, and dial the armored strongbox PIN.',
    npcCast: ['Clerk Armand', 'Duchess Nadia', 'Courier Bell'],
    artifactMotif: 'Customs Wax Seal',
    culpritMotif: 'the Diplomatic Smuggler',
  }),
  makeGame({
    id: 25,
    slug: 'car-13-disappearance',
    title: '25. Vanishing of Car 13',
    category: 'Noir Alibi',
    mechanic: 'truth_tribunal',
    variantKey: 'car13_tribunal_3d',
    biome: 'train',
    wallHex: '#1F181D',
    accentHex: '#E879F9',
    tagline: 'Solve a locked-compartment disappearance while the train hurtles through fog.',
    rulesSummary:
      'Compare three witness testimonies with compartment footprints & ticket stubs, open the secret vestibule, and name the culprit.',
    npcCast: ['Magician Lucian', 'Heiress Vivian', 'Detective Shaw'],
    artifactMotif: 'Punched Gold Ticket',
    culpritMotif: 'the Illusionist Accomplice',
  }),

  // 26..30: Brass Clocktower Belfry
  makeGame({
    id: 26,
    slug: 'grand-belfry-chronometer',
    title: '26. Grand Belfry Chronometer',
    category: 'Clockwork Vault',
    mechanic: 'sequence_vault',
    variantKey: 'belfry_sequence_3d',
    biome: 'clocktower',
    accentHex: '#D97706',
    tagline: 'Climb inside a towering brass clockwork mechanism frozen at 11:59 PM.',
    rulesSummary:
      'Collect missing bronze gearwheels from watchmaker drawers, dodge swinging pendulums, align chimes, and restart the Great Bell.',
    npcCast: ['Horologist Bram', 'Apprentice Clara', 'Bellringer Hugo'],
    artifactMotif: 'Chronometer Cog',
    culpritMotif: 'the Timekeeper Rogue',
  }),
  makeGame({
    id: 27,
    slug: 'pendulum-shaft-escape',
    title: '27. Pendulum Shaft Escape',
    category: 'Mechanical Traps',
    mechanic: 'mines_deduction',
    variantKey: 'pendulum_gauntlet_3d',
    biome: 'clocktower',
    wallHex: '#2C251E',
    accentHex: '#EF4444',
    tagline: 'Traverse catwalks crossed by razor-sharp brass pendulum counterweights.',
    rulesSummary:
      'Time your crossing between pendulum arcs, locate brake levers inside concealed belfry walls, and unlock the spire exit.',
    npcCast: ['Steeplejack Jonas', 'Inspector Rowan', 'Lady Astrid'],
    artifactMotif: 'Belfry Master Key',
    culpritMotif: 'the Belfry Saboteur',
  }),
  makeGame({
    id: 28,
    slug: 'chiming-gears-cipher',
    title: '28. Chiming Gears Cipher',
    category: 'Clock Cryptogram',
    mechanic: 'cipher_decode',
    variantKey: 'chime_polybius_3d',
    biome: 'clocktower',
    wallHex: '#232227',
    accentHex: '#FACC15',
    tagline: 'Translate numeric bell-chime charts into the tower’s hidden passcode.',
    rulesSummary:
      'Inspect horology notebooks inside locked cupboards, cross-reference dial diagrams, and enter the tower password.',
    npcCast: ['Master Gideon', 'Archivist Maeve', 'Guard Nolan'],
    artifactMotif: 'Silver Tuning Key',
    culpritMotif: 'the Guild Rival',
  }),
  makeGame({
    id: 29,
    slug: 'escapement-relay-loft',
    title: '29. Escapement Relay Loft',
    category: 'Gear Switches',
    mechanic: 'grid_puzzle',
    variantKey: 'escapement_switch_3d',
    biome: 'clocktower',
    wallHex: '#2A2320',
    accentHex: '#FB923C',
    tagline: 'Engage interlocking brass levers to release the spire skylight.',
    rulesSummary:
      'Unlock watch-chests, consult blueprint plates, flip the tower escapement switches in exact sequence, and ascend.',
    npcCast: ['Clocksmith Otto', 'Courier Lena', 'Curator Silas'],
    artifactMotif: 'Brass Mainspring',
    culpritMotif: 'the Vault Forger',
  }),
  makeGame({
    id: 30,
    slug: 'midnight-stroke-verdict',
    title: '30. Midnight Stroke Verdict',
    category: 'Horology Alibi',
    mechanic: 'truth_tribunal',
    variantKey: 'midnight_stroke_3d',
    biome: 'clocktower',
    wallHex: '#221E24',
    accentHex: '#C084FC',
    tagline: 'Determine who sabotaged the tower escapement moments before midnight.',
    rulesSummary:
      'Question suspects around the central pendulum, inspect oiled glove evidence inside desks, and deliver the final verdict.',
    npcCast: ['Mayor Sterling', 'Technician Nora', 'Collector Viktor'],
    artifactMotif: 'Pendulum Seal',
    culpritMotif: 'the Clockwork Saboteur',
  }),

  // 31..35: Alchemist Apothecary Wing
  makeGame({
    id: 31,
    slug: 'emerald-alembic-lab',
    title: '31. Emerald Alembic Lab',
    category: 'Alchemist Lab',
    mechanic: 'code_cracker',
    variantKey: 'alembic_code_3d',
    biome: 'apothecary',
    accentHex: '#34D399',
    tagline: 'Explore glowing glass distillation chambers to unlock the elixir vault.',
    rulesSummary:
      'Open apothecary herb drawers, inspect formula notes, slide behind mirror herb cabinets, avoid acid plate traps, and crack the Vault Dial.',
    npcCast: ['Alchemist Aurelia', 'Botanist Fen', 'Physician Crowe'],
    artifactMotif: 'Emerald Vial Key',
    culpritMotif: 'the Elixir Thief',
  }),
  makeGame({
    id: 32,
    slug: 'philosophers-cipher-desk',
    title: '32. Philosopher’s Cipher Desk',
    category: 'Herbarium Code',
    mechanic: 'cipher_decode',
    variantKey: 'alchemy_atbash_3d',
    biome: 'apothecary',
    wallHex: '#1B2524',
    accentHex: '#2DD4BF',
    tagline: 'Reverse-decode alchemical formulas disguised inside botanical journals.',
    rulesSummary:
      'Pick up mortar keys, open specimen cupboards, translate mirror-script parchment, and unlock the crystal cabinet.',
    npcCast: ['Herbalist Ivy', 'Scholar Darian', 'Apprentice Pip'],
    artifactMotif: 'Jade Seal',
    culpritMotif: 'the Poisoner Apprentice',
  }),
  makeGame({
    id: 33,
    slug: 'reagent-balance-paradox',
    title: '33. Reagent Balance Paradox',
    category: 'Laboratory Logic',
    mechanic: 'truth_tribunal',
    variantKey: 'reagent_verdict_3d',
    biome: 'apothecary',
    wallHex: '#202B22',
    accentHex: '#A3E635',
    tagline: 'Cross-examine lab assistants to isolate the tainted catalyst vial.',
    rulesSummary:
      'Read titration reaction tables in chests, interview three alchemists in person, reveal the hidden cellar, and pick the safe vial.',
    npcCast: ['Chemist Valen', 'Curator Sabine', 'Inspector Reid'],
    artifactMotif: 'Platinum Alembic',
    culpritMotif: 'the Rival Apothecary',
  }),
  makeGame({
    id: 34,
    slug: 'distillery-valve-circuit',
    title: '34. Distillery Valve Circuit',
    category: 'Alchemical Valves',
    mechanic: 'grid_puzzle',
    variantKey: 'distillery_valve_3d',
    biome: 'apothecary',
    wallHex: '#1A2628',
    accentHex: '#38BDF8',
    tagline: 'Align copper condenser valves to cool the volatile mercury chamber.',
    rulesSummary:
      'Locate cabinet keys, read pressure chart scrolls, turn wall valves in sequence, and open the containment door.',
    npcCast: ['Master Thorne', 'Assistant Rhea', 'Auditor Kael'],
    artifactMotif: 'Quicksilver Key',
    culpritMotif: 'the Formula Smuggler',
  }),
  makeGame({
    id: 35,
    slug: 'mercury-sequence-sanctum',
    title: '35. Mercury Sequence Sanctum',
    category: 'Sequence Lock',
    mechanic: 'sequence_vault',
    variantKey: 'mercury_seq_3d',
    biome: 'apothecary',
    wallHex: '#1F242B',
    accentHex: '#6EE7B7',
    tagline: 'Decode progressive reagent ratios leading into the Master Alchemist vault.',
    rulesSummary:
      'Search hidden spice alcoves, compute the next ratio weight from ledger pages, dodge floor traps, and open the vault.',
    npcCast: ['Alchemist Seraphina', 'Patron Corvus', 'Guard Orin'],
    artifactMotif: 'Crystal Crucible',
    culpritMotif: 'the Shadow Alchemist',
  }),

  // 36..40: Candlelit Stone Catacombs
  makeGame({
    id: 36,
    slug: 'obsidian-catacomb-gates',
    title: '36. Obsidian Catacomb Gates',
    category: 'Subterranean Vault',
    mechanic: 'path_pattern',
    variantKey: 'catacomb_trail_3d',
    biome: 'catacomb',
    accentHex: '#F87171',
    tagline: 'Navigate forgotten subterranean stone arches beneath the fashion house.',
    rulesSummary:
      'Unlock iron-bound chests, inspect mason carvings, twist torch sconces to swing open brick walls, dodge floor spikes, and escape.',
    npcCast: ['Mason Bruno', 'Historian Elena', 'Explorer Cole'],
    artifactMotif: 'Iron Crypt Key',
    culpritMotif: 'the Underground Smuggler',
  }),
  makeGame({
    id: 37,
    slug: 'bone-ossuary-cipher',
    title: '37. Stone Ossuary Cipher',
    category: 'Crypt Cryptogram',
    mechanic: 'cipher_decode',
    variantKey: 'ossuary_cipher_3d',
    biome: 'catacomb',
    wallHex: '#28262A',
    accentHex: '#FBBF24',
    tagline: 'Read mason guild ciphers etched along subterranean stone lintels.',
    rulesSummary:
      'Find rusted keys inside stone alcoves, translate cipher slabs with torchlight, and enter the guild passphrase.',
    npcCast: ['Archivist Julian', 'Guide Marco', 'Curator Celeste'],
    artifactMotif: 'Bronze Guild Seal',
    culpritMotif: 'the Crypt Thief',
  }),
  makeGame({
    id: 38,
    slug: 'crypt-tripwire-descent',
    title: '38. Crypt Tripwire Descent',
    category: 'Trap Gauntlet',
    mechanic: 'mines_deduction',
    variantKey: 'crypt_trap_3d',
    biome: 'catacomb',
    wallHex: '#251E22',
    accentHex: '#EF4444',
    tagline: 'Evade medieval blade pendulums and rigged floor plates down in Sector IV.',
    rulesSummary:
      'Time each step past armed stone traps, pull hidden wall levers behind tapestries, and unbolt the exit portcullis.',
    npcCast: ['Warden Gareth', 'Surveyor Nia', 'Scholar Arden'],
    artifactMotif: 'Obsidian Key',
    culpritMotif: 'the Relic Collector',
  }),
  makeGame({
    id: 39,
    slug: 'torchlight-knight-paradox',
    title: '39. Torchlight Oath Paradox',
    category: 'Vault Tribunal',
    mechanic: 'truth_tribunal',
    variantKey: 'catacomb_oath_3d',
    biome: 'catacomb',
    wallHex: '#222429',
    accentHex: '#A78BFA',
    tagline: 'Separate loyal vault keepers from thieves under the subterranean oath.',
    rulesSummary:
      'Speak with suspects inside the vaulted crypt, inspect wax-sealed confessions, and declare the true oath-breaker.',
    npcCast: ['Keeper Lucian', 'Envoy Beatrice', 'Mason Rolf'],
    artifactMotif: 'Silver Signet',
    culpritMotif: 'the Betrayer Warden',
  }),
  makeGame({
    id: 40,
    slug: 'sunken-sewer-vault-wheel',
    title: '40. Under-Vault Floodgate',
    category: 'Vault Dial',
    mechanic: 'code_cracker',
    variantKey: 'catacomb_wheel_3d',
    biome: 'catacomb',
    wallHex: '#1F2529',
    accentHex: '#38BDF8',
    tagline: 'Open the circular steel floodgate hiding the founder’s emergency treasury.',
    rulesSummary:
      'Collect vault keys from flooded niches, deduce the wheel combination from mason notes, and turn the heavy vault wheel.',
    npcCast: ['Inspector Grant', 'Archivist Vera', 'Diver Anton'],
    artifactMotif: 'Steel Vault Key',
    culpritMotif: 'the Treasury Marauder',
  }),

  // 41..45: Venetian Masquerade Palazzo
  makeGame({
    id: 41,
    slug: 'venetian-masquerade-hall',
    title: '41. Venetian Masquerade Hall',
    category: 'Palazzo Mystery',
    mechanic: 'logic_deduction',
    variantKey: 'palazzo_mask_3d',
    biome: 'palazzo',
    accentHex: '#F472B6',
    tagline: 'Unmask a silent jewel thief hidden inside the grand Venetian ballroom.',
    rulesSummary:
      'Explore gilded palazzo salons, slide aside Venetian mirrors, search silk vanity drawers, question masked guests, and reveal the thief.',
    npcCast: ['Contessa Bianca', 'Maestro Lorenzo', 'Envoy Matteo'],
    artifactMotif: 'Gilded Mask Key',
    culpritMotif: 'the Velvet Harlequin',
  }),
  makeGame({
    id: 42,
    slug: 'mirror-canal-balcony',
    title: '42. Mirror Canal Balcony',
    category: 'Palace Cipher',
    mechanic: 'cipher_decode',
    variantKey: 'palazzo_mirror_3d',
    biome: 'palazzo',
    wallHex: '#281A2E',
    accentHex: '#E879F9',
    tagline: 'Decode love letters and heist notes reflected in silvered palazzo mirrors.',
    rulesSummary:
      'Unlock gilded dressing cupboards, read mirror-reversed telegrams, pull tapestry cords, and crack the balcony coffer.',
    npcCast: ['Soprano Violante', 'Painter Dario', 'Duke Alessandro'],
    artifactMotif: 'Venetian Mirror Key',
    culpritMotif: 'the Canal Smuggler',
  }),
  makeGame({
    id: 43,
    slug: 'opera-box-chronology',
    title: '43. Opera Box Chronology',
    category: 'Sequence Chain',
    mechanic: 'path_pattern',
    variantKey: 'opera_order_3d',
    biome: 'palazzo',
    wallHex: '#311824',
    accentHex: '#FB7185',
    tagline: 'Reconstruct the exact sequence of events backstage during Act III.',
    rulesSummary:
      'Inspect stagehand cue sheets in dressing room drawers, follow secret backstage mirrors, and solve the cue lock.',
    npcCast: ['Director Bellini', 'Diva Sofia', 'Stagehand Enzo'],
    artifactMotif: 'Crimson Curtain Key',
    culpritMotif: 'the Phantom Prompter',
  }),
  makeGame({
    id: 44,
    slug: 'gilded-vault-safe-suite',
    title: '44. Gilded Suite Safe',
    category: 'Codebreaker',
    mechanic: 'code_cracker',
    variantKey: 'palazzo_safe_3d',
    biome: 'palazzo',
    wallHex: '#2A2029',
    accentHex: '#FBBF24',
    tagline: 'Deduce the Medici-heirloom combination hidden behind Venetian murals.',
    rulesSummary:
      'Open gilded chests, gather numerical painting clues, cross-check suspect statements, and unlock the heirloom dial.',
    npcCast: ['Heir Giordano', 'Dealer Octavia', 'Guard Nico'],
    artifactMotif: 'Ducal Seal',
    culpritMotif: 'the Art Forger',
  }),
  makeGame({
    id: 45,
    slug: 'chandelier-switch-salon',
    title: '45. Chandelier Switch Salon',
    category: 'Relay Puzzle',
    mechanic: 'grid_puzzle',
    variantKey: 'palazzo_lantern_3d',
    biome: 'palazzo',
    wallHex: '#221B29',
    accentHex: '#FCD34D',
    tagline: 'Ignite the palace lanterns in exact sequence to open the canal water-gate.',
    rulesSummary:
      'Pick up filigree keys, inspect fresco diagrams, throw concealed wall switches behind mirrors, and escape by gondola.',
    npcCast: ['Gondolier Pietro', 'Hostess Chiara', 'Auditor Rossi'],
    artifactMotif: 'Crystal Chandelier Key',
    culpritMotif: 'the Gala Saboteur',
  }),

  // 46..50: Moonlit Glass Conservatory & Botanical Vault
  makeGame({
    id: 46,
    slug: 'moonlit-glass-conservatory',
    title: '46. Moonlit Conservatory',
    category: 'Glasshouse Mystery',
    mechanic: 'sequence_vault',
    variantKey: 'conservatory_fountain_3d',
    biome: 'conservatory',
    accentHex: '#6EE7B7',
    tagline: 'Trace botanical clue markers around the marble fountain under glass arches.',
    rulesSummary:
      'Search greenhouse potting drawers, read orchid blueprints, uncover secret ivy passages, avoid thorn traps, and unlock the Atrium Gate.',
    npcCast: ['Botanist Camille', 'Groundskeeper Eli', 'Patron Vivienne'],
    artifactMotif: 'Botanical Brass Key',
    culpritMotif: 'the Rare Orchid Thief',
  }),
  makeGame({
    id: 47,
    slug: 'nightshade-pavilion-cipher',
    title: '47. Nightshade Pavilion',
    category: 'Botanical Cipher',
    mechanic: 'cipher_decode',
    variantKey: 'nightshade_cipher_3d',
    biome: 'conservatory',
    wallHex: '#182524',
    accentHex: '#34D399',
    tagline: 'Decode Latin specimen tags locked inside glass seed cupboards.',
    rulesSummary:
      'Find silver shears/keys inside tool chests, inspect pressed specimen photos, and enter the conservatory passphrase.',
    npcCast: ['Curator Soren', 'Collector Iris', 'Guard Mateo'],
    artifactMotif: 'Silver Orchid Seal',
    culpritMotif: 'the Seed Smuggler',
  }),
  makeGame({
    id: 48,
    slug: 'fountain-pressure-valves',
    title: '48. Fountain Pressure Valves',
    category: 'Waterworks Matrix',
    mechanic: 'grid_puzzle',
    variantKey: 'fountain_valve_3d',
    biome: 'conservatory',
    wallHex: '#1A2C2A',
    accentHex: '#2DD4BF',
    tagline: 'Balance the greenhouse irrigation valves to drain the sunken fountain vault.',
    rulesSummary:
      'Retrieve valve handles from locked cabinets, follow hydraulic notes, flip irrigation switches, and enter the drained vault.',
    npcCast: ['Plumber Milo', 'Horticulturist Ada', 'Inspector Wells'],
    artifactMotif: 'Jade Valve Wheel',
    culpritMotif: 'the Fountain Marauder',
  }),
  makeGame({
    id: 49,
    slug: 'glasshouse-thorns-gauntlet',
    title: '49. Glasshouse Sentinel',
    category: 'Laser & Trap Sweep',
    mechanic: 'mines_deduction',
    variantKey: 'conservatory_laser_3d',
    biome: 'conservatory',
    wallHex: '#1C2422',
    accentHex: '#F43F5E',
    tagline: 'Disarm perimeter security lasers threading through rare glasshouse alcoves.',
    rulesSummary:
      'Navigate sweeping beams, throw disarm levers behind secret ivy walls, recover stolen blueprints, and reach the exit archway.',
    npcCast: ['Security Lead Vance', 'Architect Maya', 'Gardener Noah'],
    artifactMotif: 'Emerald Keycard',
    culpritMotif: 'the Conservatory Intruder',
  }),
  makeGame({
    id: 50,
    slug: 'sovereign-atelier-sanctum',
    title: '50. Sovereign Atelier Sanctum',
    category: 'Grand Finale',
    mechanic: 'code_cracker',
    variantKey: 'sovereign_master_3d',
    biome: 'conservatory',
    wallHex: '#1A1C20',
    accentHex: '#D8BA73',
    tagline: 'Confront the syndicate mastermind inside ZENZE’s supreme botanical vault.',
    rulesSummary:
      'Combine keys, hidden wall switches, NPC cross-examination, trap evasion, and multi-evidence deduction to solve the Master Sanctum.',
    npcCast: ['Grand Curator Solenne', 'Archivist Julian', 'Envoy Cassian'],
    artifactMotif: 'Sovereign Crown Key',
    culpritMotif: 'the Syndicate Architect',
  }),
];

export const MYSTERY_GAME_MAP: Map<number, MysteryGameDefinition> = new Map(
  MYSTERY_GAMES_CATALOG.map((g) => [g.id, g])
);

export function getLevelDifficultyTier(levelNumber: number): MysteryDifficultyTier {
  if (levelNumber <= 1) return 'Easy';
  if (levelNumber <= 10) return 'Hard';
  if (levelNumber <= 20) return 'Very Hard';
  if (levelNumber <= 35) return 'Extremely Hard';
  if (levelNumber <= 49) return 'Brutal';
  return 'Master Mystery';
}
