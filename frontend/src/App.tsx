import { useCallback, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@/components/app-shell';
import { AdminRoute, CustomerRoute, PublicOnlyRoute, SellerRoute } from '@/components/route-guard';
import { SellerShell } from '@/components/seller-shell';
import { StartupSplash } from '@/components/startup-splash';
import { AddPreferencePage } from '@/pages/add-preference-page';
import { AdminAccountsPage, AdminLoginPage, AdminShell } from '@/pages/admin-pages';
import { ChangePasswordPage, ForgotPasswordPage } from '@/pages/change-password-page';
import { BrandGalleryPage } from '@/pages/brand-gallery-page';
import { HomePage } from '@/pages/home-page';
import { LoginPage } from '@/pages/login-page';
import { MeasurementsPage } from '@/pages/measurements-page';
import { OtpPage } from '@/pages/otp-page';
import { ProfileDetailsPage } from '@/pages/profile-details-page';
import { ProfileEditPage } from '@/pages/profile-edit-page';
import { ProfilePage } from '@/pages/profile-page';
import { RegisterPage } from '@/pages/register-page';
import { SettingsPage } from '@/pages/settings-page';
import { LandingPage } from '@/pages/landing-page';
import { SellerLoginPage, SellerRegisterPage } from '@/pages/seller-auth-pages';
import { SellerCategoriesPage } from '@/pages/seller-categories-page';
import { SellerDashboardPage } from '@/pages/seller-dashboard-page';

export default function App() {
  const [showStartupSplash, setShowStartupSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem('mms-startup-splash-shown') !== '1';
  });

  const hideStartupSplash = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('mms-startup-splash-shown', '1');
    }
    setShowStartupSplash(false);
  }, []);

  return (
    <>
      {showStartupSplash && <StartupSplash onComplete={hideStartupSplash} />}

      <Routes>
        <Route path="/" element={<LandingPage />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="/auth/login" element={<LoginPage />} />
          <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/auth/register" element={<RegisterPage />} />
          <Route path="/auth/otp" element={<OtpPage />} />
          <Route path="/seller/login" element={<SellerLoginPage />} />
          <Route path="/seller/forgot-password" element={<ForgotPasswordPage portal="seller" />} />
          <Route path="/seller/register" element={<SellerRegisterPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
        </Route>

        <Route element={<CustomerRoute />}>
          <Route path="/app" element={<AppShell />}>
            <Route index element={<Navigate to="home" replace />} />
            <Route path="home" element={<HomePage />} />
            <Route path="home/brand" element={<BrandGalleryPage />} />
            <Route path="explore" element={<HomePage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="profile/details" element={<ProfileDetailsPage />} />
            <Route path="profile/edit" element={<ProfileEditPage />} />
            <Route path="measurements" element={<MeasurementsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="change-password" element={<ChangePasswordPage />} />
            <Route path="add-preference" element={<AddPreferencePage />} />
          </Route>
        </Route>

        <Route element={<SellerRoute />}>
          <Route path="/seller" element={<SellerShell />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<SellerDashboardPage />} />
            <Route path="categories" element={<SellerCategoriesPage />} />
          </Route>
        </Route>

        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminShell />}>
            <Route index element={<Navigate to="customers" replace />} />
            <Route path="customers" element={<AdminAccountsPage key="customer" role="customer" />} />
            <Route path="sellers" element={<AdminAccountsPage key="seller" role="seller" />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
