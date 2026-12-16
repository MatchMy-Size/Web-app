import type { BrandSizeMeasurementRecord } from '@/lib/brand-size-measurements';
import {
  DEFAULT_MEASUREMENT_LABELS, getBodyMeasurementGuide, getClothingTemplate, getStandardMeasurementKey,
  normalizeGender, type ClothingTemplate, type CustomerGender, type MeasurementField,
  type StandardClothingChoice,
} from '@/lib/measurement';
import { prefillMeasurements, resolveBrandDisplay, type CustomerMeasurementProfile } from '@/lib/recommendation-view';
import {
  buildBrandRecommendationResult, normalizeMeasurementKey, toNumericMeasurements, type BrandFitGroup,
} from '@/lib/size-recommendation';
import type { SellerPublicProfile } from '@/lib/seller-public-profile';

export function fieldLabel(key: string, names?: Record<string, string> | null) {
  const standard = getStandardMeasurementKey(key);
  return names?.[key] || (standard ? DEFAULT_MEASUREMENT_LABELS[standard] :
    key.replace(/[_-]/g, ' ').replace(/^./, letter => letter.toUpperCase()));
}

function measurementField(gender: CustomerGender, key: string, label: string, isPrimary: boolean): MeasurementField {
  const guide = getBodyMeasurementGuide(gender, key) ?? getBodyMeasurementGuide(gender === 'men' ? 'women' : 'men', key);
  return { key, label, isPrimary, body: guide?.body ?? 'Enter your body measurement.', tip: guide?.tip ?? '' };
}

// Only use measurements actually present in this product's published size rows.
export function chartFields(rows: BrandSizeMeasurementRecord[], template: ClothingTemplate) {
  const keys = new Set(rows.flatMap(row => Object.keys(toNumericMeasurements(row.measurements))));
  const row = rows[0];
  const primary = (row.primaryMeasurementKeys ?? []).map(normalizeMeasurementKey).filter(key => keys.has(key));
  const fallback = template.fields.find(field => field.isPrimary && keys.has(field.key))?.key;
  const required = primary.length ? primary : [fallback ?? [...keys][0]];
  return [...keys].map(key => measurementField(template.gender, key, fieldLabel(key, row.measurementDisplayNames), required.includes(key)));
}

export function categoryProfile(gender: CustomerGender, choice: StandardClothingChoice,
  profiles: CustomerMeasurementProfile[], rows: BrandSizeMeasurementRecord[], profileKey?: string | null) {
  const base = getClothingTemplate(gender, choice)!;
  const saved = profiles.find(entry => entry.preferredClothing === choice
    && (!profileKey || entry.profileKey === profileKey)
    && (normalizeGender(entry.gender) ?? gender) === gender);
  const charts = rows.filter(row => row.isActive !== false && normalizeGender(row.gender ?? row.category) === gender
    && row.clothingType === choice && (row.productName || row.productNames?.length));
  const fields: MeasurementField[] = [...base.fields];
  const primary = new Set(charts.flatMap(row => row.primaryMeasurementKeys ?? []));
  const stored = toNumericMeasurements(saved?.measurements, saved?.unit);
  const keys = new Set([...charts.flatMap(row => row.measurementKeys ?? []), ...Object.keys(stored)]);
  for (const key of keys) {
    if (fields.some(field => field.key === key)) continue;
    fields.push(measurementField(gender, key, fieldLabel(key, saved?.measurementDisplayNames), false));
  }
  const template = {
    ...base, profileKey: saved?.profileKey ?? base.profileKey,
    fields: !primary.size ? fields : fields.map(field => ({ ...field, isPrimary: primary.size === 1 && primary.has(field.key) })),
  };
  const reusable = prefillMeasurements(profiles, fields, 'cm', gender);
  const measurements = { ...toNumericMeasurements(reusable), ...stored };
  return { saved, template, measurements, stored };
}

export type FinderCategory = ReturnType<typeof categoryProfile>;
export type FinderBrand = BrandFitGroup & { seller: SellerPublicProfile | null };

export function finderBrands(category: FinderCategory, rows: BrandSizeMeasurementRecord[],
  sellers: Record<string, SellerPublicProfile>): FinderBrand[] {
  const { template, saved, measurements } = category;
  const result = buildBrandRecommendationResult({
    customer: {
      gender: template.gender, preferredClothing: template.choice, unit: 'cm', measurements,
      primaryMeasurementKeys: saved?.primaryMeasurementKeys.length ? saved.primaryMeasurementKeys :
        template.fields.filter(field => field.isPrimary).map(field => field.key),
    },
    brandRows: rows, limit: Infinity, browse: true,
  });
  return result.brands.map(group => {
    const seller = group.sellerUserId ? sellers[group.sellerUserId] ?? null : null;
    return { ...group, seller, brand: resolveBrandDisplay(group.brand, seller), imageUrl: group.imageUrl || seller?.photoURL || null };
  });
}

export function filterBrands(brands: FinderBrand[], category: string, search: string): FinderBrand[] {
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return brands;
  return brands.flatMap(brand => {
    const fits = brand.fits.filter(fit => {
      const text = [category, brand.brand, ...fit.productNames, fit.label, ...fit.searchTags].join(' ').toLowerCase();
      return terms.every(term => text.includes(term));
    });
    return fits.length ? [{ ...brand, fits }] : [];
  });
}
