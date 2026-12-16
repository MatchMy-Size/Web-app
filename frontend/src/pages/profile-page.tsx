import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '@/context/auth-context';
import { useProfileSubject } from '@/context/profile-subject-context';
import { createFamilyMember, deleteFamilyMember } from '@/lib/family-members';
import { signOutUser } from '@/lib/auth-api';
import type { CustomerGender } from '@/lib/measurement';
import { FiChevronRight, FiEdit2, FiLock, FiLogOut, FiPlus, FiSettings, FiTrash2, FiUser } from 'react-icons/fi';

import { Avatar } from '@/components/top-nav';

const OTHER_RELATIONSHIP = '__other__';
const FAMILY_RELATIONSHIP_OPTIONS = [
  'Partner',
  'Spouse',
  'Son',
  'Daughter',
  'Child',
  'Father',
  'Mother',
  'Parent',
  'Brother',
  'Sister',
  'Sibling',
  'Grandfather',
  'Grandmother',
  'Grandson',
  'Granddaughter',
  'Uncle',
  'Aunt',
  'Cousin',
  'Nephew',
  'Niece',
  'Friend',
  'Other',
];

const relationshipSelectValue = (relation: string) =>
  relation === 'Other' ? OTHER_RELATIONSHIP : relation;

const familyGenderLabel = (gender: unknown) =>
  gender === 'men' ? "Men's sizing" : gender === 'women' ? "Women's sizing" : 'Sizing not set';

