import type { UniqueEngineFamily, UniqueGameBlueprint } from './catalog.ts';
import type { UniqueDifficultyLabel } from './hints.ts';

export interface LevelInstructionSheet {
  level: 1 | 2 | 3 | 4 | 5;
  heading: string;
  difficulty: UniqueDifficultyLabel;
  whatToDo: string;
  steps: string[];
  mission: string;
  howToComplete: string;
  controlsNote: string;
}

interface EngineInstructionTemplate {
  noun: string;
  actionVerb: string;
  baseSteps: (level: 1 | 2 | 3 | 4 | 5, obj: string) => string[];
  finishLine: (level: 1 | 2 | 3 | 4 | 5) => string;
  whatToDo: (level: 1 | 2 | 3 | 4 | 5, obj: string) => string;
}

function defaultFinish(noun: string): string {
  return `Finish every step on the screen to clear this ${noun} level and unlock the next one.`;
}

const TEMPLATES: Record<UniqueEngineFamily, EngineInstructionTemplate> = {
  mansion_vault: {
    noun: 'mansion vault',
    actionVerb: 'search rooms and spin rings',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Search the room to find 1 hidden key, then turn the vault ring until it points up.'
        : lv === 2
          ? 'Check the rooms marked with a star (*) to gather hidden keys and align 2 vault rings.'
          : lv === 3
            ? 'Find the hidden keys, then watch how turning one ring can move another linked ring.'
            : lv === 4
              ? 'Search multiple mansion rooms for keys and line up all 3 connected vault rings carefully.'
              : `Final vault mission: ${obj}`,
    baseSteps: (lv) => {
      const keys = lv === 1 ? '1 hidden key' : lv <= 3 ? '2 hidden keys' : '3 hidden keys';
      const rings = lv === 1 ? '1 brass ring' : lv <= 3 ? '2 brass rings' : lv === 4 ? '3 brass rings' : '4 brass rings';
      return [
        `Tap a room button marked with a star (*) on the left.`,
        `Click the furniture cards inside the room to look for ${keys}.`,
        `Collect every key so the vault wheel unlocks on the right.`,
        `Use the arrow buttons to turn ${rings} until every gold rivet points straight UP (0°).${lv >= 3 ? ' Note: some rings move together!' : ''}`,
        `Tap "Open Vault" to unlock the secret passage.`,
      ];
    },
    finishLine: () => 'Get all keys and point every vault ring straight UP to ▼ 0°, then press Open Vault.',
  },
  hotel_keys: {
    noun: 'hotel key rack',
    actionVerb: 'match keys and dial the safe',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Match the first guest room keys to the right pegs on the rack.'
        : lv <= 3
          ? 'Read each guest clue carefully, hang every room key on its right peg, and open the safe.'
          : `Complete the full concierge rack and safe dial challenge. ${obj}`,
    baseSteps: (lv) => [
      `Read the guest note or room clue shown on the board.`,
      `Pick a brass key tag from the key list.`,
      `Place the key on its matching numbered room peg.`,
      lv === 1 ? `Check that every peg turns green.` : `After all keys match, spin the safe dial to the matching suite numbers.`,
      `Confirm the lock to finish Level ${lv}.`,
    ],
    finishLine: () => 'Match every key to its correct peg and unlock the hotel safe.',
  },
  island_craft: {
    noun: 'island survival',
    actionVerb: 'gather items and craft',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Search the beach spots to pick up basic supplies and craft your first item.'
        : lv <= 3
          ? 'Explore more island spots to collect every supply needed for your rescue craft.'
          : `Gather all rare coastal items and light the final rescue beacon. ${obj}`,
    baseSteps: (lv) => [
      `Look at the landmark buttons around the island.`,
      `Click each spot to search for wood, flint, or rescue items.`,
      `Watch the recipe checklist turn green as you collect items.`,
      lv === 1 ? `Combine your first found supplies using the Craft button.` : `Collect every missing ingredient shown in Level ${lv}.`,
      `Tap the Craft / Signal button once all items are ready.`,
    ],
    finishLine: () => 'Find all needed supplies and tap the Craft / Signal button.',
  },
  hospital_board: {
    noun: 'hospital clue board',
    actionVerb: 'match records to clues',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Connect each patient card on the left to its matching ward note on the right.'
        : lv <= 3
          ? 'Read symptoms and ward names closely to link every patient record to the right note.'
          : `Link all ${lv + 1} hospital files without mixing up the patient clues. ${obj}`,
    baseSteps: (lv) => [
      `Look at the ${lv + 1} patient cards listed on the left side.`,
      `Click one patient card to select it.`,
      `Read the ward clues on the right side carefully.`,
      `Click the matching ward clue to pin them together in green.`,
      `If a match is wrong, read the message and try another card until all pairs turn green.`,
    ],
    finishLine: () => 'Connect every patient record on the left to its true clue on the right.',
  },
  airport_radar: {
    noun: 'flight departure board',
    actionVerb: 'match flights to gates',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Match each flight on the left to its correct boarding gate on the right.'
        : lv <= 3
          ? 'Check the flight status and runway notes to assign every flight cleanly.'
          : `Match all ${lv + 1} flights to clear the airport tower log. ${obj}`,
    baseSteps: (lv) => [
      `Read the ${lv + 1} flight IDs shown on the left column.`,
      `Tap one flight ID to highlight it.`,
      `Check the gate and runway labels in the right column.`,
      `Tap the matching gate card to link the flight in green.`,
      `Repeat until every flight is assigned to its correct gate.`,
    ],
    finishLine: () => 'Match every flight ID on the left with its correct gate on the right.',
  },
  ghost_timeline: {
    noun: 'witness timeline',
    actionVerb: 'put events in time order',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Put the town events in order from earliest morning time at the top to latest time below.'
        : lv <= 3
          ? 'Read every AM/PM time label carefully and swap cards into the right time order.'
          : `Sort all ${lv + 2} desert town events from sunrise to nightfall. ${obj}`,
    baseSteps: (lv) => [
      `Look at the clock time written on each of the ${lv + 2} event cards.`,
      `Find the earliest morning event first.`,
      `Tap that card, then tap the top slot to swap it up.`,
      `Keep swapping two cards at a time until times go oldest-to-newest down the list.`,
      `Wait until every card shows a green checkmark.`,
    ],
    finishLine: () => 'Arrange all event cards from earliest time (top) to latest time (bottom).',
  },
  colony_windows: {
    noun: 'apartment light grid',
    actionVerb: 'toggle window lights',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Turn apartment windows ON or OFF so each row and column matches its number.'
        : `Use the row and column target counts carefully to light the exact apartment pattern. ${obj}`,
    baseSteps: (lv) => [
      `Read the target number beside each row and above each column.`,
      `Start with easy lines marked 0 (all off) or the full row size (all on).`,
      `Tap any window square to switch its light ON or OFF.`,
      `Keep checking the live counts for Level ${lv} until every line matches.`,
      `Light all required windows to unlock the level.`,
    ],
    finishLine: () => 'Make every row and column match its target lit-window number.',
  },
  museum_spotter: {
    noun: 'painting forgery check',
    actionVerb: 'find differences',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Compare the two paintings side by side and tap the hidden differences on the right.'
        : `Look closely at shapes, colors, and tiny details to spot every forgery clue. ${obj}`,
    baseSteps: (lv) => [
      `Look at the real painting on the left side first.`,
      `Scan the copy painting on the right side for anything changed or missing.`,
      `Check the top, middle, and bottom corners slowly.`,
      `Tap directly on each difference you find on the right painting.`,
      `Find all differences for Level ${lv} to prove the forgery.`,
    ],
    finishLine: () => 'Spot and tap every hidden difference on the right-side painting.',
  },
  prison_stealth: {
    noun: 'prison escape',
    actionVerb: 'dodge guard lights and escape',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Learn to move on the grid, avoid the red guard light, flip the amber switch, and walk to EXIT.'
        : lv === 2
          ? 'Watch the slower guard light rhythm, stay on dark tiles, flip the gate switch, and escape.'
          : lv >= 3
            ? `Dodge faster guard lights and flip ${lv >= 3 ? 'all amber gate switches' : 'the gate switch'} to unlock EXIT. ${obj}`
            : obj,
    baseSteps: (lv) => [
      `Use Arrow keys, WASD, or the D-Pad buttons below the grid to move one square at a time.`,
      `Watch the red guard lights blink on and off. Wait until a square is dark before stepping onto it.`,
      `Walk onto the amber switch icon${lv >= 3 ? 'es (there are 2 switches!)' : ''} to open the locked barred door.`,
      `Go around the solid gray walls and dodge the guard beams.`,
      `Walk straight onto the green EXIT square in the bottom-right corner.`,
    ],
    finishLine: () => 'Flip every amber gate switch and step onto the green EXIT tile without getting caught.',
  },
  forest_trail: {
    noun: 'dark forest path',
    actionVerb: 'collect beacons and avoid traps',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Walk through the forest using your lantern, grab the glowing beacon, and reach EXIT.'
        : `Explore carefully through thicker fog, avoid red traps, collect all beacons, and reach EXIT. ${obj}`,
    baseSteps: (lv) => [
      `Use Arrow keys, WASD, or the on-screen D-Pad to walk slowly through the woods.`,
      `Your lantern lights up nearby tiles as you move.`,
      `Avoid the red warning trap icons on the forest floor.`,
      `Pick up every glowing beacon hidden in Level ${lv}.`,
      `Walk to the green EXIT square in the bottom-right corner.`,
    ],
    finishLine: () => 'Collect every glowing beacon and reach the green EXIT tile safely.',
  },
  swamp_lily: {
    noun: 'sinking lily pads',
    actionVerb: 'cross every pad once',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Hop across every floating lily pad once to reach the safe shore.'
        : `Plan your jumps carefully — each pad sinks behind you as you step off! ${obj}`,
    baseSteps: (lv) => [
      `Use Arrow keys, WASD, or the D-Pad to jump to a touching lily pad.`,
      `Remember: once you leave a pad, it sinks into the swamp!`,
      `Visit corner pads early so you do not trap yourself.`,
      `If you get stuck on Level ${lv}, press Retry anytime for a fresh start.`,
      `Reach the goal shore tile after stepping on the required pads.`,
    ],
    finishLine: () => 'Cross the swamp pads cleanly and land on the safe shore EXIT tile.',
  },
  tunnel_flashlight: {
    noun: 'dark tunnel maze',
    actionVerb: 'find valve seals in the dark',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Use your flashlight to find the hidden seal inside the dark tunnel and walk to EXIT.'
        : `Map the dark shafts slowly, collect every glowing seal, and find your way to EXIT. ${obj}`,
    baseSteps: (lv) => [
      `Move with Arrow keys, WASD, or the D-Pad to shine your flashlight ahead.`,
      `Follow open corridors carefully — gray blocks are tunnel walls.`,
      `Search side paths to collect every glowing valve seal in Level ${lv}.`,
      `Use Hint anytime to light up the next seal tile in yellow.`,
      `Walk onto the green EXIT square at the bottom right.`,
    ],
    finishLine: () => 'Pick up every glowing valve seal and reach the green EXIT tile.',
  },
  catacomb_torch: {
    noun: 'catacomb torches',
    actionVerb: 'light every brazier',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Walk over both unlit brazier flames to light up the hall, then go to EXIT.'
        : `Light every brazier across the catacomb maze while avoiding mist hazards. ${obj}`,
    baseSteps: (lv) => [
      `Move around the stone corridors with Arrow keys, WASD, or the D-Pad.`,
      `Step right onto each orange flame icon to light the brazier.`,
      `Stay clear of red mist hazard squares.`,
      `Check the mission checklist until all Level ${lv} braziers are lit.`,
      `Walk through the green EXIT archway.`,
    ],
    finishLine: () => 'Light every brazier flame and step onto the green EXIT tile.',
  },
  school_chalk: {
    noun: 'dusty chalkboard',
    actionVerb: 'wipe dust and enter code',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Wipe away the chalk dust to read the hidden locker number, then enter it on the keypad.'
        : `Clear every dusty patch carefully to uncover the longer code for Level ${lv}. ${obj}`,
    baseSteps: () => [
      `Tap or click on the dusty chalkboard squares to wipe them clean.`,
      `Keep clearing until every hidden number shows clearly.`,
      `Read the digits from left to right.`,
      `Tap those exact digits on the locker keypad.`,
      `Press Unlock / Check to open the locker.`,
    ],
    finishLine: () => 'Erase the chalk dust to see the code, then enter it on the keypad.',
  },
  graveyard_rub: {
    noun: 'headstone rubbing',
    actionVerb: 'rub moss and unlock gate',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Brush the moss off the headstone to see the carved number and unlock the gate.'
        : `Clean every mossy patch to uncover the full mausoleum lock digits. ${obj}`,
    baseSteps: () => [
      `Click or tap mossy patches on the stone tablet to rub them away.`,
      `Look closely at the carved digits underneath.`,
      `Read the exposed numbers in order from left to right.`,
      `Enter those numbers on the lock keypad.`,
      `Confirm to open the iron gate.`,
    ],
    finishLine: () => 'Reveal the hidden stone code and enter it correctly on the lock.',
  },
  camp_morse: {
    noun: 'morse lantern',
    actionVerb: 'read blinking flashes',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Watch the short and long blinks of the lantern and match the simple code.'
        : `Listen and watch the Morse signal closely — replay it anytime as needed! ${obj}`,
    baseSteps: () => [
      `Tap the Play Signal button to watch the blinking lantern.`,
      `Remember: a quick flash is a DOT (•) and a long flash is a DASH (—).`,
      `Write or pick the matching pattern/word for the flashes you saw.`,
      `Tap Play Signal again anytime if you missed a flash.`,
      `Submit your decoded answer to finish the level.`,
    ],
    finishLine: () => 'Match the blinking Morse light pattern correctly and submit.',
  },
  village_vanes: {
    noun: 'rooftop weathervanes',
    actionVerb: 'point arrows with the wind',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Turn every rooftop arrow to point in the same target wind direction.'
        : `Rotate all mountain weathervanes carefully until every single one matches the compass bearing. ${obj}`,
    baseSteps: () => [
      `Check the target wind arrow/direction shown at the top.`,
      `Tap any rooftop weathervane tile to turn its arrow.`,
      `Stop turning a vane once it points to the target direction and turns green.`,
      `Repeat for every remaining rooftop tile.`,
      `Lock all vanes to complete the level.`,
    ],
    finishLine: () => 'Point every rooftop weathervane to match the target compass direction.',
  },
  library_sort: {
    noun: 'library bookshelf',
    actionVerb: 'sort books into order',
    whatToDo: (lv) =>
      lv === 1
        ? 'Sort the 4 books by year from oldest (1842) on the left to newest (1957) on the right.'
        : lv === 2
          ? 'Sort the 5 books by Roman numeral from I (left) to V (right).'
          : lv === 3
            ? 'Sort the 6 books alphabetically by catalog code from A (left) to F (right).'
            : lv === 4
              ? 'Sort the 6 books by Volume number from lowest (left) to highest (right).'
              : 'Sort the 7 books DESCENDING by year — newest on the left, oldest on the right!',
    baseSteps: (lv) => [
      `Read the sorting rule shown right above the bookshelf for Level ${lv}.`,
      `Tap one book spine to lift it up.`,
      `Tap a second book spine to swap their places.`,
      `Watch for green checkmarks — a green check means that book is in its true spot.`,
      `Keep swapping until every single book shows a green checkmark.`,
    ],
    finishLine: () => 'Place every book in exact order so all spines show green checkmarks.',
  },
  orphanage_musicbox: {
    noun: 'music box cylinder',
    actionVerb: 'match the lullaby pegs',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Listen to the short melody and place pegs in the matching spots on the cylinder.'
        : `Watch and hear each note carefully, then copy the full lullaby pattern. ${obj}`,
    baseSteps: () => [
      `Press Play to listen and see the target melody lights.`,
      `Check each column from left to right.`,
      `Tap the matching note peg row for every column.`,
      `Replay the melody anytime if you want to hear it again.`,
      `Tap Verify / Play to check your tune and unlock the box.`,
    ],
    finishLine: () => 'Place all brass pegs to match the target lullaby melody.',
  },
  facility_dna: {
    noun: 'DNA base splicer',
    actionVerb: 'pair A with T and C with G',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Fill in the missing bottom DNA letters using two easy rules: A pairs with T, and C pairs with G.'
        : `Match the longer DNA helix strand cleanly using A↔T and C↔G pairs. ${obj}`,
    baseSteps: () => [
      `Look at each letter on the top DNA strand from left to right.`,
      `Follow the simple rule: A ↔ T and C ↔ G.`,
      `Tap the empty or wrong letter slot underneath to switch it to its partner.`,
      `Keep going until every pair turns green.`,
      `Complete all base pairs to stabilize the sequence.`,
    ],
    finishLine: () => 'Match every top DNA letter with its correct partner below (A↔T, C↔G).',
  },
  lab_console: {
    noun: 'lab equilibrium console',
    actionVerb: 'tune sliders to target %',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Move each slider slowly until its percentage matches the target number shown above it.'
        : `Balance all console valves accurately inside their green target windows. ${obj}`,
    baseSteps: () => [
      `Read the target percentage (%) shown on each lab gauge.`,
      `Slide or tap the adjustment control for one gauge at a time.`,
      `Stop when that gauge readout turns green.`,
      `Match all remaining gauges on the console.`,
      `Press "Lock Equilibrium" to complete the experiment.`,
    ],
    finishLine: () => 'Hit the target value on every slider and press Lock Equilibrium.',
  },
  deepsea_ballast: {
    noun: 'ballast pressure panel',
    actionVerb: 'balance tank PSI',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Adjust the dive tank pressure to match the safe target PSI readout.'
        : `Equalize every submarine tank pressure gauge into its safe green zone. ${obj}`,
    baseSteps: () => [
      `Check the target PSI pressure shown for each ballast tank.`,
      `Move each tank slider until its number matches the target.`,
      `Wait for each gauge to turn green.`,
      `Double-check all tanks stay inside the safe range.`,
      `Press "Equalize Airlock" to finish.`,
    ],
    finishLine: () => 'Set every tank to its target PSI and press Equalize Airlock.',
  },
  dam_hydro: {
    noun: 'hydro spillway console',
    actionVerb: 'balance river flow rates',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Move the spillway sliders until the water flow matches the target m³/s reading.'
        : `Set every hydroelectric turbine gate cleanly to its target flow rate. ${obj}`,
    baseSteps: () => [
      `Read the safe target flow (m³/s) on each turbine gate.`,
      `Adjust one gate slider slowly toward its target.`,
      `Watch the indicator light up green when it is accurate.`,
      `Repeat for all remaining gates.`,
      `Press "Engage Turbines" to power the dam.`,
    ],
    finishLine: () => 'Match every gate’s target m³/s flow and press Engage Turbines.',
  },
  power_oscilloscope: {
    noun: 'power wave scope',
    actionVerb: 'match the glowing sine wave',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Adjust the wave sliders until your live line matches the dotted target wave.'
        : `Line up frequency, height, and phase until both curves overlap cleanly. ${obj}`,
    baseSteps: () => [
      `Look at the dotted target wave on the oscilloscope screen.`,
      `Tune Frequency first so the wave peaks line up left-to-right.`,
      `Tune Amplitude next so the wave height matches top-to-bottom.`,
      `Fine-tune any remaining slider until the wave turns green.`,
      `Confirm resonance to stabilize the station.`,
    ],
    finishLine: () => 'Overlap your live wave closely onto the target wave curve.',
  },
  mall_breaker: {
    noun: 'breaker switchboard',
    actionVerb: 'hit the exact watt total',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Flip a couple of switches ON so your total watts equal the target number shown at the top.'
        : `Combine breaker switches carefully to reach the exact wattage without going over. ${obj}`,
    baseSteps: () => [
      `Check the Target Watts number displayed above the switchboard.`,
      `Flip big breaker switches ON first to get close to the target.`,
      `Toggle smaller switches ON or OFF to hit the exact number.`,
      `Watch your Live Total match the Target Total.`,
      `Lock in the board when watts match evenly.`,
    ],
    finishLine: () => 'Switch breakers so Live Total equals Target Watts exactly.',
  },
  city_lightsout: {
    noun: 'city lights grid',
    actionVerb: 'switch every lamp off',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Tap glowing lamps to switch them off. Each tap also flips its touching neighbors!'
        : `Clear the lamps row by row from top to bottom to finish Level ${lv}. ${obj}`,
    baseSteps: () => [
      `Remember: tapping a square flips itself AND up/down/left/right neighbors.`,
      `Look at the top row first.`,
      `Whenever a top-row lamp is ON, tap the square right underneath it.`,
      `Move down row by row until all lamps turn OFF.`,
      `Use Retry anytime if you want a clean starting grid.`,
    ],
    finishLine: () => 'Turn off every glowing lamp across the entire city grid.',
  },
  complex_wires: {
    noun: 'wire disarm panel',
    actionVerb: 'read rule and cut right wire',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Read the simple rule note above the wires, then snip the exact wire it points to.'
        : `Check wire colors and positions carefully against each rule before cutting. ${obj}`,
    baseSteps: () => [
      `Read the safety rule card displayed above the junction box.`,
      `Inspect every colored wire from left to right.`,
      `Check which wire matches the rule condition.`,
      `Tap that exact wire carefully to snip it.`,
      `If wrong, read the hint feedback and press Retry.`,
    ],
    finishLine: () => 'Cut only the wire(s) allowed by the safety rule card.',
  },
  factory_gears: {
    noun: 'factory gear train',
    actionVerb: 'connect spinning gears',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Place or toggle gears to connect the left power gear to the right exit gear.'
        : `Bridge every gap cleanly so rotation carries through the full factory line. ${obj}`,
    baseSteps: () => [
      `Spot the powered spinning gear at the start.`,
      `Look at the empty shaft slots leading toward the exit gear.`,
      `Tap slots to insert or rotate connecting gears.`,
      `Watch the gears mesh smoothly toward the output.`,
      `Finish once the exit gear spins green.`,
    ],
    finishLine: () => 'Connect a continuous gear chain from the drive gear to the exit gear.',
  },
  garage_engine: {
    noun: 'engine tuning bench',
    actionVerb: 'tune dials to green',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Adjust each engine dial into its green zone, then press Ignition.'
        : `Balance spark, fuel, and air timing dials smoothly to pass the engine test. ${obj}`,
    baseSteps: () => [
      `Read the target mark on each engine gauge.`,
      `Tap the control arrows to move a gauge into its green range.`,
      `Repeat until every gauge glows green.`,
      `Press the Ignition / Test button.`,
      `Start the engine cleanly to clear the level.`,
    ],
    finishLine: () => 'Tune every engine dial into the green zone and trigger Ignition.',
  },
  temple_rings: {
    noun: 'temple stone rings',
    actionVerb: 'align rings straight up',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Turn the carved stone ring until its gold mark points straight UP to the top arrow.'
        : `Rotate all concentric stone rings so every sacred mark lines up at the top. ${obj}`,
    baseSteps: () => [
      `Find the pointer arrow at the top of the stone wheel.`,
      `Start by turning the outer ring until its gold notch points straight UP.`,
      `Next rotate the inner rings one by one to face UP.`,
      `Check that every ring marker lines up cleanly.`,
      `Unlock the ancient gate once all rings turn green.`,
    ],
    finishLine: () => 'Align every stone ring’s gold marker straight up to the top pointer.',
  },
  jungle_totem: {
    noun: 'jungle totem pole',
    actionVerb: 'turn totem blocks to match',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Tap each stone totem block until its carved symbol matches the target icon.'
        : `Line up every glowing glyph from top to bottom to awaken the totem. ${obj}`,
    baseSteps: () => [
      `Look at the target sun symbol shown for each row.`,
      `Tap a stone block to spin it to the next carved face.`,
      `Stop turning a block as soon as it lights up green.`,
      `Continue downward until the whole totem matches.`,
      `Complete the stack to finish.`,
    ],
    finishLine: () => 'Rotate every totem block so its carved symbol matches the target.',
  },
  cave_sonar: {
    noun: 'cave sonar scan',
    actionVerb: 'read numbers and flag hazards',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Tap safe cave tiles to reveal numbers. Numbers tell how many nearby tiles hold hazards.'
        : `Use Flag mode on suspected hazards and safely clear every open cave cell. ${obj}`,
    baseSteps: () => [
      `Tap an unrevealed square to scan it with sonar.`,
      `Read the number shown — it counts hazards in the 8 touching squares.`,
      `Switch to Flag mode to mark squares you know are unsafe.`,
      `Reveal all safe tiles around low numbers carefully.`,
      `Clear every safe cave square to win.`,
    ],
    finishLine: () => 'Reveal every safe cave tile without tapping a hidden hazard.',
  },
  military_radar: {
    noun: 'radar mine sweep',
    actionVerb: 'flag mines and clear sector',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Scan safe radar tiles and flag hidden mines using the neighbor count numbers.'
        : `Clear the larger perimeter carefully using logical mine deduction. ${obj}`,
    baseSteps: () => [
      `Tap a covered sector square to scan it.`,
      `Read the neighbor digit to see how many mines touch that square.`,
      `Use Flag mode to mark confirmed mines safely.`,
      `Keep clearing safe neighbor squares.`,
      `Reveal all safe tiles to clear the sector.`,
    ],
    finishLine: () => 'Open all safe radar sectors while avoiding every mine.',
  },
  snow_iceslide: {
    noun: 'ice slide puzzle',
    actionVerb: 'glide using rock stoppers',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Slide across the slippery ice! Rocks stop you — bounce between them to hit EXIT.'
        : `Plan your stops ahead of time so you slide cleanly onto the EXIT tile. ${obj}`,
    baseSteps: () => [
      `Use Arrow keys, WASD, or the D-Pad to choose a direction.`,
      `Remember: you keep sliding on ice until you hit a boulder or wall.`,
      `Look backwards from EXIT to see which rock stops you inline with it.`,
      `Bounce between rocks until you align with the goal.`,
      `Slide onto EXIT to complete the stage.`,
    ],
    finishLine: () => 'Slide across the ice and stop right on the EXIT tile.',
  },
  mine_rail_sokoban: {
    noun: 'mine cart rails',
    actionVerb: 'push ore carts to docks',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Walk behind the mine cart and push it straight onto the glowing dock pad.'
        : `Push every cart onto its dock carefully — do not trap a cart in a corner! ${obj}`,
    baseSteps: () => [
      `Move with Arrow keys, WASD, or the D-Pad.`,
      `Stand on the side opposite where you want a cart to roll.`,
      `Walk into the cart to push it one tile forward.`,
      `Avoid pushing carts into tight dead corners unless a goal pad is there.`,
      `Park every cart onto a glowing target pad to win.`,
    ],
    finishLine: () => 'Push all mine carts onto their glowing rail dock targets.',
  },
  warehouse_forklift: {
    noun: 'warehouse crates',
    actionVerb: 'push crates to loading pads',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Steer your forklift behind each crate and push it onto the green shipping pad.'
        : `Leave open space around the crates so you can push every single box onto its pad. ${obj}`,
    baseSteps: () => [
      `Move using Arrow keys, WASD, or the mobile D-Pad.`,
      `Walk behind a crate with open room to push.`,
      `Push the crate straight onto a glowing target pad.`,
      `Tap Retry if a crate gets stuck against a wall.`,
      `Dock all crates cleanly to clear the bay.`,
    ],
    finishLine: () => 'Push every shipping crate onto its glowing loading pad.',
  },
  parking_unblock: {
    noun: 'blocked parking lot',
    actionVerb: 'slide cars to clear exit',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Slide blocking cars out of the middle lane so the main car can drive out EXIT.'
        : `Move vertical and horizontal blockers carefully to free the exit path. ${obj}`,
    baseSteps: () => [
      `Spot the highlighted car trying to reach the EXIT arrow.`,
      `Slide vertical cars UP or DOWN to open the exit row.`,
      `Slide horizontal cars LEFT or RIGHT to make room.`,
      `Keep moving cars until the exit lane ahead is empty.`,
      `Drive the main car straight out through EXIT.`,
    ],
    finishLine: () => 'Clear the exit lane and slide the target car out the EXIT.',
  },
  railway_switches: {
    noun: 'railway tracks',
    actionVerb: 'rotate tracks START to EXIT',
    whatToDo: (lv) =>
      lv <= 2
        ? 'Click the track tiles to rotate them into one unbroken yellow rail from START to EXIT.'
        : `Align the larger ${lv <= 2 ? '3×3' : '4×4'} switchyard grid so the locomotive rolls straight from START to EXIT.`,
    baseSteps: (lv) => [
      `Look at the active track tiles on the ${lv <= 2 ? '3×3' : '4×4'} grid.`,
      `Click a tile to turn the track 90° clockwise.`,
      `Set the top row flat (—), turn the top-right corner down (┐), and set the right edge vertical (│).`,
      `Watch aligned tiles light up bright yellow.`,
      `Tap the Test / Verify button once every route tile glows yellow.`,
    ],
    finishLine: () => 'Rotate every main route tile so the full yellow track connects START to EXIT, then press Test.',
  },
  bunker_pipes: {
    noun: 'bunker hydraulic pipes',
    actionVerb: 'rotate pipes into one line',
    whatToDo: (lv) =>
      lv <= 2
        ? 'Turn the pipe tiles until emerald pressure flows cleanly from START to EXIT.'
        : `Connect every active valve pipe on the ${lv <= 2 ? '3×3' : '4×4'} manifold cleanly.`,
    baseSteps: () => [
      `Look at the bright pipe tiles connecting top-left START to bottom-right EXIT.`,
      `Tap any pipe tile to rotate it 90°.`,
      `Align the top row across (—), curve the corner down (┐), and point the right column down (│).`,
      `Check that every active tile border lights up green.`,
      `Press the Test / Flow button to open the blast door.`,
    ],
    finishLine: () => 'Align every pipe tile green and press Test Flow.',
  },
  water_aqueduct: {
    noun: 'water aqueduct',
    actionVerb: 'align stone water channels',
    whatToDo: (lv) =>
      lv <= 2
        ? 'Rotate the blue aqueduct channels so water flows straight from START to EXIT.'
        : `Connect the larger water routing grid with zero leaks.`,
    baseSteps: () => [
      `Tap any active stone trough tile to rotate it 90°.`,
      `Aim the top row horizontally (—), turn the corner downward (┐), and run the right column down (│).`,
      `Watch aligned channels turn sky blue.`,
      `Double-check no tile faces into a blank wall.`,
      `Press Test Flow to fill the cistern.`,
    ],
    finishLine: () => 'Connect every water trough blue from START to EXIT and press Test Flow.',
  },
  metro_flow: {
    noun: 'metro transit map',
    actionVerb: 'connect colored station pairs',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Link matching colored metro dots without letting lines cross each other.'
        : `Plan outer routes first so every station color connects cleanly on the map. ${obj}`,
    baseSteps: () => [
      `Choose a pair of matching colored station dots.`,
      `Connect them cleanly along open grid squares.`,
      `Route colors near the outer edge first to save middle space.`,
      `Do not cross two different colored lines.`,
      `Connect every pair to unlock the metro line.`,
    ],
    finishLine: () => 'Connect all matching colored metro station pairs with zero crossings.',
  },
  circus_mirrors: {
    noun: 'spotlight mirrors',
    actionVerb: 'bounce beam to target',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Click the angled mirror so the bright light beam hits the glowing target.'
        : `Rotate mirrors one by one along the beam path until light hits the goal crystal. ${obj}`,
    baseSteps: () => [
      `Find where the spotlight beam starts and trace where it stops.`,
      `Click the mirror closest to where the beam stops to flip its angle.`,
      `Watch the live light beam jump to the next mirror or target.`,
      `Repeat along the chain until the ray hits the target star.`,
      `Confirm the beam lock to finish.`,
    ],
    finishLine: () => 'Angle the mirrors so the spotlight beam strikes the glowing target.',
  },
  lighthouse_fresnel: {
    noun: 'lighthouse lens beam',
    actionVerb: 'rotate lens prisms',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Rotate the glass prism until the lighthouse beam shines onto the beacon receiver.'
        : `Chain multiple Fresnel prisms cleanly to guide the light beam home. ${obj}`,
    baseSteps: () => [
      `Trace the live beam leaving the lighthouse lamp.`,
      `Tap the first lens prism it reaches to rotate its angle.`,
      `Follow the new ray to the next prism and turn it toward the goal.`,
      `Keep adjusting until the light reaches the receiver ring.`,
      `Light the beacon to clear the level.`,
    ],
    finishLine: () => 'Bounce the lighthouse beam straight into the target receiver.',
  },
  theatre_rigging: {
    noun: 'stage rigging cues',
    actionVerb: 'match rope heights and lights',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Set the stage rope and spotlight color to match the director cue sheet.'
        : `Match every pulley height and spotlight color accurately for curtain call. ${obj}`,
    baseSteps: () => [
      `Read the target cue card shown above the stage.`,
      `Adjust each rope height slider or button to match.`,
      `Switch each spotlight color to the requested hue.`,
      `Check that every cue indicator lights up green.`,
      `Trigger the curtain cue to finish.`,
    ],
    finishLine: () => 'Match every stage rope height and spotlight cue to the sheet.',
  },
  waterfall_chime: {
    noun: 'waterfall chimes',
    actionVerb: 'repeat the glowing melody',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Press Listen to watch a short tune, then tap the same chime stones in order.'
        : `Listen closely and repeat the longer echoing chime sequence. ${obj}`,
    baseSteps: () => [
      `Tap the Play / Listen button first.`,
      `Watch which chime stones light up and remember their order.`,
      `Tap the exact same chime stones one by one.`,
      `Replay the melody freely anytime if you forget a note.`,
      `Finish the full sequence to clear the level.`,
    ],
    finishLine: () => 'Tap the chime stones in the exact same order played by the waterfall.',
  },
  chapel_organ: {
    noun: 'chapel pipe organ',
    actionVerb: 'echo the organ melody',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Press Listen to see and hear the organ keys glow, then tap them in the same order.'
        : `Repeat the full echoing organ hymn note by note. ${obj}`,
    baseSteps: () => [
      `Press Play / Listen to hear the target organ tune.`,
      `Watch which keys flash on the keyboard.`,
      `Tap the same keys in exact order from first to last.`,
      `Use Listen again anytime with zero penalty.`,
      `Play the final note right to unlock the chapel.`,
    ],
    finishLine: () => 'Echo the complete organ melody accurately from start to finish.',
  },
  crane_balance: {
    noun: 'tower crane balance',
    actionVerb: 'balance left and right weights',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Place a weight on the higher side of the crane beam until it sits level.'
        : `Balance heavier loads carefully using distance from the center pivot. ${obj}`,
    baseSteps: () => [
      `Check which side of the crane arm tilts UP higher.`,
      `Add or shift weights onto that higher side.`,
      `Remember: outer hooks add more lifting balance than inner hooks.`,
      `Watch the beam level out toward 0°.`,
      `Hold balanced to pass the safety check.`,
    ],
    finishLine: () => 'Level the crane beam cleanly so both sides balance equally.',
  },
  church_pendulum: {
    noun: 'bell pendulum timing',
    actionVerb: 'strike inside the green zone',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Watch the swinging bell marker and tap Strike when it crosses the green middle zone.'
        : `Keep steady rhythm and land clean bell strikes inside the glowing center band. ${obj}`,
    baseSteps: () => [
      `Watch one or two swings to learn the steady speed.`,
      `Look at the green target zone right in the center.`,
      `Tap the Strike button as the moving marker crosses center.`,
      `Do not rush — wait for the next clean swing if you miss.`,
      `Hit all required clean strikes to unlock the belfry.`,
    ],
    finishLine: () => 'Land every required bell strike inside the green center window.',
  },
  ship_helm: {
    noun: 'ship steering wheel',
    actionVerb: 'steer onto the compass heading',
    whatToDo: (lv, obj) =>
      lv === 1
        ? 'Turn the oak wheel left or right gently to line up with the green compass target.'
        : `Steady your ship heading against stronger waves to stay inside the safe band. ${obj}`,
    baseSteps: () => [
      `Check the green target heading marker on the compass.`,
      `Tap Port (Left) or Starboard (Right) in small gentle taps.`,
      `Watch your heading needle glide toward the green zone.`,
      `Make small adjustments so you do not overshoot.`,
      `Hold steady until the voyage check completes.`,
    ],
    finishLine: () => 'Keep the ship heading centered inside the green target band.',
  },
  underground_city_finale: {
    noun: 'grand sanctuary chamber',
    actionVerb: 'clear the rotating challenge',
    whatToDo: (lv, obj) => `Chamber ${lv} of 5: ${obj}`,
    baseSteps: () => [
      `Check the active puzzle shown on the right.`,
      `Follow the glowing border cues for this chamber.`,
      `Use the 💡 HINT button if you want step-by-step help.`,
      `Watch the green mission items complete as you solve.`,
      `Clear the chamber to advance toward the final unlock!`,
    ],
    finishLine: () => 'Complete this sanctuary chamber to unlock the next finale trial.',
  },
};

