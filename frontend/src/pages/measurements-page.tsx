import { FiArrowRight, FiEdit2, FiPlus, FiUsers } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { Garment, LoadState, UnitPicker, useDisplayUnit } from '@/components/finder-ui';
import { useAuth } from '@/context/auth-context';
import { isCustomClothingChoice, normalizeGender } from '@/lib/measurement';
import { convertMeasurementValue } from '@/lib/measurement-units';
import { fieldLabel } from '@/lib/size-finder';
import { toNumericMeasurements } from '@/lib/size-recommendation';
import { useRecommendationData } from '@/lib/use-recommendation-data';

export function MeasurementsPage() {
  const { user } = useAuth();
  const { subject, measurementProfiles, normalizedGender, loading, error } = useRecommendationData(user?.uid);
  const [unit, setUnit] = useDisplayUnit();
  const profiles = measurementProfiles.filter(p => p.preferredClothing && Object.keys(toNumericMeasurements(p.measurements)).length);

  return <main className="fit-width fit-page">
    <div className="fit-row">
      <div>
        <p className="fit-kicker">{subject?.label}</p>
        <h1 className="fit-title">{subject?.type === 'family' ? 'Measurements' : 'My measurements'}</h1>
      </div>
      <div className="fit-actions">
        <UnitPicker unit={unit} onChange={setUnit} />
        {!!profiles.length && <Link className="fit-button" to="/app/add-preference"><FiPlus /> Add category</Link>}
      </div>
    </div>
    {loading || error ? <LoadState error={error} /> : profiles.length ? <>
      <p className="fit-sub">Saved body measurements can be reused across categories for this profile.</p>
      <div className="fit-library">
        {profiles.map(entry => {
          const choice = entry.preferredClothing!;
          const gender = normalizeGender(entry.gender) ?? normalizeGender(normalizedGender);
          const custom = isCustomClothingChoice(choice);
          return <article className="fit-panel" key={entry.profileKey}>
            <div className="fit-identity">
              {!custom && gender && <Garment choice={choice} gender={gender} />}
              <h2>{entry.preferredClothingLabel}</h2>
              <Link className="fit-text" to={`/app/add-preference?profileKey=${encodeURIComponent(entry.profileKey)}`}>
                <FiEdit2 /> Edit
              </Link>
            </div>
            <dl>{Object.entries(toNumericMeasurements(entry.measurements, entry.unit)).map(([key, value]) =>
              <div key={key}><dt>{fieldLabel(key, entry.measurementDisplayNames)}</dt>
                <dd>{convertMeasurementValue(String(value), 'cm', unit)} {unit}</dd>
              </div>)}</dl>
            {!custom && <Link className="fit-text" to={`/app/home?choice=${choice}`}>Find my size <FiArrowRight /></Link>}
          </article>;
        })}
      </div>
    </> : <div className="fit-empty">
      <PiRuler size={32} />
      <h2>No measurements saved yet</h2>
      <Link className="fit-button" to="/app/add-preference"><FiPlus /> Add measurements</Link>
    </div>}
    <Link className="fit-text fit-family-link" to="/app/profile#family"><FiUsers /> Manage family profiles</Link>
  </main>;
}
