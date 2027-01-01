import { useEffect, useRef, useState } from 'react';
import { FiArrowRight, FiArrowUpRight, FiEdit2, FiX } from 'react-icons/fi';

import { UnitPicker, useDisplayUnit } from '@/components/finder-ui';
import { MeasurementEditor } from '@/components/measurement-editor';
import { submitFitFeedback, type FitExperience, type FitOutcome } from '@/lib/fit-feedback';
import type { MeasurementField } from '@/lib/measurement';
import { convertMeasurementValue } from '@/lib/measurement-units';
import type { FinderBrand, FinderCategory } from '@/lib/size-finder';
import { getSizeLabel, toNumericMeasurements, type BrandFitOption, type BrandRecommendation } from '@/lib/size-recommendation';

function Feedback({ card, profileKey }: { card: BrandRecommendation; profileKey: string }) {
  const [status, setStatus] = useState<'initial' | 'saving' | 'sent'>('initial');
  const [error, setError] = useState('');
  if (status === 'sent') return <p role="status">Thanks for sharing your feedback.</p>;
  return <details className="fit-feedback">
    <summary>How did it fit?</summary>
    <form onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setStatus('saving');
      setError('');
      try {
        await submitFitFeedback({
          catalogId: card.id, measurementProfileKey: profileKey, recommendationScore: card.score, confidence: card.confidence,
          experience: data.get('experience') as FitExperience, outcome: data.get('outcome') as FitOutcome,
          note: String(data.get('note')).trim() || null,
        });
        setStatus('sent');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save your feedback.');
        setStatus('initial');
      }
    }}>
      <label>Experience<select required name="experience" defaultValue="">
        <option value="" disabled>Select one</option><option value="TRIED">Tried it on</option><option value="BOUGHT">Bought it</option>
      </select></label>
      <label>Fit<select required name="outcome" defaultValue="">
        <option value="" disabled>Select one</option><option value="TOO_SMALL">Too small</option>
        <option value="PERFECT">Just right</option><option value="TOO_LARGE">Too large</option>
      </select></label>
      <label>Notes (optional)<textarea maxLength={1000} name="note" /></label>
      {error && <p role="alert" className="fit-error">{error}</p>}
      <button className="fit-button" disabled={status === 'saving'}>Send feedback</button>
    </form>
  </details>;
}

type DetailsProps = {
  brand: FinderBrand;
  category: FinderCategory;
  fit: BrandFitOption;
  fields: MeasurementField[];
  onClose: () => void;
};

export function SizeResult({ category, fit, fields, onOpen }: {
  category: FinderCategory;
  fit: BrandFitOption;
  fields: MeasurementField[];
  onOpen: () => void;
}) {
  const size = fit.recommendation?.recommendedSize;
  const missing = fields.filter(field => field.isPrimary && !category.measurements[field.key]);
  return <div className="fit-result">
    {size ? <>
      <div><span>Recommended size</span><strong>{size}</strong></div>
      <button type="button" className="fit-text" onClick={onOpen}>Why this size?</button>
    </> : missing.length ? (
      <button type="button" className="fit-button" onClick={onOpen}>
        {missing.length > 1 ? 'Add measurements' : `Add ${missing[0].label.toLowerCase()}`} <FiArrowRight />
      </button>
    ) : <>
      <span>No reliable match</span><button type="button" className="fit-text" onClick={onOpen}>View chart</button>
    </>}
  </div>;
}

export function SizeDetails({ brand, category, fit, fields, onClose }: DetailsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [unit, setUnit] = useDisplayUnit();
  const [editing, setEditing] = useState(false);
  const card = fit.recommendation;
  const size = card?.recommendedSize;
  const missing = fields.filter(field => field.isPrimary && !category.measurements[field.key]);
  const entering = editing || (!size && !!missing.length);
  const display = (value?: number) => value ? convertMeasurementValue(String(value), 'cm', unit) : '—';
  const links = [
    ['Website', brand.seller?.websiteUrl], ['Instagram', brand.seller?.instagramUrl],
    ['Facebook', brand.seller?.facebookUrl], ['TikTok', brand.seller?.tiktokUrl],
  ].filter((item): item is [string, string] => !!item[1] && /^https?:\/\//i.test(item[1]));

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { el.close(); document.body.style.overflow = before; };
  }, []);

  return <dialog className="fit-dialog" ref={dialog} aria-labelledby="fit-modal-heading"
    onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="fit-dialog-content">
      <header className="fit-row">
        <p className="fit-kicker">{brand.brand} / {category.template.label}</p>
        <button aria-label="Close" className="fit-close" onClick={onClose}><FiX /></button>
      </header>
      <h2 className="fit-title" id="fit-modal-heading">{entering ? 'Your measurements' : size ? 'Why this size?' : 'Size chart'}</h2>
      <p className="fit-product">{fit.label}</p>
      {entering ? <MeasurementEditor template={category.template} measurements={category.measurements} stored={category.stored}
        fields={editing ? fields : missing} onSaved={onClose} /> : <>
        {size && card ? <section className="fit-summary">
          <strong>{size}</strong>
          <div><h3>{Math.round(card.matchScore)}% match</h3><p>{card.explanation}</p></div>
        </section> : <p className="fit-summary">We couldn’t find a reliable match for your measurements in this chart.</p>}
        {!!fields.length && <>
          <div className="fit-row fit-section-head">
            <h3>{fit.rows[0]?.measurementBasis === 'GARMENT' ? 'Garment measurements' : 'Body measurements'}</h3>
            <UnitPicker unit={unit} onChange={setUnit} />
          </div>
          <div className="fit-scroll" tabIndex={0} role="region" aria-label="Size chart">
            <table>
              <thead><tr><th scope="col">Size</th>{fields.map(f => <th key={f.key} scope="col">{f.label} ({unit})</th>)}</tr></thead>
              <tbody>
                <tr className="fit-yours"><th scope="row">You</th>{fields.map(f => <td key={f.key}>{display(category.measurements[f.key])}</td>)}</tr>
                {fit.rows.map(row => {
                  const values = toNumericMeasurements(row.measurements, row.unit);
                  return <tr key={row.id} className={size && row.id === card?.id ? 'fit-best' : ''}>
                    <th scope="row">{getSizeLabel(row)}</th>{fields.map(f => <td key={f.key}>{display(values[f.key])}</td>)}
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <button className="fit-text" onClick={() => { setEditing(true); dialog.current?.scrollTo(0, 0); }}>
            <FiEdit2 /> Edit measurements
          </button>
        </>}
        {!!links.length && <div className="fit-links">
          {links.map(([label, href]) => <a className="fit-text" key={label} href={href} target="_blank" rel="noopener noreferrer">{label}<FiArrowUpRight /></a>)}
        </div>}
        {size && card && <Feedback card={card} profileKey={category.template.profileKey} />}
      </>}
    </div>
  </dialog>;
}