export function getLevelInstructionSheet(
  blueprint: UniqueGameBlueprint,
  level: 1 | 2 | 3 | 4 | 5,
  difficulty: UniqueDifficultyLabel
): LevelInstructionSheet {
  const levelMeta = blueprint.levels[level - 1];

  // For #50 Grand Astral Sanctuary, map each level directly to its real rotating engine mechanic
  let effectiveEngine: UniqueEngineFamily = blueprint.engine;
  if (blueprint.engine === 'underground_city_finale') {
    const finaleMap: Record<1 | 2 | 3 | 4 | 5, UniqueEngineFamily> = {
      1: 'bunker_pipes',
      2: 'circus_mirrors',
      3: 'chapel_organ',
      4: 'metro_flow',
      5: 'church_pendulum',
    };
    effectiveEngine = finaleMap[level];
  }

  const tpl = TEMPLATES[effectiveEngine];
  return {
    level,
    heading: `Level ${level} – ${levelMeta.title}`,
    difficulty,
    whatToDo: tpl.whatToDo(level, levelMeta.objective),
    steps: tpl.baseSteps(level, levelMeta.objective),
    mission: levelMeta.objective,
    howToComplete: tpl.finishLine(level) || defaultFinish(tpl.noun),
    controlsNote: blueprint.controlsSummary,
  };
}
