import type { BrandSizeMeasurementRecord } from '@/lib/brand-size-measurements';
import { getBodyMeasurementGuide, isCustomClothingChoice, normalizeGender, type ClothingTemplate, type CustomerGender, type MeasurementField } from '@/lib/measurement';

export function buildCustomClothingTemplates(rows: BrandSizeMeasurementRecord[], gender: CustomerGender | null) {
  const templates = new Map<string, ClothingTemplate>();
  if (!gender) return templates;

  for (const row of rows) {
    const choice = row.clothingType;
    const department = row.gender?.toLowerCase();
    if (row.isActive === false || !isCustomClothingChoice(choice)) continue;
    if (department !== 'unisex' && normalizeGender(department) !== gender) continue;

    const labels = row.measurementDisplayNames;
    if (!labels || !Object.keys(labels).length) continue;
    const template = templates.get(choice) ?? {
      profileKey: `${gender}_${choice}`,
      gender,
      choice,
      label: row.garmentName?.trim() || 'Custom garment',
      fields: [],
    } satisfies ClothingTemplate;
    const fields: MeasurementField[] = template.fields;
    for (const [key, label] of Object.entries(labels)) {
      if (fields.some(field => field.key === key) || typeof label !== 'string') continue;
      const guide = getBodyMeasurementGuide(gender, key);
      fields.push({
        key, label, isPrimary: false,
        body: guide?.body ?? 'Enter your body measurement in the selected unit.',
        tip: guide?.tip ?? '',
      });
    }
    templates.set(choice, template);
  }

  // Multiple fits may ask for different measurements. Require only fields shared
  // by every chart at profile entry; the matcher checks each chart's own fields.
  for (const template of templates.values()) {
    const categoryRows = rows.filter(row => row.isActive !== false && row.clothingType === template.choice && row.measurementDisplayNames);
    for (const field of template.fields) {
      field.isPrimary = categoryRows.every(row => Object.hasOwn(row.measurementDisplayNames!, field.key));
    }
  }
  return templates;
}
