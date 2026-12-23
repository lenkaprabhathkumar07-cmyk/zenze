export type MeasurementKey =
  | 'chest'
  | 'underbust'
  | 'upperWaist'
  | 'waist'
  | 'hips'
  | 'shoulder'
  | 'sleeveLength'
  | 'dressLength'
  | 'armhole';

export type RequiredMeasurementKey =
  | 'chest'
  | 'waist'
  | 'hips'
  | 'shoulder'
  | 'sleeveLength'
  | 'dressLength'
  | 'armhole';

export type MeasurementUnit = 'in' | 'cm';

export type BodyCameraPreset = 'front' | 'side' | 'back' | 'reset';

export interface MeasurementFieldSpec {
  key: MeasurementKey;
  label: string;
  shortLabel: string;
  required: boolean;
  /** Verbatim existing ZENZE instruction where applicable */
  instruction: string;
  tapePlacement: string;
  steps: string[];
  beginnerTip: string;
  cameraView: BodyCameraPreset;
  color: string;
  minIn: number;
  maxIn: number;
  minCm: number;
  maxCm: number;
  placeholderIn: string;
  placeholderCm: string;
}

/**
 * All 9 interactive measurement points shown on the realistic 3D female human body.
 * The 7 original ZENZE order fields are required; Underbust & Upper Waist are optional precision points.
 */
