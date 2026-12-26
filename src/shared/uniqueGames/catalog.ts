export type UniqueEngineFamily =
  | 'mansion_vault'
  | 'hotel_keys'
  | 'island_craft'
  | 'hospital_board'
  | 'ghost_timeline'
  | 'airport_radar'
  | 'colony_windows'
  | 'museum_spotter'
  | 'prison_stealth'
  | 'forest_trail'
  | 'swamp_lily'
  | 'tunnel_flashlight'
  | 'catacomb_torch'
  | 'school_chalk'
  | 'camp_morse'
  | 'graveyard_rub'
  | 'village_vanes'
  | 'library_sort'
  | 'orphanage_musicbox'
  | 'lab_console'
  | 'deepsea_ballast'
  | 'power_oscilloscope'
  | 'dam_hydro'
  | 'mall_breaker'
  | 'city_lightsout'
  | 'complex_wires'
  | 'factory_gears'
  | 'garage_engine'
  | 'temple_rings'
  | 'underground_city_finale'
  | 'cave_sonar'
  | 'military_radar'
  | 'mine_rail_sokoban'
  | 'warehouse_forklift'
  | 'parking_unblock'
  | 'snow_iceslide'
  | 'railway_switches'
  | 'metro_flow'
  | 'bunker_pipes'
  | 'water_aqueduct'
  | 'jungle_totem'
  | 'circus_mirrors'
  | 'theatre_rigging'
  | 'lighthouse_fresnel'
  | 'waterfall_chime'
  | 'crane_balance'
  | 'chapel_organ'
  | 'church_pendulum'
  | 'facility_dna'
  | 'ship_helm';

export interface UniqueLevelBlueprint {
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  tierLabel: 'Easy Intro' | 'New Challenge' | 'Harder Mechanics' | 'Advanced Challenge' | 'Final Mission';
  objective: string;
  hint: string;
  difficulty: number;
}

export interface UniqueGameBlueprint {
  gameId: number;
  slug: string;
  name: string;
  category: string;
  engine: UniqueEngineFamily;
  mechanicLabel: string;
  controlsSummary: string;
  theme: {
    bg: string;
    surface: string;
    accent: string;
    accentAlt: string;
    text: string;
    muted: string;
    border: string;
  };
  levels: [
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
  ];
}

function makeLevels(
  titles: [string, string, string, string, string],
  objectives: [string, string, string, string, string],
  hints: [string, string, string, string, string]
): [
  UniqueLevelBlueprint,
  UniqueLevelBlueprint,
  UniqueLevelBlueprint,
  UniqueLevelBlueprint,
  UniqueLevelBlueprint,
] {
  const tiers: UniqueLevelBlueprint['tierLabel'][] = [
    'Easy Intro',
    'New Challenge',
    'Harder Mechanics',
    'Advanced Challenge',
    'Final Mission',
  ];
  return [0, 1, 2, 3, 4].map((i) => ({
    level: (i + 1) as 1 | 2 | 3 | 4 | 5,
    title: titles[i],
    tierLabel: tiers[i],
    objective: objectives[i],
    hint: hints[i],
    difficulty: i + 1,
  })) as [
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
    UniqueLevelBlueprint,
  ];
}

