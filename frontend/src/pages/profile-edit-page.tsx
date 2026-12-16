import { useEffect, useRef, useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';

import { LoadState } from '@/components/finder-ui';
import { Avatar } from '@/components/top-nav';
import { useProfileSubject } from '@/context/profile-subject-context';
import { uploadImageToCloudinary } from '@/lib/cloudinary';
import { updateCustomerProfile } from '@/lib/customer-profile';
import type { CustomerProfileData } from '@/lib/recommendation-view';

export function ProfileEditPage() {
  const { selfProfile, profilesLoading, profilesError } = useProfileSubject();
  return <main className="fit-width fit-page fit-account fit-narrow">
    <Link className="fit-back" to="/app/profile/details"><FiArrowLeft /> Personal details</Link>
    <h1 className="fit-title">Edit profile</h1>
    {profilesLoading || profilesError ? <LoadState error={profilesError} /> : <ProfileForm profile={selfProfile ?? {}} />}
  </main>;
}

function ProfileForm({ profile }: { profile: CustomerProfileData }) {
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState(profile.firstName ?? '');
  const [lastName, setLastName] = useState(profile.lastName ?? '');
  const [email, setEmail] = useState(profile.email ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState(profile.photoURL ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const dirty = firstName !== (profile.firstName ?? '') || lastName !== (profile.lastName ?? '')
    || email !== (profile.email ?? '') || file || preview !== (profile.photoURL ?? null);

  return <form className="fit-panel" onSubmit={async event => {
    event.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    setError('');
    try {
      const photoURL = file ? (await uploadImageToCloudinary(file)).url : preview;
      await updateCustomerProfile({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() || null, photoURL });
      navigate('/app/profile/details');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally { setSaving(false); }
  }}>
    <div className="fit-actions">
      <Avatar name={`${firstName} ${lastName}`.trim() || 'Me'} photo={preview} />
      <input type="file" accept="image/*" hidden ref={fileInput} onChange={event => {
        const photo = event.target.files?.[0];
        if (photo) setFile(photo);
      }} />
      <button className="fit-text" type="button" onClick={() => fileInput.current?.click()}>
        {preview ? 'Change photo' : 'Upload photo'}
      </button>
      {preview && <button type="button" className="fit-text fit-danger" onClick={() => {
        setFile(null);
        setPreview(null);
        if (fileInput.current) fileInput.current.value = '';
      }}>Remove</button>}
    </div>
    <label>First name<input autoComplete="given-name" value={firstName} onChange={event => setFirstName(event.target.value)} /></label>
    <label>Last name<input autoComplete="family-name" value={lastName} onChange={event => setLastName(event.target.value)} /></label>
    <label>Email address (optional)<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label>Phone number<input type="tel" value={profile.phoneNumber ?? ''} disabled />
      <small>Contact support to change your sign-in number.</small>
    </label>
    {error && <p className="fit-error" role="alert">{error}</p>}
    <div className="fit-actions">
      <button className="fit-button" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save changes'}</button>
      <Link className="fit-text" to="/app/profile/details">Cancel</Link>
    </div>
  </form>;
}
