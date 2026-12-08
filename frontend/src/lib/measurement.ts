export type CustomerGender = 'men' | 'women';
export type StandardClothingChoice = keyof typeof GARMENT_CATEGORIES;
export type CustomClothingChoice = `custom:${string}`;
export type ClothingChoice = StandardClothingChoice | CustomClothingChoice;

export const isCustomClothingChoice = (value: string | null | undefined): value is CustomClothingChoice =>
  /^custom:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value ?? '');
export type MeasurementFieldKey =
  | 'neck'
  | 'chest'
  | 'bust'
  | 'shoulder'
  | 'sleeve'
  | 'length'
  | 'waist'
  | 'hip'
  | 'thigh'
  | 'inseam'
  | 'outseam';

export type MeasurementField<Key extends string = string> = {
  key: Key;
  label: string;
  isPrimary: boolean;
  body: string;
  tip: string;
};

export type ClothingTemplate<Key extends string = string> = {
  profileKey: string;
  gender: CustomerGender;
  choice: ClothingChoice;
  label: string;
  fields: MeasurementField<Key>[];
};

export type ClothingOption = {
  key: ClothingChoice;
  label: string;
  subtitle: string;
};

export const DEFAULT_MEASUREMENT_LABELS: Record<MeasurementFieldKey, string> = {
  neck: 'Neck',
  chest: 'Chest',
  bust: 'Bust',
  shoulder: 'Shoulder',
  sleeve: 'Sleeve length',
  length: 'Length',
  waist: 'Waist',
  hip: 'Hip',
  thigh: 'Thigh',
  inseam: 'Inseam length',
  outseam: 'Outseam length',
};

export const isFitMeasurement = (key: MeasurementFieldKey) =>
  key !== 'length' && key !== 'sleeve' && key !== 'inseam' && key !== 'outseam';

const measurementToken = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export const getStandardMeasurementKey = (name: string): MeasurementFieldKey | null => {
  const token = measurementToken(name);
  if (token === 'hips') return 'hip';
  if (token === 'shoulders') return 'shoulder';
  return (Object.keys(DEFAULT_MEASUREMENT_LABELS) as MeasurementFieldKey[]).find(key =>
    token === key || token === measurementToken(DEFAULT_MEASUREMENT_LABELS[key])
  ) ?? null;
};

export const getBodyMeasurementGuide = (gender: CustomerGender, key: string) =>
  templates.filter(template => template.gender === gender)
    .flatMap(template => template.fields).find(field => field.key === key);

export const GARMENT_CATEGORIES = {
  tops: 'Tops',
  bottoms: 'Trousers & Bottoms',
  shorts: 'Shorts',
  skirts: 'Skirts',
  dresses: 'Dresses',
  jumpsuits: 'Jumpsuits & Rompers',
  activewear: 'Activewear & Sportswear',
  innerwear: 'Innerwear & Lingerie',
  swimwear: 'Swimwear',
  'suits-jackets': 'Suits and Jackets',
} as const;

const categoryFields: Record<StandardClothingChoice, readonly MeasurementFieldKey[]> = {
  tops: ['chest', 'shoulder', 'length', 'waist', 'sleeve', 'neck'],
  bottoms: ['waist', 'hip', 'inseam', 'thigh', 'outseam'],
  shorts: ['waist', 'hip', 'thigh', 'inseam'],
  skirts: ['waist', 'hip', 'length'],
  dresses: ['chest', 'waist', 'hip', 'shoulder', 'length'],
  jumpsuits: ['chest', 'waist', 'hip', 'inseam', 'length'],
  activewear: ['chest', 'waist', 'hip', 'thigh', 'inseam', 'length'],
  innerwear: ['chest', 'waist', 'hip'],
  swimwear: ['chest', 'waist', 'hip'],
  'suits-jackets': ['chest', 'shoulder', 'waist', 'sleeve', 'hip', 'inseam', 'length'],
};

export function defaultCategoryMeasurements(gender: CustomerGender, category: StandardClothingChoice): MeasurementFieldKey[] {
  return categoryFields[category].map(key => gender === 'women' && key === 'chest' ? 'bust' : key);
}

const categoryOptions = (gender: CustomerGender): ClothingOption[] =>
  (Object.entries(GARMENT_CATEGORIES) as [StandardClothingChoice, string][])
    .filter(([key]) => gender === 'women' || key !== 'skirts')
    .map(([key, label]) => ({ key, label, subtitle: '' }));

export const CLOTHING_OPTIONS_BY_GENDER: Record<CustomerGender, ClothingOption[]> = {
  women: categoryOptions('women'),
  men: categoryOptions('men'),
};

