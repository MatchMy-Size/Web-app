import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FiArchive, FiEdit3, FiGrid, FiPlus, FiSearch, FiSliders, FiTrash2, FiX } from 'react-icons/fi';

import {
  archiveSellerSizeChart,
  createSellerSizeChart,
  getSellerChartCategories,
  getSellerSizeCharts,
  updateSellerSizeChart,
  type SaveSellerSizeChart,
  type SellerSizeChart,
  type SellerChartCategory,
  type SellerDepartment as Department,
} from '@/lib/seller-api';
import { getStandardMeasurementKey } from '@/lib/measurement';
import '@/seller-portal.css';

type Unit = 'cm' | 'in';
type FormRow = { catalogId?: string; sizeLabel: string; sizeSystem: string; measurements: Record<string, string> };

const sizeSystems = ['UK', 'US', 'EU', 'AU', 'JP', 'CN', 'IT', 'FR', 'DE'];
const displaySize = (size: { sizeLabel: string; sizeSystem?: string | null }) =>
  [size.sizeSystem, size.sizeLabel].filter(Boolean).join(' ');

const departmentLabels: Record<Department, string> = { MEN: 'Men', WOMEN: 'Women', CHILDREN: 'Children', UNISEX: 'Unisex' };
const categoryOptions: Record<Department, { value: string; label: string }[]> = {
  MEN: [{ value: 'shirt', label: 'Shirt' }, { value: 'tshirt', label: 'T-shirt' }, { value: 'trouser', label: 'Trouser' }, { value: 'short', label: 'Short' }],
  WOMEN: [{ value: 'blouse', label: 'Blouse' }, { value: 'tshirt', label: 'T-shirt' }, { value: 'trouser', label: 'Trouser' }, { value: 'short', label: 'Short' }, { value: 'dress', label: 'Dress' }],
  CHILDREN: [{ value: 'shirt', label: 'Shirt' }, { value: 'tshirt', label: 'T-shirt' }, { value: 'trouser', label: 'Trouser' }, { value: 'short', label: 'Short' }, { value: 'dress', label: 'Dress' }],
  UNISEX: [{ value: 'shirt', label: 'Shirt' }, { value: 'tshirt', label: 'T-shirt' }],
};

const specs: Record<string, { keys: string[]; primary: string[] }> = {
  'MEN:shirt': { keys: ['neck', 'chest', 'sleeve', 'shoulder'], primary: ['neck'] },
  'MEN:tshirt': { keys: ['chest', 'length', 'shoulder'], primary: ['chest'] },
  'MEN:trouser': { keys: ['waist', 'inseam', 'outseam'], primary: ['waist'] },
  'MEN:short': { keys: ['waist', 'inseam'], primary: ['waist'] },
  'WOMEN:blouse': { keys: ['bust', 'length', 'shoulder', 'waist'], primary: ['bust'] },
  'WOMEN:tshirt': { keys: ['bust', 'length', 'shoulder', 'waist'], primary: ['bust'] },
  'WOMEN:trouser': { keys: ['waist', 'hip', 'thigh', 'inseam', 'outseam'], primary: ['waist'] },
  'WOMEN:short': { keys: ['waist', 'hip', 'thigh', 'inseam'], primary: ['waist'] },
  'WOMEN:dress': { keys: ['bust', 'shoulder', 'waist', 'length'], primary: ['bust'] },
  'CHILDREN:shirt': { keys: ['chest', 'length', 'sleeve', 'shoulder'], primary: ['chest'] },
  'CHILDREN:tshirt': { keys: ['chest', 'length', 'shoulder'], primary: ['chest'] },
  'CHILDREN:trouser': { keys: ['waist', 'hip', 'inseam', 'outseam'], primary: ['waist'] },
  'CHILDREN:short': { keys: ['waist', 'hip', 'inseam'], primary: ['waist'] },
  'CHILDREN:dress': { keys: ['chest', 'waist', 'length'], primary: ['chest'] },
  'UNISEX:shirt': { keys: ['neck', 'chest', 'sleeve', 'shoulder'], primary: ['chest'] },
  'UNISEX:tshirt': { keys: ['chest', 'length', 'shoulder'], primary: ['chest'] },
};

