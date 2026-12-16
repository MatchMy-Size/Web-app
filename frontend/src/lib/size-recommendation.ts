import type { BrandSizeMeasurementRecord } from '@/lib/brand-size-measurements';
import { getBrandLogoSource } from '@/lib/brand-logos';
import { GARMENT_CATEGORIES, isCustomClothingChoice, normalizeClothingChoice as normalizeCategory, type StandardClothingChoice } from '@/lib/measurement';

type NumericMeasurements = Record<string, number>;

type CustomerMeasurementProfile = {
  measurements?: Record<string, unknown>;
  unit?: string | null;
  averagePoint?: number | null;
  gender?: string | null;
  preferredClothing?: string | null;
  primaryMeasurementKeys?: string[] | null;
};

type RecommendationInput = {
  customer: CustomerMeasurementProfile;
  brandRows: BrandSizeMeasurementRecord[];
  limit?: number;
  /** Allow browsing published products before the first measurement is saved. */
  browse?: boolean;
};

export type BrandRecommendation = {
  id: string;
  brand: string;
  title: string;
  productNames: string[];
  recommendedSize: string | null;
  sizeLabel: string;
  availableSizes: string[];
  sizeKey: number | null;
  category: string;
  subCategory: string;
  unit: string;
  averagePoint: number | null;
  score: number;
  matchScore: number;
  explanation: string;
  reasons: string[];
  missingMeasurements: string[];
  comparableMeasurements: string[];
  imageUrl: string | null;
  commonMeasurementCount: number;
  primaryMatchedCount: number;
  primaryExpectedCount: number;
  availability: 'recommended' | 'primary-measurement-unavailable';
  unavailablePrimaryMeasurementKeys: string[];
  confidence: 'high' | 'limited';
  confidenceExplanation: string;
  sellerUserId: string | null;
};

export type RecommendationStatus =
  | 'ready'
  | 'missing-measurements'
  | 'no-comparable-key-measurements'
  | 'no-reliable-match';

export type BrandFitOption = {
  id: string;
  label: string;
  productNames: string[];
  searchTags: string[];
  recommendation: BrandRecommendation | null;
  rows: BrandSizeMeasurementRecord[];
};

export type BrandFitGroup = {
  id: string;
  brand: string;
  sellerUserId: string | null;
  imageUrl: string | null;
  fits: BrandFitOption[];
};

export type BrandRecommendationResult = {
  recommendations: BrandRecommendation[];
  brands: BrandFitGroup[];
  status: RecommendationStatus;
};

type NormalizedGender = 'men' | 'women' | 'other' | 'unknown';
type ClothingChoice = StandardClothingChoice | 'unknown';

type KeyScore = {
  score: number | null;
  commonCount: number;
};

type PrimaryScoreResult = KeyScore & {
  expectedCount: number;
  coverage: number;
};

type RankedRecommendation = BrandRecommendation & {
  rankPrimaryCoverage: number;
  rankPrimaryScore: number;
};

// A size is never presented as a recommendation until it is sufficiently close
// to the customer's saved measurements. Scores below this are deliberately
// returned as "no reliable match", rather than a misleading lowest-ranked size.
export const MINIMUM_RELIABLE_MATCH_SCORE = 60;
const BODY_FIT_KEYS = new Set(['neck', 'chest', 'bust', 'shoulder', 'waist', 'hip', 'thigh']);
const SHIRT_HIGH_CONFIDENCE_KEYS = new Set(['chest', 'shoulder']);

// These dimensions constrain fit. Length and sleeve preferences are scored
// separately and do not count as evidence that the garment fits around the body.
const FIT_CRITICAL_KEYS: Record<StandardClothingChoice, readonly string[]> = {
  tops: ['neck', 'chest', 'bust', 'waist', 'shoulder'],
  bottoms: ['waist', 'hip', 'thigh'],
  shorts: ['waist', 'hip', 'thigh'],
  skirts: ['waist', 'hip'],
  dresses: ['bust', 'chest', 'waist', 'hip'],
  jumpsuits: ['bust', 'chest', 'waist', 'hip'],
  activewear: ['chest', 'bust', 'waist', 'hip', 'thigh'],
  innerwear: ['chest', 'bust', 'waist', 'hip'],
  swimwear: ['chest', 'bust', 'waist', 'hip'],
  'suits-jackets': ['neck', 'chest', 'bust', 'shoulder', 'waist', 'hip', 'thigh'],
};