export const UNIQUE_GAMES_CATALOG: UniqueGameBlueprint[] = [
  // ==================== 1–10: BUILDINGS & INDOOR ====================
  {
    gameId: 1,
    slug: 'abandoned-mansion',
    name: 'Abandoned Mansion',
    category: 'Buildings & Indoor',
    engine: 'mansion_vault',
    mechanicLabel: 'Room Key Hunt & Mechanical Vault Tumbler',
    controlsSummary: 'Click rooms & furniture to collect keys, then rotate vault rings to align notches.',
    theme: { bg: '#161210', surface: '#251D19', accent: '#E0B96B', accentAlt: '#9C4221', text: '#F7F1E6', muted: '#B5A694', border: '#4A3A30' },
    levels: makeLevels(
      ['Foyer Key Discovery', 'Study Brass Lock', 'Dining Hall Twin Tumblers', 'Gallery Triple Vault', 'Grand Family Vault'],
      [
        'Search the foyer cabinet for the Brass Key, then align the single vault notch to 12 o’clock.',
        'Find the Study Key and coded ledger note, then align 2 concentric vault rings.',
        'Collect 2 hidden room keys and align 2 linked tumbler rings without jamming.',
        'Uncover the hidden portrait switch, collect the Master Key, and align 3 tumbler rings.',
        'Unlock all estate wings, recover the Crest Seal, and crack the 4-ring Grand Family Vault.',
      ],
      [
        'Tap the flickering cabinet or desk drawers to reveal hidden brass keys before touching the vault.',
        'Watch the glowing brass marker at the top notch—each ring clicks smoothly when aligned.',
        'Align the outer ring first, then check whether the inner ring shifts by one notch.',
        'Check the portrait and side drawer in the Gallery for the final engraved notch offset.',
        'Each ring’s gold rivet must line up straight up toward the Crown Arrow simultaneously.',
      ]
    ),
  },
  {
    gameId: 2,
    slug: 'haunted-hospital',
    name: 'Haunted Hospital',
    category: 'Buildings & Indoor',
    engine: 'hospital_board',
    mechanicLabel: 'Patient Chart Evidence Pinboard',
    controlsSummary: 'Inspect patient folders and link matching Ward, Symptom, and Missing Record clues.',
    theme: { bg: '#101817', surface: '#182523', accent: '#5EEAD4', accentAlt: '#F87171', text: '#ECFDF9', muted: '#94ABA5', border: '#2E4743' },
    levels: makeLevels(
      ['Triage Intake Match', 'Ward B Missing Chart', 'Night Shift Contradiction', 'Surgical Log Link', 'Director’s Archive Board'],
      [
        'Connect 2 patient records to their correct ward room tags.',
        'Match 3 patients across Ward, Admission Time, and missing prescription slip.',
        'Identify which chart was tampered with and connect 3 valid pairs.',
        'Cross-link 4 files between Symptom, Floor, and Nurse Shift.',
        'Pin the full 5-patient missing-record timeline to expose the Night Surgeon.',
      ],
      [
        'Click a left-column card, then click its matching partner on the right column.',
        'Compare exact ward numbers and symptoms noted inside each folder.',
        'Red links indicate mismatches—tap a linked cord to disconnect and re-pin it.',
        'Eliminate obvious matches first to narrow down the final two night-shift charts.',
        'Verify every red-string pin matches the stamped admission note shown above the board.',
      ]
    ),
  },
  {
    gameId: 3,
    slug: 'underground-prison',
    name: 'Underground Prison',
    category: 'Buildings & Indoor',
    engine: 'prison_stealth',
    mechanicLabel: 'Cell Block Stealth Escape & Door Switches',
    controlsSummary: 'Move with WASD / Arrow Keys / D-Pad, dodge guard light cones, flip switches, reach exit.',
    theme: { bg: '#111317', surface: '#1B2028', accent: '#F59E0B', accentAlt: '#EF4444', text: '#F3F4F6', muted: '#9CA3AF', border: '#323A46' },
    levels: makeLevels(
      ['Cell Block A Breakout', 'Corridor Sweep', 'Dual Gate Switches', 'Crossfire Patrol', 'Warden Hatch Escape'],
      [
        'Slip past 1 patrolling guard, flip the Cell Gate lever, and reach the exit hatch.',
        'Time your crossing between 2 sweeping searchlights to open the laundry gate.',
        'Flip 2 wall switches across opposite wings while staying outside guard cones.',
        'Evade 3 intersecting patrols, unlock both barred doors, and escape.',
        'Navigate the full security block with 4 patrols, 3 door levers, and reach the Warden Hatch.',
      ],
      [
        'Wait inside dark recessed alcoves until the guard’s amber beam sweeps away.',
        'Touching a wall switch immediately opens its matching laser/bar gate across the map.',
        'Diagonal steps aren’t needed—move cleanly tile by tile between light cycles.',
        'Memorize the patrol turn points; guards always pause slightly when reversing.',
        'Clear the top-left switch first to shorten your final sprint to the hatch.',
      ]
    ),
  },
  {
    gameId: 4,
    slug: 'abandoned-school',
    name: 'Abandoned School',
    category: 'Buildings & Indoor',
    engine: 'school_chalk',
    mechanicLabel: 'Chalkboard Dust Wipe & Secret Locker Dial',
    controlsSummary: 'Drag across the dusty chalkboard to reveal hidden equations, then dial the locker code.',
    theme: { bg: '#161B17', surface: '#222B24', accent: '#FDE68A', accentAlt: '#6EE7B7', text: '#F5F7F4', muted: '#A3B0A5', border: '#39473C' },
    levels: makeLevels(
      ['Room 101 Homeroom', 'Chalk Eraser Math', 'Science Annex Equations', 'Principal’s Sequence', 'Final Trophy Locker'],
      [
        'Wipe the chalkboard clean to read the 3-digit locker combo and dial it open.',
        'Erase chalk smears covering the missing sum and unlock the Supply Locker.',
        'Reveal two chalkboards of clues and enter the combined 4-digit locker code.',
        'Decode the hidden classroom pattern written under dust layers.',
        'Uncover all chalk hints and crack the 4-digit Trophy Case master lock.',
      ],
      [
        'Hold and drag your mouse or finger across the green chalkboard to wipe dust away.',
        'Only bright chalk numerals matter—multiply or add exactly as written.',
        'Double-check the arrow hint showing digit order from left to right.',
        'Use the Erase All button if a tiny corner smear still hides a digit.',
        'Enter the final code on the brass locker keypad below the board.',
      ]
    ),
  },
  {
    gameId: 5,
    slug: 'dark-library',
    name: 'Dark Library',
    category: 'Buildings & Indoor',
    engine: 'library_sort',
    mechanicLabel: 'Bookshelf Archive Sorter & Hidden Passage',
    controlsSummary: 'Select two books to swap them into the exact chronological/index order on the shelf.',
    theme: { bg: '#151018', surface: '#231A26', accent: '#D8B4FE', accentAlt: '#EAB308', text: '#F7F1FA', muted: '#B0A0B8', border: '#413047' },
    levels: makeLevels(
      ['Chronicle Row', 'Roman Numeral Shelf', 'Author Index Tier', 'Dual-Rule Archive', 'Forbidden Passage'],
      [
        'Arrange 4 leather volumes in ascending publication year order.',
        'Sort 5 ancient tomes strictly by Roman numeral chapter (I to V).',
        'Order 6 books alphabetically by catalog code to unlock the latch.',
        'Sort 6 mixed volumes matching the brass shelf rule plaque.',
        'Arrange 7 rare grimoires in exact descending year order to open the secret passage.',
      ],
      [
        'Click any book spine, then click another to swap their shelf positions.',
        'A golden check notch lights underneath each volume placed in its true slot.',
        'Read the Brass Shelf Rule card directly above the bookcase.',
        'Work from left to right—lock the earliest or smallest volume into slot 1 first.',
        'Count the Roman numerals carefully: IV is 4 and VI is 6.',
      ]
    ),
  },
  {
    gameId: 6,
    slug: 'old-hotel',
    name: 'Old Hotel',
    category: 'Buildings & Indoor',
    engine: 'hotel_keys',
    mechanicLabel: 'Concierge Key Rack & Room 314 Mystery',
    controlsSummary: 'Match brass room keys to their proper hooks from bellhop clues, then crack Room 314.',
    theme: { bg: '#1A1412', surface: '#2A201D', accent: '#FBBF24', accentAlt: '#FB7185', text: '#FBF5EE', muted: '#B8A69C', border: '#4E3B34' },
    levels: makeLevels(
      ['Lobby Key Pegboard', 'Second Floor Mix-Up', 'Suite Tag Deductions', 'Master Bellhop Shift', 'Room 314 Secret Safe'],
      [
        'Hang 3 tarnished keys onto their matching room-number pegs using tag clues.',
        'Resolve 4 misplaced room keys from guest check-in notes.',
        'Pair 5 keys to room hooks where two tags use Roman/symbolic clues.',
        'Sort 5 keys across Floor 2 and Floor 3, then reveal Room 314’s keycode.',
        'Hang all 6 suite keys correctly to spring open the Room 314 hidden safe.',
      ],
      [
        'Select a brass key from the bottom tray, then tap the matching numbered hook.',
        'Each guest note links a floor number, symbol, or key shape to a peg.',
        'Wrong hooks rattle gently and never lock you out—re-read the bellhop card.',
        'Eliminate direct number matches first before tackling riddle tags.',
        'Once all hooks turn gold, the Room 314 safe dial unlocks automatically.',
      ]
    ),
  },
  {
    gameId: 7,
    slug: 'underground-laboratory',
    name: 'Underground Laboratory',
    category: 'Buildings & Indoor',
    engine: 'lab_console',
    mechanicLabel: 'Scientific Reagent Console & Vault Sequencer',
    controlsSummary: 'Adjust reagent valve sliders and trigger centrifuge buttons to hit exact target specs.',
    theme: { bg: '#0C161D', surface: '#132430', accent: '#38BDF8', accentAlt: '#34D399', text: '#F0F9FF', muted: '#8CAEC4', border: '#234154' },
    levels: makeLevels(
      ['pH Calibration', 'Thermal Mix Ratio', 'Dual Reagent Balance', 'Centrifuge Sync', 'Containment Vault Synthesis'],
      [
        'Tune 2 chemical sliders until the flask hits the target pH band.',
        'Balance Coolant and Catalyst sliders inside the green stability zone.',
        'Align 3 interactive reagent valves to hit exact target temperature and pH.',
        'Tune 3 linked valves where raising Catalyst nudges Pressure.',
        'Stabilize all 4 scientific readouts and hold Equilibrium to unlock the vault.',
      ],
      [
        'Drag each console slider smoothly—watch the digital readout match the target window.',
        'Linked valves affect neighboring gauges subtly; fine-tune the last slider last.',
        'Hit Lock Reading once all meters glow emerald inside their target brackets.',
        'If a mix overshoots, press Vent Chamber to reset cleanly.',
        'The Vault Core opens when every readout stays within ±3 units of its target.',
      ]
    ),
  },
  {
    gameId: 8,
    slug: 'abandoned-shopping-mall',
    name: 'Abandoned Shopping Mall',
    category: 'Buildings & Indoor',
    engine: 'mall_breaker',
    mechanicLabel: 'Breaker Power Grid & Security Camera Bypass',
    controlsSummary: 'Toggle shop breakers to match exact kilowatt load without tripping the main fuse.',
    theme: { bg: '#13151B', surface: '#1E222C', accent: '#A78BFA', accentAlt: '#22D3EE', text: '#F4F4F9', muted: '#9BA3B8', border: '#333B4D' },
    levels: makeLevels(
      ['Food Court Power', 'Arcade Fuse Load', 'Security Shutter Grid', 'West Wing Overload', 'Central Atrium Blackout'],
      [
        'Flip shop breakers ON until total draw equals the exact target kW without tripping.',
        'Power 3 storefront zones while keeping total load under the breaker ceiling.',
        'Disable 2 camera relays and match exact corridor power load.',
        'Balance high-wattage escalators and lighting breakers to hit the target load.',
        'Restore full Mall Atrium power matching exact voltage across 6 shop circuits.',
      ],
      [
        'Each shop breaker adds its labeled kW value to the live meter.',
        'Exceeding the maximum limit trips the safety fuse—flip one breaker OFF to recover.',
        'Target the exact gold kW line shown on the top load bar.',
        'Start by turning on the largest breaker smaller than the target, then fill the gap.',
        'When the bar hits the exact kW mark, hit Engage Main Shutter.',
      ]
    ),
  },
  {
    gameId: 9,
    slug: 'huge-industrial-factory',
    name: 'Huge Industrial Factory',
    category: 'Buildings & Indoor',
    engine: 'factory_gears',
    mechanicLabel: 'Interlocking Gear Train & Boiler Drive',
    controlsSummary: 'Select and place matching brass gears onto shafts to spin the Output Crane Wheel.',
    theme: { bg: '#171412', surface: '#26201B', accent: '#F97316', accentAlt: '#FACC15', text: '#FAF5F0', muted: '#B0A092', border: '#4A3D32' },
    levels: makeLevels(
      ['Starter Drive Shaft', 'Idler Gear Bridge', 'Twin Ratio Mesh', 'Torque Reversal', 'Main Crane Assembly'],
      [
        'Mount 1 matching gear between the Motor Shaft and Output Gear so both turn.',
        'Select the right gear sizes across 2 empty axles to connect power.',
        'Bridge 3 empty pegs keeping every adjacent tooth ratio properly meshed.',
        'Ensure the final Output Gear spins in the required clockwise direction.',
        'Assemble the full 4-axle factory gear train to engage the overhead crane.',
      ],
      [
        'Tap a gear from the brass tray, then tap an empty axle peg to mount it.',
        'Gears that fit too loosely won’t mesh; too big will jam against neighbors.',
        'Remember: each added gear reverses the spin direction of the next shaft.',
        'Watch the spinning tooth animation—only a valid mesh turns the final output wheel.',
        'Swap any placed gear by clicking it again to pick a different tooth size.',
      ]
    ),
  },
  {
    gameId: 10,
    slug: 'massive-vehicle-garage',
    name: 'Massive Vehicle Garage',
    category: 'Buildings & Indoor',
    engine: 'garage_engine',
    mechanicLabel: 'Engine Fuse Box & Spark Flywheel Timing',
    controlsSummary: 'Replace blown fuses, hook cables, and tap Ignition right as pistons align at TDC.',
    theme: { bg: '#141618', surface: '#202428', accent: '#EF4444', accentAlt: '#38BDF8', text: '#F5F6F8', muted: '#9DA6B0', border: '#384048' },
    levels: makeLevels(
      ['Battery Bay Check', 'Blown Fuse Swap', 'Dual Cable Polarity', 'Flywheel Spark Timing', 'Full V8 Roll-Up Start'],
      [
        'Replace the 2 blown fuses matching the color-coded amp labels.',
        'Connect Red (+) and Black (−) jumper cables safely and swap 2 fuses.',
        'Match 3 fuse slots and fire the single ignition spark inside the green arc.',
        'Swap 4 fuses and hit 2 consecutive flywheel spark timings.',
        'Complete the full garage fuse board and time 3 crisp ignition sparks to open the bay.',
      ],
      [
        'Each fuse slot prints its exact AMP rating (10A, 15A, 20A, 30A).',
        'Pick a matching fuse from the toolbox tray and click the scorched slot.',
        'Wait for the rotating flywheel needle to enter the bright green ignition window.',
        'Press Fire Spark (or Spacebar) just before the needle hits the center line.',
        'Missing a spark resets only the current crank—fuses stay installed.',
      ]
    ),
  },

  // ==================== 11–20: NATURE & WILDERNESS ====================
  {
    gameId: 11,
    slug: 'dense-dark-forest',
    name: 'Dense Dark Forest',
    category: 'Nature & Wilderness',
    engine: 'forest_trail',
    mechanicLabel: 'Foggy Trail Navigation & Snare Avoidance',
    controlsSummary: 'Move with WASD / Arrows / D-Pad, spot lantern markers, dodge bear traps, reach the cabin.',
    theme: { bg: '#0E1712', surface: '#17261D', accent: '#4ADE80', accentAlt: '#FBBF24', text: '#EEFDF3', muted: '#8FAF9B', border: '#2A4535' },
    levels: makeLevels(
      ['Pinewood Trailhead', 'Snap-Trap Clearing', 'Lantern Fork Path', 'Foggy Timber Maze', 'Hidden Ranger Cabin'],
      [
        'Follow the glowing trail markers across the pine clearing without hitting snares.',
        'Navigate around 4 rusted bear traps and collect the trail compass.',
        'Gather 2 oil lanterns to expand visibility and reach the safe camp marker.',
        'Cross the dense thicket collecting 3 beacons while avoiding snare patches.',
        'Trek the dark midnight forest collecting 3 trail markers to unlock the Ranger Cabin.',
      ],
      [
        'Your lantern illuminates adjacent tiles—watch for metallic glints showing traps.',
        'Collect glowing lanterns first to push back the forest mist.',
        'Use arrow keys, WASD, or the on-screen touch directional buttons.',
        'Stepping on a snare resets you safely to the trailhead with zero lockout.',
        'Keep hugging safe clearings around the mossy rocks.',
      ]
    ),
  },
  {
    gameId: 12,
    slug: 'isolated-waterfall',
    name: 'Isolated Waterfall',
    category: 'Nature & Wilderness',
    engine: 'waterfall_chime',
    mechanicLabel: 'Acoustic Water Chime & Sluice Curtain',
    controlsSummary: 'Listen & watch echoing stone bars, then replay the harmonic chime sequence to part the falls.',
    theme: { bg: '#0C1821', surface: '#152A38', accent: '#22D3EE', accentAlt: '#A5F3FC', text: '#ECFEFF', muted: '#8AB0C2', border: '#26465C' },
    levels: makeLevels(
      ['Mist Echo (3 Notes)', 'Twin Cascade (4 Notes)', 'Hidden Alcove (5 Notes)', 'Thunder Basin (6 Notes)', 'Curse of the Falls (7 Notes)'],
      [
        'Replay the 3-note echoing water chime sequence on the stone keys.',
        'Match the 4-note harmonic pattern rising above the waterfall roar.',
        'Strike the 5-note cascade sequence without missing a resonance tone.',
        'Complete the 6-note sluice chime to lower the waterfall rock curtain.',
        'Perform the full 7-note master chime sequence to reveal the hidden grotto.',
      ],
      [
        'Press Play Sequence anytime to watch and hear the echoing pattern again.',
        'Each stone bar has both a unique color, pitch, and Roman numeral (I–V).',
        'Tap slowly and accurately—there is no punishing speed timer.',
        'Enable audio with the top Sound button to use your ear as well as your eyes.',
        'Each cleared note lights up a sluice rune across the waterfall crest.',
      ]
    ),
  },
  {
    gameId: 13,
    slug: 'deep-jungle',
    name: 'Deep Jungle',
    category: 'Nature & Wilderness',
    engine: 'jungle_totem',
    mechanicLabel: 'Rotating Totem Rings & Canopy Sunbeam',
    controlsSummary: 'Rotate carved totem discs until sunlight beams align the glowing animal crest vertically.',
    theme: { bg: '#111A10', surface: '#1D2C1A', accent: '#A3E635', accentAlt: '#F59E0B', text: '#F4FBE8', muted: '#99B08C', border: '#354D2F' },
    levels: makeLevels(
      ['Jaguar Pillar', 'Serpent Canopy', 'Twin Linked Totems', 'Shaman’s Altar', 'Golden Sun Totem'],
      [
        'Rotate 2 carved wood totem rings so both amber arrows align straight up.',
        'Align 3 jungle totem layers under the canopy sunbeam.',
        'Rotate 3 discs where turning the middle ring nudges the bottom ring.',
        'Align 4 carved rings into the sacred vertical sunbeam channel.',
        'Crack the 4-ring Golden Sun Totem with cross-linked rotation to open the temple vine gate.',
      ],
      [
        'Click Left or Right arrows on each totem disc to rotate it 90 degrees.',
        'Check which disc affects a neighbor before locking the lower layers.',
        'When a disc’s carved sun mark enters the center beam, it glows bright lime.',
        'Work from linked outer rings toward the single independent crown ring.',
        'Every disc snaps cleanly into 4 compass stops (0°, 90°, 180°, 270°).',
      ]
    ),
  },
  {
    gameId: 14,
    slug: 'abandoned-mountain-village',
    name: 'Abandoned Mountain Village',
    category: 'Nature & Wilderness',
    engine: 'village_vanes',
    mechanicLabel: 'Weathervane Bearing & Curfew Bell Alignment',
    controlsSummary: 'Read ridge storm notes and rotate rooftop weathervanes to point into the true wind bearing.',
    theme: { bg: '#161A20', surface: '#232A33', accent: '#93C5FD', accentAlt: '#FCD34D', text: '#F1F5F9', muted: '#9AA8B8', border: '#384454' },
    levels: makeLevels(
      ['East Ridge Wind', 'Crosswind Valley', 'Three-Roof Triangulation', 'Foghorn Bearing', 'Village Belltower Storm'],
      [
        'Turn 2 rooftop weathervanes to match the North ridge wind clue.',
        'Align 3 cottage vanes using opposite/relative compass directions.',
        'Set 4 vanes around the village square following the weather ledger.',
        'Align 4 vanes where two mirror the tower vane’s cardinal direction.',
        'Sync all 5 mountain weathervanes to ring the curfew belltower clear.',
      ],
      [
        'Tap a compass weathervane to rotate it clockwise through N, E, S, W (and diagonals).',
        'Read each cabin’s short stone plaque above the ridge map.',
        'Opposite of North is South; clockwise 90° from East is South.',
        'Each correctly aligned vane glows soft sky-blue.',
        'Hit Ring Curfew Bell once every cottage vane matches the ledger.',
      ]
    ),
  },
  {
    gameId: 15,
    slug: 'dangerous-cave-system',
    name: 'Dangerous Cave System',
    category: 'Nature & Wilderness',
    engine: 'cave_sonar',
    mechanicLabel: 'Sonar Echo Scanner & Cavern Gas Minesweep',
    controlsSummary: 'Left-click to scan safe tiles with sonar numbers; right-click or toggle Flag to mark hazards.',
    theme: { bg: '#121216', surface: '#1E1F26', accent: '#FB923C', accentAlt: '#38BDF8', text: '#F5F3F7', muted: '#9C9BAA', border: '#363744' },
    levels: makeLevels(
      ['Limestone Entry (5x5)', 'Dripstone Pocket (5x5)', 'Gas Vent Shaft (6x6)', 'Abyssal Drop (6x6)', 'Deep Core Cavern (7x7)'],
      [
        'Clear all safe cave floor tiles while avoiding 3 hidden gas pockets.',
        'Scan the chamber avoiding 4 hidden pitfalls using adjacent echo counts.',
        'Map the 6x6 shaft safely marking or dodging 6 cave hazards.',
        'Navigate a treacherous 6x6 pocket with 7 gas vents to reveal the exit.',
        'Master the 7x7 Deep Core Cavern dodging 9 hidden hazards without a breach.',
      ],
      [
        'Numbers tell you how many gas vents touch that tile (including diagonals).',
        'Switch to Flag Mode (or right-click) to mark suspected gas tiles orange.',
        'Zero tiles automatically echo outward and clear safe neighboring ground.',
        'Always scan around corners where a “1” touches only one unrevealed tile.',
        'If a pocket triggers, press Rescan Chamber to jump right back in.',
      ]
    ),
  },
  {
    gameId: 16,
    slug: 'underground-mine',
    name: 'Underground Mine',
    category: 'Nature & Wilderness',
    engine: 'mine_rail_sokoban',
    mechanicLabel: 'Minecart Shunter Sokoban Puzzle',
    controlsSummary: 'Push ore minecarts with WASD / Arrows / D-Pad onto every glowing gold rail stop.',
    theme: { bg: '#171412', surface: '#26211C', accent: '#EAB308', accentAlt: '#F97316', text: '#FAF6EE', muted: '#B0A490', border: '#473D32' },
    levels: makeLevels(
      ['Timber Adit', 'Switchback Spur', 'Double Ore Load', 'Cross-Shaft Squeeze', 'Collapsed Main Tunnel'],
      [
        'Push 1 ore cart onto the yellow rail pad to clear the shaft.',
        'Shunt 2 minecarts into opposite loading bay markers.',
        'Navigate 2 carts around rock pillars without trapping them in corners.',
        'Park 3 ore carts onto their marked rail stops in the narrow tunnel.',
        'Clear the main tunnel by parking all 3 carts past central support timbers.',
      ],
      [
        'You can only push minecarts forward—you cannot pull them backward.',
        'Never push a cart into a dead rock corner unless a yellow pad is there.',
        'Use the Reset button immediately if a cart wedges against a pillar.',
        'Plan which cart should reach the deepest pad first.',
        'On touch screens, use the large D-Pad buttons right beneath the mine track.',
      ]
    ),
  },
  {
    gameId: 17,
    slug: 'snow-covered-mountain',
    name: 'Snow-Covered Mountain',
    category: 'Nature & Wilderness',
    engine: 'snow_iceslide',
    mechanicLabel: 'Glacier Ice-Slide Summit Climber',
    controlsSummary: 'Slide across frictionless ice with WASD / Arrows / D-Pad—you stop only at rocks or edges.',
    theme: { bg: '#0F1722', surface: '#1B2838', accent: '#7DD3FC', accentAlt: '#F43F5E', text: '#F0F9FF', muted: '#99B2C9', border: '#31465E' },
    levels: makeLevels(
      ['Basecamp Drift', 'Boulder Bank', 'Twin Crevasse Zigzag', 'Ridge Switchback', 'Frozen Summit Flag'],
      [
        'Slide off glacial boulders to reach the red summit flag.',
        'Use 3 ice rocks to bounce and stop directly beside the climbing rope.',
        'Carve a multi-turn momentum route across the wider ice shelf.',
        'Plot a tricky 6-slide bank path threading between twin ridge rocks.',
        'Conquer the full icy summit face with strategic rebounds to plant the flag.',
      ],
      [
        'Each move slides your climber continuously until a rock boulder blocks the path.',
        'Look backward from the red flag—ask which rock face stops you right on it!',
        'Count how many bounces it takes to line up with the flag’s row or column.',
        'You can reset back to Basecamp anytime with zero penalty.',
        'Every level is guaranteed mathematically solvable in clean moves.',
      ]
    ),
  },
  {
    gameId: 18,
    slug: 'desert-ghost-town',
    name: 'Desert Ghost Town',
    category: 'Nature & Wilderness',
    engine: 'ghost_timeline',
    mechanicLabel: 'Sheriff Evidence Timeline & Alibi Gap',
    controlsSummary: 'Read building testimonies and sequence town events in exact chronological order.',
    theme: { bg: '#1E1510', surface: '#2E2119', accent: '#F59E0B', accentAlt: '#DC2626', text: '#FCF3E6', muted: '#C2A890', border: '#543C2E' },
    levels: makeLevels(
      ['Saloon Sundown', 'Assay Office Robbery', 'Wells Stage Arrival', 'Jailbreak Witness', 'The Sheriff’s Final Verdict'],
      [
        'Arrange 3 witness events from earliest to latest to reveal the missing hour.',
        'Order 4 desert town sightings across the sundown ledger.',
        'Sequence 5 clues to pinpoint when the telegraph wire was cut.',
        'Order 5 conflicting testimonies using timestamp cross-references.',
        'Assemble the full 6-card outlaw timeline to crack the Sheriff’s safe.',
      ],
      [
        'Click two event cards to swap their places on the horizontal timeline.',
        'Match sun height, bell chimes, and stagecoach timestamps carefully.',
        'Amber check marks confirm cards placed at their true historical hour.',
        'Anchor the earliest known event (like Dawn or Noon) first.',
        'Press Verify Timeline once all witness cards sit in sequence.',
      ]
    ),
  },
  {
    gameId: 19,
    slug: 'swamp-and-wetland',
    name: 'Swamp and Wetland',
    category: 'Nature & Wilderness',
    engine: 'swamp_lily',
    mechanicLabel: 'Sinking Lily-Pad Hop & Lantern Crossing',
    controlsSummary: 'Hop across lily pads with WASD / Arrows / D-Pad—visited pads sink behind you!',
    theme: { bg: '#0E1714', surface: '#182620', accent: '#84CC16', accentAlt: '#FBBF24', text: '#F0FDF4', muted: '#8FA89B', border: '#2D4438' },
    levels: makeLevels(
      ['Shallow Marsh Hop', 'Sinking Stepping Stones', 'Lantern Detour', 'Cross-Channel Bog', 'Dry Causeway Crossing'],
      [
        'Cross the swamp collecting all glowing firefly pads without doubling back.',
        'Step across fragile lily pads—each one sinks right after you leave it.',
        'Collect 2 marsh lanterns while clearing a path to the wooden dock.',
        'Plot a single continuous crossing through narrow peat channels.',
        'Cross the entire misted wetland touching every dry pad once to reach safety.',
      ],
      [
        'Every lily pad sinks once you hop off it, so don’t strand yourself!',
        'Count remaining dry pads before turning toward the exit dock.',
        'Look for corner pads—you usually must enter and exit them cleanly.',
        'Tap Reset Crossing anytime to replay fresh.',
        'Watch the firefly beacon highlighting the final dry causeway dock.',
      ]
    ),
  },
  {
    gameId: 20,
    slug: 'abandoned-camping-ground',
    name: 'Abandoned Camping Ground',
    category: 'Nature & Wilderness',
    engine: 'camp_morse',
    mechanicLabel: 'Blinking Flashlight Morse Decoder',
    controlsSummary: 'Watch the blinking ranger flashlight pulse (· dot / — dash) and decode the lockbox word.',
    theme: { bg: '#131610', surface: '#20261C', accent: '#FACC15', accentAlt: '#FB923C', text: '#F8FAEE', muted: '#A7B096', border: '#3A4430' },
    levels: makeLevels(
      ['SOS Signal Check', 'Campfire Call Sign', 'Ridge Codeword', 'Midnight Distress', 'Ranger Vault Transmission'],
      [
        'Decode the blinking Morse letters using the Field Guide cheat sheet.',
        'Read the 3-letter flashlight signal to unlock the tent lockbox.',
        'Decode the 4-letter forest warning flashed across the pine clearing.',
        'Transcribe a 4-letter beacon call sign with faster pulse speed.',
        'Crack the full 5-letter Ranger Vault Morse broadcast.',
      ],
      [
        'Tap Replay Signal anytime—dots flash short, dashes flash long.',
        'Use the interactive Morse reference table directly beside the flashlight.',
        'Letter boxes auto-advance as you click or type matching A–Z letters.',
        'You can also read the printed dot-dash tape if you prefer visual decoding.',
        'No timer expires—decode accurately at your own pace.',
      ]
    ),
  },

  // ==================== 21–30: URBAN & ABANDONED ====================
  {
    gameId: 21,
    slug: 'empty-city-street',
    name: 'Empty City Street',
    category: 'Urban & Abandoned',
    engine: 'city_lightsout',
    mechanicLabel: 'Streetlamp Blackout Matrix (Lights-Out)',
    controlsSummary: 'Click any intersection lamp to toggle it and its 4 neighbors until all lamps go DARK.',
    theme: { bg: '#111319', surface: '#1C202B', accent: '#FBBF24', accentAlt: '#60A5FA', text: '#F4F6FA', muted: '#99A2B8', border: '#30374A' },
    levels: makeLevels(
      ['Main Ave Crossing (3x3)', 'Bus Stop Block (3x3)', 'Downtown Square (4x4)', 'Alley Grid Cascade (4x4)', 'City-Wide Blackout (4x4)'],
      [
        'Turn off every amber streetlamp on the 3x3 intersection block.',
        'Black out a 2-step linked lamp layout on Main & 4th.',
        'Darken the 4x4 downtown district block by toggling coupled intersections.',
        'Kill the full grid blackout pattern across 16 city streetlamps.',
        'Complete the master 4x4 city-wide streetlamp blackout to expose the hidden manhole clue.',
      ],
      [
        'Clicking a lamp flips itself plus North, South, East, and West neighbors.',
        'Order doesn’t matter, and clicking the same lamp twice cancels itself out.',
        'Work row by row from top to bottom—switch off lit bulbs above using the row below.',
        'Start by visualizing which center tap extinguishes a whole cross shape.',
        'When zero bulbs stay lit, the glowing manhole grate slides open.',
      ]
    ),
  },
  {
    gameId: 22,
    slug: 'abandoned-railway-station',
    name: 'Abandoned Railway Station',
    category: 'Urban & Abandoned',
    engine: 'railway_switches',
    mechanicLabel: 'Live Rail Track Switchyard',
    controlsSummary: 'Rotate rail track tiles to build a continuous track from Train Engine to Exit Platform.',
    theme: { bg: '#161414', surface: '#252121', accent: '#F97316', accentAlt: '#FDE047', text: '#F8F4F2', muted: '#B0A4A0', border: '#463C3B' },
    levels: makeLevels(
      ['Platform 1 Spur (3x3)', 'Junction Switch (4x4)', 'Freight Bypass (4x4)', 'Grand Yard Loop (5x5)', 'Midnight Express Line (5x5)'],
      [
        'Rotate straight and curved rail tiles to link the Engine to Platform 1.',
        'Route track around rusted boxcars across the 4x4 yard.',
        'Connect the locomotive across a longer 4x4 curved bypass.',
        'Rebuild a continuous 5x5 railway line linking Start to Depot Gate.',
        'Construct the full 5x5 Midnight Express route through all yard obstacles and launch the train!',
      ],
      [
        'Click any rail tile to rotate it 90° clockwise.',
        'Lit yellow rail sections show where live connection currently reaches.',
        'Press Dispatch Train anytime once the line reaches the destination flag.',
        'Work backward from the destination platform if a bend looks tricky.',
        'Broken boxcar tiles stay fixed—route tracks smoothly around them.',
      ]
    ),
  },
  {
    gameId: 23,
    slug: 'underground-metro-station',
    name: 'Underground Metro Station',
    category: 'Urban & Abandoned',
    engine: 'metro_flow',
    mechanicLabel: 'Color-Coded Subway Flow Line Router',
    controlsSummary: 'Drag from a colored station hub to its matching partner without crossing other lines.',
    theme: { bg: '#0E131B', surface: '#17202E', accent: '#38BDF8', accentAlt: '#F472B6', text: '#F0F6FC', muted: '#92A4BA', border: '#2A3A52' },
    levels: makeLevels(
      ['Concourse Twin Lines', 'Tri-Color Transfer', 'Cross-Tunnel Grid', 'Quad-Line Rush Hour', 'Full Metro Restoration'],
      [
        'Connect Red and Blue metro lines across the 4x4 station grid without overlap.',
        'Link 3 colored subway lines simultaneously across the 4x4 tunnel map.',
        'Connect 3 longer metro routes on a 5x5 interchange map.',
        'Route 4 non-crossing transit lines cleanly across the 5x5 grid.',
        'Restore all 4 full-coverage subway lines across the central interchange.',
      ],
      [
        'Click and drag (or touch-drag) starting on any colored station circle.',
        'Drag onto a starting circle to clear and redraw that line anytime.',
        'Lines may never cross—keep corners tight near the tunnel edges.',
        'Solve the longest corner-to-corner line last or hug the outer border first.',
        'When every matched pair lights solid, the transit gate chimes open.',
      ]
    ),
  },
  {
    gameId: 24,
    slug: 'abandoned-airport',
    name: 'Abandoned Airport',
    category: 'Urban & Abandoned',
    engine: 'airport_radar',
    mechanicLabel: 'Split-Flap Flight Matcher & Gate Board',
    controlsSummary: 'Match scrambled split-flap Flight IDs, Gates, and Destinations from air-traffic logs.',
    theme: { bg: '#10151C', surface: '#19222D', accent: '#FBBF24', accentAlt: '#38BDF8', text: '#F2F6FA', muted: '#96A6B8', border: '#2D3E52' },
    levels: makeLevels(
      ['Gate A1 Check-In', 'Cargo Manifest Match', 'Storm Diversion Board', 'Control Tower Reroute', 'Final Departure Clearance'],
      [
        'Match 2 stranded flights to their true boarding gates using radio logs.',
        'Assign 3 flight numbers to exact departure gates.',
        'Cross-check 4 call signs with runway notes to clear the board.',
        'Resolve 4 diverted arrivals across Terminal 1 & 2.',
        'Synchronize all 5 split-flap departure slots to clear the master runway gate.',
      ],
      [
        'Tap a flight card on the left, then tap its matching gate tag on the right.',
        'Each radio transcript gives an exact city code, altitude, or gate clue.',
        'Green check icons show confirmed departures.',
        'Re-click any linked flight to unlink and swap its gate.',
        'Once every row clicks green, hit Clear Runway.',
      ]
    ),
  },
  {
    gameId: 25,
    slug: 'old-warehouse',
    name: 'Old Warehouse',
    category: 'Urban & Abandoned',
    engine: 'warehouse_forklift',
    mechanicLabel: 'Forklift Crate Sokoban Logistics',
    controlsSummary: 'Drive the forklift with WASD / Arrows / D-Pad to push wooden crates onto dock pads.',
    theme: { bg: '#181410', surface: '#28211A', accent: '#F59E0B', accentAlt: '#22C55E', text: '#FAF5EE', muted: '#B5A592', border: '#4A3C2F' },
    levels: makeLevels(
      ['Loading Bay One', 'Twin Pallet Drop', 'Support Pillar Shift', 'Triple Freight Stack', 'Hidden Floor Trapdoor'],
      [
        'Push 1 shipping crate onto the green dock manifest square.',
        'Slide 2 wooden pallets onto their marked dock pads.',
        'Maneuver 2 heavy crates around concrete warehouse columns.',
        'Load 3 crates cleanly without pinning any crate against the wall.',
        'Clear all 3 dock manifests around twin center pillars to reveal the trapdoor.',
      ],
      [
        'Forklifts can push crates forward—you cannot pull them back.',
        'Never wedge a crate into a wall corner unless a target pad sits there.',
        'Tap Reset Bay to try a fresh angle in one click.',
        'Think one step ahead before pushing a crate past a support pillar.',
        'A green crate outline confirms it sits perfectly on its manifest pad.',
      ]
    ),
  },
  {
    gameId: 26,
    slug: 'destroyed-shopping-complex',
    name: 'Destroyed Shopping Complex',
    category: 'Urban & Abandoned',
    engine: 'complex_wires',
    mechanicLabel: 'Tripwire Cut Sequencer & Rubble Defusal',
    controlsSummary: 'Follow the safety manual rules to snip live colored security wires in exact safe order.',
    theme: { bg: '#191213', surface: '#291D1F', accent: '#FB7185', accentAlt: '#FBBF24', text: '#FFF1F2', muted: '#BCA0A4', border: '#4E3439' },
    levels: makeLevels(
      ['Kiosk Tripwire (3 Wires)', 'Escalator Junction (4 Wires)', 'Vault Relay Box (4 Wires)', 'Twin Fuse Panel (5 Wires)', 'Core Structural Defuse (6 Wires)'],
      [
        'Cut 3 live security cables in the exact safe order shown in the Field Rule.',
        'Defuse 4 color-coded wires following strict voltage priority.',
        'Neutralize 4 tripped wires without crossing a live breaker rule.',
        'Cut 5 junction wires in strict deduction order.',
        'Disarm the full 6-wire Main Structural Collapse relay box cleanly.',
      ],
      [
        'Read each short numbered safety card directly above the cable tray.',
        'Click the insulated cable wire itself to snip it cleanly with wire cutters.',
        'A wrong cut triggers a harmless spark and resets the panel so you can retry.',
        'Follow rules from Step 1 to the last wire—order matters!',
        'Snipped wires curl open and show a bright green safe tag.',
      ]
    ),
  },
  {
    gameId: 27,
    slug: 'empty-parking-building',
    name: 'Empty Parking Building',
    category: 'Urban & Abandoned',
    engine: 'parking_unblock',
    mechanicLabel: 'Rush-Hour Sliding Car Garage',
    controlsSummary: 'Slide parked cars along their lane axis to clear a straight exit for the crimson sedan.',
    theme: { bg: '#131518', surface: '#20242A', accent: '#EF4444', accentAlt: '#FBBF24', text: '#F4F5F7', muted: '#9DA5B0', border: '#38404A' },
    levels: makeLevels(
      ['Level B1 Exit Lane', 'Double Sedan Block', 'Tight Concrete Ramp', 'Rush-Hour Jam', 'Rooftop Getaway Grid'],
      [
        'Slide the blocking van out of the way to drive the red sedan out the right exit.',
        'Shift 3 parked vehicles to open a clean exit corridor.',
        'Rearrange horizontal and vertical sedans in the cramped 5x5 bay.',
        'Clear a tangled multi-car jam blocking the central ramp lane.',
        'Solve the full 6-car rooftop gridlock to escape the parking deck.',
      ],
      [
        'Horizontal cars only slide Left/Right; vertical vans only slide Up/Down.',
        'Click a vehicle and tap the directional arrow buttons (or drag it) to shift 1 slot.',
        'Clear the vertical blockers crossing the red car’s horizontal exit row.',
        'Look at the glowing EXIT arrow on the right wall.',
        'Reset returns all cars neatly to their starting parking stalls.',
      ]
    ),
  },
  {
    gameId: 28,
    slug: 'abandoned-construction-site',
    name: 'Abandoned Construction Site',
    category: 'Urban & Abandoned',
    engine: 'crane_balance',
    mechanicLabel: 'Tower Crane Torque & Fulcrum Balance',
    controlsSummary: 'Place steel weights onto left and right girder hooks until torque balances to zero.',
    theme: { bg: '#181510', surface: '#292218', accent: '#FACC15', accentAlt: '#FB923C', text: '#FCF9EE', muted: '#B5AC94', border: '#4C402E' },
    levels: makeLevels(
      ['Single Beam Drop', 'Offset Fulcrum Load', 'Twin Steel Girders', 'Counterweight Precision', 'Skyscraper Truss Finale'],
      [
        'Balance the steel girder by hanging a matching counterweight on the right.',
        'Compute Weight × Distance to level the beam evenly.',
        'Distribute 2 steel I-beams across asymmetric crane hooks.',
        'Place 3 loads on left/right slots to achieve exact zero-tilt torque.',
        'Balance the massive 4-block truss girder perfectly horizontal.',
      ],
      [
        'Torque = Weight × Distance from the center pivot triangle!',
        'For example, a 4-ton load at distance 2 equals an 8-ton load at distance 1.',
        'Pick a steel weight from the crane tray and tap any numbered beam slot.',
        'Tap a placed weight to lift it back into the tray.',
        'When Left Torque equals Right Torque, the beam levels flat and locks green.',
      ]
    ),
  },
  {
    gameId: 29,
    slug: 'old-residential-colony',
    name: 'Old Residential Colony',
    category: 'Urban & Abandoned',
    engine: 'colony_windows',
    mechanicLabel: 'Apartment Window Signals & Intercom Grid',
    controlsSummary: 'Read neighbor intercom clues and toggle apartment windows ON/OFF to match the code.',
    theme: { bg: '#14161D', surface: '#212531', accent: '#FDE047', accentAlt: '#60A5FA', text: '#F4F6FA', muted: '#9DA6BC', border: '#363E52' },
    levels: makeLevels(
      ['Block A Intercom', 'Evening Roll Call', 'Corner Flat Rules', 'Cross-Floor Logic', 'Master Colony Signal'],
      [
        'Light up the exact 2 apartment windows requested by the ground-floor clue.',
        'Match all 4 rows of the colony facade to the caretaker’s notes.',
        'Satisfy exact lit-window counts for every floor and vertical stairwell.',
        'Decode a 4x4 colony grid matching row & column sums (Nonogram-style!).',
        'Recreate the full 4x4 master apartment window signal to unlock the mailbox.',
      ],
      [
        'Click any apartment window to turn its warm interior lamp ON or OFF.',
        'Numbers beside each row and above each column tell you how many windows must be LIT.',
        'Rows that match their target count glow crisp emerald.',
        'Start with any row showing “0” (all dark) or “4” (all lit).',
        'When every row and column count turns green, the main gate opens.',
      ]
    ),
  },
  {
    gameId: 30,
    slug: 'underground-tunnel-network',
    name: 'Underground Tunnel Network',
    category: 'Urban & Abandoned',
    engine: 'tunnel_flashlight',
    mechanicLabel: 'Flashlight Fog-of-War Tunnel Maze',
    controlsSummary: 'Navigate a pitch-dark maze using your flashlight cone; collect valve seals and reach exit.',
    theme: { bg: '#0D0E12', surface: '#171922', accent: '#FBBF24', accentAlt: '#22D3EE', text: '#F2F4F8', muted: '#8E94A6', border: '#2D3142' },
    levels: makeLevels(
      ['Service Crawlway', 'East Valve Branch', 'Dark Junction Loop', 'Twin Seal Labyrinth', 'Surface Escape Ladder'],
      [
        'Navigate the dark tunnel maze to reach the green exit ladder.',
        'Find 1 Brass Valve seal inside the side corridor, then escape.',
        'Explore the branching dark maze collecting 2 valve seals.',
        'Trace the winding labyrinth while remembering already-lit junctions.',
        'Collect all 3 glowing valve seals inside the grand tunnel maze to unseal the exit.',
      ],
      [
        'Only tiles near your flashlight beam stay brightly visible—remember turns!',
        'Previously visited tiles remain faintly mapped so you never walk in circles.',
        'The glowing blue valve seals must all be collected before entering the exit.',
        'Move smoothly using WASD, Arrow Keys, or the touch D-Pad.',
        'A soft arrow pulse on the HUD shows the count of remaining valve seals.',
      ]
    ),
  },

  // ==================== 31–40: HORROR & MYSTERY ====================
  {
    gameId: 31,
    slug: 'abandoned-graveyard',
    name: 'Abandoned Graveyard',
    category: 'Horror & Mystery',
    engine: 'graveyard_rub',
    mechanicLabel: 'Charcoal Headstone Rubbing & Epitaph Cipher',
    controlsSummary: 'Drag charcoal across weathered headstones to uncover engraved years and unlock the mausoleum.',
    theme: { bg: '#111315', surface: '#1D2024', accent: '#CBD5E1', accentAlt: '#FBBF24', text: '#F1F5F9', muted: '#94A3B8', border: '#334155' },
    levels: makeLevels(
      ['Mossy Epitaph Stone', 'Twin Grave Gap', 'Family Plot Sum', 'Midnight Crypt Dates', 'Iron Mausoleum Lock'],
      [
        'Rub the moss off the carved slab to read the 3-digit burial year lock.',
        'Uncover two tombstones and enter the difference between their final digits.',
        'Scrub away lichen to reveal the epitaph inscription code.',
        'Reveal a hidden Roman numeral vault date beneath thick moss.',
        'Expose the full engraved crypt plaque and enter the 4-digit mausoleum code.',
      ],
      [
        'Hold and drag across the stone canvas to rub moss off with charcoal.',
        'Read the short riddle beneath the stone explaining which digits unlock the gate.',
        'Use Reveal Stone if a tiny moss patch blocks a corner character.',
        'Type or tap the digits directly on the iron padlock keypad below.',
        'Every gravestone code is uniquely engraved for this level.',
      ]
    ),
  },
  {
    gameId: 32,
    slug: 'ancient-cemetery-chapel',
    name: 'Ancient Cemetery Chapel',
    category: 'Horror & Mystery',
    engine: 'chapel_organ',
    mechanicLabel: 'Pipe Organ Echo Chord & Altar Unlock',
    controlsSummary: 'Listen to the cathedral organ melody and press the matching brass-trimmed keys in order.',
    theme: { bg: '#151019', surface: '#221929', accent: '#C084FC', accentAlt: '#FCD34D', text: '#F6F1FA', muted: '#AD9CB8', border: '#40304C' },
    levels: makeLevels(
      ['Vespers Triad (3 Keys)', 'Choir Echo (4 Keys)', 'Nave Resonance (5 Keys)', 'Rose Window Hymn (6 Keys)', 'Grand Requiem Finale (7 Keys)'],
      [
        'Repeat the 3-note echoing pipe organ sequence.',
        'Play back the 4-note chapel melody using real organ tones.',
        'Match the 5-key solemn hymn sequence across the brass keyboard.',
        'Perform the 6-note rising organ cadence to illuminate the rose window.',
        'Play the full 7-note Grand Requiem sequence to open the altar vault.',
      ],
      [
        'Tap Listen to Hymn to replay the organ notes anytime.',
        'Keys flash gold and display their letter note (C, D, E, F, G, A).',
        'Turn on audio to hear distinct cathedral pipe tones for every key.',
        'Take your time—only the exact key order matters.',
        'A small miss lets you replay cleanly from note 1.',
      ]
    ),
  },
  {
    gameId: 33,
    slug: 'haunted-church',
    name: 'Haunted Church',
    category: 'Horror & Mystery',
    engine: 'church_pendulum',
    mechanicLabel: 'Bell Tower Pendulum Strike Timing',
    controlsSummary: 'Watch the swinging brass pendulum and tap Ring Bell right as it passes the gold crest.',
    theme: { bg: '#141118', surface: '#211C28', accent: '#F59E0B', accentAlt: '#F87171', text: '#F7F3FA', muted: '#A99CB5', border: '#3E344A' },
    levels: makeLevels(
      ['First Midnight Toll (2)', 'Vesper Rhythm (3)', 'Storm Sway (4)', 'Accelerating Bell (5)', 'Grand Belfry Exorcism (6)'],
      [
        'Land 2 clean pendulum bell strikes inside the golden crest arc.',
        'Time 3 accurate chimes as the brass pendulum swings wider.',
        'Hit 4 consecutive golden-arc tolls under brisker momentum.',
        'Ring 5 timed bell strikes as the target zone narrows.',
        'Complete 6 crisp consecutive belfry strikes to break the haunted seal.',
      ],
      [
        'Press Ring Bell (or Spacebar) as the pendulum bob crosses straight through the amber target.',
        'Watch the swing arc rhythm—tap slightly early to compensate for reaction time.',
        'Each landed toll lights a stained-glass lantern around the clock face.',
        'If you miss the window, the current strike resets harmlessly so you can retry immediately.',
        'The bell tower opens as soon as all golden tolls ring out.',
      ]
    ),
  },
  {
    gameId: 34,
    slug: 'abandoned-orphanage',
    name: 'Abandoned Orphanage',
    category: 'Horror & Mystery',
    engine: 'orphanage_musicbox',
    mechanicLabel: 'Music Box Peg Cylinder & Lullaby Match',
    controlsSummary: 'Pin brass notes onto the spinning music-box cylinder to match the target lullaby score.',
    theme: { bg: '#171315', surface: '#261F22', accent: '#F9A8D4', accentAlt: '#FDE68A', text: '#FCF2F6', muted: '#B8A0AA', border: '#4A3B42' },
    levels: makeLevels(
      ['Nursery Tune (3 Columns)', 'Rocking Horse (4 Columns)', 'Attic Lullaby (5 Columns)', 'Twin Harmony (5 Columns)', 'Secret Playroom Box (6 Columns)'],
      [
        'Pin 3 brass teeth onto the cylinder grid matching the target music sheet.',
        'Program the 4-beat lullaby cylinder so it plays the exact tune.',
        'Match all 5 brass beats across the 4 melody rows.',
        'Place 6 pegs forming a twin-note lullaby sequence.',
        'Program the full 6-column secret music box cylinder to spring open the attic door.',
      ],
      [
        'Click any cell on the cylinder grid to insert or remove a brass pin.',
        'Compare your grid directly against the glowing target sheet beside it.',
        'Press Wind & Play to spin the drum and hear every pinned note chime.',
        'Each column plays one beat from left to right.',
        'Once your pinned notes match the score, the brass latch pops open.',
      ]
    ),
  },
  {
    gameId: 35,
    slug: 'mysterious-underground-bunker',
    name: 'Mysterious Underground Bunker',
    category: 'Horror & Mystery',
    engine: 'bunker_pipes',
    mechanicLabel: 'Hydraulic Blast-Door Pipe Manifold',
    controlsSummary: 'Rotate pressurized elbow & T-pipes so glowing coolant flows from Generator to Blast Door.',
    theme: { bg: '#101614', surface: '#1A2420', accent: '#10B981', accentAlt: '#FBBF24', text: '#ECFDF5', muted: '#8FA89C', border: '#2D4238' },
    levels: makeLevels(
      ['Intake Line (3x3)', 'Valve Bypass (4x4)', 'Dual Seal Pressure (4x4)', 'Reactor Manifold (5x5)', 'Blast Door Override (5x5)'],
      [
        'Rotate 3x3 coolant pipes to connect the Intake Pump to the Valve Output.',
        'Route hydraulic flow across a 4x4 bunker wall panel.',
        'Link straight, corner, and T-pipes around steel bulkhead struts.',
        'Connect the full 5x5 pressurized conduit grid without leaking.',
        'Pressurize the entire 5x5 Blast Door manifold and pull the Hydraulic Release.',
      ],
      [
        'Click any pipe tile to rotate it 90° clockwise.',
        'Bright emerald sections indicate active coolant pressure.',
        'Follow the glowing flow from the top-left Pump toward the bottom-right Door Seal.',
        'Blocked steel tiles cannot be rotated—build your pipe elbow around them.',
        'Hit Test Pressure once the green stream reaches the outlet.',
      ]
    ),
  },
  {
    gameId: 36,
    slug: 'abandoned-circus',
    name: 'Abandoned Circus',
    category: 'Horror & Mystery',
    engine: 'circus_mirrors',
    mechanicLabel: 'Funhouse Mirror Beam Bouncer',
    controlsSummary: 'Rotate angled circus mirrors ( /  and  \\ ) so the spotlight bounces straight onto the Star Target.',
    theme: { bg: '#1A1014', surface: '#2B1920', accent: '#FB7185', accentAlt: '#FACC15', text: '#FFF3F5', muted: '#BA98A2', border: '#4F2D3A' },
    levels: makeLevels(
      ['Single Mirror Tent', 'Double Ricochet', 'Funhouse Pillars', 'Three-Bounce Big Top', 'Grand Trapeze Spotlight'],
      [
        'Angle 1 mirror so the spotlight beam strikes the golden Star Target.',
        'Bounce the beam cleanly across 2 funhouse mirrors.',
        'Route the spotlight around striped circus pillars using 2–3 mirrors.',
        'Connect 3 angled mirrors across the 5x5 mirror hall.',
        'Bounce the final laser-bright beam through 4 funhouse mirrors to hit the Grand Trapeze.',
      ],
      [
        'Tap any mirror tile to toggle it between forward ( / ) and backward ( \\ ) slash angle.',
        'The live golden beam traces every reflection instantly in real time!',
        'Watch how light reflects 90° off each tilted mirror face.',
        'Striped circus tents block the beam—route around them.',
        'The Star Target bursts brightly the instant the beam touches it.',
      ]
    ),
  },
  {
    gameId: 37,
    slug: 'old-theatre',
    name: 'Old Theatre',
    category: 'Horror & Mystery',
    engine: 'theatre_rigging',
    mechanicLabel: 'Stage Fly-Rope Rigging & Spotlight Cues',
    controlsSummary: 'Pull backstage fly-ropes to align painted backdrop flats and match the director’s RGB cue.',
    theme: { bg: '#1B1114', surface: '#2C1B20', accent: '#E11D48', accentAlt: '#FDE047', text: '#FFF1F2', muted: '#BA99A0', border: '#4F2E36' },
    levels: makeLevels(
      ['Act I Curtain Drop', 'Painted Flats Height', 'Spotlight Color Cue', 'Backstage Full Cue', 'Opening Night Finale'],
      [
        'Set the 2 fly-rope pulleys to the heights marked on the stage sheet.',
        'Align 3 painted backdrop ropes while matching the spotlight tint.',
        'Dial the exact Red/Amber/Blue stage spotlight cue and align 3 pulleys.',
        'Synchronize 4 backstage ropes and the director’s warm color mix.',
        'Complete the full 4-rope rigging sheet plus exact RGB spotlight finale cue.',
      ],
      [
        'Drag each hemp rope slider to raise or lower its matching painted flat.',
        'Read the target notch markers printed right beside each curtain rope.',
        'Mix the three color spotlight switches to match the Director’s Cue swatch.',
        'Green check indicators confirm each aligned flat.',
        'Hit Raise Curtain once every rig and spotlight matches.',
      ]
    ),
  },
  {
    gameId: 38,
    slug: 'abandoned-museum',
    name: 'Abandoned Museum',
    category: 'Horror & Mystery',
    engine: 'museum_spotter',
    mechanicLabel: 'Artifact Forgery Spotter & Gallery Inspection',
    controlsSummary: 'Inspect side-by-side museum exhibits and click every subtle forgery difference on the copy.',
    theme: { bg: '#141317', surface: '#222027', accent: '#E0B96B', accentAlt: '#A78BFA', text: '#F7F4EE', muted: '#ABA5B3', border: '#3F3A47' },
    levels: makeLevels(
      ['Roman Coin Plate (2 Flaws)', 'Starry Vase (3 Flaws)', 'Crown Portrait (3 Flaws)', 'Astrolabe Chart (4 Flaws)', 'Imperial Gallery Forgery (5 Flaws)'],
      [
        'Spot and click 2 subtle differences between the Original and the Forgery.',
        'Find all 3 altered details hidden on the museum artifact copy.',
        'Inspect the framed gallery canvas to circle 3 subtle anomalies.',
        'Examine the intricate relic blueprint to spot 4 forged marks.',
        'Uncover all 5 expert-level alterations on the Imperial Gallery masterpiece.',
      ],
      [
        'Compare shapes, tiny dots, missing lines, and tilted color hues carefully.',
        'Click directly on the altered spot inside the right-hand “Suspected Copy” frame.',
        'Found flaws highlight in glowing gold on both plates!',
        'Need help? Tap Hint to briefly pulse the quadrant containing a missed flaw.',
        'Every artifact artwork is procedurally drawn with razor-sharp SVG detail.',
      ]
    ),
  },
  {
    gameId: 39,
    slug: 'secret-research-facility',
    name: 'Secret Research Facility',
    category: 'Horror & Mystery',
    engine: 'facility_dna',
    mechanicLabel: 'DNA Helix Base-Pair Splicer',
    controlsSummary: 'Click complementary nucleotide tiles (A↔T, C↔G) to splice unstable strands securely.',
    theme: { bg: '#0D1419', surface: '#16222B', accent: '#2DD4BF', accentAlt: '#F43F5E', text: '#ECFEFF', muted: '#8FA8B5', border: '#273D4C' },
    levels: makeLevels(
      ['Base Sequence (4 Pairs)', 'Mutant Strand (5 Pairs)', 'Double Helix Gap (6 Pairs)', 'Enzyme Lock (7 Pairs)', 'Omega Containment Sequence (8 Pairs)'],
      [
        'Fill the 4 missing complementary DNA bases using rule A↔T and C↔G.',
        'Pair 5 nucleotide slots on the containment strand.',
        'Repair a damaged 6-base gene sequence without triggering mismatch error.',
        'Splice 7 active base pairs under elevated containment reading.',
        'Complete the full 8-base Omega DNA helix lock to open the chamber.',
      ],
      [
        'Remember the universal pairing rule: A always bonds with T; C always bonds with G.',
        'Click any blank slot along the lower helix strand to cycle or pick its partner.',
        'Paired rungs glow teal when bonded correctly and flash rose if mismatched.',
        'Tap Verify Helix once every rung is filled.',
        'Use Reset Strand if you want to clear unverified rungs.',
      ]
    ),
  },
  {
    gameId: 40,
    slug: 'underground-catacombs',
    name: 'Underground Catacombs',
    category: 'Horror & Mystery',
    engine: 'catacomb_torch',
    mechanicLabel: 'Torch-Lighting Ossuary Maze',
    controlsSummary: 'Walk dark crypt halls lighting wall braziers in sequence while staying ahead of creeping mist.',
    theme: { bg: '#121010', surface: '#201B1B', accent: '#F97316', accentAlt: '#FACC15', text: '#F7F1EB', muted: '#A89B92', border: '#403431' },
    levels: makeLevels(
      ['First Brazier Hall', 'Twin Crypt Sconces', 'Ossuary Fork', 'Three-Torch Sanctum', 'Grand Catacomb Escape'],
      [
        'Light the 2 unlit wall braziers across the crypt floor and step into the arch.',
        'Find and ignite 3 sconces winding around bone pillars.',
        'Ignite 3 braziers while staying clear of dark mist vents.',
        'Light 4 braziers across the wider labyrinth before the mist closes in.',
        'Ignite all 5 ancient catacomb braziers and reach the gilded sanctuary exit.',
      ],
      [
        'Walk directly over an unlit brazier tile to ignite it with warm flame.',
        'Each lit brazier permanently brightens its surrounding crypt tiles!',
        'Avoid glowing violet mist pockets that shove you back to the start.',
        'Move with WASD, Arrow Keys, or the touch D-Pad.',
        'When all braziers burn orange, the stone exit arch opens.',
      ]
    ),
  },

  // ==================== 41–50: EXTREME ADVENTURE ====================
  {
    gameId: 41,
    slug: 'abandoned-ship',
    name: 'Abandoned Ship',
    category: 'Extreme Adventure',
    engine: 'ship_helm',
    mechanicLabel: 'Ship’s Wheel Helm & Compass Hold',
    controlsSummary: 'Turn the oak helm wheel left/right to fight drifting waves and hold the ship on target heading.',
    theme: { bg: '#0E161E', surface: '#172533', accent: '#FBBF24', accentAlt: '#38BDF8', text: '#F0F7FC', muted: '#92A8BA', border: '#2A4054' },
    levels: makeLevels(
      ['Calm Harbor Bearing', 'Side Swell Drift', 'Stormy Heading Hold', 'Dual Gust Compass', 'Captain’s Cabin Lock'],
      [
        'Hold the compass needle inside the gold heading arc for 3 seconds.',
        'Counter steady ocean swell drift to keep heading steady for 4 seconds.',
        'Steer through shifting wave gusts for 5 locked seconds.',
        'Hold course across a narrower target arc as waves push both ways.',
        'Master the full storm surge and hold the Captain’s course for 6 steady seconds.',
      ],
      [
        'Use Left/Right buttons, drag the helm wheel, or press Left/Right arrow keys.',
        'Ocean currents nudge the compass slightly—apply gentle counter-turns.',
        'The golden lock ring fills rapidly whenever your heading sits inside the green band.',
        'Don’t over-steer past center—short taps keep the wheel steady.',
        'Holding full lock unlocks the Captain’s brass strongbox.',
      ]
    ),
  },
  {
    gameId: 42,
    slug: 'deep-sea-research-station',
    name: 'Deep-Sea Research Station',
    category: 'Extreme Adventure',
    engine: 'deepsea_ballast',
    mechanicLabel: 'Ballast Pressure Equalizer & Sonar Airlock',
    controlsSummary: 'Adjust Flood/Vent ballast valves to hold exact target PSI depth pressure inside safe bands.',
    theme: { bg: '#07141C', surface: '#0E2433', accent: '#22D3EE', accentAlt: '#F43F5E', text: '#ECFEFF', muted: '#7FA6B8', border: '#1C4359' },
    levels: makeLevels(
      ['Airlock Equalize (1 Chamber)', 'Shallow Trench (2 Chambers)', 'Mid-Abyss Balance (2)', 'Deep Vent Surge (3)', 'Abyssal Trench Override (3)'],
      [
        'Adjust the Main Ballast valve until pressure hits the target PSI window.',
        'Balance Fore & Aft ballast tanks inside safe green depth margins.',
        'Equalize 2 linked chambers where flooding Fore slightly vents Aft.',
        'Stabilize 3 underwater pressure gauges under steady deep-sea drift.',
        'Bring all 3 abyssal chambers to target PSI simultaneously to unseal the airlock.',
      ],
      [
        'Use Fill (+), Vent (−), or valve sliders to dial each tank’s PSI cleanly.',
        'Linked tanks nudge neighbors slightly—adjust left-to-right then fine-tune.',
        'Every gauge shows its exact green target bracket right on the dial.',
        'Tap Equalize Airlock once every tank indicator lights cyan.',
        'Reset returns all ballast valves to neutral safely.',
      ]
    ),
  },
  {
    gameId: 43,
    slug: 'broken-lighthouse',
    name: 'Broken Lighthouse',
    category: 'Extreme Adventure',
    engine: 'lighthouse_fresnel',
    mechanicLabel: 'Fresnel Lens Prism Alignment',
    controlsSummary: 'Rotate angled crystal prisms to bounce the lighthouse lamp beam out to every Storm Buoy.',
    theme: { bg: '#0F1520', surface: '#192436', accent: '#FDE047', accentAlt: '#38BDF8', text: '#FEFCE8', muted: '#97A8C0', border: '#2D415E' },
    levels: makeLevels(
      ['Harbor Lamp Reflector', 'Dual Prism Sweep', 'Foghorn Rock Bypass', 'Three-Lens Tower', 'Grand Fresnel Beacon'],
      [
        'Rotate 1 crystal prism to aim the lighthouse lamp beam at the Storm Buoy.',
        'Bounce the white beam across 2 crystal mirrors to reach the distant reef.',
        'Route the beacon past coastal rock stacks using angled lenses.',
        'Chain 3 rotating prisms across the Fresnel housing.',
        'Align 4 precision crystal prisms to sweep light out through the storm to the harbor beacon.',
      ],
      [
        'Click any prism tile to toggle between / and \\ lens reflection.',
        'The glowing beam updates immediately with every click.',
        'Coastal rock pillars absorb light—steer the beam smoothly around them.',
        'When the golden beacon strikes the buoy, the lighthouse foghorn sounds.',
        'Trace the beam outward from the bright center lamp.',
      ]
    ),
  },
  {
    gameId: 44,
    slug: 'ancient-temple',
    name: 'Ancient Temple',
    category: 'Extreme Adventure',
    engine: 'temple_rings',
    mechanicLabel: 'Linked Concentric Stone Sun-Dial Rings',
    controlsSummary: 'Rotate giant carved stone rings—inner rings turn neighbors—to lock every glyph into the sunbeam.',
    theme: { bg: '#19140E', surface: '#2A2117', accent: '#EAB308', accentAlt: '#F97316', text: '#FDF6E3', muted: '#B5A58A', border: '#4F3E28' },
    levels: makeLevels(
      ['Sun Gate Courtyard', 'Dual Linked Stones', 'Three-Ring Sanctuary', 'Reversed Glyph Coupling', 'Chamber of the Golden Sun'],
      [
        'Rotate 2 sandstone rings until both carved sun notches point straight north.',
        'Align 2 coupled rings where turning Outer also shifts Inner.',
        'Align 3 ancient stone wheels into the vertical Sunbeam Channel.',
        'Crack 3 coupled rings with opposite rotation linkages.',
        'Lock all 4 massive concentric stone temple rings into full celestial alignment.',
      ],
      [
        'Click Rotate Left / Right on each ring; notice the linkage note on each disc.',
        'Solve the ring with the strongest linkage first, then finish the free outer ring.',
        'Each glyph snaps cleanly onto 4 compass directions (N, E, S, W).',
        'A blazing amber pillar lights up vertically when all notches meet at North.',
        'Tap Reset Stone if you want to return all rings to start positions.',
      ]
    ),
  },
  {
    gameId: 45,
    slug: 'underground-water-facility',
    name: 'Underground Water Facility',
    category: 'Extreme Adventure',
    engine: 'water_aqueduct',
    mechanicLabel: 'Aqueduct Sluice Gate & Pipe Balancing',
    controlsSummary: 'Rotate sluice valves and elbow culverts to channel water from Main Reservoir into the Cistern.',
    theme: { bg: '#0B161A', surface: '#14262E', accent: '#38BDF8', accentAlt: '#2DD4BF', text: '#F0F9FF', muted: '#89A8B5', border: '#244552' },
    levels: makeLevels(
      ['Main Culvert (3x3)', 'Twin Valve Turn (4x4)', 'Drainage Bypass (4x4)', 'High-Volume Basin (5x5)', 'Grand Aqueduct Override (5x5)'],
      [
        'Turn 3x3 culvert tiles to flow water cleanly from Inlet to Cistern Drain.',
        'Route blue water across a 4x4 underground stone channel.',
        'Connect T-valves and elbows around sealed concrete grates.',
        'Build a watertight 5x5 aqueduct channel through the lower vault.',
        'Complete the full 5x5 Grand Aqueduct line and open the sluice floodgate.',
      ],
      [
        'Tap any water pipe tile to rotate it 90° clockwise.',
        'Bright blue tiles mean live water pressure is reaching that culvert.',
        'Grated concrete tiles cannot be moved—route around them.',
        'Click Verify Flow once water fills the glowing Exit Cistern.',
        'All pipe paths are mathematically verified solvable.',
      ]
    ),
  },
  {
    gameId: 46,
    slug: 'abandoned-power-plant',
    name: 'Abandoned Power Plant',
    category: 'Extreme Adventure',
    engine: 'power_oscilloscope',
    mechanicLabel: '3-Phase Oscilloscope Waveform Sync',
    controlsSummary: 'Tune Frequency, Amplitude, and Phase sliders until your live sine wave locks onto the grid wave.',
    theme: { bg: '#0B1114', surface: '#131E24', accent: '#4ADE80', accentAlt: '#FACC15', text: '#ECFEF2', muted: '#88A698', border: '#22383E' },
    levels: makeLevels(
      ['Frequency Match', 'Amplitude Calibration', 'Dual Wave Lock', 'Phase Shift Sync', 'Full Turbine Synchronization'],
      [
        'Adjust the Frequency slider until your green sine wave overlaps the gold guide.',
        'Match both Frequency and Amplitude to bring Generator 1 online.',
        'Sync Frequency, Amplitude, and slight Phase offset cleanly.',
        'Dial tighter tolerance across all 3 turbine wave parameters.',
        'Lock the full 3-phase high-voltage waveform to restart the Power Plant!',
      ],
      [
        'Watch the live animated oscilloscope canvas directly above the sliders.',
        'Start with Amplitude (wave height), then Frequency (wave count), then Phase (horizontal shift).',
        'A crisp emerald match counter climbs toward 100% as the waves overlap.',
        'Lock Turbine activates as soon as alignment exceeds 96%.',
        'Smooth small nudges work best for Phase alignment.',
      ]
    ),
  },
  {
    gameId: 47,
    slug: 'massive-dam-facility',
    name: 'Massive Dam Facility',
    category: 'Extreme Adventure',
    engine: 'dam_hydro',
    mechanicLabel: 'Spillway Hydro-Balance & Turbine Gates',
    controlsSummary: 'Open and throttle spillway gates to balance exact outflow volume and hold the safe reservoir crest.',
    theme: { bg: '#0D151B', surface: '#172530', accent: '#60A5FA', accentAlt: '#34D399', text: '#EFF6FF', muted: '#91A7BD', border: '#2A4357' },
    levels: makeLevels(
      ['Single Spillway Crest', 'Dual Gate Release', 'Storm Runoff Surge', 'Tri-Gate Precision', 'Master Floodgate Override'],
      [
        'Set 2 spillway gate sliders so total outflow matches the exact target m³/s.',
        'Balance 3 floodgates while keeping the reservoir gauge safely in the emerald zone.',
        'Hit exact outflow under high inflow surge across 3 gates.',
        'Throttle 3 coupled spillway gates without overtopping either wall.',
        'Stabilize all 4 Massive Dam turbines to exact target flow to unlock the control room.',
      ],
      [
        'Each spillway gate releases its slider percentage × gate capacity.',
        'Watch the live total outflow readout compared against the target amber bar.',
        'Larger center gates make coarse changes; side gates fine-tune cleanly.',
        'No timer fails you—hit Engage Turbines once the gauge sits squarely inside green.',
        'Use Reset Gates to return to neutral flow.',
      ]
    ),
  },
  {
    gameId: 48,
    slug: 'remote-island',
    name: 'Remote Island',
    category: 'Extreme Adventure',
    engine: 'island_craft',
    mechanicLabel: 'Castaway Forage, Craft & Rescue Beacon',
    controlsSummary: 'Search island zones to forage Timber, Rope, Flint, & Mirror, then craft the rescue gear.',
    theme: { bg: '#0E1A18', surface: '#182C28', accent: '#2DD4BF', accentAlt: '#FBBF24', text: '#F0FDF9', muted: '#8FAFA7', border: '#2C4F48' },
    levels: makeLevels(
      ['Shoreline Campfire', 'Driftwood Raft', 'Signal Mirror Tower', 'Full Compass Kit', 'Island Rescue Beacon'],
      [
        'Forage Timber and Flint along the beach cove to craft a Signal Campfire.',
        'Collect Timber, Rope, and Sail Cloth across 3 coves to build the Raft.',
        'Gather Bamboo, Rope, and Signal Mirror to mount the cliffside beacon.',
        'Recover 4 scattered resources across beach, jungle, and wreck to craft the Rescue Compass.',
        'Gather all island materials and complete the 3-step Signal Beacon & Escape Launch!',
      ],
      [
        'Click glowing island landmarks (Beach, Wreck, Jungle, Cliff) to collect hidden resources.',
        'Once every listed ingredient shows a green check, click Craft Item.',
        'Some coves hold two items—click again if a shimmer remains.',
        'Watch the checklist in the recipe box to see which resource is still missing.',
        'Crafting the final survival tool automatically triggers the rescue flare!',
      ]
    ),
  },
  {
    gameId: 49,
    slug: 'abandoned-military-base',
    name: 'Abandoned Military Base',
    category: 'Extreme Adventure',
    engine: 'military_radar',
    mechanicLabel: 'Tactical Radar Sweep & Ordnance Minesweep',
    controlsSummary: 'Scan sector tiles using radar echo distances to flag hidden mines and secure the base.',
    theme: { bg: '#101610', surface: '#1A241A', accent: '#84CC16', accentAlt: '#EF4444', text: '#F4FBE8', muted: '#95AA8A', border: '#2F422D' },
    levels: makeLevels(
      ['Perimeter Grid (5x5)', 'Radar Outpost (5x5)', 'Helipad Sweep (6x6)', 'Munitions Yard (6x6)', 'Command Bunker Lock (7x7)'],
      [
        'Clear every safe tactical sector around 3 hidden landmines.',
        'Secure the 5x5 outpost dodging 4 buried charges.',
        'Clear the 6x6 helipad grid using live radar echo counts.',
        'Defuse/bypass 7 hidden mines inside the munitions perimeter.',
        'Complete the full 7x7 Command Bunker sweep dodging 9 live ordnance mines.',
      ],
      [
        'Numbers show how many mines lie in the 8 surrounding radar cells.',
        'Toggle Flag Mode (or right-click) to plant red hazard markers safely.',
        'Empty “0” sectors automatically sweep open adjacent clear zones.',
        'Use Reset Sector anytime if a charge triggers.',
        'Clear all non-mine cells to unseal the bunker.',
      ]
    ),
  },
  {
    gameId: 50,
    slug: 'mysterious-underground-city',
    name: 'Mysterious Underground City',
    category: 'Extreme Adventure',
    engine: 'underground_city_finale',
    mechanicLabel: 'Grand Astral Sanctuary (Multi-System Citadel)',
    controlsSummary: 'Solve a unique rotating district challenge each level—rings, optics, pipes, chimes & core!',
    theme: { bg: '#0E0D18', surface: '#19172B', accent: '#FBBF24', accentAlt: '#A78BFA', text: '#FAF8FF', muted: '#A39EC4', border: '#35315C' },
    levels: makeLevels(
      ['Gate of Bronze Rings', 'Mirror Hall Aqueduct', 'Echoing Spire Chimes', 'Astral Flow Conduit', 'The Celestial Core Boss'],
      [
        'Align the 3 carved Bronze Gate rings straight into the citadel sunbeam.',
        'Bounce the underground sunlight crystal beam past pillars to ignite the Spire.',
        'Perform the 6-note echoing Astral Spire harmonic chime sequence.',
        'Restore all 4 color-coded Astral energy lines across the subterranean grid.',
        'Crack the final 4-ring Celestial Core Lock with coupled planetary gears to awaken the Lost City!',
      ],
      [
        'Every level in the Underground City tests a different ancient district system!',
        'Watch each district’s short glowing objective cue right beneath the title.',
        'Use the district Hint button anytime for step-by-step guidance.',
        'Levels 1–4 awaken the outer city seals; Level 5 unlocks the Grand Core.',
        'Completing Level 5 unveils the Lost City and unlocks your special ZENZE dress price!',
      ]
    ),
  },
];

export const UNIQUE_GAME_MAP = new Map<number, UniqueGameBlueprint>(
  UNIQUE_GAMES_CATALOG.map((g) => [g.gameId, g])
);

export function getUniqueGameBlueprint(gameId: number): UniqueGameBlueprint {
  return UNIQUE_GAME_MAP.get(gameId) || UNIQUE_GAMES_CATALOG[0];
}
