import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => server.close());
const { buildBrandRecommendationResult } = await server.ssrLoadModule('/src/lib/size-recommendation.ts');

const { categoryProfile, chartFields, finderBrands, filterBrands } =
  await server.ssrLoadModule('/src/lib/size-finder.ts');
const { extractMeasurementProfiles, prefillMeasurements } = await server.ssrLoadModule('/src/lib/recommendation-view.ts');

test('each customer category has a 3D model and matching fallback for its department', async () => {
  const { garmentModel } = await server.ssrLoadModule('/src/lib/garment-models.ts');
  const { CLOTHING_OPTIONS_BY_GENDER, isCustomClothingChoice } = await server.ssrLoadModule('/src/lib/measurement.ts');
  for (const gender of ['women', 'men']) {
    for (const { key } of CLOTHING_OPTIONS_BY_GENDER[gender]) {
      if (isCustomClothingChoice(key)) continue;
      const { url, poster } = garmentModel(key, gender);
      const name = ['innerwear', 'swimwear'].includes(key) ? `${key}-${gender}` : key;
      assert.ok(url?.endsWith(`/${name}.glb`), `Missing model for ${name}`);
      assert.ok(poster?.endsWith(`/${name}.webp`), `Missing poster for ${name}`);
    }
  }
});

const customer = {
  gender: 'women', preferredClothing: 'dress', unit: 'cm',
  measurements: { bust: 90 }, primaryMeasurementKeys: ['bust'],
};
const row = (id, sizeLabel, overrides = {}) => ({
  id, sizeLabel, sizeLabels: sizeLabel, sizeChartId: 'chart-a', sellerUid: 'seller-a',
  brandName: 'Test Brand', gender: 'Women', clothingType: 'dress', unit: 'cm',
  measurements: { bust: 90 }, primaryMeasurementKeys: ['bust'], isActive: true,
  ...overrides,
});

test('customers see the full size system in the recommendation and explanation', () => {
  for (const system of ['UK', 'US', 'EU', 'CUSTOM']) {
    const { recommendations } = buildBrandRecommendationResult({ customer, brandRows: [row('size-1', `${system} 10`)] });
    assert.equal(recommendations[0].recommendedSize, `${system} 10`);
    assert.equal(recommendations[0].sizeLabel, `${system} 10`);
    assert.match(recommendations[0].explanation, new RegExp(`${system} 10`));
  }
});

test('available sizes include the whole active chart and keep equal values in different systems distinct', () => {
  const { recommendations } = buildBrandRecommendationResult({ customer, brandRows: [
    row('size-1', 'UK 10'),
    row('size-2', 'US 10', { measurements: { bust: 120 } }),
    row('size-3', 'EU 38'),
    row('size-4', 'UK 12', { isActive: false }),
    row('size-5', 'UK 14', { sizeChartId: 'chart-b', measurements: { bust: 140 } }),
    row('size-6', 'UK 10'),
  ] });
  assert.deepEqual(recommendations[0].availableSizes, ['UK 10', 'US 10', 'EU 38']);
});

test('an archived chart cannot be recommended, even when its size is an exact match', () => {
  const archived = [
    row('archived-m', 'M', { sizeChartId: 'archived-chart', isActive: false }),
    row('archived-l', 'L', { sizeChartId: 'archived-chart', isActive: false }),
  ];
  const active = row('active-l', 'L', { measurements: { bust: 92 } });
  const result = buildBrandRecommendationResult({ customer, brandRows: [...archived, active] });
  assert.deepEqual(result.recommendations.map(item => item.id), ['active-l']);
  assert.deepEqual(buildBrandRecommendationResult({ customer, brandRows: archived }).recommendations, []);
});

test('an undersized bust cannot win or become a fallback recommendation', () => {
  const tooSmall = row('too-small', 'S', { measurements: { bust: 75 } });
  const rejected = buildBrandRecommendationResult({ customer, brandRows: [tooSmall] });
  assert.equal(rejected.status, 'no-reliable-match');
  assert.deepEqual(rejected.recommendations, []);

  const larger = row('larger', 'M', { measurements: { bust: 94 } });
  const result = buildBrandRecommendationResult({ customer, brandRows: [tooSmall, larger] });
  assert.deepEqual(result.recommendations.map(item => item.id), ['larger']);
});

