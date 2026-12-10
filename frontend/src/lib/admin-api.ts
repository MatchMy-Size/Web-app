import { apiRequest } from '@/lib/api-client';

export type ManagedRole = 'customer' | 'seller';
export type ManagedStatus = 'active' | 'suspended';

export interface AdminAccount {
  id: number;
  role: ManagedRole;
  status: string;
  name: string | null;
  businessName: string | null;
  email: string | null;
  loginEmail: string | null;
  phone: string | null;
  address: string | null;
  createdAt: string;
}

export interface AdminOverview {
  customers: number;
  sellers: number;
  suspended: number;
  publishedCharts: number;
}

export interface AdminAccountPage {
  accounts: AdminAccount[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminMeasurementProfile {
  key: string;
  clothing: string | null;
  clothingLabel: string | null;
  gender: string | null;
  unit: 'cm' | 'in';
  active: boolean;
  measurements: { key: string; label: string | null; value: number; primary: boolean }[];
}

export interface AdminCustomerPerson {
  id: string;
  name: string | null;
  relation: string | null;
  gender: string | null;
  preferredClothing: string | null;
  preferredClothingLabel: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  updatedAt: string | null;
  measurementProfiles: AdminMeasurementProfile[];
}

export interface AdminCustomerProfile {
  self: AdminCustomerPerson;
  familyMembers: AdminCustomerPerson[];
}

export interface AccountDetails {
  account: AdminAccount;
  charts: { id: string; name: string; category: string; department: string; sizes: number; hidden: boolean }[];
  customer: {
    hasMeasurements: boolean;
    familyMembers: number;
    profile?: AdminCustomerProfile;
    fitFeedback: {
      id?: string; product: string; brand: string; size: string; category?: string; measurementProfileKey?: string;
      experience?: string; outcome: string; score?: number; confidence?: string; note: string | null; updatedAt: string;
    }[];
    review: { name: string; rating: number; message: string; status: string } | null;
  } | null;
  activity: { action: string; subject: string | null; actor: string; createdAt: string }[];
}

export interface AdminProfileChange {
  name: string;
  businessName: string;
  email: string;
  address: string;
}

export const getAdminOverview = (signal: AbortSignal) =>
  apiRequest<AdminOverview>('/api/admin/overview', { signal });

export const getAdminAccounts = (role: ManagedRole, status: ManagedStatus | '', search: string, page: number, signal: AbortSignal) => {
  const params = new URLSearchParams({ role, status, search, page: String(page) });
  return apiRequest<AdminAccountPage>(`/api/admin/accounts?${params}`, { signal });
};

const accountPath = (id: number) => `/api/admin/accounts/${id}`;

export const getAdminAccount = (id: number, signal: AbortSignal) =>
  apiRequest<AccountDetails>(accountPath(id), { signal });

export const updateAdminProfile = (id: number, profile: AdminProfileChange) =>
  apiRequest<AccountDetails>(`${accountPath(id)}/profile`, { method: 'PATCH', body: profile });

export const setAdminAccountStatus = (id: number, status: ManagedStatus) =>
  apiRequest<AccountDetails>(`${accountPath(id)}/status`, { method: 'PATCH', body: { status } });

export const setAdminChartHidden = (id: number, chartId: string, hidden: boolean) =>
  apiRequest<AccountDetails>(`${accountPath(id)}/charts/${encodeURIComponent(chartId)}/visibility`, { method: 'PATCH', body: { hidden } });

export const setAdminReviewHidden = (id: number, hidden: boolean) =>
  apiRequest<AccountDetails>(`${accountPath(id)}/review/visibility`, { method: 'PATCH', body: { hidden } });
