import type { UniqueEngineFamily, UniqueGameBlueprint } from './catalog.ts';

export type UniqueDifficultyLabel =
  | 'Very Easy'
  | 'Easy'
  | 'Medium'
  | 'Hard'
  | 'Challenging';

export const UNIQUE_DIFFICULTY_OPTIONS: UniqueDifficultyLabel[] = [
  'Very Easy',
  'Easy',
  'Medium',
  'Hard',
  'Challenging',
];

export const DEFAULT_LEVEL_DIFFICULTIES: Record<1 | 2 | 3 | 4 | 5, UniqueDifficultyLabel> = {
  1: 'Very Easy',
  2: 'Easy',
  3: 'Medium',
  4: 'Hard',
  5: 'Challenging',
};

export interface UniqueLevelSettingsOverride {
  hintsEnabled?: boolean;
  difficultyLabel?: UniqueDifficultyLabel;
  hints?: [string, string, string];
}

export interface UniqueGameGlobalSettings {
  hintsEnabled: boolean;
  tutorialEnabled: boolean;
  hintsPerLevel: 1 | 2 | 3;
  hintAffectsReward: boolean;
}

export interface UniqueGameSettingsBundle {
  global: UniqueGameGlobalSettings;
  overrides: Record<string, UniqueLevelSettingsOverride>; // key: `${gameId}:${level}`
}

export const DEFAULT_UNIQUE_GAME_SETTINGS: UniqueGameSettingsBundle = {
  global: {
    hintsEnabled: true,
    tutorialEnabled: true,
    hintsPerLevel: 3,
    hintAffectsReward: false,
  },
  overrides: {},
};

export interface EngineHintProfile {
  smallClue: string;
  exampleGuide: string;
  stepByStep: string;
  mechanicIntro: string;
  tutorialSteps: [
    { title: string; body: string },
    { title: string; body: string },
    { title: string; body: string },
  ];
}