test('an exact waist match cannot make up for trousers that are too narrow at the hip', () => {
  const result = buildBrandRecommendationResult({
    customer: { ...customer, preferredClothing: 'trouser', measurements: { waist: 76, hip: 100 }, primaryMeasurementKeys: ['waist'] },
    brandRows: [row('narrow-hip', '30', { clothingType: 'trouser', measurements: { waist: 76, hip: 92 } })],
  });
  assert.equal(result.status, 'no-reliable-match');
  assert.deepEqual(result.recommendations, []);
});

test('the body chart tolerance does not apply to finished garment dimensions or override unit conversion', () => {
  const chart = row('inches', 'M', { unit: 'in', measurements: { bust: 35 } });
  const { recommendations: bodyMatches } = buildBrandRecommendationResult({
    customer, brandRows: [{ ...chart, measurementBasis: 'BODY' }],
  });
  assert.equal(bodyMatches[0].recommendedSize, 'M');

  const { recommendations: garmentMatches } = buildBrandRecommendationResult({
    customer, brandRows: [{ ...chart, measurementBasis: 'GARMENT' }],
  });
  assert.deepEqual(garmentMatches, []);
});

test('a matching preferred length alone cannot produce a T-shirt size', () => {
  const result = buildBrandRecommendationResult({
    customer: { ...customer, preferredClothing: 'tshirt', measurements: { bust: 90, length: 65 }, primaryMeasurementKeys: ['bust', 'length'] },
    brandRows: [row('length-only', 'M', { clothingType: 'tshirt', measurements: { length: 65 } })],
  });
  assert.equal(result.status, 'no-reliable-match');
  assert.deepEqual(result.recommendations, []);
});

test('sizing-system labels do not change measurement-based matching', () => {
  const plain = buildBrandRecommendationResult({ customer, brandRows: [row('size-1', '10')] });
  const labeled = buildBrandRecommendationResult({ customer, brandRows: [row('size-1', 'UK 10')] });
  assert.equal(labeled.recommendations[0].matchScore, plain.recommendations[0].matchScore);
  assert.equal(labeled.recommendations[0].confidence, plain.recommendations[0].confidence);
});

test('existing letter sizes and catalog records without a chart ID remain readable', () => {
  const { recommendations } = buildBrandRecommendationResult({ customer, brandRows: [row('legacy', 'M', { sizeChartId: null })] });
  assert.equal(recommendations[0].recommendedSize, 'M');
  assert.deepEqual(recommendations[0].availableSizes, ['M']);
});

test('a brand keeps every active fit and each fit recommends from its own chart', () => {
  const { brands } = buildBrandRecommendationResult({ customer, limit: 1, brandRows: [
    row('regular-s', 'S', { subCategory: 'Regular fit', measurements: { bust: 85 }, sizeKey: 1 }),
    row('regular-m', 'M', { subCategory: 'Regular fit', measurements: { bust: 91 }, sizeKey: 2 }),
    row('oversized-s', 'S', { sizeChartId: 'oversized', subCategory: 'Oversized fit', measurements: { bust: 96 }, sizeKey: 1 }),
    row('narrow', 'M', { sizeChartId: 'fitted', subCategory: 'Fitted', measurements: { bust: 70 } }),
    row('archived', 'L', { sizeChartId: 'archived', subCategory: 'Outlet', isActive: false }),
  ] });
  assert.equal(brands.length, 1);
  assert.deepEqual(brands[0].fits.map(fit => [fit.label, fit.recommendation?.recommendedSize]), [
    ['Fitted', undefined], ['Oversized fit', 'S'], ['Regular fit', 'M'],
  ]);
  assert.deepEqual(brands[0].fits[2].recommendation.availableSizes, ['S', 'M']);
});

