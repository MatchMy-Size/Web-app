import { useState } from 'react';
import { FiArrowRight, FiCheck, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';

import { UnitPicker, useDisplayUnit } from '@/components/finder-ui';
import { MeasurementFigureGuide } from '@/components/measurement-figure-guide';
import { MeasurementValidationDialog } from '@/components/measurement-validation-dialog';
import { useAuth } from '@/context/auth-context';
import { useProfileSubject } from '@/context/profile-subject-context';
import { saveCustomerMeasurementProfile } from '@/lib/customer-profile';
import { saveFamilyMemberMeasurementProfile } from '@/lib/family-members';
import { getStandardMeasurementKey, type ClothingTemplate, type MeasurementField } from '@/lib/measurement';
import { convertMeasurementRecord, convertMeasurementValue } from '@/lib/measurement-units';
import { validateMeasurements, type MeasurementValidationWarning } from '@/lib/measurement-validation';
import { toNumericMeasurements } from '@/lib/size-recommendation';

type EditorProps = {
  template: ClothingTemplate;
  measurements: Record<string, number>;
  fields?: MeasurementField[];
  stored?: Record<string, number>;
  onSaved: () => void;
};

export function MeasurementEditor({ template, measurements, fields = template.fields, stored = measurements, onSaved }: EditorProps) {
  const { user } = useAuth();
  const { selectedSubject } = useProfileSubject();
  const [unit, setUnit] = useDisplayUnit();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<MeasurementValidationWarning[]>([]);
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(({ key }) =>
    [key, convertMeasurementValue(String(measurements[key] ?? ''), 'cm', unit)])));
  const current = fields[step];
  const diagram = getStandardMeasurementKey(current.key);
  const last = step === fields.length - 1;
  const missing = fields.findIndex(field => field.isPrimary && !values[field.key]);
  const canSave = missing === -1 && Object.values(values).some(Boolean);
  const goTo = (next: number) => {
    setError('');
    setStep(next);
    const input = document.getElementById('fit-value');
    if (input && input.getBoundingClientRect().top < 100) {
      input.closest('form')?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  };

  // A product can ask for just one field. Keep the rest of this category intact,
  // including unedited centimetre values when the display unit is inches.
  async function persist(confirmed: Record<string, string>) {
    if (!selectedSubject || !user) return;
    setSaving(true);
    try {
      const updated = { ...stored };
      for (const [key, value] of Object.entries(confirmed)) {
        if (!value) delete updated[key];
        else {
          const initial = convertMeasurementValue(String(measurements[key] ?? ''), 'cm', unit);
          updated[key] = value === initial ? measurements[key] : toNumericMeasurements({ [key]: value }, unit)[key];
        }
      }
      const payload = {
        gender: template.gender, preferredClothing: template.choice, preferredClothingLabel: template.label,
        measurementProfileKey: template.profileKey, unit: 'cm' as const, measurements: updated,
        primaryMeasurementKeys: template.fields.filter(field => field.isPrimary).map(field => field.key),
        measurementDisplayNames: Object.fromEntries([...template.fields, ...fields].map(field => [field.key, field.label])),
        setAsActive: true,
      };
      if (selectedSubject.type === 'family') {
        await saveFamilyMemberMeasurementProfile({ ownerUid: user.uid, familyMemberId: selectedSubject.id, ...payload });
      } else {
        await saveCustomerMeasurementProfile({ uid: user.uid, ...payload });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save measurements.');
    } finally { setSaving(false); }
  }

  async function save() {
    if (saving) return;
    const invalid = fields.findIndex(field => {
      const value = values[field.key];
      return value ? !Number.isFinite(Number(value)) || Number(value) <= 0 : field.isPrimary;
    });
    if (invalid !== -1) {
      setStep(invalid);
      setError(`Enter a positive value for ${fields[invalid].label.toLowerCase()}.`);
      return;
    }
    if (!canSave) { setError('Enter at least one measurement.'); return; }
    setSaving(true);
    setError('');
    try {
      const result = await validateMeasurements({ unit, measurements: Object.fromEntries(Object.entries(values).filter(([, v]) => v)) });
      if (result.warnings.length) setWarnings(result.warnings);
      else await persist(values);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check measurements.');
    } finally { setSaving(false); }
  }

  function confirmWarning(correct: boolean) {
    const [warning, ...rest] = warnings;
    const next = correct ? { ...values, [warning.field]: convertMeasurementValue(
      String(warning.suggestedValue), warning.suggestedUnit === 'in' ? 'in' : 'cm', unit,
    ) } : values;
    setWarnings(rest);
    setValues(next);
    if (!rest.length) void persist(next);
  }

  return <>
    <form className="fit-editor" inert={!!warnings.length} onSubmit={event => {
      event.preventDefault();
      if (last) void save();
      else if (current.isPrimary && !values[current.key]) setError(`Enter your ${current.label.toLowerCase()} to continue.`);
      else goTo(step + 1);
    }}>
      {diagram ? <MeasurementFigureGuide gender={template.gender} field={diagram} label={current.label} /> :
        <div className="fit-guide-fallback"><PiRuler /></div>}
      <fieldset disabled={saving}>
        <div className="fit-row">
          <span className="fit-kicker">{fields.length > 1 ? `Measurement ${step + 1} of ${fields.length}` : 'Measurement'}</span>
          <UnitPicker unit={unit} onChange={next => {
            const converted = convertMeasurementRecord(values, unit, next);
            for (const [key, value] of Object.entries(values)) {
              const original = String(measurements[key] ?? '');
              if (value === convertMeasurementValue(original, 'cm', unit)) {
                converted[key] = convertMeasurementValue(original, 'cm', next);
              }
            }
            setValues(converted);
            setUnit(next);
          }} />
        </div>
        <label className="fit-step-title" htmlFor="fit-value">{current.label}{!current.isPrimary && <small>Optional</small>}</label>
        <p id="fit-instructions">{current.body} {current.tip}</p>
        <div className="fit-value">
          <input key={current.key} type="number" inputMode="decimal" id="fit-value" aria-describedby="fit-instructions"
            min="0.01" step="any" placeholder="0" value={values[current.key]}
            onChange={event => { setValues({ ...values, [current.key]: event.target.value }); setError(''); }} />
          <span>{unit}</span>
        </div>
        {error && <p className="fit-error" role="alert">{error}</p>}
        <div className="fit-actions">
          {step > 0 && <button type="button" className="fit-button secondary" aria-label="Previous measurement"
            onClick={() => goTo(step - 1)}><FiChevronLeft /></button>}
          <button type="submit" className="fit-button">
            {saving ? 'Saving…' : last ? 'Save measurements' : current.isPrimary || values[current.key] ? 'Next' : 'Skip'}
            {last ? <FiCheck /> : <FiArrowRight />}
          </button>
        </div>
        {!last && canSave && <button className="fit-text" type="button" onClick={save}>Save now</button>}
        {fields.length > 1 && <div className="fit-steps">
          {fields.map((field, i) => <button type="button" key={field.key} aria-current={step === i ? 'step' : undefined}
            onClick={() => goTo(i)}>
            {field.label}<span>{values[field.key] ? `${values[field.key]} ${unit}` : field.isPrimary ? 'Required' : 'Add'}</span><FiChevronRight />
          </button>)}
        </div>}
      </fieldset>
    </form>
    <MeasurementValidationDialog warning={warnings[0] ?? null}
      onKeepEnteredValue={() => confirmWarning(false)}
      onUseSuggestedValue={() => confirmWarning(true)}
      onEditValue={() => { goTo(Math.max(0, fields.findIndex(field => field.key === warnings[0].field))); setWarnings([]); }} />
  </>;
}