const ENGINE_HINT_PROFILES: Record<UniqueEngineFamily, EngineHintProfile> = {
  mansion_vault: {
    smallClue: 'Check each room tab marked with a small star (*) — a brass key is tucked inside one piece of furniture.',
    exampleGuide: 'Example: Tap "Grand Foyer", inspect the glowing furniture cards to grab the key, then rotate the brass rings until every gold rivet points straight UP (0°).',
    stepByStep: 'Step 1: Collect every hidden key across the rooms marked with *. Step 2: Move to the Vault Tumbler panel. Step 3: Turn each ring with the left/right arrows until its notch meets the top ▼ 0° marker. Step 4: Tap "Open Vault".',
    mechanicIntro: 'Explore rooms to collect hidden keys, then spin mechanical vault rings until they point straight up.',
    tutorialSteps: [
      { title: '1. Search Marked Rooms', body: 'Rooms with a star (*) still hide a key. Tap a room tab, then tap furniture cards to search inside.' },
      { title: '2. Unlock the Vault Rings', body: 'Once all keys are found, the tumbler wheel unlocks automatically on the right side.' },
      { title: '3. Align to 0° & Open', body: 'Rotate each ring so its gold rivet points straight up to ▼ 0°, then press Open Vault.' },
    ],
  },
  hotel_keys: {
    smallClue: 'Match each guest tag clue to the numbered brass key peg on the concierge rack first.',
    exampleGuide: 'Example: Read the guest note carefully (floor or suite number), then hang the matching key on that room slot before spinning the safe dial.',
    stepByStep: 'Step 1: Check each key tag detail one by one. Step 2: Place all keys into their matching pegboard slots. Step 3: Use the safe dial arrows to match the highlighted secret combination and unlock Room 314.',
    mechanicIntro: 'Sort concierge room keys onto the right pegs, then turn the safe dial to match the suite code.',
    tutorialSteps: [
      { title: '1. Read Key Clues', body: 'Each brass tag matches a specific suite number or guest note on the concierge board.' },
      { title: '2. Hang Every Key', body: 'Tap a key and assign it to its matching rack slot until all pegs turn green.' },
      { title: '3. Dial the Safe', body: 'Once keys are sorted, turn the dial stops to match the shown code.' },
    ],
  },
  island_craft: {
    smallClue: 'Gather materials from the coastal landmarks before combining them at the campfire.',
    exampleGuide: 'Example: Search the Beach, Driftwood, and Cliff spots to collect wood, flint, and oil, then craft your signal tool.',
    stepByStep: 'Step 1: Visit every unsearched landmark card to collect supplies. Step 2: Check which recipe ingredient is still missing. Step 3: Tap the craft button once all ingredients glow green.',
    mechanicIntro: 'Forage supplies around the island landmarks and combine them to light the rescue beacon.',
    tutorialSteps: [
      { title: '1. Forage Landmarks', body: 'Tap each island location button to discover hidden survival items.' },
      { title: '2. Watch the Recipe', body: 'Your crafting list turns green automatically as you gather each required supply.' },
      { title: '3. Launch the Signal', body: 'When all ingredients are ready, craft the item to trigger the rescue beacon.' },
    ],
  },
  hospital_board: {
    smallClue: 'Compare the ward name and patient condition on the left with the matching timestamped chart note on the right.',
    exampleGuide: 'Example: Tap "Patient #104 · Fever" on the left first — the glowing border shows you are ready to tap its matching Ward A chart on the right.',
    stepByStep: 'Step 1: Tap one patient card on the left column to select it. Step 2: Read the matching symptom/ward clue on the right column. Step 3: Tap the matching card to pin them together in green. Repeat until all records are linked.',
    mechanicIntro: 'Pin each patient record on the left to its matching medical clue on the right.',
    tutorialSteps: [
      { title: '1. Pick a Patient File', body: 'Tap any unlinked record in the left column to highlight it.' },
      { title: '2. Link the Right Clue', body: 'Tap the matching ward note in the right column. Correct links turn green!' },
      { title: '3. Clear the Board', body: 'Wrong links reset your selection safely so you can try again without penalty.' },
    ],
  },
  airport_radar: {
    smallClue: 'Match the flight code prefix and runway note between the left departure board and the right gate list.',
    exampleGuide: 'Example: Select a flight card first, then check which gate card references its route or runway.',
    stepByStep: 'Step 1: Tap an unassigned Flight ID on the left. Step 2: Scan the right column for its matching gate/runway note. Step 3: Confirm every flight turns green to clear departures.',
    mechanicIntro: 'Link each flight ID on the split-flap board to its verified boarding gate.',
    tutorialSteps: [
      { title: '1. Select a Flight', body: 'Tap a flight row on the left board to highlight it.' },
      { title: '2. Choose the Gate', body: 'Tap the matching gate card on the right column.' },
      { title: '3. Clear All Flights', body: 'Once every pair turns green, the runway clears automatically.' },
    ],
  },
  ghost_timeline: {
    smallClue: 'Look closely at the AM/PM clock times — morning events always belong at the top, nightfall at the bottom.',
    exampleGuide: 'Example: Tap a 6:15 AM card and then tap whatever is currently in the first slot to swap them.',
    stepByStep: 'Step 1: Find the earliest clock time and swap it into Slot 1. Step 2: Find the next earliest time and swap it into Slot 2. Step 3: Continue top-to-bottom until every card shows a green check.',
    mechanicIntro: 'Swap witness cards so events run in exact chronological order from morning to night.',
    tutorialSteps: [
      { title: '1. Check Timestamps', body: 'Earliest morning time goes at the top; latest evening time goes at the bottom.' },
      { title: '2. Tap Two Cards to Swap', body: 'Select one card, then tap another card to exchange their positions.' },
      { title: '3. Watch Green Checks', body: 'Correctly ordered cards confirm with a green checkmark.' },
    ],
  },
  colony_windows: {
    smallClue: 'Start with rows or columns whose target number is 0 (leave all off) or equals the full row length (turn all on).',
    exampleGuide: 'Example: If a row says "3", all 3 windows in that row must be lit amber.',
    stepByStep: 'Step 1: Toggle rows with full or zero counts first. Step 2: Check each column total along the top edge. Step 3: Flip remaining windows until every row and column count turns green.',
    mechanicIntro: 'Toggle apartment windows on/off until every row and column matches its lit-window count.',
    tutorialSteps: [
      { title: '1. Read Row & Column Numbers', body: 'Each number tells you how many windows should be lit in that line.' },
      { title: '2. Tap Windows to Toggle', body: 'Tap a window square to switch its warm light ON or OFF.' },
      { title: '3. Match Every Line', body: 'When all row and column counts match their targets, the level completes.' },
    ],
  },
  museum_spotter: {
    smallClue: 'Compare the right painting carefully against the original on the left, scanning one quadrant at a time.',
    exampleGuide: 'Example: Check the top corners, frame corners, center shape color, and bottom details side by side.',
    stepByStep: 'Step 1: Scan the top half of both paintings for altered shapes or missing dots. Step 2: Scan the center and bottom edge. Step 3: Tap directly on each difference on the forgery canvas.',
    mechanicIntro: 'Spot the hidden visual anomalies on the forgery painting compared with the original.',
    tutorialSteps: [
      { title: '1. Compare Side by Side', body: 'Left is the authentic artwork; right has hidden forgery differences.' },
      { title: '2. Tap Each Difference', body: 'Click or tap directly on altered spots in the right painting.' },
      { title: '3. Find All Anomalies', body: 'The counter tracks how many differences remain to verify the forgery.' },
    ],
  },
  prison_stealth: {
    smallClue: 'Watch the guard searchlight rhythm first — safe tiles stay dark every other pulse. Aim for the amber gate switch!',
    exampleGuide: 'Example: Move step-by-step using the D-Pad or Arrow Keys. If a light flickers on the tile ahead, wait one beat before stepping.',
    stepByStep: 'Step 1: Walk down to the amber gate switch (left side) without stepping into a lit beam. Step 2: Flip the switch to open the barred door. Step 3: Continue right through the open door to reach the green EXIT tile.',
    mechanicIntro: 'Time your steps past sweeping searchlights, flip the gate switch, and escape through EXIT.',
    tutorialSteps: [
      { title: '1. Move One Tile at a Time', body: 'Use Arrow keys, WASD, or the mobile D-Pad below the grid.' },
      { title: '2. Flip the Amber Switch', body: 'Stepping onto the amber switch opens the locked barred gate.' },
      { title: '3. Avoid Lit Beams & Exit', body: 'Red/lit beams blink off every beat. Wait for dark tiles and reach EXIT.' },
    ],
  },
  forest_trail: {
    smallClue: 'Follow safe open stone tiles slowly — your lantern reveals nearby traps and glowing beacons as you move.',
    exampleGuide: 'Example: Explore around the perimeter first to pick up every beacon before walking to the bottom-right exit.',
    stepByStep: 'Step 1: Move carefully with Arrow Keys or D-Pad so your light sweeps each row. Step 2: Step around dark snare markers and collect every glowing beacon. Step 3: Head straight to the green EXIT tile.',
    mechanicIntro: 'Guide your lantern through the foggy forest, avoid snares, and collect glowing trail beacons.',
    tutorialSteps: [
      { title: '1. Move Slowly in Fog', body: 'Arrow keys / WASD / D-Pad move your lantern one step at a time.' },
      { title: '2. Gather Trail Beacons', body: 'Collect every glowing beacon before leaving the woods.' },
      { title: '3. Dodge Snares & Exit', body: 'Avoid marked traps and walk onto the green EXIT tile to finish.' },
    ],
  },
  swamp_lily: {
    smallClue: 'Each lily pad sinks once you leave it — look for edge pads first so you never trap yourself.',
    exampleGuide: 'Example: Trace your route visually before taking the first jump so you finish next to the shore exit.',
    stepByStep: 'Step 1: Start from the glowing bank tile and step onto neighboring corner pads first. Step 2: Sweep systematically row by row without leaving isolated islands. Step 3: Use Reset anytime if you box yourself in.',
    mechanicIntro: 'Hop across every floating lily pad once before they sink to reach the opposite shore.',
    tutorialSteps: [
      { title: '1. One Visit Per Pad', body: 'Pads sink behind you, so plan a continuous path with no backtracking.' },
      { title: '2. Clear Corners Early', body: 'Visit tight corner pads early so you do not get stranded.' },
      { title: '3. Reach the Shore', body: 'Tap Reset anytime to try a fresh route with zero penalty.' },
    ],
  },
  tunnel_flashlight: {
    smallClue: 'Keep your flashlight close to one wall to map every corridor and spot hidden valve seals.',
    exampleGuide: 'Example: Walk down the first open shaft until you spot a glowing seal, then double back toward the exit lane.',
    stepByStep: 'Step 1: Follow the open vertical corridor from the top-left start. Step 2: Collect every glowing valve seal inside side alcoves. Step 3: Move right across the bottom opening to reach EXIT.',
    mechanicIntro: 'Sweep your flashlight beam through dark tunnels to locate seals and reach the exit.',
    tutorialSteps: [
      { title: '1. Illuminate Nearby Tiles', body: 'Only tiles near your flashlight stay visible in the tunnel.' },
      { title: '2. Collect Every Seal', body: 'Pick up all glowing seals before walking through the exit.' },
      { title: '3. Reach Bottom-Right Exit', body: 'Use the on-screen D-Pad or Arrow Keys to navigate smoothly.' },
    ],
  },
  catacomb_torch: {
    smallClue: 'Step directly over every unlit brazier icon to ignite it — lit braziers stay bright forever.',
    exampleGuide: 'Example: Sweep the left rooms first to ignite the nearest torch, then move across the center column.',
    stepByStep: 'Step 1: Move to each dark brazier while avoiding mist hazard tiles. Step 2: Watch the brazier counter fill up until all are lit. Step 3: Walk onto the green EXIT archway.',
    mechanicIntro: 'Walk over every unlit brazier in the catacombs to ignite the passage and open the exit.',
    tutorialSteps: [
      { title: '1. Light Every Brazier', body: 'Step directly onto unlit flame tiles to kindle them.' },
      { title: '2. Dodge Mist Hazards', body: 'Keep clear of hazard tiles marked inside the corridors.' },
      { title: '3. Open the Exit Arch', body: 'When all braziers glow, reach EXIT to clear the level.' },
    ],
  },
  school_chalk: {
    smallClue: 'Wipe the dusty chalkboard panels completely to reveal the hidden locker digits underneath.',
    exampleGuide: 'Example: Tap/drag across chalk dust tiles until the numeric code shows clearly, then type that exact code on the keypad.',
    stepByStep: 'Step 1: Erase the chalk dust cells until every hidden digit is legible. Step 2: Read the digits from left to right. Step 3: Enter the code on the locker keypad and press Unlock.',
    mechanicIntro: 'Erase chalkboard dust to uncover the secret locker combination, then enter it on the keypad.',
    tutorialSteps: [
      { title: '1. Wipe the Chalk Dust', body: 'Tap dusty squares to brush them clean and reveal hidden numbers.' },
      { title: '2. Read the Full Code', body: 'Check the revealed digits from left to right.' },
      { title: '3. Unlock the Locker', body: 'Tap the digits on the keypad and confirm to open.' },
    ],
  },
  graveyard_rub: {
    smallClue: 'Brush away moss across the headstone surface so every carved symbol or digit stands out cleanly.',
    exampleGuide: 'Example: Clear the center tiles first, where carved mausoleum dates are usually inscribed.',
    stepByStep: 'Step 1: Rub every mossy patch off the stone tablet. Step 2: Read the exposed engraving from top to bottom. Step 3: Input the matching digits on the mausoleum lock.',
    mechanicIntro: 'Rub moss off old headstones with charcoal to reveal the code for the mausoleum gate.',
    tutorialSteps: [
      { title: '1. Clear Moss Patches', body: 'Tap mossy stone squares to reveal engraved clues underneath.' },
      { title: '2. Note the Digits', body: 'Combine the carved numbers in order.' },
      { title: '3. Open the Mausoleum', body: 'Enter the code on the iron lock keypad.' },
    ],
  },
  camp_morse: {
    smallClue: 'Watch the blinking lantern length: short flash = dot (•), long flash = dash (—).',
    exampleGuide: 'Example: Tap Replay Signal anytime to watch the blinks slowly as many times as you need.',
    stepByStep: 'Step 1: Press Play Signal and count each short/long flash carefully. Step 2: Use the dot/dash or letter buttons matching the pattern. Step 3: Replay the lamp whenever unsure until the message matches.',
    mechanicIntro: 'Decode the blinking campfire lantern using short dots (•) and long dashes (—).',
    tutorialSteps: [
      { title: '1. Play the Blinking Signal', body: 'Press Play to watch and hear the lantern flash the secret pattern.' },
      { title: '2. Translate Dots & Dashes', body: 'Short blink = dot (•). Long blink = dash (—).' },
      { title: '3. Submit & Check', body: 'Tap the matching answer — replay the signal anytime for free.' },
    ],
  },
  village_vanes: {
    smallClue: 'Check the compass wind arrow indicator — every rooftop vane must point into the same target wind bearing.',
    exampleGuide: 'Example: Tap a weathervane tile once to rotate it 45° or 90° clockwise toward the glowing target heading.',
    stepByStep: 'Step 1: Read the target wind direction shown above the rooftops. Step 2: Rotate each vane one by one until its arrow matches the target direction. Step 3: Watch every vane lock green.',
    mechanicIntro: 'Rotate each rooftop weathervane until all arrows align with the mountain wind direction.',
    tutorialSteps: [
      { title: '1. Check Target Wind', body: 'Read the compass heading shown at the top of the panel.' },
      { title: '2. Spin Each Vane', body: 'Tap any weathervane to rotate its arrow toward that bearing.' },
      { title: '3. Match All Rooftops', body: 'When every vane matches the target arrow, the puzzle clears.' },
    ],
  },
  library_sort: {
    smallClue: 'Read the sorting rule above the bookshelf carefully (year, Roman numeral, volume, or catalog letter).',
    exampleGuide: 'Example: In Level 1, tap the oldest year (1842) first, then tap the leftmost slot to swap it home!',
    stepByStep: 'Step 1: Check the sorting rule shown above the shelf. Step 2: Find the book that belongs in Slot 1 (far left) and swap it there. Step 3: Repeat left to right until every book spine displays a green checkmark.',
    mechanicIntro: 'Click any two antique book spines to swap them into the exact catalog order.',
    tutorialSteps: [
      { title: '1. Read the Shelf Rule', body: 'Check whether the rule sorts ascending, descending, Roman numeral, or alphabetically.' },
      { title: '2. Swap Two Spines', body: 'Tap one book to lift it, then tap a second book to swap positions.' },
      { title: '3. Lock Every Book Green', body: 'Green checkmarks appear on every spine once it rests in the right slot.' },
    ],
  },
  orphanage_musicbox: {
    smallClue: 'Listen and watch each row of pegs light up in the target melody before tapping the cylinder grid.',
    exampleGuide: 'Example: Press Play Lullaby first, then toggle the exact column notes that lit up.',
    stepByStep: 'Step 1: Press Play to preview the target lullaby pattern. Step 2: Match one column at a time from left to right. Step 3: Press Play/Verify to confirm your brass cylinder reproduces the tune.',
    mechanicIntro: 'Place brass pegs onto the rotating music box cylinder to match the lullaby melody.',
    tutorialSteps: [
      { title: '1. Listen to the Melody', body: 'Tap Play to hear and see the target tune lights.' },
      { title: '2. Place Matching Pegs', body: 'Tap cells in each column to set the matching note height.' },
      { title: '3. Play to Verify', body: 'Check your cylinder — replay the tune as often as you need.' },
    ],
  },
  facility_dna: {
    smallClue: 'Remember the DNA pairing rule: A always pairs with T, and C always pairs with G.',
    exampleGuide: 'Example: If the top strand reads A — C, the matching bottom pair is T — G.',
    stepByStep: 'Step 1: Scan the top DNA strand from left to right. Step 2: For each A tap T, for T tap A, for C tap G, for G tap C. Step 3: Lock the sequence when every base pair turns green.',
    mechanicIntro: 'Build the complementary DNA strand using A↔T and C↔G base pairs.',
    tutorialSteps: [
      { title: '1. Follow Base Rules', body: 'A pairs with T, and C pairs with G — always!' },
      { title: '2. Toggle Bottom Bases', body: 'Tap each missing bottom slot until it matches its top partner.' },
      { title: '3. Stabilize the Helix', body: 'When all pairs match cleanly, the lab seal unlocks.' },
    ],
  },
  lab_console: {
    smallClue: 'Watch each reagent slider turn green as soon as it lands inside its target percentage window.',
    exampleGuide: 'Example: Drag or tap +/- on one valve slowly until its readout matches the target value.',
    stepByStep: 'Step 1: Read the target % above each slider. Step 2: Adjust sliders one at a time until all gauges show green. Step 3: Press "Lock Equilibrium" to stabilize the experiment.',
    mechanicIntro: 'Tune every lab console valve to hit the exact target equilibrium percentage.',
    tutorialSteps: [
      { title: '1. Check Target Readouts', body: 'Each dial shows its exact required value above the slider.' },
      { title: '2. Adjust Slowly', body: 'Slide or tap step buttons until the bar glows green.' },
      { title: '3. Lock Equilibrium', body: 'Press the confirm button once every gauge is green.' },
    ],
  },
  deepsea_ballast: {
    smallClue: 'Match each ballast tank PSI readout to its safe target pressure so the airlock equalizes.',
    exampleGuide: 'Example: Bring one tank close to its target PSI before adjusting the next tank.',
    stepByStep: 'Step 1: Check the safe target PSI shown for each tank. Step 2: Adjust each slider into the green zone. Step 3: Press "Equalize Airlock".',
    mechanicIntro: 'Balance the submarine ballast tanks to match the safe airlock pressure.',
    tutorialSteps: [
      { title: '1. Read Target PSI', body: 'Each tank displays its safe pressure mark clearly.' },
      { title: '2. Balance the Tanks', body: 'Adjust sliders until every readout glows green.' },
      { title: '3. Equalize Airlock', body: 'Tap Equalize Airlock to finish the dive check.' },
    ],
  },
  dam_hydro: {
    smallClue: 'Balance spillway flow meters (m³/s) into their marked target ranges to prevent overflow.',
    exampleGuide: 'Example: Fine-tune the first turbine valve until the green checkmark appears before tuning the second.',
    stepByStep: 'Step 1: Read each turbine’s target m³/s flow rate. Step 2: Adjust valves smoothly into the target band. Step 3: Press "Engage Turbines".',
    mechanicIntro: 'Regulate hydroelectric spillway gates to match target river flow rates.',
    tutorialSteps: [
      { title: '1. Read Target Flow', body: 'Look at the target m³/s label above each gate control.' },
      { title: '2. Tune Each Valve', body: 'Move each slider until its reading hits the safe green band.' },
      { title: '3. Engage Turbines', body: 'Tap Engage Turbines to restore power cleanly.' },
    ],
  },
  power_oscilloscope: {
    smallClue: 'Match frequency first (wave spacing), then match amplitude (wave height) until both sine curves overlap.',
    exampleGuide: 'Example: Adjust Frequency until peaks line up horizontally, then tweak Amplitude so heights match.',
    stepByStep: 'Step 1: Drag Frequency until the live curve repeats at the same width as the target curve. Step 2: Adjust Amplitude so peak height aligns. Step 3: Adjust Phase if needed until the waveform locks green.',
    mechanicIntro: 'Tune Frequency, Amplitude, and Phase sliders until your live waveform matches the target wave.',
    tutorialSteps: [
      { title: '1. Match Wave Width', body: 'Tune Frequency until peaks line up horizontally.' },
      { title: '2. Match Wave Height', body: 'Tune Amplitude until peaks touch the dotted guide wave.' },
      { title: '3. Lock Resonance', body: 'Hold steady inside the match zone to stabilize the grid.' },
    ],
  },
  mall_breaker: {
    smallClue: 'Flip circuit breakers so the total active wattage equals the exact required load without tripping.',
    exampleGuide: 'Example: Start with larger breaker numbers first, then top up with small breakers to hit the target sum.',
    stepByStep: 'Step 1: Read the Target Watts readout at the top. Step 2: Switch breakers ON until your live total gets close without going over. Step 3: Toggle the final small switch to match the target exactly.',
    mechanicIntro: 'Toggle mall power breakers ON/OFF until total wattage matches the exact target load.',
    tutorialSteps: [
      { title: '1. Check Target Load', body: 'Compare Current Watts against the Target Watts indicator.' },
      { title: '2. Flip Individual Breakers', body: 'Tap any breaker switch to add or subtract its wattage.' },
      { title: '3. Match Exactly', body: 'Hit the exact target number to restore mall lights.' },
    ],
  },
  city_lightsout: {
    smallClue: 'Remember that tapping a tile toggles that tile AND its direct up/down/left/right neighbors.',
    exampleGuide: 'Example: Look for a cross-shaped cluster of lit tiles — tapping its center flips all 5 at once!',
    stepByStep: 'Step 1: Work row by row from the top toward the bottom. Step 2: When a tile in the top row is still ON, tap the tile directly below it. Step 3: Repeat downward until every lamp turns OFF.',
    mechanicIntro: 'Toggle streetlamps (plus their cross neighbors) until the entire city grid is balanced.',
    tutorialSteps: [
      { title: '1. Understand Cross Flip', body: 'Tapping any tile switches it and its up/down/left/right neighbors.' },
      { title: '2. Clear Row by Row', body: 'Fix the top row first by tapping directly below any remaining lit lamp.' },
      { title: '3. Complete the Grid', body: 'Use Reset anytime if you want a clean starting pattern.' },
    ],
  },
  complex_wires: {
    smallClue: 'Read the safety instruction rule above the junction box BEFORE snipping any colored wire.',
    exampleGuide: 'Example: Check wire color and position carefully — never cut randomly when the rule specifies which wire to disarm.',
    stepByStep: 'Step 1: Read the disarm rule card word for word. Step 2: Match each wire against the rule condition (color, stripe, or count). Step 3: Snip only the indicated wire to disarm safely.',
    mechanicIntro: 'Follow the safety rule card to snip the exact right wires in the control panel.',
    tutorialSteps: [
      { title: '1. Read the Safety Rule', body: 'The rule tells you exactly which wire color or slot to cut first.' },
      { title: '2. Inspect Each Wire', body: 'Double-check color and order before tapping the scissors.' },
      { title: '3. Disarm Safely', body: 'Wrong cuts give clear feedback and let you retry cleanly.' },
    ],
  },
  factory_gears: {
    smallClue: 'Connect the spinning drive gear on the left to the goal gear on the right with matching teeth contact.',
    exampleGuide: 'Example: Place or click gear slots between the driver and target shaft so rotation passes across every link.',
    stepByStep: 'Step 1: Check where the powered drive gear sits. Step 2: Enable/rotate intermediate gears so the chain reaches the output axle. Step 3: Verify the output gear spins green.',
    mechanicIntro: 'Engage mechanical gears so torque transfers from the drive shaft to the exit gear.',
    tutorialSteps: [
      { title: '1. Find the Drive Gear', body: 'The powered gear sits at the start of the assembly.' },
      { title: '2. Bridge the Shafts', body: 'Tap slots to connect a continuous chain to the goal axle.' },
      { title: '3. Spin to Clear', body: 'Once every required gear meshes cleanly, the machine unlocks.' },
    ],
  },
  garage_engine: {
    smallClue: 'Tune each cylinder valve/timing dial into its green optimal range before starting ignition.',
    exampleGuide: 'Example: Adjust Spark, Fuel, and Airflow one dial at a time until all checkmarks light up green.',
    stepByStep: 'Step 1: Read the target mark on each engine dial. Step 2: Step each dial into its green window. Step 3: Hit Ignition to fire the engine smoothly.',
    mechanicIntro: 'Calibrate fuel, spark, and timing dials to bring the stalled engine back to life.',
    tutorialSteps: [
      { title: '1. Check Each Dial', body: 'Each gauge displays its target sweet spot.' },
      { title: '2. Tune Into Green', body: 'Tap controls until every needle or bar turns green.' },
      { title: '3. Turn the Ignition', body: 'Press Start / Test Engine once all dials are ready.' },
    ],
  },
  temple_rings: {
    smallClue: 'Align the outer ring notch first, then work inward toward the center medallion.',
    exampleGuide: 'Example: Rotate each stone ring until its carved gold emblem points directly at the top temple pointer.',
    stepByStep: 'Step 1: Rotate the outer stone ring until its marker points straight up. Step 2: Align the middle ring to match the top crest. Step 3: Finish with the inner ring to unlock the sanctuary.',
    mechanicIntro: 'Spin concentric stone rings until every sacred emblem lines up with the top pointer.',
    tutorialSteps: [
      { title: '1. Watch the Top Crest', body: 'Every ring’s golden notch must face straight UP toward the pointer.' },
      { title: '2. Outer to Inner', body: 'Align the outer ring first, then adjust inner rings cleanly.' },
      { title: '3. Open the Relic Gate', body: 'When all rings align green, the temple door opens.' },
    ],
  },
  jungle_totem: {
    smallClue: 'Rotate each carved totem segment so its symbol faces forward to match the target sun icon.',
    exampleGuide: 'Example: Start with the top totem block and spin downward row by row.',
    stepByStep: 'Step 1: Check the target glyph required on each row. Step 2: Tap each totem block until its lit face matches the clue. Step 3: Complete the stack to awaken the temple bridge.',
    mechanicIntro: 'Rotate stacked stone totem blocks until all carved glyphs match the sun alignment.',
    tutorialSteps: [
      { title: '1. Read Each Row Target', body: 'Each stone segment shows the icon it needs to display.' },
      { title: '2. Tap Blocks to Spin', body: 'Click or tap any totem face to cycle to the next symbol.' },
      { title: '3. Align the Full Stack', body: 'Matching glyphs lock green automatically.' },
    ],
  },
  cave_sonar: {
    smallClue: 'Every revealed number counts how many hidden hazards touch that square (including diagonals).',
    exampleGuide: 'Example: Use Flag mode on squares you suspect hold hazards, and tap open squares next to "0" tiles safely.',
    stepByStep: 'Step 1: Open safe tiles next to low numbers like 1 or 0. Step 2: Mark sure hazards with a Flag so you never tap them accidentally. Step 3: Clear all safe cave tiles to map the cavern.',
    mechanicIntro: 'Sweep cave sonar tiles — numbers reveal how many nearby hazards border that square.',
    tutorialSteps: [
      { title: '1. Read Sonar Numbers', body: 'A "1" means exactly 1 neighboring tile holds a hazard.' },
      { title: '2. Flag Suspected Hazards', body: 'Switch to Flag mode to mark unsafe squares clearly.' },
      { title: '3. Reveal All Safe Tiles', body: 'Clear every safe cavern cell to finish the scan.' },
    ],
  },
  military_radar: {
    smallClue: 'Read each cleared sector digit as a mine count across its 8 surrounding grid squares.',
    exampleGuide: 'Example: If a "1" touches only one hidden tile, that tile MUST be a mine — flag it immediately.',
    stepByStep: 'Step 1: Tap safe tiles next to zeros to open space quickly. Step 2: Flag tiles logically deduced from border counts. Step 3: Reveal all remaining safe radar cells.',
    mechanicIntro: 'Use radar adjacency counts to flag hidden mines and clear every safe sector.',
    tutorialSteps: [
      { title: '1. Interpret Sector Counts', body: 'Numbers show how many mines sit in the 8 surrounding squares.' },
      { title: '2. Place Flags Safely', body: 'Mark confirmed mines with Flags before clearing neighbors.' },
      { title: '3. Clear the Perimeter', body: 'You win once all safe tiles are revealed.' },
    ],
  },
  snow_iceslide: {
    smallClue: 'You slide until you hit a rock or snowbank — look for boulders that stop you aligned with the EXIT.',
    exampleGuide: 'Example: From the start, pick a direction with a rock stopper so you do not overshoot the exit row.',
    stepByStep: 'Step 1: Trace backward from the EXIT tile to find which boulder lines up with it. Step 2: Slide from rock to rock toward that stopping point. Step 3: Use Reset anytime to try a new slide angle.',
    mechanicIntro: 'Slide across frictionless ice using snow boulders to stop and glide into the exit.',
    tutorialSteps: [
      { title: '1. Boulders Are Your Brakes', body: 'You keep gliding until a rock or wall stops you.' },
      { title: '2. Work Backward from EXIT', body: 'Spot which rock stops you straight inline with the goal.' },
      { title: '3. Glide Smoothly', body: 'Use Arrow keys or the D-Pad below the grid.' },
    ],
  },
  mine_rail_sokoban: {
    smallClue: 'Never push an ore cart into a dead corner unless that corner IS its glowing goal marker.',
    exampleGuide: 'Example: Walk behind the cart on the side opposite where you want it to roll.',
    stepByStep: 'Step 1: Move behind the cart farthest from the corner goal. Step 2: Push it straight along the open rail line onto its dock. Step 3: Repeat for each cart, tapping Reset if a cart gets cornered.',
    mechanicIntro: 'Push every mine cart onto its glowing rail dock without trapping carts in corners.',
    tutorialSteps: [
      { title: '1. Push, Never Pull', body: 'Stand behind a cart and move toward it to push it one square.' },
      { title: '2. Avoid Dead Corners', body: 'Only push a cart against a wall if its goal pad sits there.' },
      { title: '3. Dock Every Cart', body: 'When all carts sit on glowing targets, the shaft unlocks.' },
    ],
  },
  warehouse_forklift: {
    smallClue: 'Leave open aisle lanes around your forklift so you can get behind every crate cleanly.',
    exampleGuide: 'Example: Push the center crate out into the open floor first before moving wall crates.',
    stepByStep: 'Step 1: Push one crate at a time toward the closest marked shipping pad. Step 2: Always check you have space on the pushing side first. Step 3: Dock all crates green to clear the bay.',
    mechanicIntro: 'Steer the forklift to push every shipping crate onto its glowing loading pad.',
    tutorialSteps: [
      { title: '1. Plan Pushing Space', body: 'You need an empty tile behind each crate to push it forward.' },
      { title: '2. Dock One Crate at a Time', body: 'Green borders confirm a crate is resting safely on a pad.' },
      { title: '3. Reset Freely', body: 'Use Reset anytime to rearrange cleanly with no penalty.' },
    ],
  },
  parking_unblock: {
    smallClue: 'Slide vertical blocker cars UP/DOWN out of the highlighted exit lane so the red car can drive straight right.',
    exampleGuide: 'Example: Clear the tall vertical truck blocking the middle row first before nudging shorter cars.',
    stepByStep: 'Step 1: Identify which cars block the exit row ahead of the target car. Step 2: Slide vertical blockers up or down to free the lane. Step 3: Drive the target car right into the EXIT gap.',
    mechanicIntro: 'Slide parked cars along their lanes to clear a straight path to the parking exit.',
    tutorialSteps: [
      { title: '1. Respect Car Direction', body: 'Horizontal cars slide left/right; vertical cars slide up/down.' },
      { title: '2. Clear the Exit Row', body: 'Move cars crossing the exit row out of the middle lane.' },
      { title: '3. Drive Out', body: 'Slide the highlighted car straight through the EXIT arrow.' },
    ],
  },
  railway_switches: {
    smallClue: 'Trace the main route from top-left START across the top row, around the corner, and straight down to EXIT.',
    exampleGuide: 'Example: Level 1 teaches the basic click-to-rotate action — tap a track tile until its yellow rail aligns horizontally (—) on the top row!',
    stepByStep: 'Step 1: Tap every top-row tile until the rail lays flat left-to-right (—). Step 2: Turn the top-right corner tile into a downward bend (┐). Step 3: Turn the right-column tiles vertical (│) and tap "Test Line".',
    mechanicIntro: 'Tap track switch tiles to rotate rails into one continuous path from START to EXIT.',
    tutorialSteps: [
      { title: '1. Tap Any Active Tile', body: 'Each click rotates a track piece 90° clockwise.' },
      { title: '2. Watch It Light Yellow', body: 'When a track aligns correctly, its outline lights up bright yellow!' },
      { title: '3. Test the Route', body: 'Press the verify button once all main-line tiles are lit.' },
    ],
  },
  bunker_pipes: {
    smallClue: 'Connect every pipe segment into one smooth unbroken channel from top-left START to bottom-right EXIT.',
    exampleGuide: 'Example: Top row runs straight horizontally (—), top-right curves down (┐), right edge runs straight down (│).',
    stepByStep: 'Step 1: Align the top row tiles horizontally. Step 2: Rotate the top-right corner so water bends downward. Step 3: Align the right-column pipes vertically and test flow.',
    mechanicIntro: 'Rotate steel hydraulic pipes until pressure flows unbroken from START to EXIT.',
    tutorialSteps: [
      { title: '1. Rotate Pipe Tiles', body: 'Tap any bright pipe square to turn it 90°.' },
      { title: '2. Follow the Green Glow', body: 'Aligned segments light up emerald green.' },
      { title: '3. Pressurize the Line', body: 'Test flow once every segment glows green.' },
    ],
  },
  water_aqueduct: {
    smallClue: 'Rotate aqueduct channels so water travels straight across the top, curves down, and drops to the cistern.',
    exampleGuide: 'Example: Tap each tile until its blue border lights up cleanly.',
    stepByStep: 'Step 1: Click top-row tiles until they point horizontal (—). Step 2: Turn the corner tile to bend downward (┐). Step 3: Turn vertical column tiles upright (│) and open flow.',
    mechanicIntro: 'Rotate stone aqueduct troughs to route clean water from the intake to the lower cistern.',
    tutorialSteps: [
      { title: '1. Rotate Channels', body: 'Tap active water troughs to spin them into line.' },
      { title: '2. Watch Blue Borders', body: 'Each correctly positioned tile turns sky blue.' },
      { title: '3. Release Water', body: 'Press the test button once the full channel lights up.' },
    ],
  },
  metro_flow: {
    smallClue: 'Connect matching colored transit stations without crossing another line’s path.',
    exampleGuide: 'Example: Route the outermost color along the edge first to keep the center open for other lines.',
    stepByStep: 'Step 1: Connect stations along the outer wall first. Step 2: Link remaining station pairs through the open inner grid. Step 3: Confirm every color line lights up.',
    mechanicIntro: 'Draw clean non-crossing metro lines connecting each matching pair of station dots.',
    tutorialSteps: [
      { title: '1. Pick a Station Color', body: 'Start from any colored dot on the transit map.' },
      { title: '2. Link Without Crossing', body: 'Route matching pairs cleanly around other lines.' },
      { title: '3. Complete the Map', body: 'All station pairs must be connected to unlock.' },
    ],
  },
  circus_mirrors: {
    smallClue: 'Trace the spotlight beam step by step — rotate each angled mirror (/ or \\) so the ray hits the target star.',
    exampleGuide: 'Example: Watch where the light stops right now and click ONLY that mirror to redirect it.',
    stepByStep: 'Step 1: Rotate the first mirror reached by the beam so it shoots toward the next mirror. Step 2: Continue turning each hit mirror in sequence. Step 3: Stop when the beam strikes the glowing goal crystal.',
    mechanicIntro: 'Angle mirrors (/ and \\) to bounce the spotlight beam straight into the target sensor.',
    tutorialSteps: [
      { title: '1. Follow the Live Beam', body: 'The glowing ray updates immediately every time you click a mirror.' },
      { title: '2. Rotate One Mirror at a Time', body: 'Start at the mirror closest to the light emitter.' },
      { title: '3. Strike the Target', body: 'Hit the glowing receiver to clear the stage.' },
    ],
  },
  lighthouse_fresnel: {
    smallClue: 'Turn each Fresnel lens prism so the lighthouse beam redirects toward the beacon target.',
    exampleGuide: 'Example: Watch the bright beam line bounce after every click — aim it straight toward the receiver ring.',
    stepByStep: 'Step 1: Rotate the prism closest to the lamp first. Step 2: Follow the reflected ray to the next prism and turn it toward the receiver. Step 3: Light up the ocean beacon to finish.',
    mechanicIntro: 'Rotate lighthouse lens prisms to guide the beam cleanly into the beacon receiver.',
    tutorialSteps: [
      { title: '1. Track the Beam', body: 'Each click rotates the lens angle immediately.' },
      { title: '2. Chain Prisms', body: 'Aim the beam from prism to prism toward the target icon.' },
      { title: '3. Ignite the Beacon', body: 'When the beam reaches the goal, the fog clears.' },
    ],
  },
  theatre_rigging: {
    smallClue: 'Set every stage rope pulley height and spotlight color to match the cue sheet shown above the stage.',
    exampleGuide: 'Example: Adjust one backdrop rope at a time until its label matches the director’s target setting.',
    stepByStep: 'Step 1: Read each cue requirement above the rig. Step 2: Match each rope height/color toggle cleanly. Step 3: Trigger the curtain cue when all indicators turn green.',
    mechanicIntro: 'Raise backdrop ropes and tune stage spotlight cues to match the director’s sheet.',
    tutorialSteps: [
      { title: '1. Check the Cue Sheet', body: 'Read each required height or spotlight color.' },
      { title: '2. Match Each Rig', body: 'Tap controls until every cue turns green.' },
      { title: '3. Run Curtain Call', body: 'Submit the cues to complete the performance.' },
    ],
  },
  waterfall_chime: {
    smallClue: 'Press Listen first and count the exact order of glowing chimes before tapping them back.',
    exampleGuide: 'Example: Repeat the melody softly out loud (1, 3, 2...) while watching the stones light up.',
    stepByStep: 'Step 1: Press Listen/Play to watch the full chime order. Step 2: Tap each matching stone in the exact same order. Step 3: Replay freely whenever you want a refresher.',
    mechanicIntro: 'Listen to the waterfall chime melody and repeat the exact sequence back.',
    tutorialSteps: [
      { title: '1. Press Listen First', body: 'Watch the stones glow and play their notes in order.' },
      { title: '2. Echo the Order', body: 'Tap the exact same stones one by one.' },
      { title: '3. Replay Anytime', body: 'You can replay the sequence as many times as you like.' },
    ],
  },
  chapel_organ: {
    smallClue: 'Press Listen to hear the organ chord melody and watch which keys glow before playing back.',
    exampleGuide: 'Example: Focus on the first two notes first, then finish the tail end of the phrase.',
    stepByStep: 'Step 1: Play the reference hymn melody. Step 2: Tap the organ keys matching the glow sequence. Step 3: Complete the final note to open the chapel sanctum.',
    mechanicIntro: 'Play back the echoing chapel organ melody note for note.',
    tutorialSteps: [
      { title: '1. Hear the Hymn', body: 'Tap Play/Listen to highlight each pipe note in order.' },
      { title: '2. Press Matching Keys', body: 'Tap the organ keys in that exact sequence.' },
      { title: '3. Unlock the Vault', body: 'Replay freely if you miss a note.' },
    ],
  },
  crane_balance: {
    smallClue: 'Torque = Weight × Distance from the center pivot! Heavy crates belong closer to the center.',
    exampleGuide: 'Example: If the left beam dips too low, slide or place a weight on the right side to level the jib.',
    stepByStep: 'Step 1: Check whether the beam tilts left or right. Step 2: Add or shift counterweight blocks on the higher side. Step 3: Hold the beam level at 0° to pass safety check.',
    mechanicIntro: 'Place counterweights along the crane arm to balance left and right torque evenly.',
    tutorialSteps: [
      { title: '1. Watch Beam Tilt', body: 'Add weight to whichever side is tilted UP higher.' },
      { title: '2. Distance Matters', body: 'Outer hooks apply stronger leverage than inner hooks.' },
      { title: '3. Level to Zero', body: 'When both sides balance equally, the crane clears.' },
    ],
  },
  church_pendulum: {
    smallClue: 'Watch the swinging bell marker slow near the center green strike zone — tap just as it approaches!',
    exampleGuide: 'Example: Count "1 - 2 - Strike" along with the rhythm so your tap hits right inside the golden band.',
    stepByStep: 'Step 1: Observe two full swings to feel the steady tempo. Step 2: Tap Strike right as the pendulum enters the glowing center window. Step 3: Land the required clean strikes to unlock the belfry.',
    mechanicIntro: 'Time your bell strikes as the swinging pendulum passes through the green center zone.',
    tutorialSteps: [
      { title: '1. Watch Two Swings', body: 'Get a feel for the steady pendulum rhythm first.' },
      { title: '2. Tap in the Green Band', body: 'Press the Strike button as the marker crosses center.' },
      { title: '3. Chain Clean Chimes', body: 'Complete the required strikes to unlock the level.' },
    ],
  },
  ship_helm: {
    smallClue: 'Steer gently left or right to keep your compass needle centered inside the green course heading band.',
    exampleGuide: 'Example: Small taps on Port/Starboard steady the ship better than turning hard all the way.',
    stepByStep: 'Step 1: Read the target heading degree shown on the compass. Step 2: Tap Port (left) or Starboard (right) to glide toward the green marker. Step 3: Hold course steadily until the voyage completes.',
    mechanicIntro: 'Turn the oak ship wheel smoothly to steer onto the target ocean compass heading.',
    tutorialSteps: [
      { title: '1. Watch the Compass', body: 'Keep your live needle aligned inside the green course zone.' },
      { title: '2. Steer Gently', body: 'Tap Left or Right to adjust against ocean swells.' },
      { title: '3. Hold Steady', body: 'Maintain the heading to clear the storm passage.' },
    ],
  },
  underground_city_finale: {
    smallClue: 'This finale rotates through the signature mechanics you mastered earlier — check the objective bar first.',
    exampleGuide: 'Example: Take your time, use Hint 1–3 freely, and follow each glowing visual highlight on the board.',
    stepByStep: 'Step 1: Read the district mechanic shown in the objective strip. Step 2: Align tiles, beams, melodies, or pendulum timing one piece at a time. Step 3: Clear all 5 chambers to unlock the Grand Sanctuary!',
    mechanicIntro: 'Master a rotating showcase of pipes, optics, music, transit flow, and timing across 5 finale chambers.',
    tutorialSteps: [
      { title: '1. Check Active District', body: 'Each finale level features a classic mechanic from earlier worlds.' },
      { title: '2. Use Free Hints Anytime', body: 'Tap 💡 Hint for progressive clues without losing progress.' },
      { title: '3. Unlock the Final Reward', body: 'Clear Level 5 to finish the entire sanctuary challenge.' },
    ],
  },
};