test('a single active chart keeps its size and repeated public labels remain distinguishable', () => {
  const single = row('first-m', 'M');
  const second = row('second-l', 'L', { sizeChartId: 'chart-b' });
  const withOne = buildBrandRecommendationResult({ customer, brandRows: [single] });
  const withBoth = buildBrandRecommendationResult({ customer, brandRows: [single, second] });
  assert.equal(withOne.brands[0].fits.length, 1);
  assert.equal(withOne.brands[0].fits[0].recommendation.recommendedSize, 'M');
  assert.deepEqual(withBoth.brands[0].fits.map(fit => fit.label), ['Standard fit · Chart 1', 'Standard fit · Chart 2']);
});

test('product charts in the same category keep independent tags and required measurements', () => {
  const chart = (id, productName, sizeLabel, key, value, tag) =>
    row(id, sizeLabel, {
      sizeChartId: id, clothingType: 'activewear', productName, searchTags: [tag],
      measurements: { [key]: value }, measurementKeys: [key], primaryMeasurementKeys: [key],
    });
  const profile = { ...customer, preferredClothing: 'activewear', measurements: { waist: 74, bust: 90 } };
  const { brands } = buildBrandRecommendationResult({ customer: profile, brandRows: [
    chart('shorts', 'Sprint Shorts', 'S', 'waist', 76, 'running'),
    chart('tank', 'Mesh Tank', 'M', 'bust', 92, 'ventilated'),
  ] });
  assert.deepEqual(brands[0].fits.map(fit => [fit.label, fit.searchTags[0], fit.recommendation?.recommendedSize]), [
    ['Mesh Tank', 'ventilated', 'M'], ['Sprint Shorts', 'running', 'S'],
  ]);
});

test('all product names on a shared chart use the same recommendation', () => {
  const productNames = ['Ribbed Tank', 'Weekend Cami'];
  const sharedChart = {
    clothingType: 'tops', productNames, productName: productNames[0], subCategory: 'Old fit label',
    measurementKeys: ['bust'], primaryMeasurementKeys: ['bust'],
  };
  const { brands } = buildBrandRecommendationResult({
    customer: { ...customer, preferredClothing: 'tops' },
    brandRows: [
      row('ribbed-s', 'S', { ...sharedChart, sizeKey: 1, measurements: { bust: 70 } }),
      row('ribbed-m', 'M', { ...sharedChart, sizeKey: 2 }),
      row('classic-l', 'L', { ...sharedChart, sizeChartId: 'chart-b', productName: 'Classic Tee', productNames: undefined }),
    ],
  });
  assert.equal(brands[0].fits.length, 2);
  const [classic, shared] = brands[0].fits;
  assert.deepEqual(classic.productNames, ['Classic Tee']);
  assert.equal(classic.recommendation.recommendedSize, 'L');
  assert.deepEqual(shared.productNames, productNames);
  assert.equal(shared.label, 'Ribbed Tank · Weekend Cami');
  assert.deepEqual(shared.recommendation.productNames, productNames);
  assert.equal(shared.recommendation.recommendedSize, 'M');
  assert.deepEqual(shared.recommendation.availableSizes, ['S', 'M']);
});

test('a custom garment uses only the fields defined on the selected chart', () => {
  const choice = 'custom:11111111-1111-4111-a111-111111111111';
  const armhole = 'custom_11111111111111111111111111111111';
  const customRow = row('custom-m', 'M', {
    clothingType: choice, garmentName: 'Polo shirt', subCategory: 'Relaxed',
    measurements: { chest: 91, [armhole]: 23 },
    primaryMeasurementKeys: ['chest', armhole],
    measurementDisplayNames: { chest: 'Chest', [armhole]: 'Armhole' },
  });
  const profile = {
    ...customer, preferredClothing: choice, primaryMeasurementKeys: ['waist'],
    measurements: { chest: 90, waist: 80, [armhole]: 22 },
  };
  const { recommendations } = buildBrandRecommendationResult({ customer: profile, brandRows: [customRow, row('standard', 'L')] });
  assert.deepEqual(recommendations.map(item => item.id), ['custom-m']);
  assert.deepEqual(recommendations[0].comparableMeasurements, ['Chest', 'Armhole']);
  assert.equal(recommendations[0].subCategory, 'Polo shirt');
  assert.equal(buildBrandRecommendationResult({
    customer: { ...profile, measurements: { chest: 90 } }, brandRows: [customRow],
  }).recommendations.length, 0);
  assert.equal(buildBrandRecommendationResult({ customer, brandRows: [customRow] }).brands.length, 0);
});