function passesCriticalFitCheck(
  clothing: ClothingChoice,
  customer: NumericMeasurements,
  chart: NumericMeasurements,
  basis: BrandSizeMeasurementRecord['measurementBasis']
) {
  if (clothing === 'unknown') return true;

  const comparableKeys = FIT_CRITICAL_KEYS[clothing].filter(key => key in customer && key in chart);
  if (!comparableKeys.length) return false;

  return comparableKeys.every(key => {
    // Pilot tolerances for body-size chart points. Finished garment dimensions
    // must at least clear the body measurement. This floor does not model ease.
    const toleranceCm = basis === 'GARMENT' ? 0 : key === 'neck' ? 1 : 2;
    return Number((customer[key] - chart[key]).toFixed(2)) <= toleranceCm;
  });
}

const toNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
};

const normalizeToken = (value: string | null | undefined) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export const normalizeMeasurementKey = (key: string) => {
  if (key.startsWith("custom_")) return key;
  const normalized = normalizeToken(key);

  switch (normalized) {
    case 'shoulder':
    case 'shoulders':
      return 'shoulder';
    case 'hip':
    case 'hips':
      return 'hip';
    case 'sleeve':
    case 'sleevlength':
    case 'sleevelength':
      return 'sleeve';
    case 'inseam':
    case 'inseamlength':
      return 'inseam';
    case 'outseam':
    case 'outseamlength':
      return 'outseam';
    case 'neck':
    case 'chest':
    case 'bust':
    case 'waist':
    case 'thigh':
    case 'length':
      return normalized;
    default:
      return normalized || key.toLowerCase().trim();
  }
};

const normalizeStringArray = (values: unknown): string[] => {
  if (!Array.isArray(values)) {
    return [];
  }

  return Array.from(
    new Set(
      values
        .filter((value): value is string => typeof value === 'string')
        .map((value) => normalizeMeasurementKey(value))
        .filter(Boolean)
    )
  );
};

const usesInches = (unit: unknown) =>
  typeof unit === 'string' && ['in', 'inch', 'inches', 'imperial'].includes(unit.trim().toLowerCase());

const toCentimetres = (value: number, unit: unknown) =>
  usesInches(unit) ? Number((value * 2.54).toFixed(2)) : value;

export const toNumericMeasurements = (raw: unknown, sourceUnit?: unknown): NumericMeasurements => {
  if (!raw || typeof raw !== 'object') {
    return {};
  }

  const normalizedMeasurements: NumericMeasurements = {};

  Object.entries(raw as Record<string, unknown>).forEach(([key, value]) => {
    const numericValue = toNumber(value);
    if (numericValue === null || numericValue <= 0) {
      return;
    }

    const normalizedKey = normalizeMeasurementKey(key);
    normalizedMeasurements[normalizedKey] = toCentimetres(numericValue, sourceUnit);
  });

  return normalizedMeasurements;
};

const calculateAveragePoint = (measurements: NumericMeasurements): number | null => {
  const values = Object.values(measurements);
  if (!values.length) {
    return null;
  }

  const sum = values.reduce((total, value) => total + value, 0);
  return Number((sum / values.length).toFixed(2));
};

const calculateFieldScore = (customerValue: number, brandValue: number) => {
  const denominator = Math.max(customerValue, brandValue, 1);
  const diffRatio = Math.abs(customerValue - brandValue) / denominator;
  return Math.max(0, 100 - diffRatio * 100);
};

const calculateAverageScore = (customerAverage: number, brandAverage: number) => {
  const denominator = Math.max(customerAverage, brandAverage, 1);
  const diffRatio = Math.abs(customerAverage - brandAverage) / denominator;
  return Math.max(0, 100 - diffRatio * 100);
};

const calculateScoreForKeys = (
  keys: string[],
  customerMeasurements: NumericMeasurements,
  brandMeasurements: NumericMeasurements
): KeyScore => {
  const uniqueKeys = Array.from(new Set(keys));
  const commonKeys = uniqueKeys.filter(
    (key) => key in customerMeasurements && key in brandMeasurements
  );

  if (!commonKeys.length) {
    return { score: null, commonCount: 0 };
  }

  const fieldScores = commonKeys.map((key) =>
    calculateFieldScore(customerMeasurements[key], brandMeasurements[key])
  );

  const avg = fieldScores.reduce((total, value) => total + value, 0) / fieldScores.length;

  return {
    score: Number(avg.toFixed(2)),
    commonCount: commonKeys.length,
  };
};