export function getEngineHintProfile(engine: UniqueEngineFamily): EngineHintProfile {
  return ENGINE_HINT_PROFILES[engine];
}

export function getEffectiveLevelDifficulty(
  level: 1 | 2 | 3 | 4 | 5,
  override?: UniqueLevelSettingsOverride
): UniqueDifficultyLabel {
  return override?.difficultyLabel || DEFAULT_LEVEL_DIFFICULTIES[level];
}

export function getEffectiveThreeStageHints(
  blueprint: UniqueGameBlueprint,
  level: 1 | 2 | 3 | 4 | 5,
  override?: UniqueLevelSettingsOverride
): [string, string, string] {
  const profile = ENGINE_HINT_PROFILES[blueprint.engine];
  const levelMeta = blueprint.levels[level - 1];

  const defaultH1 = `${profile.smallClue}`;
  const defaultH2 = `${profile.exampleGuide} (${levelMeta.title})`;
  const defaultH3 = `${levelMeta.hint} — ${profile.stepByStep}`;

  const custom = override?.hints;
  return [
    custom?.[0]?.trim() || defaultH1,
    custom?.[1]?.trim() || defaultH2,
    custom?.[2]?.trim() || defaultH3,
  ];
}

export function getSettingsOverrideKey(gameId: number, level: number): string {
  return `${gameId}:${level}`;
}