/* ─────────────────────────────────────────────
   Main Component
───────────────────────────────────────────── */
export function ProfilePage() {
  const navigate   = useNavigate();
  const { user }   = useAuth();
  const { selfProfile: profile, familyMembers, selectedSubject, selectFamilyMember, selectSelf } = useProfileSubject();
  const [signingOut, setSigningOut] = useState(false);
  const [showFamilyForm, setShowFamilyForm] = useState(false);
  const [familyName, setFamilyName] = useState('');
  const [familyRelation, setFamilyRelation] = useState('');
  const [familyOtherRelation, setFamilyOtherRelation] = useState('');
  const [familyGender, setFamilyGender] = useState<CustomerGender | null>(null);
  const [familySaving, setFamilySaving] = useState(false);
  const [familyDeletingId, setFamilyDeletingId] = useState<string | null>(null);
  const [familyError, setFamilyError] = useState<string | null>(null);

  const fullName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || user?.displayName || 'My profile';
  const email    = String(profile?.email ?? user?.email ?? '');
  const phone    = String(profile?.phoneNumber ?? '');

  const handleSignOut = async () => {
    try { setSigningOut(true); selectSelf(); await signOutUser(); navigate('/auth/login', { replace: true }); }
    finally { setSigningOut(false); }
  };

  const handleAddFamilyMember = async () => {
    if (!user) return;

    const trimmedName = familyName.trim();
    const trimmedRelation =
      familyRelation === OTHER_RELATIONSHIP ? familyOtherRelation.trim() : familyRelation.trim();
    if (!trimmedName || !familyGender || !trimmedRelation) {
      setFamilyError('Name, gender, and relationship are required.');
      return;
    }

    try {
      setFamilySaving(true);
      setFamilyError(null);
      const memberId = await createFamilyMember({
        ownerUid: user.uid,
        firstName: trimmedName,
        gender: familyGender,
        relation: trimmedRelation,
      });
      selectFamilyMember(memberId);
      setFamilyName('');
      setFamilyRelation('');
      setFamilyOtherRelation('');
      setFamilyGender(null);
      setShowFamilyForm(false);
    } catch (error) {
      setFamilyError(error instanceof Error ? error.message : 'Unable to add family member.');
    } finally {
      setFamilySaving(false);
    }
  };

  const handleDeleteFamilyMember = async (memberId: string, memberName: string) => {
    if (!user || familyDeletingId) return;
    const ok = window.confirm(`Delete ${memberName}'s family profile?`);
    if (!ok) return;

    try {
      setFamilyDeletingId(memberId);
      setFamilyError(null);
      await deleteFamilyMember({ ownerUid: user.uid, familyMemberId: memberId });
      if (selectedSubject?.type === 'family' && selectedSubject.id === memberId) {
        selectSelf();
      }
    } catch (error) {
      setFamilyError(error instanceof Error ? error.message : 'Unable to delete family member.');
    } finally {
      setFamilyDeletingId(null);
    }
  };

  return <main className="fit-width fit-page fit-account">
    <h1 className="fit-title">Account</h1>
    <div className="fit-account-grid">
      <section className="fit-panel">
        <div className="fit-identity">
          <Avatar name={fullName} photo={profile?.photoURL} />
          <div><h2>{fullName}</h2><p>{email || phone}</p></div>
          <Link className="fit-text" to="/app/profile/edit"><FiEdit2 /> Edit</Link>
        </div>
        <Link className="fit-option" to="/app/profile/details"><FiUser /> Personal details <FiChevronRight /></Link>
        <Link className="fit-option" to="/app/change-password"><FiLock /> Change password <FiChevronRight /></Link>
        <Link className="fit-option" to="/app/settings"><FiSettings /> Settings <FiChevronRight /></Link>
        <button className="fit-option fit-danger" disabled={signingOut} onClick={handleSignOut}>
          <FiLogOut />{signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </section>
      <section id="family" className="fit-panel">
        <h2>Family profiles</h2>
        <p>Choose a person to view or update their measurements.</p>
        <button className="fit-option" onClick={() => { selectSelf(); navigate('/app/measurements'); }}>
          <Avatar name={fullName} photo={profile?.photoURL} /> My measurements <FiChevronRight />
        </button>
        {familyMembers.map(member => <div className="fit-member" key={member.id}>
          <button className="fit-option" onClick={() => { selectFamilyMember(member.id); navigate('/app/measurements'); }}>
            <Avatar name={member.firstName} />
            <span>{member.firstName}<small>{member.relation} · {familyGenderLabel(member.gender)}</small></span>
            <FiChevronRight />
          </button>
          <button className="fit-close fit-danger" aria-label={`Delete ${member.firstName}`}
            disabled={!!familyDeletingId} onClick={() => handleDeleteFamilyMember(member.id, member.firstName)}><FiTrash2 /></button>
        </div>)}
        {!showFamilyForm ?
          <button className="fit-text" onClick={() => { setFamilyError(null); setShowFamilyForm(true); }}>
            <FiPlus /> Add family member
          </button> :
          <form onSubmit={event => { event.preventDefault(); void handleAddFamilyMember(); }}>
            <label>First name<input required value={familyName} onChange={event => setFamilyName(event.target.value)} /></label>
            <label>Relationship<select required value={familyRelation} onChange={event => setFamilyRelation(event.target.value)}>
              <option value="">Select relationship</option>
              {FAMILY_RELATIONSHIP_OPTIONS.map(option => <option key={option} value={relationshipSelectValue(option)}>{option}</option>)}
            </select></label>
            {familyRelation === OTHER_RELATIONSHIP && <label>Other relationship
              <input required value={familyOtherRelation} onChange={event => setFamilyOtherRelation(event.target.value)} />
            </label>}
            <label>Department<select required value={familyGender ?? ''} onChange={event => setFamilyGender(event.target.value as CustomerGender)}>
              <option value="">Choose sizing</option><option value="women">Women</option><option value="men">Men</option>
            </select></label>
            <div className="fit-actions">
              <button className="fit-button" disabled={familySaving}>{familySaving ? 'Saving…' : 'Save profile'}</button>
              <button className="fit-text" type="button" onClick={() => { setShowFamilyForm(false); setFamilyError(null); }}>Cancel</button>
            </div>
          </form>}
        {familyError && <p className="fit-error" role="alert">{familyError}</p>}
      </section>
    </div>
  </main>;
}
