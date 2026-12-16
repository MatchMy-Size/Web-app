import { useState } from 'react';
import { FiArrowRight, FiCheck } from 'react-icons/fi';
import { Link } from 'react-router-dom';

import { useAuth } from '@/context/auth-context';
import { useProfileSubject } from '@/context/profile-subject-context';
import { GARMENT_CATEGORIES, type CustomerGender, type StandardClothingChoice } from '@/lib/measurement';
import type { MeasurementUnit } from '@/lib/measurement-units';

const garments: Record<StandardClothingChoice, number> = {
  tops: 0, bottoms: 1, shorts: 2, skirts: 3, dresses: 4, jumpsuits: 5, activewear: 6, innerwear: 7, swimwear: 8, 'suits-jackets': 9,
};

export function Garment({ choice, gender }: { choice: StandardClothingChoice; gender: CustomerGender }) {
  const index = gender === 'men' && choice === 'innerwear' ? 10 : gender === 'men' && choice === 'swimwear' ? 11 : garments[choice];
  return <span className="fit-garment" aria-hidden="true"
    style={{ backgroundPosition: `${index % 4 * 100 / 3}% ${Math.floor(index / 4) * 50}%` }} />;
}

export function CategoryTile({ choice, gender, to, saved, subtitle }: {
  choice: StandardClothingChoice; gender: CustomerGender; to: string; saved?: boolean; subtitle?: string;
}) {
  return <Link className="fit-tile" to={to}>
    <span className="fit-art">
      <Garment choice={choice} gender={gender} />
      {saved && <span className="fit-saved"><FiCheck /> Saved</span>}
    </span>
    <span className="fit-tile-label"><span>{GARMENT_CATEGORIES[choice]}{subtitle && <small>{subtitle}</small>}</span><FiArrowRight /></span>
  </Link>;
}

export function useDisplayUnit() {
  const { selectedSubject } = useProfileSubject();
  const { user } = useAuth();
  const key = `matchmysize:measurement-unit:${user?.uid}:${selectedSubject?.key ?? 'self'}`;
  const [unit, setUnit] = useState<MeasurementUnit>(() => {
    const stored = window.localStorage.getItem(key)
      ?? window.localStorage.getItem(`matchmysize:measurement-unit:${selectedSubject?.key ?? 'self'}`);
    return stored === 'in' || (!stored && selectedSubject?.profile?.unit === 'in') ? 'in' : 'cm';
  });
  return [unit, (next: MeasurementUnit) => {
    window.localStorage.setItem(key, next);
    setUnit(next);
  }] as const;
}

export function UnitPicker({ unit, onChange }: { unit: MeasurementUnit; onChange: (unit: MeasurementUnit) => void }) {
  return <div role="group" aria-label="Measurement unit" className="fit-toggle">
    {(['cm', 'in'] as const).map(value =>
      <button type="button" key={value} aria-pressed={unit === value} onClick={() => onChange(value)}>{value}</button>)}
  </div>;
}

export function DepartmentPicker({ gender, onChange }: { gender: CustomerGender; onChange: (gender: CustomerGender) => void }) {
  return <div role="group" aria-label="Department" className="fit-toggle">
    {(['women', 'men'] as const).map(value =>
      <button type="button" key={value} aria-pressed={gender === value} onClick={() => onChange(value)}>
        {value === 'women' ? 'Women' : 'Men'}
      </button>)}
  </div>;
}

export function LoadState({ error }: { error?: string | null }) {
  return <div className="fit-empty" role={error ? 'alert' : 'status'}>
    {error ? <><p>{error}</p><button className="fit-button" onClick={() => window.location.reload()}>Try again</button></> :
      <><div className="fit-spinner" />Loading your sizes…</>}
  </div>;
}