const NEW_CATEGORY = 'new-category';
const titleCase = (value: string) => value.replace(/([A-Z])/g, ' $1').replace(/^./, letter => letter.toUpperCase());
const chartCategoryLabel = (chart: SellerSizeChart) =>
  chart.customCategory?.name ?? categoryOptions[chart.department].find(option => option.value === chart.mainCategory)?.label ?? titleCase(chart.mainCategory);
const newRows = (): FormRow[] => ['S', 'M', 'L', 'XL'].map(sizeLabel => ({ sizeLabel, sizeSystem: '', measurements: {} }));

export function SellerCategoriesPage() {
  const [charts, setCharts] = useState<SellerSizeChart[]>([]);
  const [categories, setCategories] = useState<SellerChartCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'ALL' | Department>('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SellerSizeChart | 'new' | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const [loadedCharts, loadedCategories] = await Promise.all([getSellerSizeCharts(), getSellerChartCategories()]);
      setCharts(loadedCharts);
      setCategories(loadedCategories);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load size charts.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => charts.filter(chart => {
    const departmentMatch = filter === 'ALL' || chart.department === filter;
    const query = search.trim().toLowerCase();
    return departmentMatch && (!query || `${chart.brandName} ${chartCategoryLabel(chart)} ${chart.mainCategory} ${chart.subcategory || ''}`.toLowerCase().includes(query));
  }), [charts, filter, search]);

  const saveChart = (saved: SellerSizeChart) => {
    setCharts(current => editing === 'new' ? [...current, saved] : current.map(item => item.id === saved.id ? saved : item));
    const category = saved.customCategory;
    if (category) {
      setCategories(current => current.some(item => item.id === category.id)
        ? current
        : [...current, category].sort((a, b) => a.name.localeCompare(b.name)));
    }
    setEditing(null);
  };

  const archive = async (chart: SellerSizeChart) => {
    if (!window.confirm(`Archive the ${chartCategoryLabel(chart)} size chart? It will stop appearing in customer recommendations.`)) return;
    try { await archiveSellerSizeChart(chart.id); setCharts(current => current.filter(item => item.id !== chart.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not archive size chart.'); }
  };

  return (
    <main className="seller-page">
      <header className="seller-page-header">
        <div><p className="seller-kicker">Catalog measurements</p><h1>Size chart <em>management.</em></h1><p>Add clothing categories and publish the exact measurements customers are matched against.</p></div>
        <button className="seller-primary-button compact" type="button" onClick={() => setEditing('new')}><FiPlus /> Add new chart</button>
      </header>

      <section className="seller-toolbar">
        <div className="seller-filter-tabs">
          {(['ALL', 'MEN', 'WOMEN', 'CHILDREN', 'UNISEX'] as const).map(value => <button key={value} type="button" className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{value === 'ALL' ? 'All' : departmentLabels[value]} <span>{value === 'ALL' ? charts.length : charts.filter(chart => chart.department === value).length}</span></button>)}
        </div>
        <label className="seller-search"><FiSearch /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search charts…" /></label>
      </section>

      {error && <div className="seller-form-error seller-page-error">{error}</div>}
      {loading ? <div className="seller-loading"><span /><p>Loading size charts…</p></div> : filtered.length ? (
        <section className="seller-chart-grid">
          {filtered.map(chart => (
            <article className="seller-chart-card" key={chart.id}>
              <div className="seller-chart-card-top"><span className="seller-chart-icon"><FiSliders /></span><span className="seller-chart-department">{departmentLabels[chart.department]}</span></div>
              <div><p className="seller-kicker">{chart.brandName}</p><h2>{chartCategoryLabel(chart)}</h2><p>{chart.subcategory || 'Standard fit'} · {chart.measurementBasis === 'GARMENT' ? 'Garment measurements' : 'Body measurements'}</p></div>
              <div className="seller-size-pills">{chart.sizes.map(size => <span key={size.catalogId || displaySize(size)}>{displaySize(size)}</span>)}</div>
              <div className="seller-chart-measures">{chart.measurementKeys.filter(key => !chart.customMeasurements?.[key]).map(key => <span key={key}>{titleCase(key)}</span>)}{Object.entries(chart.customMeasurements ?? {}).map(([key, label]) => <span key={key}>{label}</span>)}</div>
              <footer><span>{chart.sizes.length} size{chart.sizes.length === 1 ? '' : 's'} · Stored in cm</span><div><button type="button" onClick={() => setEditing(chart)} title="Edit chart"><FiEdit3 /></button><button className="danger" type="button" onClick={() => void archive(chart)} title="Archive chart"><FiArchive /></button></div></footer>
            </article>
          ))}
        </section>
      ) : (
        <section className="seller-empty"><span><FiGrid /></span><h2>{charts.length ? 'No matching charts' : 'Create your first size chart'}</h2><p>{charts.length ? 'Try another search or department filter.' : 'Add a clothing category, its available sizes, and the measurements used for matching.'}</p>{!charts.length && <button className="seller-primary-button compact" type="button" onClick={() => setEditing('new')}><FiPlus /> Create size chart</button>}</section>
      )}

      {editing && <SizeChartModal chart={editing === 'new' ? undefined : editing} categories={categories} onClose={() => setEditing(null)} onSaved={saveChart} />}
    </main>
  );
}

function SizeChartModal({ chart, categories, onClose, onSaved }: {
  chart?: SellerSizeChart;
  categories: SellerChartCategory[];
  onClose: () => void;
  onSaved: (chart: SellerSizeChart) => void;
}) {
  const initialDepartment = chart?.department || 'MEN';
  const initialCategory = chart?.mainCategory || categoryOptions[initialDepartment][0].value;
  const [department, setDepartment] = useState<Department>(initialDepartment);
  const [category, setCategory] = useState(chart?.customCategory?.id ?? initialCategory);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [publicCategoryName, setPublicCategoryName] = useState('');
  const [subcategory, setSubcategory] = useState(chart?.subcategory || '');
  const [unit, setUnit] = useState<Unit>('cm');
  const [basis, setBasis] = useState<'BODY' | 'GARMENT'>(chart?.measurementBasis || 'BODY');
  const [rows, setRows] = useState<FormRow[]>(chart?.sizes.map(size => ({ catalogId: size.catalogId, sizeLabel: size.sizeLabel, sizeSystem: size.sizeSystem || '', measurements: Object.fromEntries(Object.entries(size.measurements).map(([key, value]) => [key, String(value)])) })) || newRows());
  const [customMeasurements, setCustomMeasurements] = useState(chart?.customMeasurements ?? {});
  const [measurementName, setMeasurementName] = useState('');
  const [measurementNameError, setMeasurementNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const privateCategories = categories.filter(item => item.department === department);
  const selectedCategory = chart?.customCategory ?? privateCategories.find(item => item.id === category);
  const creatingCategory = category === NEW_CATEGORY;
  const isCustomCategory = creatingCategory || Boolean(selectedCategory);
  const spec = isCustomCategory
    ? { keys: [], primary: Object.keys(customMeasurements) }
    : specs[`${department}:${category}`] || { keys: chart?.measurementKeys || [], primary: chart?.primaryMeasurementKeys || [] };

  const measurementKeys = [...spec.keys, ...Object.keys(customMeasurements)];
  const canAddMeasurement = Object.keys(customMeasurements).length < 24 && Boolean(measurementName.trim());
  const labelFor = (key: string) => customMeasurements[key] ?? titleCase(key);
  const clearMeasurements = () => setRows(current => current.map(row => ({
    ...row,
    measurements: Object.fromEntries(Object.entries(row.measurements).filter(([key]) => key in customMeasurements)),
  })));

  const addMeasurement = () => {
    const label = measurementName.trim().replace(/\s+/g, ' ');
    if (!label) return;
    if (measurementKeys.some(key => labelFor(key).toLowerCase() === label.toLowerCase())) {
      setMeasurementNameError('This chart already has a measurement with that name.');
      return;
    }
    const standardKey = isCustomCategory ? getStandardMeasurementKey(label) : null;
    if (standardKey && standardKey in customMeasurements) {
      setMeasurementNameError('This chart already has that measurement type.');
      return;
    }
    const key = standardKey ?? `custom_${crypto.randomUUID().replaceAll('-', '')}`;
    setCustomMeasurements(current => ({ ...current, [key]: label }));
    setMeasurementName('');
    setMeasurementNameError('');
  };

  const removeMeasurement = (key: string) => {
    setCustomMeasurements(current => Object.fromEntries(Object.entries(current).filter(([id]) => id !== key)));
    setRows(current => current.map(row => ({
      ...row,
      measurements: Object.fromEntries(Object.entries(row.measurements).filter(([id]) => id !== key)),
    })));
  };
  const changeDepartment = (next: Department) => {
    setDepartment(next);
    setCategory(categoryOptions[next][0].value);
    if (isCustomCategory) {
      setCustomMeasurements({});
      setRows(current => current.map(row => ({ ...row, measurements: {} })));
    } else {
      clearMeasurements();
    }
  };
  const changeCategory = (next: string) => {
    const nextIsCustom = next === NEW_CATEGORY || privateCategories.some(item => item.id === next);
    if (nextIsCustom !== isCustomCategory) {
      setCustomMeasurements({});
      setRows(current => current.map(row => ({ ...row, measurements: {} })));
    } else {
      clearMeasurements();
    }
    setCategory(next);
  };
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    const factor = next === 'in' ? 1 / 2.54 : 2.54;
    setRows(current => current.map(row => ({ ...row, measurements: Object.fromEntries(Object.entries(row.measurements).map(([key, value]) => {
      const numeric = Number(value); return [key, Number.isFinite(numeric) && value !== '' ? String(Number((numeric * factor).toFixed(2))) : value];
    })) })));
    setUnit(next);
  };
  const updateRow = (index: number, changes: Partial<FormRow>) => setRows(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...changes } : row));
  const updateMeasurement = (rowIndex: number, key: string, value: string) => setRows(current => current.map((row, index) => index === rowIndex ? { ...row, measurements: { ...row.measurements, [key]: value } } : row));

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    if (creatingCategory && !newCategoryName.trim()) return setError('Enter a name for the new clothing category.');
    if (isCustomCategory && !measurementKeys.length) return setError('Add at least one measurement for this category.');
    if (!rows.length) return setError('Add at least one size row.');
    for (const row of rows) {
      if (!row.sizeLabel.trim()) return setError('Every row needs a size value.');
      if (isCustomCategory) {
        const missing = spec.primary.filter(key => !(Number(row.measurements[key]) > 0));
        if (missing.length) return setError(`Size ${displaySize(row)} needs ${missing.map(labelFor).join(', ')}.`);
      } else if (!spec.primary.some(key => Number(row.measurements[key]) > 0)) return setError(`Size ${displaySize(row)} needs a ${spec.primary.map(titleCase).join(' or ')} measurement.`);
    }
    const payload: SaveSellerSizeChart = {
      department, mainCategory: isCustomCategory ? undefined : category, subcategory: subcategory.trim(), unit, measurementBasis: basis,
      customCategoryId: chart ? undefined : selectedCategory?.id,
      newCategoryName: creatingCategory ? newCategoryName.trim() : undefined,
      publicCategoryName: creatingCategory ? publicCategoryName.trim() : undefined,
      customMeasurements,
      sizes: rows.map((row, index) => ({ catalogId: row.catalogId, sizeLabel: row.sizeLabel.trim(), sizeSystem: row.sizeSystem.trim().toUpperCase(), sizeKey: index + 1, measurements: Object.fromEntries(Object.entries(row.measurements).filter(([, value]) => value !== '' && Number(value) > 0).map(([key, value]) => [key, Number(value)])) })),
    };
    try {
      setSaving(true);
      onSaved(chart ? await updateSellerSizeChart(chart.id, payload) : await createSellerSizeChart(payload));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save size chart.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="seller-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="seller-modal seller-chart-modal" role="dialog" aria-modal="true" aria-labelledby="chart-modal-title">
        <header><div><p className="seller-kicker">{chart ? 'Update measurements' : 'Catalog measurements'}</p><h2 id="chart-modal-title">{chart ? `Edit ${chartCategoryLabel(chart)} chart` : 'Create size chart'}</h2></div><button type="button" onClick={onClose} aria-label="Close"><FiX /></button></header>
        <form onSubmit={submit}>
          <div className="seller-modal-scroll">
            <section className="seller-form-section"><div className="seller-section-heading"><h3>Chart details</h3><p>Define who and what this chart applies to.</p></div><div className="seller-form-grid">
              <label><span>Department</span><select value={department} onChange={event => changeDepartment(event.target.value as Department)} disabled={Boolean(chart)}>{(Object.keys(departmentLabels) as Department[]).map(value => <option value={value} key={value}>{departmentLabels[value]}</option>)}</select></label>
              <label>
                <span>Clothing category</span>
                {chart ? <input value={chartCategoryLabel(chart)} disabled /> : (
                  <select value={category} onChange={event => changeCategory(event.target.value)}>
                    {categoryOptions[department].map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
                    {privateCategories.length > 0 && <optgroup label="Your categories">
                      {privateCategories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
                    </optgroup>}
                    <option value={NEW_CATEGORY}>+ Create new category</option>
                  </select>
                )}
              </label>
              {creatingCategory && <>
                <label>
                  <span>New category name</span>
                  <input value={newCategoryName} maxLength={80} onChange={event => setNewCategoryName(event.target.value)} placeholder="e.g. Oversized tees" required />
                </label>
                <label>
                  <span>Customer-facing garment name</span>
                  <input value={publicCategoryName} maxLength={300} onChange={event => setPublicCategoryName(event.target.value)} placeholder="e.g. Polo shirt" required />
                </label>
                <p className="seller-grid-wide seller-size-system-help">Customers see the garment name. Add the measurements this category needs below.</p>
              </>}
              <label>
                <span>Fit / product line <small>Shown to customers</small></span>
                <input
                  value={subcategory}
                  onChange={event => setSubcategory(event.target.value)}
                  maxLength={300}
                  placeholder="e.g. Slim fit, Formal, Core line"
                />
              </label>
              <label><span>Input unit</span><select value={unit} onChange={event => changeUnit(event.target.value as Unit)}><option value="cm">Centimetres (cm)</option><option value="in">Inches (in)</option></select></label>
              <label className="seller-grid-wide"><span>Measurement basis</span><div className="seller-segmented"><button type="button" className={basis === 'BODY' ? 'active' : ''} onClick={() => setBasis('BODY')}><strong>Body measurements</strong><small>Chart describes the wearer</small></button><button type="button" className={basis === 'GARMENT' ? 'active' : ''} onClick={() => setBasis('GARMENT')}><strong>Garment measurements</strong><small>Chart includes clothing ease</small></button></div></label>
            </div></section>

            <section className="seller-form-section"><div className="seller-section-heading chart"><div><h3>Size measurements</h3><p>Enter values in {unit === 'cm' ? 'centimetres' : 'inches'}. They will be stored in centimetres.</p></div><button type="button" className="seller-secondary-button small" onClick={() => setRows(current => [...current, { sizeLabel: '', sizeSystem: current[current.length - 1]?.sizeSystem || '', measurements: {} }])}><FiPlus /> Add size</button></div>
              <p className="seller-size-system-help" id="size-system-help">Choose or type a size system, then enter the size value, e.g. UK + 10 or EU + 38. Leave the system blank for S, M, L. Customers will see the full label.</p>
              <datalist id="seller-size-systems">{sizeSystems.map(system => <option value={system} key={system} />)}</datalist>
              <div className="seller-custom-measurements">
                <label>
                  <span>{isCustomCategory ? 'Measurement name' : 'Custom measurement name'}</span>
                  <input value={measurementName} maxLength={60} placeholder={isCustomCategory ? "e.g. Chest" : "e.g. Armhole"} onChange={event => {
                    setMeasurementName(event.target.value);
                    setMeasurementNameError('');
                  }} onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      if (canAddMeasurement) addMeasurement();
                    }
                  }} />
                </label>
                <button type="button" className="seller-secondary-button small" onClick={addMeasurement} disabled={!canAddMeasurement}><FiPlus /> Add measurement</button>
                {measurementNameError && <p className="seller-form-error" role="alert">{measurementNameError}</p>}
              </div>
              {Object.keys(customMeasurements).length > 0 && (
                <div className="seller-custom-measurement-list" aria-label="Custom measurements">
                  {Object.entries(customMeasurements).map(([key, label]) => (
                    <button type="button" className="seller-secondary-button small" key={key} onClick={() => removeMeasurement(key)} aria-label={`Remove ${label} measurement`}>{label}<FiX /></button>
                  ))}
                </div>
              )}
              <div className="seller-size-table-wrap">
                <table className="seller-size-table">
                  <thead><tr><th scope="col">Size system<small>Optional</small></th><th scope="col">Size value</th>{measurementKeys.map(key => <th scope="col" key={key}>{labelFor(key)} {spec.primary.includes(key) && <b>*</b>}<small>{unit}</small></th>)}<th aria-label="Actions" /></tr></thead>
                  <tbody>{rows.map((row, rowIndex) => (
                    <tr key={`${row.catalogId || 'new'}-${rowIndex}`}>
                      <td><input list="seller-size-systems" value={row.sizeSystem} maxLength={20} onChange={event => updateRow(rowIndex, { sizeSystem: event.target.value.toUpperCase() })} placeholder="UK, US, EU…" aria-label={`Size system for row ${rowIndex + 1}`} aria-describedby="size-system-help" /></td>
                      <td><input value={row.sizeLabel} maxLength={80} onChange={event => updateRow(rowIndex, { sizeLabel: event.target.value })} placeholder="e.g. 10 or M" aria-label={`Size value for row ${rowIndex + 1}`} required /></td>
                      {measurementKeys.map(key => <td key={key}><input type="number" min="0" step="0.01" value={row.measurements[key] || ''} onChange={event => updateMeasurement(rowIndex, key, event.target.value)} placeholder="—" aria-label={`${labelFor(key)} in ${unit} for row ${rowIndex + 1}`} /></td>)}
                      <td><button type="button" className="seller-remove-row" onClick={() => setRows(current => current.filter((_, index) => index !== rowIndex))} disabled={rows.length === 1} aria-label={`Remove size row ${rowIndex + 1}`} title="Remove size"><FiTrash2 /></button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="seller-table-note"><b>*</b> {isCustomCategory ? 'Every size needs a value for each measurement you add.' : 'Primary measurement required for every size. Custom measurements are optional and do not affect customer recommendations.'}</p>
            </section>
            {error && <div className="seller-form-error">{error}</div>}
          </div>
          <footer><button type="button" className="seller-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="seller-primary-button compact" disabled={saving}>{saving ? 'Saving chart…' : chart ? 'Save chart changes' : 'Publish size chart'}</button></footer>
        </form>
      </section>
    </div>
  );
}