const calculatePrimaryMeasurementScore = (
  customerMeasurements: NumericMeasurements,
  brandMeasurements: NumericMeasurements,
  customerPrimaryKeys: string[],
  sellerPrimaryKeys: string[]
): PrimaryScoreResult => {
  const normalizedCustomerPrimary = customerPrimaryKeys
    .map((key) => normalizeMeasurementKey(key))
    .filter((key) => key in customerMeasurements);
  const normalizedSellerPrimary = sellerPrimaryKeys
    .map((key) => normalizeMeasurementKey(key))
    .filter((key) => key in customerMeasurements);

  const expectedKeys = normalizedCustomerPrimary.length
    ? Array.from(new Set(normalizedCustomerPrimary))
    : Array.from(new Set(normalizedSellerPrimary));

  if (!expectedKeys.length) {
    return {
      score: null,
      commonCount: 0,
      expectedCount: 0,
      coverage: 0,
    };
  }

  const keyScore = calculateScoreForKeys(expectedKeys, customerMeasurements, brandMeasurements);
  const coverage = keyScore.commonCount / expectedKeys.length;

  return {
    ...keyScore,
    expectedCount: expectedKeys.length,
    coverage: Number(coverage.toFixed(4)),
  };
};

const calculateSecondaryMeasurementScore = (
  customerMeasurements: NumericMeasurements,
  brandMeasurements: NumericMeasurements,
  excludedKeys: string[]
): KeyScore => {
  const excluded = new Set(excludedKeys.map((key) => normalizeMeasurementKey(key)));

  const commonKeys = Object.keys(customerMeasurements).filter(
    (key) => key in brandMeasurements && !excluded.has(key)
  );

  return calculateScoreForKeys(commonKeys, customerMeasurements, brandMeasurements);
};

const normalizeGenderOrCategory = (value: string | null | undefined): NormalizedGender => {
  if (!value) {
    return 'unknown';
  }

  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    return 'unknown';
  }

  if (/\b(women|woman|womens|female|girl|girls|lady|ladies)\b/.test(normalized)) {
    return 'women';
  }

  if (/\b(men|man|mens|male|boy|boys)\b/.test(normalized)) {
    return 'men';
  }

  if (/\b(other|unisex|neutral)\b/.test(normalized)) {
    return 'other';
  }

  return 'unknown';
};

const normalizeClothingChoice = (value: string | null | undefined): ClothingChoice => {
  const choice = normalizeCategory(value);
  return choice && !isCustomClothingChoice(choice) ? choice : 'unknown';
};

const shouldIncludeByGender = (
  customerGender: string | null | undefined,
  sellerCategory: string | null | undefined,
  sellerGender: string | null | undefined
) => {
  const customer = normalizeGenderOrCategory(customerGender);
  const seller = normalizeGenderOrCategory(sellerGender ?? sellerCategory);

  if (customer === 'men') return seller === 'men';
  if (customer === 'women') return seller === 'women';

  return true;
};

const shouldIncludeByClothing = (
  customerPreferredClothing: string | null | undefined,
  sellerClothingType: string | null | undefined,
  sellerSubCategory: string | null | undefined,
  sellerName: string | null | undefined
) => {
  const customerChoice = normalizeClothingChoice(customerPreferredClothing);

  if (customerChoice === 'unknown') {
    return true;
  }

  const sellerChoice =
    normalizeClothingChoice(sellerClothingType) !== 'unknown'
      ? normalizeClothingChoice(sellerClothingType)
      : normalizeClothingChoice(sellerSubCategory) !== 'unknown'
        ? normalizeClothingChoice(sellerSubCategory)
        : normalizeClothingChoice(sellerName);

  return sellerChoice === customerChoice;
};

const parseUserIdFromPath = (path: string): string | null => {
  const segments = path.split('/').filter(Boolean);
  if (!segments.length) return null;

  if (segments.length >= 2 && segments[segments.length - 2] === 'users') {
    return segments[segments.length - 1] ?? null;
  }

  return segments[segments.length - 1] ?? null;
};

const parseSellerUserId = (sellerRef: unknown): string | null => {
  if (!sellerRef) {
    return null;
  }

  if (typeof sellerRef === 'string') {
    return parseUserIdFromPath(sellerRef);
  }

  if (typeof sellerRef !== 'object') {
    return null;
  }

  const ref = sellerRef as Record<string, unknown>;

  if (typeof ref.id === 'string' && ref.id.trim()) {
    return ref.id.trim();
  }

  if (typeof ref.path === 'string' && ref.path.trim()) {
    return parseUserIdFromPath(ref.path);
  }

  if (typeof ref._path === 'string' && ref._path.trim()) {
    return parseUserIdFromPath(ref._path);
  }

  const documentPath = ref._documentPath;
  if (documentPath && typeof documentPath === 'object') {
    const docPath = documentPath as Record<string, unknown>;

    if (Array.isArray(docPath.segments) && docPath.segments.length) {
      const last = docPath.segments[docPath.segments.length - 1];
      if (typeof last === 'string' && last.trim()) {
        return last;
      }
    }

    if (Array.isArray(docPath._parts) && docPath._parts.length) {
      const last = docPath._parts[docPath._parts.length - 1];
      if (typeof last === 'string' && last.trim()) {
        return last;
      }
    }
  }

  return null;
};

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  return null;
};