test('reuses saved chest in the requested unit but keeps garment-specific length separate', () => {
  const profiles = extractMeasurementProfiles({
    gender: 'men', activeMeasurementProfileKey: 'men_tshirt',
    measurementProfiles: {
      men_tshirt: { measurements: { chest: 40, length: 26 }, unit: 'in' },
      men_shirt: { measurements: { chest: 99 }, unit: 'cm' },
    },
  });
  const fields = [{ key: 'chest', label: 'Chest' }, { key: 'length', label: 'Length' }, { key: 'waist', label: 'Waist' }];
  assert.deepEqual(prefillMeasurements(profiles, fields, 'cm', 'men'), { chest: '101.6' });
});

test('the finder can browse a product before measurement without inventing a size', () => {
  const published = row('published', 'UK 10', {
    productName: 'Tea Dress', clothingType: 'dresses', measurementKeys: ['bust', 'waist'],
    measurements: { bust: 90, waist: 74 },
  });
  const rows = [published, row('old', 'UK 12', { isActive: false }), row('other', 'M', { gender: 'men' })];
  const category = categoryProfile('women', 'dresses', [], rows);
  const brands = finderBrands(category, rows, {});
  assert.equal(brands.length, 1);
  const [fit] = brands[0].fits;
  assert.equal(fit.recommendation, null);
  assert.deepEqual(fit.rows, [published]);
  assert.deepEqual(chartFields(fit.rows, category.template).map(f => [f.key, f.isPrimary]),
    [['bust', true], ['waist', false]]);
  assert.deepEqual(buildBrandRecommendationResult({ customer: {}, brandRows: rows }).brands, []);
});

test('finder search keeps aliases and tags scoped to the correct chart and brand', () => {
  const shared = { clothingType: 'tops', measurementKeys: ['bust'] };
  const rows = [
    row('tank', 'M', { ...shared, productNames: ['Tank', 'Cami'], searchTags: ['cropped'] }),
    row('blouse', 'L', { ...shared, sizeChartId: 'chart-b', productName: 'Blouse' }),
    row('retired', 'XS', { ...shared, sizeChartId: 'old', productName: 'Old Tee', isActive: false }),
  ];
  const profiles = extractMeasurementProfiles(customer);
  const category = categoryProfile('women', 'tops', profiles, rows);
  const brands = finderBrands(category, rows, {});
  assert.equal(brands.length, 1);
  assert.equal(brands[0].fits.length, 2);
  assert.equal(filterBrands(brands, 'Tops', 'test CROPPED cami')[0].fits[0].recommendation.recommendedSize, 'M');
  assert.equal(filterBrands(brands, 'Tops', 'top blouse')[0].fits[0].recommendation.recommendedSize, 'L');
  assert.deepEqual(filterBrands(brands, 'Tops', 'old tee'), []);
  assert.deepEqual(filterBrands(brands, 'Tops', 'cropped blouse'), []);
});

test('finder prefers saved category values and only reuses compatible body measurements', () => {
  const profiles = extractMeasurementProfiles({
    gender: 'women', activeMeasurementProfileKey: 'women_tops',
    measurementProfiles: {
      women_tops: { measurements: { bust: 89, length: 54 }, unit: 'cm' },
      women_bottoms: { measurements: { waist: 30, inseam: 28 }, unit: 'in' },
      women_dresses: { measurements: { bust: 92 }, unit: 'cm' },
      men_bottoms: { gender: 'men', measurements: { hip: 100 }, unit: 'cm' },
    },
  });
  const category = categoryProfile('women', 'dresses', profiles, []);
  assert.deepEqual(category.measurements, { bust: 92, waist: 76.2 });
  assert.equal(category.template.profileKey, 'women_dresses');
  const rows = [row('dress', 'UK 10', { measurements: { bust: 92, waist: 78 } })];
  assert.equal(finderBrands(category, rows, {})[0].fits[0].recommendation.recommendedSize, 'UK 10');
  assert.deepEqual(profiles.find(p => p.profileKey === 'women_dresses').measurements, { bust: 92 });
});
