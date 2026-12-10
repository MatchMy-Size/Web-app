import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FiArrowLeft, FiArrowRight, FiBarChart2, FiChevronRight, FiLogOut, FiSearch, FiShield, FiShoppingBag, FiUsers, FiX } from 'react-icons/fi';
import { Link, NavLink, Outlet, useSearchParams } from 'react-router-dom';

import { AdminCustomerProfileDetails, adminClothingLabel } from '@/components/admin-customer-profile';
import { AppLogo } from '@/components/app-logo';
import { useAuth } from '@/context/auth-context';
import {
  getAdminAccount, getAdminAccounts, getAdminOverview, setAdminAccountStatus, setAdminChartHidden,
  setAdminReviewHidden, updateAdminProfile,
  type AccountDetails, type AdminAccount, type AdminAccountPage, type AdminOverview, type ManagedRole, type ManagedStatus,
} from '@/lib/admin-api';
import { signInAdmin, signOutUser } from '@/lib/auth-api';
import { GARMENT_CATEGORIES, type StandardClothingChoice } from '@/lib/measurement';
import '@/admin-console.css';

const errorMessage = (cause: unknown) => cause instanceof Error ? cause.message : 'Something went wrong. Try again.';
const dateFormat = new Intl.DateTimeFormat('en-LK', { dateStyle: 'medium', timeZone: 'Asia/Colombo' });
const dateTimeFormat = new Intl.DateTimeFormat('en-LK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const accountName = (account: AdminAccount) =>
  account.businessName || account.name || account.email || account.phone || `Account ${account.id}`;

export function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      await signInAdmin(email, password);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mms-admin admin-login">
      <section className="admin-login-card">
        <div className="admin-brand"><AppLogo size={34} decorative /><strong>MatchMySize</strong></div>
        <h1>Admin sign-in</h1>
        <form onSubmit={submit}>
          <label>Email <input type="email" autoComplete="username" value={email} maxLength={254}
            onChange={event => setEmail(event.target.value)} required /></label>
          <label>Password <input type="password" autoComplete="current-password" value={password} maxLength={128}
            onChange={event => setPassword(event.target.value)} required /></label>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <button className="admin-primary" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <Link className="admin-back" to="/"><FiArrowLeft aria-hidden="true" /> MatchMySize home</Link>
      </section>
    </main>
  );
}

export function AdminShell() {
  const { user } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="mms-admin admin-layout">
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/admin"><AppLogo size={34} decorative />
          <span><strong>MatchMySize</strong><small>Admin Console</small></span>
        </Link>
        <nav aria-label="Admin workspace">
          <NavLink to="/admin/customers"><FiUsers aria-hidden="true" /> Customers</NavLink>
          <NavLink to="/admin/sellers"><FiShoppingBag aria-hidden="true" /> Sellers</NavLink>
        </nav>
        <div className="admin-identity">
          <div><strong>{user?.displayName || 'Administrator'}</strong><small>{user?.email}</small></div>
          <button type="button" title="Sign out" aria-label="Sign out" disabled={signingOut} onClick={() => {
            setSigningOut(true);
            void signOutUser().catch(() => {}).finally(() => setSigningOut(false));
          }}><FiLogOut aria-hidden="true" /></button>
        </div>
      </aside>
      <Outlet />
    </div>
  );
}

function Status({ status }: { status: string }) {
  return <span className={`admin-status ${status === 'active' ? 'is-active' : 'is-inactive'}`}>{status}</span>;
}

