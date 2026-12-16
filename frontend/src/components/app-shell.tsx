import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

import { TopNav } from '@/components/top-nav';
import { useProfileSubject } from '@/context/profile-subject-context';
import '@/customer.css';

export function AppShell() {
  const { pathname, search, hash } = useLocation();
  const choice = new URLSearchParams(search).get('choice');
  const { selectedSubject } = useProfileSubject();

  useEffect(() => {
    if (hash === '#family') {
      document.getElementById('family')?.scrollIntoView({ behavior: 'instant' });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash, choice, selectedSubject?.key]);

  return (
    <div className="customer">
      <TopNav />
      <div className="customer-content" key={selectedSubject?.key}>
        <Outlet />
      </div>
    </div>
  );
}

export default AppShell;