export function getLevelDifficultyHintNote(difficulty: UniqueDifficultyLabel): string {
  switch (difficulty) {
    case 'Very Easy':
      return 'Tutorial and basic actions';
    case 'Easy':
      return 'Simple challenges with guidance';
    case 'Medium':
      return 'More thinking, fewer hints needed';
    case 'Hard':
      return 'Multiple clues or connected tasks';
    case 'Challenging':
      return 'Final mission using skills learned earlier';
  }
}

export function sanitizeUniqueGameSettings(raw: unknown): UniqueGameSettingsBundle {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const gRaw = (obj.global && typeof obj.global === 'object' ? obj.global : {}) as Record<string, unknown>;
  const hintsPerLevelNum = Number(gRaw.hintsPerLevel);
  const hintsPerLevel: 1 | 2 | 3 =
    hintsPerLevelNum === 1 ? 1 : hintsPerLevelNum === 2 ? 2 : 3;

  const overrides: Record<string, UniqueLevelSettingsOverride> = {};
  if (obj.overrides && typeof obj.overrides === 'object') {
    for (const [key, val] of Object.entries(obj.overrides as Record<string, unknown>)) {
      if (!/^\d+:[1-5]$/.test(key) || !val || typeof val !== 'object') continue;
      const v = val as Record<string, unknown>;
      const entry: UniqueLevelSettingsOverride = {};
      if (typeof v.hintsEnabled === 'boolean') entry.hintsEnabled = v.hintsEnabled;
      if (
        typeof v.difficultyLabel === 'string' &&
        (UNIQUE_DIFFICULTY_OPTIONS as string[]).includes(v.difficultyLabel)
      ) {
        entry.difficultyLabel = v.difficultyLabel as UniqueDifficultyLabel;
      }
      if (Array.isArray(v.hints)) {
        entry.hints = [
          String(v.hints[0] ?? '').trim(),
          String(v.hints[1] ?? '').trim(),
          String(v.hints[2] ?? '').trim(),
        ];
      }
      if (Object.keys(entry).length > 0) overrides[key] = entry;
    }
  }

  return {
    global: {
      hintsEnabled: typeof gRaw.hintsEnabled === 'boolean' ? gRaw.hintsEnabled : true,
      tutorialEnabled: typeof gRaw.tutorialEnabled === 'boolean' ? gRaw.tutorialEnabled : true,
      hintsPerLevel,
      hintAffectsReward: typeof gRaw.hintAffectsReward === 'boolean' ? gRaw.hintAffectsReward : false,
    },
    overrides,
  };
}
