import type { CustomerGender, StandardClothingChoice } from './measurement';

export const frontAngle = -.16;

// Vite resolves these to hashed asset URLs. Only the selected GLB is fetched.
const models = import.meta.glob<string>('../../../design/wardrobe/models/*.glb', {
  eager: true, query: '?url', import: 'default',
});
const posters = import.meta.glob<string>('../assets/images/wardrobe/*.webp', {
  eager: true, query: '?url', import: 'default',
});

export function garmentModel(choice: StandardClothingChoice, gender: CustomerGender) {
  const key: GarmentKey = choice === 'innerwear' || choice === 'swimwear' ? `${choice}-${gender}` : choice;
  return {
    url: models[`../../../design/wardrobe/models/${key}.glb`],
    poster: posters[`../assets/images/wardrobe/${key}.webp`],
    ...garments[key],
  };
}

type GarmentKey = Exclude<StandardClothingChoice, 'innerwear' | 'swimwear'> | `${'innerwear' | 'swimwear'}-${CustomerGender}`;

// Front-view annotations in percent of a square viewport. They illustrate where
// to measure, independently of the fields required by a particular size chart.
const garments: Record<GarmentKey, { top: number; width: number; tone: string; waist?: boolean }> = {
  tops:              { top: 42, width: 46, tone: '#e3eadc' },
  bottoms:           { top: 11, width: 31, tone: '#e0e8ec', waist: true },
  shorts:            { top: 25, width: 49, tone: '#efe5d4', waist: true },
  skirts:            { top: 11, width: 35, tone: '#eee2db', waist: true },
  dresses:           { top: 38, width: 24, tone: '#f1ded9', waist: true },
  jumpsuits:         { top: 36, width: 22, tone: '#eee1d0', waist: true },
  activewear:        { top: 46, width: 53, tone: '#e1e6ed' },
  'innerwear-women': { top: 62, width: 79, tone: '#eee2db' },
  'innerwear-men':   { top: 30, width: 70, tone: '#e5e4e4', waist: true },
  'swimwear-women':  { top: 53, width: 38, tone: '#dce9e3', waist: true },
  'swimwear-men':    { top: 24, width: 57, tone: '#dde3ec', waist: true },
  'suits-jackets':   { top: 39, width: 50, tone: '#eee3d3' },
};