export function AdminAccountsPage({ role }: { role: ManagedRole }) {
  const [params, setParams] = useSearchParams();
  const id = Number(params.get('account'));
  const accountId = Number.isSafeInteger(id) && id > 0 ? id : null;
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [result, setResult] = useState<AdminAccountPage | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ManagedStatus | ''>('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const pluralRole = role === 'seller' ? 'Sellers' : 'Customers';

  useEffect(() => {
    const request = new AbortController();
    getAdminOverview(request.signal).then(data => {
      if (!request.signal.aborted) {
        setOverview(data);
        setOverviewError('');
      }
    }).catch(cause => {
      if (!request.signal.aborted) setOverviewError(errorMessage(cause));
    });
    return () => request.abort();
  }, [revision]);

  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setError('');
    const timer = window.setTimeout(() => {
      getAdminAccounts(role, status, query.trim(), page, request.signal).then(data => {
        if (request.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
        if (page > lastPage) setPage(lastPage);
        else setResult(data);
      }).catch(cause => {
        if (!request.signal.aborted) setError(errorMessage(cause));
      });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [role, status, query, page, revision]);

  const metrics = [
    { title: 'Customers', value: overview?.customers, icon: FiUsers },
    { title: 'Sellers', value: overview?.sellers, icon: FiShoppingBag },
    { title: 'Suspended accounts', value: overview?.suspended, icon: FiShield },
    { title: 'Published size charts', value: overview?.publishedCharts, icon: FiBarChart2 },
  ];

  return (
    <main className="admin-main" tabIndex={0} aria-labelledby="admin-directory-heading">
      <header className="admin-page-header">
        <h1 id="admin-directory-heading">{pluralRole}</h1>
        <p>{role === 'seller' ? 'Manage seller profiles, account access, and size chart visibility.' :
          'Manage customer profiles, account access, and feedback.'}</p>
      </header>
      <dl className="admin-metrics">
        {metrics.map(({ title, value, icon: Icon }) => <div key={title}>
          <dt><Icon aria-hidden="true" /> {title}</dt><dd>{value?.toLocaleString() ?? '—'}</dd>
        </div>)}
      </dl>
      {overviewError && <p className="admin-error" role="alert">{overviewError}</p>}
      <section className="admin-card" aria-label={`${pluralRole} directory`}>
        <div className="admin-filters">
          <label className="admin-search"><FiSearch aria-hidden="true" />
            <input aria-label={`Search ${pluralRole.toLowerCase()}`} type="search" placeholder="Search by name, email or phone"
              maxLength={200} value={query} onChange={event => { setPage(1); setQuery(event.target.value); }} />
          </label>
          <label className="admin-filter-status">Status
            <select value={status} onChange={event => { setPage(1); setStatus(event.target.value as ManagedStatus | ''); }}>
              <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
            </select>
          </label>
        </div>
        {error ? <div className="admin-empty"><p role="alert">{error}</p>
          <button className="admin-button" onClick={() => setRevision(value => value + 1)}>Try again</button></div>
          : !result ? <p className="admin-empty" role="status">Loading accounts…</p>
          : !result.accounts.length ? <p className="admin-empty" role="status">No matching accounts.</p>
          : <div className="admin-table-scroll"><table className="admin-table">
            <thead><tr><th scope="col">{role === 'seller' ? 'Business' : 'Customer'}</th><th scope="col">Contact</th>
              <th scope="col">Status</th><th scope="col">Registered</th><th scope="col" aria-label="Account details" /></tr></thead>
            <tbody>{result.accounts.map(account => (
              <tr key={account.id}><th scope="row">{accountName(account)}
                {account.businessName && account.name && account.name !== account.businessName && <small>{account.name}</small>}
              </th><td>{account.email || account.loginEmail || '—'}{account.phone && <small>{account.phone}</small>}</td>
                <td><Status status={account.status} /></td><td>{dateFormat.format(new Date(account.createdAt))}</td>
                <td><button type="button" className="admin-view" aria-label={`View ${accountName(account)}`}
                  onClick={() => setParams({ account: String(account.id) }, { replace: true })}>View <FiChevronRight aria-hidden="true" /></button></td>
              </tr>
            ))}</tbody>
          </table></div>
        }
        {result && <footer className="admin-pagination">
          <span aria-live="polite">{result.total ? `${(result.page - 1) * result.pageSize + 1}–${(result.page - 1) * result.pageSize + result.accounts.length} of ${result.total}` : '0 accounts'}</span>
          <div><button className="admin-button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button>
            <button className="admin-button" disabled={page * result.pageSize >= result.total} onClick={() => setPage(current => current + 1)}>Next <FiArrowRight aria-hidden="true" /></button></div>
        </footer>}
      </section>
      {accountId && <AccountDialog key={accountId} id={accountId} close={() => setParams({}, { replace: true })}
        changed={() => setRevision(value => value + 1)} />}
    </main>
  );
}

function AccountDialog({ id, close, changed }: { id: number; close: () => void; changed: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState<AccountDetails | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    getAdminAccount(id, request.signal).then(data => {
      if (!request.signal.aborted) setDetails(data);
    }).catch(cause => {
      if (!request.signal.aborted) setError(errorMessage(cause));
    });
    return () => request.abort();
  }, [id]);

  return (
    <dialog className="admin-dialog" ref={ref} aria-labelledby="admin-account-title" onCancel={event => { event.preventDefault(); close(); }}>
      <header className="admin-dialog-header">
        <div><h2 id="admin-account-title">{details ? accountName(details.account) : 'Account details'}</h2>
          {details && <div className="admin-dialog-meta"><Status status={details.account.status} />
            <span>Registered {dateFormat.format(new Date(details.account.createdAt))}</span></div>}
        </div>
        <button type="button" className="admin-button admin-close" aria-label="Close account details" onClick={close}><FiX aria-hidden="true" /></button>
      </header>
      {error ? <p className="admin-error" role="alert">{error}</p>
        : details ? <AccountEditor details={details} saved={data => { setDetails(data); changed(); }} />
        : <p className="admin-empty" role="status">Loading account…</p>}
    </dialog>
  );
}

function AccountEditor({ details, saved }: { details: AccountDetails; saved: (data: AccountDetails) => void }) {
  const { account, charts, customer, activity } = details;
  const [profile, setProfile] = useState(() => ({
    name: account.name || '', businessName: account.businessName || '', email: account.email || '', address: account.address || '',
  }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmStatus, setConfirmStatus] = useState<ManagedStatus | null>(null);
  const seller = account.role === 'seller';
  const formChanged = Object.entries(profile).some(([key, value]) => value.trim() !== (account[key as keyof typeof profile] ?? ''));

  async function mutate(action: () => Promise<AccountDetails>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      saved(await action());
      setMessage(success);
      setConfirmStatus(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function profileInput(field: keyof typeof profile, title: string, type: 'text' | 'email' = 'text', required = false) {
    return <label>{title}
      <input name={field} type={type} value={profile[field]} maxLength={type === 'email' ? 254 : field === 'address' ? 500 : 160}
        onChange={event => setProfile(current => ({ ...current, [field]: event.target.value }))} required={required} />
    </label>;
  }

  return (
    <div className="admin-account-sections">
      {(message || error) && <div className={error ? 'admin-error' : 'admin-success'} role={error ? 'alert' : 'status'}>{error || message}</div>}
      <section className="admin-detail-section">
        <h3>{seller ? 'Business profile' : 'Customer profile'}</h3>
        <form onSubmit={event => {
          event.preventDefault();
          const payload = { ...profile, email: profile.email.trim() };
          void mutate(() => updateAdminProfile(account.id, payload), 'Profile saved.');
        }}>
          <fieldset disabled={busy} className="admin-profile-grid">
            {seller && profileInput('businessName', 'Business name', 'text', true)}
            {profileInput('name', seller ? 'Contact name' : 'Name', 'text', true)}
            {profileInput('email', 'Contact email', 'email')}
            {seller && profileInput('address', 'Business address')}
          </fieldset>
          <dl className="admin-credentials">
            {seller && <div><dt>Sign-in email</dt><dd>{account.loginEmail || '—'}</dd></div>}
            <div><dt>Account phone</dt><dd>{account.phone || '—'}</dd></div>
            {!seller && account.address && <div><dt>Address</dt><dd>{account.address}</dd></div>}
          </dl>
          <button className="admin-primary" disabled={busy || !formChanged}>Save profile</button>
        </form>
      </section>
      {customer?.profile && <AdminCustomerProfileDetails profile={customer.profile} />}
      <section className="admin-detail-section">
        <h3>Account access</h3>
        {confirmStatus ? <div className="admin-confirm">
          <p>{confirmStatus === 'suspended'
            ? seller ? 'Suspend this seller? They will lose access to Seller Studio and their charts will be hidden from customers.' :
              'Suspend this customer? Their account access and public website review will be disabled.'
            : seller ? 'Reactivate this seller? Their eligible charts will be visible again.' :
              'Reactivate this customer? Their account and any published website review will be restored.'}</p>
          <button className={confirmStatus === 'suspended' ? 'admin-danger' : 'admin-primary'} disabled={busy}
            onClick={() => void mutate(() => setAdminAccountStatus(account.id, confirmStatus),
              confirmStatus === 'suspended' ? 'Account suspended.' : 'Account reactivated.')}>
            {confirmStatus === 'suspended' ? 'Confirm suspension' : 'Confirm reactivation'}
          </button>{' '}
          <button className="admin-button" disabled={busy} onClick={() => setConfirmStatus(null)}>Cancel</button>
        </div> : <button className={account.status === 'active' ? 'admin-danger' : 'admin-button'} disabled={busy}
          onClick={() => setConfirmStatus(account.status === 'active' ? 'suspended' : 'active')}>
          {account.status === 'active' ? 'Suspend account' : 'Reactivate account'}
        </button>}
      </section>
      {seller && <section className="admin-detail-section">
        <h3>Size charts</h3>
        {!charts.length ? <p className="admin-muted">This seller has no active size charts.</p> : <ul className="admin-records">
          {charts.map(chart => <li key={chart.id}><div><strong>{chart.name}</strong>
            <small>{[chart.department, GARMENT_CATEGORIES[chart.category as StandardClothingChoice] || chart.category,
              plural(chart.sizes, 'size')].filter(Boolean).join(' · ')}</small>
            <small>{chart.hidden ? 'Hidden by admin' : account.status !== 'active' ? 'Hidden while account is suspended' : 'Visible to customers'}</small>
          </div><button className="admin-button" disabled={busy}
            onClick={() => void mutate(() => setAdminChartHidden(account.id, chart.id, !chart.hidden),
              chart.hidden ? 'Size chart visibility restored.' : 'Size chart hidden.')}>{chart.hidden ? 'Restore chart' : 'Hide chart'}</button></li>)}
        </ul>}
      </section>}
      {customer && <section className="admin-detail-section">
        <h3>Feedback</h3>
        {!customer.profile && <p className="admin-muted">{customer.hasMeasurements ? 'Saved measurements' : 'No saved measurements'} · {plural(customer.familyMembers, 'family member')}</p>}
        <h4>Website review</h4>
        {customer.review ? <div className="admin-review">
          <strong>{customer.review.rating}/5 · {customer.review.name}</strong>
          <p>{customer.review.message}</p>
          <p className="admin-muted">{customer.review.status === 'HIDDEN' ? 'Hidden by admin' : account.status !== 'active'
            ? 'Hidden while account is suspended' : 'Published'}</p>
          <button className="admin-button" disabled={busy} onClick={() => void mutate(
            () => setAdminReviewHidden(account.id, customer.review?.status !== 'HIDDEN'),
            customer.review?.status === 'HIDDEN' ? 'Website review restored.' : 'Website review hidden.',
          )}>{customer.review.status === 'HIDDEN' ? 'Restore review' : 'Hide review'}</button>
        </div> : <p className="admin-muted">No website review.</p>}
        <h4>Fit feedback</h4>
        {customer.fitFeedback.length ? <ul className="admin-records">
          {customer.fitFeedback.map((entry, index) => <li key={entry.id ?? `${entry.updatedAt}-${index}`}><div>
            <strong>{entry.brand} · {entry.product}</strong>
            <small>Recommended size {entry.size} · {entry.outcome.toLowerCase().replaceAll('_', ' ')} · {dateFormat.format(new Date(entry.updatedAt))}</small>
            {(entry.category || entry.experience || entry.score != null) && <small>{[
              adminClothingLabel(entry.category ?? null), entry.experience?.toLowerCase(),
              entry.score != null ? `${entry.score}% match` : null,
              entry.confidence ? `${entry.confidence.toLowerCase()} confidence` : null,
            ].filter(Boolean).join(' · ')}</small>}
            {entry.note && <p>{entry.note}</p>}
          </div></li>)}
        </ul> : <p className="admin-muted">No fit feedback.</p>}
      </section>}
      <section className="admin-detail-section">
        <h3>Admin activity</h3>
        {activity.length ? <ul className="admin-records">{activity.map((entry, index) =>
          <li key={`${entry.createdAt}-${index}`}><div><strong>{entry.action}{entry.subject && ` · ${entry.subject}`}</strong>
            <small>{entry.actor} · {dateTimeFormat.format(new Date(entry.createdAt))}</small></div></li>)}
        </ul> : <p className="admin-muted">No admin changes recorded.</p>}
      </section>
    </div>
  );
}