export const ALL_MEASUREMENT_POINTS: readonly MeasurementFieldSpec[] = [
  {
    key: 'chest',
    label: 'Bust / Chest',
    shortLabel: 'Bust',
    required: true,
    instruction:
      'Measure around the fullest part of your chest, tape parallel to the floor.',
    tapePlacement:
      'Horizontally across the fullest part of the bust, level underneath your arms and straight across the back.',
    steps: [
      'Stand relaxed with arms resting lightly at your sides.',
      'Wrap the soft measuring tape flat around the fullest part of your bust.',
      'Keep the tape level all the way around, parallel to the floor, and do not pull tight.',
    ],
    beginnerTip:
      'Wear the everyday undergarments you plan to wear with the dress for the truest fit.',
    cameraView: 'front',
    color: '#A12339',
    minIn: 18,
    maxIn: 62,
    minCm: 46,
    maxCm: 158,
    placeholderIn: '34',
    placeholderCm: '86',
  },
  {
    key: 'underbust',
    label: 'Underbust',
    shortLabel: 'Underbust',
    required: false,
    instruction:
      'Measure snugly around your ribcage directly underneath the bust line.',
    tapePlacement:
      'Flat against the ribcage right beneath the base of the bust, keeping the tape straight across the back.',
    steps: [
      'Exhale gently and keep your torso upright without lifting your shoulders.',
      'Position the tape directly underneath the bust curve all the way around your ribcage.',
      'Hold the tape comfortably snug (not squeezing) and parallel to the floor.',
    ],
    beginnerTip:
      'Especially helpful for fitted blouses, lehengas, empire waists, and structured bodices.',
    cameraView: 'front',
    color: '#C77A52',
    minIn: 18,
    maxIn: 58,
    minCm: 46,
    maxCm: 147,
    placeholderIn: '29',
    placeholderCm: '74',
  },
  {
    key: 'upperWaist',
    label: 'Upper Waist',
    shortLabel: 'Upper Waist',
    required: false,
    instruction:
      'Measure around your upper midriff just below the ribs and above the narrowest waist.',
    tapePlacement:
      'Horizontally around the soft midriff region roughly 1–2 inches above your natural narrowest waistline.',
    steps: [
      'Locate the bottom edge of your front ribcage and the narrowest part of your waist.',
      'Place the tape halfway between those two points around the upper torso.',
      'Keep the tape smooth, level, and comfortable while breathing normally.',
    ],
    beginnerTip:
      'Useful for high-waisted skirts, saree blouses, and contoured Anarkali seams.',
    cameraView: 'front',
    color: '#4F8478',
    minIn: 17,
    maxIn: 58,
    minCm: 43,
    maxCm: 147,
    placeholderIn: '28.5',
    placeholderCm: '72',
  },
  {
    key: 'waist',
    label: 'Waist',
    shortLabel: 'Waist',
    required: true,
    instruction:
      'Measure around the narrowest natural waistline without pulling tight.',
    tapePlacement:
      'Around the narrowest curve of your torso, usually right at or just above the belly button.',
    steps: [
      'Bend gently to one side to spot the natural crease of your waist.',
      'Wrap the tape smoothly around that narrowest line without squeezing.',
      'Breathe normally and record the measurement with one finger of comfort space.',
    ],
    beginnerTip:
      'Avoid sucking in your stomach — a relaxed posture gives a comfortable stitched fit.',
    cameraView: 'front',
    color: '#D4A857',
    minIn: 16,
    maxIn: 58,
    minCm: 40,
    maxCm: 148,
    placeholderIn: '27',
    placeholderCm: '69',
  },
  {
    key: 'hips',
    label: 'Hips',
    shortLabel: 'Hip',
    required: true,
    instruction:
      'Measure around the fullest part of your hips, keeping feet together.',
    tapePlacement:
      'Horizontally around the widest curve of your hips and seat.',
    steps: [
      'Stand upright with your feet close together.',
      'Slide the tape down to the fullest part around your hips and seat.',
      'Check in a mirror that the tape stays straight and level across the back.',
    ],
    beginnerTip:
      'Checking from the side in a mirror helps ensure the tape does not dip at the back.',
    cameraView: 'front',
    color: '#3F7D8A',
    minIn: 20,
    maxIn: 68,
    minCm: 50,
    maxCm: 173,
    placeholderIn: '37',
    placeholderCm: '94',
  },
  {
    key: 'shoulder',
    label: 'Shoulder',
    shortLabel: 'Shoulder',
    required: true,
    instruction:
      'Measure across the back from one shoulder seam edge to the other.',
    tapePlacement:
      'Straight across the upper back from the outer edge of the left shoulder bone to the right.',
    steps: [
      'Use the Back view on the 3D body — locate the outer edge of each shoulder bone.',
      'Place the tape at one shoulder seam edge and stretch smoothly across the upper back.',
      'Stop at the opposite shoulder seam edge (do not curve down the arms).',
    ],
    beginnerTip:
      'This is easiest when someone measures across your back while your shoulders stay relaxed.',
    cameraView: 'back',
    color: '#B57B4C',
    minIn: 9,
    maxIn: 24,
    minCm: 23,
    maxCm: 61,
    placeholderIn: '14.5',
    placeholderCm: '37',
  },
  {
    key: 'armhole',
    label: 'Armhole',
    shortLabel: 'Armhole',
    required: true,
    instruction:
      'Measure comfortably around the shoulder joint under your arm.',
    tapePlacement:
      'In a smooth loop over the top outer shoulder bone and underneath the armpit.',
    steps: [
      'Place the tape at the top outer shoulder edge where a sleeve seam normally sits.',
      'Guide the tape straight down in front of the arm, under the armpit, and back up to the top.',
      'Keep the loop snug enough to hold its shape with light ease so the sleeve moves freely.',
    ],
    beginnerTip:
      'Never pull the armhole tape tight — comfortable ease prevents pinching under the arms.',
    cameraView: 'side',
    color: '#B05270',
    minIn: 9,
    maxIn: 28,
    minCm: 23,
    maxCm: 71,
    placeholderIn: '15.5',
    placeholderCm: '39',
  },
  {
    key: 'sleeveLength',
    label: 'Sleeve Length',
    shortLabel: 'Sleeve',
    required: true,
    instruction:
      'Measure from the top shoulder edge down to your desired sleeve end.',
    tapePlacement:
      'From the outer top shoulder seam edge running straight down the outside of the arm.',
    steps: [
      'Hold the zero end of the tape at the top outer shoulder edge.',
      'Run the tape along the outside of your arm down to where you want the sleeve to end.',
      'Keep your arm slightly bent at the elbow so the sleeve stays comfortable when moving.',
    ],
    beginnerTip:
      'Write your preferred style (short, elbow, three-quarter, or full) in stitching notes too.',
    cameraView: 'side',
    color: '#755A91',
    minIn: 3,
    maxIn: 32,
    minCm: 8,
    maxCm: 81,
    placeholderIn: '18',
    placeholderCm: '46',
  },
  {
    key: 'dressLength',
    label: 'Dress Length',
    shortLabel: 'Dress Length',
    required: true,
    instruction:
      'Measure straight down from the top shoulder point to the desired hem.',
    tapePlacement:
      'Vertically down the front from the highest shoulder point next to the neck to the hem.',
    steps: [
      'Start the tape at the highest point of the shoulder, right next to the side of the neck.',
      'Let the tape drop straight down over the fullest part of the bust.',
      'Read the length where you would like the bottom edge of the dress to finish.',
    ],
    beginnerTip:
      'Stand barefoot or in the heel height you plan to wear with the outfit for exact length.',
    cameraView: 'front',
    color: '#B85F42',
    minIn: 16,
    maxIn: 68,
    minCm: 40,
    maxCm: 173,
    placeholderIn: '44',
    placeholderCm: '112',
  },
] as const;

