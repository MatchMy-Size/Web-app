import { useMemo, useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';

import type { AdminCustomerPerson, AdminCustomerProfile, AdminMeasurementProfile } from '@/lib/admin-api';
import type { BrandSizeMeasurementRecord } from '@/lib/brand-size-measurements';
import { fetchCatalogBootstrap } from '@/lib/catalog-api';
import { DEFAULT_MEASUREMENT_LABELS, GARMENT_CATEGORIES, getStandardMeasurementKey, isCustomClothingChoice, normalizeClothingChoice } from '@/lib/measurement';
import { buildBrandRecommendationResult } from '@/lib/size-recommendation';

const dateTime = new Intl.DateTimeFormat('en-LK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' });
const formatNumber = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 8 });

function displayText(value: string) {
  const spaced = value.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function adminClothingLabel(clothing: string | null, savedLabel?: string | null) {
  if (savedLabel) return savedLabel;
  const choice = normalizeClothingChoice(clothing);
  if (choice && !isCustomClothingChoice(choice)) return GARMENT_CATEGORIES[choice];
  return clothing ? displayText(clothing) : null;
}

function MeasurementProfile({ profile }: { profile: AdminMeasurementProfile }) {
  const label = adminClothingLabel(profile.clothing, profile.clothingLabel) || 'General measurements';

  return (
    <div className="admin-measurement-profile">
      <header>
        <div><strong>{label}</strong>{profile.gender && <small>{displayText(profile.gender)}</small>}</div>
        {profile.active && <span className="admin-status">Current</span>}
      </header>
      {profile.measurements.length > 0 ? <dl className="admin-measurement-values">
        {profile.measurements.map(measurement => {
          const standardKey = getStandardMeasurementKey(measurement.key);
          const name = measurement.label || (standardKey ? DEFAULT_MEASUREMENT_LABELS[standardKey] : displayText(measurement.key));
          return <div key={measurement.key}>
            <dt>{name}{measurement.primary && <small>Primary</small>}</dt>
            <dd>{formatNumber.format(measurement.value)} {profile.unit}</dd>
          </div>;
        })}
      </dl> : <p className="admin-muted">No measurements saved in this profile.</p>}
    </div>
  );
}

function SizeRecommendations({ profiles }: { profiles: AdminMeasurementProfile[] }) {
  const options = useMemo(() => profiles.flatMap(profile => {
    const choice = normalizeClothingChoice(profile.clothing) ?? normalizeClothingChoice(profile.key.split('_').slice(1).join('_'));
    return choice && profile.measurements.length ? [{ profile, choice }] : [];
  }), [profiles]);
  const [selectedKey, setSelectedKey] = useState('');
  const [catalog, setCatalog] = useState<BrandSizeMeasurementRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const choice = options.find(option => option.profile.key === selectedKey) ?? options[0];

  const matches = useMemo(() => {
    if (!choice || !catalog) return [];
    const { profile } = choice;
    const { brands } = buildBrandRecommendationResult({
      customer: {
        gender: profile.gender,
        preferredClothing: choice.choice,
        unit: profile.unit,
        measurements: Object.fromEntries(profile.measurements.map(item => [item.key, item.value])),
        primaryMeasurementKeys: profile.measurements.filter(item => item.primary).map(item => item.key),
      },
      brandRows: catalog,
      limit: Infinity,
    });
    return brands.flatMap(brand => brand.fits.flatMap(fit => {
      const size = fit.recommendation?.recommendedSize;
      return size ? [{ id: fit.id, brand: brand.brand, product: fit.label, size }] : [];
    }));
  }, [catalog, choice]);

  async function load() {
    setLoading(true);
    setError('');
    try {
      setCatalog((await fetchCatalogBootstrap()).brandRows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load size recommendations.');
    } finally {
      setLoading(false);
    }
  }

  if (!choice) return null;

  return <div className="admin-size-recommendations">
    {!catalog ? <button type="button" className="admin-button" disabled={loading} onClick={() => void load()}>
      {loading ? 'Loading sizes…' : 'View current size recommendations'}
    </button> : <>
      <h4>Current size recommendations</h4>
      {options.length > 1 && <label>Measurement profile
        <select value={choice.profile.key} onChange={event => setSelectedKey(event.target.value)}>
          {options.map(({ profile, choice }) => <option key={profile.key} value={profile.key}>
            {adminClothingLabel(choice, profile.clothingLabel)}{profile.gender ? ` · ${displayText(profile.gender)}` : ''}
          </option>)}
        </select>
      </label>}
      {matches.length ? <ul className="admin-records">
        {matches.map(match => <li key={match.id}><div><strong>{match.brand}</strong><small>{match.product}</small></div>
          <strong>{match.size}</strong></li>)}
      </ul> : <p className="admin-muted">No reliable size from the published charts for this profile.</p>}
    </>}
    {error && <p className="admin-error" role="alert">{error}</p>}
  </div>;
}

function PersonMeasurements({ person, family = false }: { person: AdminCustomerPerson; family?: boolean }) {
  const preferred = adminClothingLabel(person.preferredClothing, person.preferredClothingLabel);
  const updated = person.updatedAt ? new Date(person.updatedAt) : null;
  const updatedAt = updated && !Number.isNaN(updated.getTime()) ? dateTime.format(updated) : null;
  const facts = [
    ['Gender', person.gender && displayText(person.gender)],
    ['Preferred category', preferred],
    ['Address', family ? person.address : null],
    ['Contact email', family ? person.email : null],
    ['Phone', family ? person.phone : null],
    ['Last updated', updatedAt],
  ].filter(([, value]) => Boolean(value));

  return (
    <>
      {facts.length > 0 && <dl className="admin-customer-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {person.measurementProfiles.length > 0
        ? <div className="admin-measurement-profiles">
          {person.measurementProfiles.map(profile => <MeasurementProfile key={profile.key} profile={profile} />)}
        </div>
        : <p className="admin-muted">No saved measurements.</p>}
      <SizeRecommendations profiles={person.measurementProfiles} />
    </>
  );
}

export function AdminCustomerProfileDetails({ profile }: { profile: AdminCustomerProfile }) {
  return (
    <>
      <section className="admin-detail-section" aria-labelledby="customer-measurements-heading">
        <h3 id="customer-measurements-heading">Customer measurements</h3>
        <PersonMeasurements person={profile.self} />
      </section>
      <section className="admin-detail-section" aria-labelledby="family-profiles-heading">
        <h3 id="family-profiles-heading">Family profiles</h3>
        {profile.familyMembers.length > 0
          ? <div className="admin-family-profiles">
            {profile.familyMembers.map(member => (
              <details className="admin-family-profile" key={member.id}>
                <summary>
                  <span><strong>{member.name || 'Family member'}</strong>{member.relation && <small>{displayText(member.relation)}</small>}</span>
                  <FiChevronDown aria-hidden="true" />
                </summary>
                <div className="admin-family-profile-content"><PersonMeasurements person={member} family /></div>
              </details>
            ))}
          </div>
          : <p className="admin-muted">No family profiles.</p>}
      </section>
    </>
  );
}
