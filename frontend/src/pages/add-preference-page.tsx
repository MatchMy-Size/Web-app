import { useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { CategoryBrowser } from '@/components/category-browser';
import { DepartmentPicker, LoadState } from '@/components/finder-ui';
import { MeasurementEditor } from '@/components/measurement-editor';
import { useAuth } from '@/context/auth-context';
import { CLOTHING_OPTIONS_BY_GENDER, isCustomClothingChoice, normalizeClothingChoice, normalizeGender, type CustomerGender } from '@/lib/measurement';
import { categoryProfile } from '@/lib/size-finder';
import { toNumericMeasurements } from '@/lib/size-recommendation';
import { useRecommendationData } from '@/lib/use-recommendation-data';

export function AddPreferencePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const returnTo = state?.finder ? `/app/home?${state.finder}` : '/app/measurements';
  const { user } = useAuth();
  const { loading, error, measurementProfiles, brandRows, normalizedGender, customTemplates, subject } = useRecommendationData(user?.uid);
  const [department, setDepartment] = useState<CustomerGender>('women');
  const profileKey = params.get('profileKey');
  const saved = measurementProfiles.find(profile => profile.profileKey === profileKey);
  const choice = saved?.preferredClothing ?? normalizeClothingChoice(params.get('choice'));
  const storedGender = normalizeGender(saved?.gender) ?? normalizeGender(normalizedGender);
  const gender = storedGender ?? normalizeGender(params.get('department')) ?? department;
  const options = CLOTHING_OPTIONS_BY_GENDER[gender];
  const category = choice && !isCustomClothingChoice(choice) && options.some(option => option.key === choice)
    ? categoryProfile(gender, choice, measurementProfiles, brandRows, profileKey)
    : null;
  const template = category?.template ?? customTemplates.get(choice ?? '');
  const unavailable = (profileKey && !saved) || (choice && !template);

  return <main className="fit-width fit-page">
    <Link className="fit-back" to={returnTo}><FiArrowLeft /> {state?.finder ? 'Back to brands' : 'My measurements'}</Link>
    {loading || error ? <LoadState error={error} /> : unavailable ?
      <div className="fit-empty">These measurements are no longer available.</div> :
      template ? <>
        <p className="fit-kicker">{subject?.label} · {gender === 'women' ? 'Women' : 'Men'}</p>
        <h1 className="fit-title">{template.label}</h1>
        <MeasurementEditor key={template.profileKey} template={template}
          measurements={category?.measurements ?? toNumericMeasurements(saved?.measurements, saved?.unit)}
          onSaved={() => navigate(returnTo, { replace: true })} />
      </> : <>
        <div className="fit-row">
          <h1 className="fit-title">Choose a category</h1>
          {!storedGender && <DepartmentPicker gender={gender} onChange={setDepartment} />}
        </div>
        <CategoryBrowser key={gender} gender={gender} action="Add measurements" items={
          options.flatMap(option => isCustomClothingChoice(option.key) ? [] : [{
            choice: option.key,
            saved: measurementProfiles.some(p => p.preferredClothing === option.key),
            to: `/app/add-preference?choice=${option.key}&department=${gender}`,
          }])
        } />
      </>}
  </main>;
}