/** The 7 canonical required ZENZE custom stitching fields */
export const MEASUREMENT_FIELDS: readonly MeasurementFieldSpec[] = ALL_MEASUREMENT_POINTS.filter(
  (f) => f.required
);

/** Optional precision fit fields connected directly to the 3D body guide */
export const OPTIONAL_MEASUREMENT_FIELDS: readonly MeasurementFieldSpec[] =
  ALL_MEASUREMENT_POINTS.filter((f) => !f.required);

export const MEASUREMENT_FIELD_MAP: Record<MeasurementKey, MeasurementFieldSpec> =
  ALL_MEASUREMENT_POINTS.reduce(
    (acc, field) => {
      acc[field.key] = field;
      return acc;
    },
    {} as Record<MeasurementKey, MeasurementFieldSpec>
  );

export const BEGINNER_MEASUREMENT_GUIDE = [
  {
    title: 'Use a Soft Measuring Tape',
    detail:
      'Use a flexible cloth or tailor’s tape measure (not a rigid metal tape). Double-check whether you are reading inches (in) or centimetres (cm) and select the matching unit before entering numbers.',
  },
  {
    title: 'Stand Naturally & Measure Lightly',
    detail:
      'Stand upright over fitted, lightweight clothing with shoulders relaxed. Keep the tape flat against your body—neither sagging nor digging into the skin—and place one finger gently behind the tape for ease.',
  },
  {
    title: 'Double-Check Every Number',
    detail:
      'Take each measurement twice before typing it in, especially Bust, Waist, Hips, and Dress Length. If possible, ask a family member or friend to help with Shoulder and Back-level checks.',
  },
  {
    title: 'Why Accuracy Matters',
    detail:
      'Every custom stitching order at ZENZE is cut and tailored specifically to the numbers you provide rather than standard S/M/L/XL sizes. Accurate measurements ensure balanced drape, comfortable movement, and fewer alterations.',
  },
] as const;

export type MeasurementValues = Record<MeasurementKey, string>;

export function createEmptyMeasurements(): MeasurementValues {
  return {
    chest: '',
    underbust: '',
    upperWaist: '',
    waist: '',
    hips: '',
    shoulder: '',
    sleeveLength: '',
    dressLength: '',
    armhole: '',
  };
}

export function validateManualMeasurements(
  values: MeasurementValues,
  unit: MeasurementUnit
): {
  valid: boolean;
  errors: Partial<Record<MeasurementKey, string>>;
  normalized: Partial<Record<MeasurementKey, string>>;
} {
  const errors: Partial<Record<MeasurementKey, string>> = {};
  const normalized: Partial<Record<MeasurementKey, string>> = {};

  for (const spec of ALL_MEASUREMENT_POINTS) {
    const raw = String(values[spec.key] ?? '').trim();
    if (!raw) {
      if (spec.required) {
        errors[spec.key] = `Please enter your ${spec.label} measurement.`;
      }
      continue;
    }
    const num = Number(raw);
    if (!/^\d+(\.\d{1,2})?$/.test(raw) || !Number.isFinite(num)) {
      errors[spec.key] = `Enter a valid number for ${spec.label} (e.g. ${
        unit === 'in' ? spec.placeholderIn : spec.placeholderCm
      }).`;
      continue;
    }
    const min = unit === 'in' ? spec.minIn : spec.minCm;
    const max = unit === 'in' ? spec.maxIn : spec.maxCm;
    if (num < min || num > max) {
      errors[spec.key] = `${spec.label} should be between ${min} and ${max} ${unit}.`;
      continue;
    }
    normalized[spec.key] = String(Number(num.toFixed(2)));
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized,
  };
}

export function formatMeasurementSummary(
  measurements: Record<string, string> | undefined | null
): Array<{ key: MeasurementKey; label: string; value: string; unit: MeasurementUnit }> {
  if (!measurements || typeof measurements !== 'object') return [];
  const rawUnit = String(measurements.unit || 'in').trim().toLowerCase();
  const unit: MeasurementUnit = rawUnit === 'cm' ? 'cm' : 'in';
  const list: Array<{ key: MeasurementKey; label: string; value: string; unit: MeasurementUnit }> =
    [];
  for (const spec of ALL_MEASUREMENT_POINTS) {
    const val = String(measurements[spec.key] ?? '').trim();
    if (val) {
      list.push({ key: spec.key, label: spec.label, value: val, unit });
    }
  }
  return list;
}
