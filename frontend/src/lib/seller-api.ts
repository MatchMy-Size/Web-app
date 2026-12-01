import { apiRequest } from '@/lib/api-client';

export type SellerProfile = {
  businessName: string;
  contactName: string;
  email: string;
  phoneNumber: string;
  address: string;
  photoUrl: string;
  websiteUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  role: string;
  status: string;
};

export type SellerDashboard = {
  profile: SellerProfile;
  categoryCount: number;
  sizeCount: number;
};

export type SellerSizeRow = {
  catalogId?: string;
  sizeLabel: string;
  sizeSystem?: string | null;
  sizeKey?: number;
  averagePoint?: number;
  measurements: Record<string, number>;
};

export type SellerDepartment = 'MEN' | 'WOMEN' | 'CHILDREN' | 'UNISEX';

export type SellerChartCategory = {
  id: string;
  department: SellerDepartment;
  name: string;
  publicName: string;
};

export type SellerSizeChart = {
  id: string;
  brandName: string;
  department: SellerDepartment;
  mainCategory: string;
  subcategory?: string | null;
  unit: 'cm';
  measurementBasis: 'BODY' | 'GARMENT';
  measurementKeys: string[];
  primaryMeasurementKeys: string[];
  sizes: SellerSizeRow[];
  customCategory?: SellerChartCategory | null;
  customMeasurements?: Record<string, string>;
};

export type SaveSellerSizeChart = {
  department: SellerDepartment;
  mainCategory?: string;
  customCategoryId?: string;
  newCategoryName?: string;
  publicCategoryName?: string;
  customMeasurements?: Record<string, string>;
  subcategory?: string;
  unit: 'cm' | 'in';
  measurementBasis: 'BODY' | 'GARMENT';
  sizes: SellerSizeRow[];
};

export const getSellerDashboard = () =>
  apiRequest<SellerDashboard>('/api/seller/dashboard');

export const updateSellerProfile = (profile: Omit<SellerProfile, 'role' | 'status'>) =>
  apiRequest<SellerProfile>('/api/seller/profile', { method: 'PATCH', body: profile });

export const getSellerChartCategories = () =>
  apiRequest<SellerChartCategory[]>('/api/seller/chart-categories');

export const getSellerSizeCharts = () =>
  apiRequest<SellerSizeChart[]>('/api/seller/categories');

export const createSellerSizeChart = (chart: SaveSellerSizeChart) =>
  apiRequest<SellerSizeChart>('/api/seller/categories', { method: 'POST', body: chart });

export const updateSellerSizeChart = (chartId: string, chart: SaveSellerSizeChart) =>
  apiRequest<SellerSizeChart>(`/api/seller/categories/${chartId}`, { method: 'PUT', body: chart });

export const archiveSellerSizeChart = (chartId: string) =>
  apiRequest<{ archived: true }>(`/api/seller/categories/${chartId}`, { method: 'DELETE' });