const templates: { gender: CustomerGender; fields: MeasurementField<MeasurementFieldKey>[] }[] = [
  {
    gender: 'men',
    fields: [
      { key: 'neck', label: 'Neck', isPrimary: true, body: 'Wrap the tape around the base of your neck where a collar sits.', tip: 'Keep one finger inside for comfort.' },
      { key: 'chest', label: 'Chest', isPrimary: false, body: 'Measure around the fullest part of your chest under your arms.', tip: 'Keep the tape level and snug.' },
      { key: 'sleeve', label: 'Sleeve length', isPrimary: false, body: 'Measure from shoulder seam down to your wrist bone.', tip: 'Keep your arm slightly bent.' },
      { key: 'shoulder', label: 'Shoulder', isPrimary: false, body: 'Measure straight across from one shoulder edge to the other.', tip: 'Stand naturally without lifting shoulders.' },
    ],
  },
  {
    gender: 'men',
    fields: [
      { key: 'chest', label: 'Chest', isPrimary: true, body: 'Measure around the fullest part of your chest.', tip: 'Tape should be parallel to the floor.' },
      { key: 'length', label: 'Length', isPrimary: true, body: 'Measure from highest shoulder point down to preferred hemline.', tip: 'Measure along the front body.' },
      { key: 'shoulder', label: 'Shoulder', isPrimary: false, body: 'Measure straight across from shoulder edge to shoulder edge.', tip: 'Relax posture for accurate width.' },
    ],
  },
  {
    gender: 'men',
    fields: [
      { key: 'waist', label: 'Waist', isPrimary: true, body: 'Measure around your natural waist where trousers sit comfortably.', tip: 'Do not pull tape too tight.' },
      { key: 'inseam', label: 'Inseam length', isPrimary: false, body: 'Measure from crotch point to ankle along inner leg.', tip: 'Stand straight while measuring.' },
      { key: 'outseam', label: 'Outseam length', isPrimary: false, body: 'Measure from waistline down to ankle along outer leg.', tip: 'Keep tape close to the body.' },
    ],
  },
  {
    gender: 'men',
    fields: [
      { key: 'waist', label: 'Waist', isPrimary: true, body: 'Measure around your natural waistline.', tip: 'Keep tape flat and level.' },
      { key: 'inseam', label: 'Inseam length', isPrimary: false, body: 'Measure from crotch to desired short hemline.', tip: 'Use a straight posture.' },
    ],
  },
  {
    gender: 'women',
    fields: [
      { key: 'bust', label: 'Bust', isPrimary: true, body: 'Measure around the fullest part of your bust.', tip: 'Keep tape comfortably snug.' },
      { key: 'length', label: 'Length', isPrimary: true, body: 'Measure from shoulder top down to desired blouse length.', tip: 'Measure along the front line.' },
      { key: 'shoulder', label: 'Shoulder', isPrimary: false, body: 'Measure shoulder edge to shoulder edge.', tip: 'Do not curve the tape.' },
      { key: 'waist', label: 'Waist', isPrimary: false, body: 'Measure around the narrowest part of your waist.', tip: 'Stand naturally and breathe normally.' },
    ],
  },
  {
    gender: 'women',
    fields: [
      { key: 'bust', label: 'Bust', isPrimary: true, body: 'Measure around the fullest part of your bust.', tip: 'Keep tape level around your back.' },
      { key: 'length', label: 'Length', isPrimary: true, body: 'Measure from highest shoulder point to preferred hemline.', tip: 'Measure in front of the body.' },
      { key: 'shoulder', label: 'Shoulder', isPrimary: false, body: 'Measure shoulder edge to shoulder edge.', tip: 'Keep posture relaxed.' },
      { key: 'waist', label: 'Waist', isPrimary: false, body: 'Measure around your natural waistline.', tip: 'Do not tighten the tape.' },
    ],
  },
  {
    gender: 'women',
    fields: [
      { key: 'waist', label: 'Waist', isPrimary: true, body: 'Measure around your natural waistline.', tip: 'Tape should sit flat on skin or light clothing.' },
      { key: 'hip', label: 'Hip', isPrimary: false, body: 'Measure around the fullest part of your hips.', tip: 'Keep your feet together.' },
      { key: 'thigh', label: 'Thigh', isPrimary: false, body: 'Measure around the fullest part of one thigh.', tip: 'Measure one leg only.' },
      { key: 'inseam', label: 'Inseam length', isPrimary: false, body: 'Measure from crotch to ankle along inner leg.', tip: 'Use a straight stance.' },
      { key: 'outseam', label: 'Outseam length', isPrimary: false, body: 'Measure from waistline to ankle along outer leg.', tip: 'Keep tape close to body line.' },
    ],
  },
  {
    gender: 'women',
    fields: [
      { key: 'waist', label: 'Waist', isPrimary: true, body: 'Measure around your natural waistline.', tip: 'Stand naturally without holding breath.' },
      { key: 'hip', label: 'Hip', isPrimary: false, body: 'Measure around the fullest part of your hips.', tip: 'Keep tape horizontal.' },
      { key: 'thigh', label: 'Thigh', isPrimary: false, body: 'Measure around the fullest part of your thigh.', tip: 'Relax your leg muscles.' },
      { key: 'inseam', label: 'Inseam length', isPrimary: false, body: 'Measure from crotch to desired short hemline.', tip: 'Measure on inner leg.' },
    ],
  },
  {
    gender: 'women',
    fields: [
      { key: 'bust', label: 'Bust', isPrimary: true, body: 'Measure around the fullest part of your bust.', tip: 'Keep tape snug but comfortable.' },
      { key: 'shoulder', label: 'Shoulder', isPrimary: false, body: 'Measure shoulder edge to shoulder edge.', tip: 'Tape should be straight.' },
      { key: 'waist', label: 'Waist', isPrimary: false, body: 'Measure around your natural waistline.', tip: 'Keep tape level and relaxed.' },
      { key: 'length', label: 'Length', isPrimary: true, body: 'Measure from shoulder top to desired dress hemline.', tip: 'Measure vertically in front.' },
    ],
  },
];

