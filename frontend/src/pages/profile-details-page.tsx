import { FiArrowLeft, FiEdit2 } from 'react-icons/fi';
import { Link } from 'react-router-dom';

import { LoadState } from '@/components/finder-ui';
import { Avatar } from '@/components/top-nav';
import { useAuth } from '@/context/auth-context';
import { useProfileSubject } from '@/context/profile-subject-context';
import { extractMeasurementProfiles } from '@/lib/recommendation-view';

export function ProfileDetailsPage() {
  const { user } = useAuth();
  const { selfProfile: profile, profilesLoading, profilesError } = useProfileSubject();
  const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || user?.displayName || 'My profile';
  const active = profile && extractMeasurementProfiles(profile)[0];
  const details = [
    ['Full name', name],
    ['Phone number', profile?.phoneNumber || user?.phoneNumber],
    ['Email address', profile?.email || user?.email],
    ['Gender', profile?.gender],
    ['Default category', active?.preferredClothingLabel || profile?.preferredClothingLabel],
    ['Account role', profile?.role || user?.role],
  ];

  return <main className="fit-width fit-page fit-account fit-narrow">
    <Link className="fit-back" to="/app/profile"><FiArrowLeft /> Account</Link>
    <h1 className="fit-title">Personal details</h1>
    {profilesLoading || profilesError ? <LoadState error={profilesError} /> :
      <section className="fit-panel">
        <div className="fit-identity">
          <Avatar name={name} photo={profile?.photoURL} />
          <h2>{name}</h2>
          <Link className="fit-text" to="/app/profile/edit"><FiEdit2 /> Edit</Link>
        </div>
        <dl className="fit-details">{details.map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value || 'Not set'}</dd></div>)}</dl>
      </section>}
  </main>;
}