const isGenericAdminLabel = (value: string | null | undefined) => {
  const normalized = normalizeToken(value);
  return normalized === 'admin' || normalized === 'seller';
};

const formatDisplayLabel = (value: string | null | undefined) => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const hasUppercase = /[A-Z]/.test(trimmed);
  if (hasUppercase) return trimmed;

  return trimmed
    .replace(/[_-]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const getBrandName = (record: BrandSizeMeasurementRecord) =>
  firstText(
    record.businessName,
    record.sellerBusinessName,
    record.companyName,
    record.brand,
    isGenericAdminLabel(record.brandName) ? null : record.brandName,
    isGenericAdminLabel(record.sellerName) ? null : record.sellerName
  ) ?? 'Unknown brand';

const getTitle = (record: BrandSizeMeasurementRecord) =>
  formatDisplayLabel(
    firstText(record.productName, record.title, record.name, record.subCategory, record.garmentName, record.clothingType)
  ) ??
  'Recommended item';

export const getSizeLabel = (record: BrandSizeMeasurementRecord) =>
  firstText(record.sizeLabels, record.sizeLabel, record.size, record.label, record.sizeName) ??
  'N/A';

const getSizeKey = (record: BrandSizeMeasurementRecord) => {
  const numeric = toNumber(record.sizeKey);
  return numeric === null ? null : Math.trunc(numeric);
};

const formatMeasurementKey = (key: string) => {
  const normalized = normalizeMeasurementKey(key);
  if (normalized === 'inseam') return 'inseam';
  if (normalized === 'outseam') return 'outseam';
  return normalized.replace(/([a-z])([A-Z])/g, '$1 $2');
};

const formatMeasurementList = (keys: string[]) => {
  const labels = Array.from(new Set(keys.map(formatMeasurementKey))).filter(Boolean);
  if (!labels.length) return 'the available measurements';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
};

const capitalizeFirst = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value;

const getImageUrl = (record: BrandSizeMeasurementRecord) => {
  const direct = firstText(
    record.imageUrl,
    record.imageURL,
    record.image,
    record.thumbnailUrl,
    record.photoURL,
    record.photoUrl,
    record.logoUrl,
    record.logoURL,
    record.brandImage,
    record.secureUrl,
    record.secure_url
  );

  if (direct) return direct;

  if (Array.isArray(record.images)) {
    const first = firstText(...record.images);
    if (first) return first;
  }

  return null;
};

const getCategoryLabel = (record: BrandSizeMeasurementRecord) => {
  const normalized = normalizeGenderOrCategory(firstText(record.gender, record.category, record.id));
  if (normalized === 'men') return 'Men';
  if (normalized === 'women') return 'Women';
  if (normalized === 'other') return 'Unisex';

  return record.category ?? 'Uncategorized';
};

const getSubCategoryLabel = (record: BrandSizeMeasurementRecord) => {
  if (isCustomClothingChoice(record.clothingType)) return record.garmentName?.trim() || 'Custom garment';
  const normalizedChoice = normalizeClothingChoice(
    firstText(record.clothingType, record.subCategory, record.name)
  );

  if (normalizedChoice !== 'unknown') {
    return GARMENT_CATEGORIES[normalizedChoice];
  }

  const idTokens = record.id.split('_').filter(Boolean);
  for (const token of idTokens) {
    const inferred = normalizeClothingChoice(token);
    if (inferred !== 'unknown') {
      return GARMENT_CATEGORIES[inferred];
    }
  }

  return record.subCategory ?? 'General';
};

const clampScore = (value: number) => Math.max(0, Math.min(100, value));

const sortBySizeKeyAsc = (left: { sizeKey: number | null }, right: { sizeKey: number | null }) => {
  if (left.sizeKey === null && right.sizeKey === null) return 0;
  if (left.sizeKey === null) return 1;
  if (right.sizeKey === null) return -1;
  return left.sizeKey - right.sizeKey;
};

const sortBySizeKeyDesc = (
  left: { sizeKey: number | null },
  right: { sizeKey: number | null }
) => {
  if (left.sizeKey === null && right.sizeKey === null) return 0;
  if (left.sizeKey === null) return 1;
  if (right.sizeKey === null) return -1;
  return right.sizeKey - left.sizeKey;
};

const inferNormalizedGenderFromId = (id: string): NormalizedGender => {
  const tokens = id.split('_').filter(Boolean);
  for (const token of tokens) {
    const normalized = normalizeGenderOrCategory(token);
    if (normalized !== 'unknown') return normalized;
  }

  return 'unknown';
};

const inferNormalizedClothingFromId = (id: string): ClothingChoice => {
  const tokens = id.split('_').filter(Boolean);
  for (const token of tokens) {
    const normalized = normalizeClothingChoice(token);
    if (normalized !== 'unknown') return normalized;
  }

  return 'unknown';
};

const getExpectedPrimaryKeys = (
  customerMeasurements: NumericMeasurements,
  customerPrimaryKeys: string[],
  sellerPrimaryKeys: string[]
) => {
  const normalizedCustomerPrimary = customerPrimaryKeys
    .map((key) => normalizeMeasurementKey(key))
    .filter((key) => key in customerMeasurements);
  const normalizedSellerPrimary = sellerPrimaryKeys
    .map((key) => normalizeMeasurementKey(key))
    .filter((key) => key in customerMeasurements);

  return normalizedCustomerPrimary.length
    ? Array.from(new Set(normalizedCustomerPrimary))
    : Array.from(new Set(normalizedSellerPrimary));
};

export const buildBrandRecommendationResult = ({
  customer,
  brandRows,
  limit = 12,
  browse = false,
}: RecommendationInput): BrandRecommendationResult => {
  const customerMeasurements = toNumericMeasurements(customer.measurements, customer.unit);

  const unmeasured = !Object.keys(customerMeasurements).length;
  if (unmeasured && !browse) {
    return {
      recommendations: [],
      brands: [],
      status: 'missing-measurements',
    };
  }

  const customerAverage = calculateAveragePoint(customerMeasurements);
  const customerPrimaryKeys = normalizeStringArray(customer.primaryMeasurementKeys);

  type Candidate = RankedRecommendation & {
    row: BrandSizeMeasurementRecord;
    brandKey: string;
    chartKey: string;
    fitLabel: string;
    searchTags: string[];
    fitsAllPrimary: boolean;
    passesFitCheck: boolean;
  };

  const sortByRank = (left: Candidate, right: Candidate) => {
    if (right.rankPrimaryCoverage !== left.rankPrimaryCoverage) {
      return right.rankPrimaryCoverage - left.rankPrimaryCoverage;
    }

    if (right.rankPrimaryScore !== left.rankPrimaryScore) {
      return right.rankPrimaryScore - left.rankPrimaryScore;
    }

    return right.matchScore - left.matchScore;
  };

  const chartSizes = new Map<string, Set<string>>();
  for (const entry of brandRows) {
    if (entry.isActive === false || !entry.sizeChartId) continue;
    const sizes = chartSizes.get(entry.sizeChartId) ?? new Set<string>();
    sizes.add(getSizeLabel(entry));
    chartSizes.set(entry.sizeChartId, sizes);
  }

  const candidates = brandRows
    .filter((entry) => entry.isActive !== false)
    .filter((entry) => {
      const inferredGender = inferNormalizedGenderFromId(entry.id);
      const genderHint =
        firstText(entry.gender, entry.category) ?? (inferredGender !== 'unknown' ? inferredGender : null);

      if (isCustomClothingChoice(entry.clothingType) && normalizeGenderOrCategory(genderHint) === 'other') return true;
      return shouldIncludeByGender(customer.gender, genderHint, undefined);
    })
    .filter((entry) => {
      if (isCustomClothingChoice(entry.clothingType) || isCustomClothingChoice(customer.preferredClothing)) {
        return entry.clothingType === customer.preferredClothing;
      }
      const inferredClothing = inferNormalizedClothingFromId(entry.id);
      const clothingHint =
        firstText(entry.clothingType, entry.subCategory, entry.name) ??
        (inferredClothing !== 'unknown' ? inferredClothing : null);

      return shouldIncludeByClothing(
        customer.preferredClothing,
        clothingHint,
        firstText(entry.subCategory),
        firstText(entry.name)
      );
    })
    .map((entry) => {
      const custom = isCustomClothingChoice(entry.clothingType);
      const savedNames = Array.isArray(entry.productNames)
        ? entry.productNames.flatMap(name => typeof name === 'string' && name.trim() ? [name.trim()] : [])
        : [];
      const legacyProductName = firstText(entry.productName);
      const title = savedNames[0] ?? getTitle(entry);
      const productNames = savedNames.length ? savedNames : [legacyProductName ?? title];
      const namedProduct = savedNames.length > 0 || legacyProductName !== null;
      const fixedProduct = Object.hasOwn(GARMENT_CATEGORIES, entry.clothingType ?? '') && namedProduct;
      const chartMeasurementKeys = normalizeStringArray(entry.measurementKeys);
      const sellerPrimaryKeys = normalizeStringArray(entry.primaryMeasurementKeys ?? entry.measurementKeys);
      const chartMeasurements = toNumericMeasurements(entry.measurements, entry.unit);
      const brandMeasurements = custom
        ? Object.fromEntries(Object.entries(chartMeasurements).filter(([key]) => sellerPrimaryKeys.includes(key)))
        : chartMeasurements;
      const relevantKeys = custom ? sellerPrimaryKeys : chartMeasurementKeys;
      const activeCustomerMeasurements = custom || fixedProduct
        ? Object.fromEntries(Object.entries(customerMeasurements).filter(([key]) => relevantKeys.includes(key)))
        : customerMeasurements;
      const activePrimaryKeys = custom || fixedProduct ? sellerPrimaryKeys : customerPrimaryKeys;
      const activeCustomerAverage = custom || fixedProduct ? calculateAveragePoint(activeCustomerMeasurements) : customerAverage;
      const brandAverage = calculateAveragePoint(brandMeasurements);

      const primaryResult = calculatePrimaryMeasurementScore(
        activeCustomerMeasurements,
        brandMeasurements,
        activePrimaryKeys,
        sellerPrimaryKeys
      );

      const secondaryResult = calculateSecondaryMeasurementScore(
        activeCustomerMeasurements,
        brandMeasurements,
        activePrimaryKeys.length ? activePrimaryKeys : sellerPrimaryKeys
      );

      const allCommonKeys = Object.keys(activeCustomerMeasurements).filter(
        (key) => key in brandMeasurements
      );
      const allCommonCount = allCommonKeys.length;
      const missingMeasurements = Object.keys(brandMeasurements).filter(
        (key) => !(key in activeCustomerMeasurements)
      );

      const averageScore =
        activeCustomerAverage !== null && brandAverage !== null
          ? calculateAverageScore(activeCustomerAverage, brandAverage)
          : null;

      const primaryScore = primaryResult.score ?? 0;
      const secondaryScore = secondaryResult.score ?? 0;
      const avgScore = averageScore ?? 0;

      // Main measurements get the highest weight, then secondary fields, then average point.
      let rawScore = primaryScore * 0.72 + secondaryScore * 0.18 + avgScore * 0.1;

      if (primaryResult.expectedCount > 0) {
        if (primaryResult.commonCount === 0) {
          rawScore *= 0.2;
        } else {
          const coveragePenalty = (1 - primaryResult.coverage) * 20;
          rawScore -= coveragePenalty;
        }
      }

      const sellerUserId =
        parseSellerUserId(entry.sellerUid) ??
        parseSellerUserId(entry.sellerId) ??
        parseSellerUserId(entry.sellerRef);

      const sizeKey = getSizeKey(entry);
      const brand = getBrandName(entry);
      const groupGender =
        normalizeGenderOrCategory(firstText(entry.gender, entry.category)) !== 'unknown'
          ? normalizeGenderOrCategory(firstText(entry.gender, entry.category))
          : inferNormalizedGenderFromId(entry.id);
      const groupClothing =
        normalizeClothingChoice(firstText(entry.clothingType, entry.subCategory, entry.name)) !==
        'unknown'
          ? normalizeClothingChoice(firstText(entry.clothingType, entry.subCategory, entry.name))
          : inferNormalizedClothingFromId(entry.id);
      const brandKey = sellerUserId ?? `brand:${brand.trim().toLowerCase()}`;
      const fitName = firstText(entry.subCategory);
      const fitLabel = namedProduct
        ? productNames.join(' · ')
        : fitName ?? 'Standard fit';
      const legacyChartLabel = legacyProductName ? [title, fitName].filter(Boolean).join(' · ') : fitName ?? fitLabel;
      const searchTags = Array.isArray(entry.searchTags)
        ? entry.searchTags.filter((tag): tag is string => typeof tag === 'string')
        : [];
      const chartKey = entry.sizeChartId
        ? `${brandKey}|chart:${entry.sizeChartId}`
        : `${brandKey}|legacy:${groupGender}|${groupClothing}|${legacyChartLabel.toLowerCase()}`;
      const fitClothing = groupClothing === 'unknown' ? normalizeClothingChoice(customer.preferredClothing) : groupClothing;
      const passesFitCheck = custom || fixedProduct
        ? sellerPrimaryKeys.length > 0 && sellerPrimaryKeys.every(key => key in activeCustomerMeasurements && key in brandMeasurements)
          && relevantKeys.filter(key => BODY_FIT_KEYS.has(key) && key in activeCustomerMeasurements && key in brandMeasurements).every(key => {
            const toleranceCm = entry.measurementBasis === 'GARMENT' ? 0 : key === 'neck' ? 1 : 2;
            return Number((activeCustomerMeasurements[key] - brandMeasurements[key]).toFixed(2)) <= toleranceCm;
          })
        : passesCriticalFitCheck(fitClothing, activeCustomerMeasurements, brandMeasurements, entry.measurementBasis);

      const expectedPrimaryKeys = getExpectedPrimaryKeys(
        activeCustomerMeasurements,
        activePrimaryKeys,
        sellerPrimaryKeys
      );
      const comparablePrimaryKeys = expectedPrimaryKeys.filter((key) => key in brandMeasurements);
      const unavailablePrimaryMeasurementKeys = expectedPrimaryKeys.filter(
        (key) => !(key in brandMeasurements)
      );
      const fitsAllPrimary =
        comparablePrimaryKeys.length > 0 &&
        comparablePrimaryKeys.every((key) => brandMeasurements[key] >= activeCustomerMeasurements[key]);
      const hasHighConfidenceData =
        entry.clothingType?.trim().toLowerCase() === 'shirt'
          ? allCommonKeys.length >= 2 && allCommonKeys.some((key) => SHIRT_HIGH_CONFIDENCE_KEYS.has(key))
          : primaryResult.coverage === 1 && primaryResult.commonCount > 0;
      const primaryMeasurementUnavailable =
        primaryResult.expectedCount > 0 && primaryResult.commonCount === 0;
      const sizeLabel = getSizeLabel(entry);
      const matchScore = Number(clampScore(rawScore).toFixed(1));
      const confidence = hasHighConfidenceData ? 'high' as const : 'limited' as const;
      const measurementName = (key: string) => entry.measurementDisplayNames?.[key] ?? key;
      const names = (keys: string[]) => custom && keys.length ? keys.map(measurementName).join(', ') : formatMeasurementList(keys);
      const confidenceExplanation = confidence === 'high'
        ? `${capitalizeFirst(names(allCommonKeys))} ${allCommonKeys.length === 1 ? 'was' : 'were'} compared.`
        : primaryMeasurementUnavailable
          ? `${capitalizeFirst(names(unavailablePrimaryMeasurementKeys))} ${unavailablePrimaryMeasurementKeys.length === 1 ? 'is' : 'are'} missing from this brand's chart.`
          : missingMeasurements.length
            ? `${capitalizeFirst(names(missingMeasurements))} ${missingMeasurements.length === 1 ? 'is' : 'are'} missing from your profile.`
            : 'Not enough key measurements were available for a high-confidence result.';
      const explanation = primaryMeasurementUnavailable
        ? `No size can be recommended because this chart does not provide ${names(unavailablePrimaryMeasurementKeys)}.`
        : `${sizeLabel} is the closest available size based on ${names(allCommonKeys)}.`;
      const reasons = [
        allCommonKeys.length
          ? `Compared ${names(allCommonKeys)} in centimetres.`
          : null,
        primaryMeasurementUnavailable
          ? `The chart is missing the required ${names(unavailablePrimaryMeasurementKeys)} measurement.`
          : null,
        missingMeasurements.length
          ? `Add ${names(missingMeasurements)} to improve recommendation confidence.`
          : null,
        !primaryMeasurementUnavailable && confidence === 'high'
          ? 'Confidence is high because the key fit measurements were comparable.'
          : null,
        !primaryMeasurementUnavailable && confidence === 'limited' && !missingMeasurements.length
          ? 'Confidence is limited because not every key fit measurement was comparable.'
          : null,
      ].filter((reason): reason is string => Boolean(reason));

      return {
        row: entry,
        id: entry.id,
        brand,
        title,
        productNames,
        recommendedSize: primaryMeasurementUnavailable ? null : sizeLabel,
        sizeLabel,
        availableSizes: entry.sizeChartId ? [...(chartSizes.get(entry.sizeChartId) ?? [])] : [sizeLabel],
        sizeKey,
        category: getCategoryLabel(entry),
        subCategory: getSubCategoryLabel(entry),
        unit: 'cm',
        averagePoint: brandAverage,
        score: matchScore,
        matchScore,
        explanation,
        reasons,
        missingMeasurements: missingMeasurements.map(measurementName),
        comparableMeasurements: allCommonKeys.map(measurementName),
        imageUrl: getImageUrl(entry) ?? getBrandLogoSource(entry.logoKey, brand),
        commonMeasurementCount: allCommonCount,
        primaryMatchedCount: primaryResult.commonCount,
        primaryExpectedCount: primaryResult.expectedCount,
        availability:
          primaryMeasurementUnavailable
            ? 'primary-measurement-unavailable'
            : 'recommended',
        unavailablePrimaryMeasurementKeys: unavailablePrimaryMeasurementKeys.map(measurementName),
        confidence,
        confidenceExplanation,
        sellerUserId,
        rankPrimaryCoverage: primaryResult.coverage,
        rankPrimaryScore: primaryResult.score ?? 0,
        brandKey,
        chartKey,
        fitLabel,
        searchTags,
        fitsAllPrimary,
        passesFitCheck,
      } satisfies Candidate;
    });

  const toRecommendation = ({
    row: _row,
    brandKey: _brandKey,
    chartKey: _chartKey,
    fitLabel: _fitLabel,
    searchTags: _searchTags,
    fitsAllPrimary: _fits,
    rankPrimaryCoverage: _coverage,
    rankPrimaryScore: _score,
    passesFitCheck: _passesFitCheck,
    ...item
  }: Candidate): BrandRecommendation => item;

  const charts = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const chart = charts.get(candidate.chartKey);
    if (chart) chart.push(candidate);
    else charts.set(candidate.chartKey, [candidate]);
  }

  type ChartResult = { chart: Candidate; winner: Candidate | null };
  const chartsByBrand = new Map<string, ChartResult[]>();
  let hasComparableChart = false;
  for (const chart of charts.values()) {
    const comparable = chart.filter(entry => entry.primaryMatchedCount > 0);
    const reliable = comparable.filter(entry => entry.passesFitCheck && entry.matchScore >= MINIMUM_RELIABLE_MATCH_SCORE);
    const fitting = reliable.filter(entry => entry.fitsAllPrimary);
    if (comparable.length) hasComparableChart = true;

    let winner: Candidate | null = null;
    if (fitting.length) {
      winner = fitting.sort((a, b) => sortBySizeKeyAsc(a, b) || sortByRank(a, b))[0];
    } else if (reliable.length) {
      winner = reliable.sort((a, b) => sortByRank(a, b) || sortBySizeKeyDesc(a, b))[0];
    } else if (!comparable.length) {
      winner = chart.filter(entry => entry.primaryExpectedCount > 0).sort(sortByRank)[0] ?? null;
    }

    const brandKey = chart[0].brandKey;
    const result = { chart: chart[0], winner };
    const brand = chartsByBrand.get(brandKey);
    if (brand) brand.push(result);
    else chartsByBrand.set(brandKey, [result]);
  }

  const brandResults = [...chartsByBrand.values()].map(results => {
    const winners = results.flatMap(result => result.winner ? [result.winner] : []);
    const recommended = winners.filter(item => item.availability === 'recommended').sort(sortByRank);
    const summary = recommended[0] ?? winners.sort(sortByRank)[0] ?? null;
    const { chart } = results[0];
    const fitNameCounts = new Map<string, number>();
    for (const { chart } of results) {
      const nameKey = chart.fitLabel.toLowerCase();
      fitNameCounts.set(nameKey, (fitNameCounts.get(nameKey) ?? 0) + 1);
    }
    const seenFitNames = new Map<string, number>();
    const fits = results
      .sort((a, b) => a.chart.fitLabel.localeCompare(b.chart.fitLabel) || a.chart.chartKey.localeCompare(b.chart.chartKey))
      .map(({ chart, winner }) => {
        const nameKey = chart.fitLabel.toLowerCase();
        const duplicates = fitNameCounts.get(nameKey) ?? 0;
        const position = (seenFitNames.get(nameKey) ?? 0) + 1;
        seenFitNames.set(nameKey, position);
        return {
          id: chart.chartKey,
          rows: charts.get(chart.chartKey)!.map(item => item.row),
          label: duplicates > 1 ? `${chart.fitLabel} · Chart ${position}` : chart.fitLabel,
          productNames: chart.productNames,
          searchTags: chart.searchTags,
          recommendation: winner ? toRecommendation(winner) : null,
        };
      });

    return {
      summary,
      brand: {
        id: chart.brandKey,
        brand: chart.brand,
        sellerUserId: chart.sellerUserId,
        imageUrl: (summary ?? chart).imageUrl,
        fits,
      } satisfies BrandFitGroup,
    };
  });

  const priority = (result: Candidate | null) => result?.availability === 'recommended' ? 2 : result ? 1 : 0;
  brandResults.sort((a, b) =>
    priority(b.summary) - priority(a.summary) ||
    (a.summary && b.summary ? sortByRank(a.summary, b.summary) : a.brand.brand.localeCompare(b.brand.brand))
  );
  const visible = brandResults.slice(0, limit);

  return {
    brands: visible.map(result => result.brand),
    recommendations: visible.flatMap(result => result.summary ? [toRecommendation(result.summary)] : []),
    status: unmeasured ? 'missing-measurements' : brandResults.some(result => result.summary?.availability === 'recommended')
      ? 'ready'
      : hasComparableChart ? 'no-reliable-match' : 'no-comparable-key-measurements',
  };
};

export const buildBrandRecommendations = (input: RecommendationInput): BrandRecommendation[] =>
  buildBrandRecommendationResult(input).recommendations;