export const normalizeGender = (value: string | null | undefined): CustomerGender | null => {
  if (!value) return null;
  const normalized = value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  if (/\b(women|woman|womens|female|girl|girls|lady|ladies)\b/.test(normalized)) return 'women';
  if (/\b(men|man|mens|male|boy|boys)\b/.test(normalized)) return 'men';
  return null;
};

export const normalizeClothingChoice = (value: string | null | undefined): ClothingChoice | null => {
  if (!value) return null;
  if (isCustomClothingChoice(value)) return value;

  const token = measurementToken(value);
  const exact = (Object.keys(GARMENT_CATEGORIES) as StandardClothingChoice[]).find(key =>
    token === measurementToken(key) || token === measurementToken(GARMENT_CATEGORIES[key])
  );
  if (exact) return exact;
  if (['shirt', 'tshirt', 'tee', 'teeshirt', 'blouse', 'blouses', 'top'].includes(token)) return 'tops';
  if (['trouser', 'trousers', 'pant', 'pants', 'jeans', 'bottom'].includes(token)) return 'bottoms';
  if (token === 'short') return 'shorts';
  if (token === 'skirt') return 'skirts';
  if (token === 'dress') return 'dresses';
  if (['jumpsuit', 'romper', 'rompers'].includes(token)) return 'jumpsuits';
  if (token === 'sportswear') return 'activewear';
  if (['lingerie', 'lingirie', 'underwear', 'innerwearlingirie'].includes(token)) return 'innerwear';
  if (['suit', 'suits', 'jacket', 'jackets'].includes(token)) return 'suits-jackets';
  return null;
};

const categoryTemplates = new Map<string, ClothingTemplate<MeasurementFieldKey>>();

export const getClothingTemplate = (
  gender: CustomerGender | null | undefined,
  choice: ClothingChoice | null | undefined,
): ClothingTemplate<MeasurementFieldKey> | null => {
  if (!gender || !choice || isCustomClothingChoice(choice) || (gender === 'men' && choice === 'skirts')) return null;
  const profileKey = `${gender}_${choice}`;
  const saved = categoryTemplates.get(profileKey);
  if (saved) return saved;
  const template: ClothingTemplate<MeasurementFieldKey> = {
    profileKey,
    gender,
    choice,
    label: GARMENT_CATEGORIES[choice],
    fields: defaultCategoryMeasurements(gender, choice).map((key, index) => {
      const guide = getBodyMeasurementGuide(gender, key) ?? getBodyMeasurementGuide(gender === 'men' ? 'women' : 'men', key);
      return {
        key,
        label: DEFAULT_MEASUREMENT_LABELS[key],
        isPrimary: index === 0,
        body: guide?.body ?? 'Enter this measurement in the selected unit.',
        tip: guide?.tip ?? '',
      };
    }),
  };
  categoryTemplates.set(profileKey, template);
  return template;
};
