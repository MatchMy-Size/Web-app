import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FiArchive, FiEdit3, FiGrid, FiPlus, FiSearch, FiSliders, FiTrash2, FiX } from 'react-icons/fi';

import {
  archiveSellerSizeChart,
  createSellerSizeChart,
  getSellerSizeCharts,
  updateSellerSizeChart,
  type SaveSellerSizeChart,
  type SellerSizeChart,
  type SellerDepartment as Department,
} from '@/lib/seller-api';
import {
  CLOTHING_OPTIONS_BY_GENDER,
  DEFAULT_MEASUREMENT_LABELS,
  GARMENT_CATEGORIES,
  defaultCategoryMeasurements,
  isCustomClothingChoice,
  isFitMeasurement,
  normalizeClothingChoice,
  type MeasurementFieldKey,
  type StandardClothingChoice,
} from '@/lib/measurement';
import '@/seller-portal.css';

type Unit = 'cm' | 'in';
type ProductRow = { id: string; name: string; imageUrl: string; productUrl: string };
type FormRow = { catalogId?: string; sizeLabel: string; sizeSystem: string; measurements: Record<string, string> };

const sizeSystems = ['UK', 'US', 'EU', 'AU', 'JP', 'CN', 'IT', 'FR', 'DE'];
const maxProductNames = 12;
const displaySize = (size: { sizeLabel: string; sizeSystem?: string | null }) =>
  [size.sizeSystem, size.sizeLabel].filter(Boolean).join(' ');

const departmentLabels: Record<Department, string> = { MEN: 'Men', WOMEN: 'Women', CHILDREN: 'Children', UNISEX: 'Unisex' };
type ProductDepartment = 'MEN' | 'WOMEN';
const departments: ProductDepartment[] = ['WOMEN', 'MEN'];
const allMeasurementKeys = Object.keys(DEFAULT_MEASUREMENT_LABELS) as MeasurementFieldKey[];
const categoryOptions = (department: ProductDepartment) => CLOTHING_OPTIONS_BY_GENDER[department === 'WOMEN' ? 'women' : 'men'];
const defaults = (department: ProductDepartment, category: StandardClothingChoice) =>
  defaultCategoryMeasurements(department === 'WOMEN' ? 'women' : 'men', category);
const isStandardKey = (key: string): key is MeasurementFieldKey => Object.hasOwn(DEFAULT_MEASUREMENT_LABELS, key);

const titleCase = (value: string) => value.replace(/([A-Z])/g, ' $1').replace(/^./, letter => letter.toUpperCase());
const chartCategoryLabel = (chart: SellerSizeChart) => {
  const category = normalizeClothingChoice(chart.mainCategory);
  return chart.customCategory?.name ?? (category && !isCustomClothingChoice(category) ? GARMENT_CATEGORIES[category] : titleCase(chart.mainCategory));
};
const chartProductNames = (chart: SellerSizeChart) =>
  chart.productNames?.length ? chart.productNames : [chart.productName || chartCategoryLabel(chart)];
const newRows = (): FormRow[] => ['S', 'M', 'L', 'XL'].map(sizeLabel => ({ sizeLabel, sizeSystem: '', measurements: {} }));

export function SellerCategoriesPage() {
  const [charts, setCharts] = useState<SellerSizeChart[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'ALL' | Department>('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SellerSizeChart | 'new' | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      setCharts(await getSellerSizeCharts());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load size charts.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => charts.filter(chart => {
    const departmentMatch = filter === 'ALL' || chart.department === filter;
    const query = search.trim().toLowerCase();
    const searchable = [chart.brandName, ...chartProductNames(chart), chartCategoryLabel(chart), ...(chart.searchTags ?? [])];
    return departmentMatch && (!query || searchable.join(' ').toLowerCase().includes(query));
  }), [charts, filter, search]);

  const saveChart = (saved: SellerSizeChart) => {
    setCharts(current => editing === 'new' ? [...current, saved] : current.map(item => item.id === saved.id ? saved : item));
    setEditing(null);
  };

  const archive = async (chart: SellerSizeChart) => {
    if (!window.confirm(`Archive the size chart for ${chartProductNames(chart).join(', ')}? It will stop appearing in customer recommendations.`)) return;
    try { await archiveSellerSizeChart(chart.id); setCharts(current => current.filter(item => item.id !== chart.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not archive size chart.'); }
  };

  return (
    <main className="seller-page">
      <header className="seller-page-header">
        <div><p className="seller-kicker">Catalog measurements</p><h1>Size chart <em>management.</em></h1><p>Add products under a clothing category and publish their size charts.</p></div>
        <button className="seller-primary-button compact" type="button" onClick={() => setEditing('new')}><FiPlus /> Add new chart</button>
      </header>

      <section className="seller-toolbar">
        <div className="seller-filter-tabs">
          {(['ALL', ...departments] as const).map(value => <button key={value} type="button" className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{value === 'ALL' ? 'All' : departmentLabels[value]} <span>{value === 'ALL' ? charts.length : charts.filter(chart => chart.department === value).length}</span></button>)}
        </div>
        <label className="seller-search"><FiSearch /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search charts…" /></label>
      </section>

      {error && <div className="seller-form-error seller-page-error">{error}</div>}
      {loading ? <div className="seller-loading"><span /><p>Loading size charts…</p></div> : filtered.length ? (
        <section className="seller-chart-grid">
          {filtered.map(chart => {
            const [firstName, ...otherNames] = chartProductNames(chart);
            return (
              <article className="seller-chart-card" key={chart.id}>
                <div className="seller-chart-card-top"><span className="seller-chart-icon"><FiSliders /></span><span className="seller-chart-department">{departmentLabels[chart.department]}</span></div>
                <div className="seller-chart-names">
                  <p className="seller-kicker">{chart.brandName}</p>
                  <h2>{firstName}</h2>
                  {otherNames.length > 0 && <p>{otherNames.join(' · ')}</p>}
                  <p>{chartCategoryLabel(chart)} · {chart.measurementBasis === 'GARMENT' ? 'Garment measurements' : 'Body measurements'}</p>
                </div>
                <div className="seller-size-pills">{chart.sizes.map(size => <span key={size.catalogId || displaySize(size)}>{displaySize(size)}</span>)}</div>
                <div className="seller-chart-measures">{chart.measurementKeys.filter(key => !chart.customMeasurements?.[key]).map(key => <span key={key}>{titleCase(key)}</span>)}{Object.entries(chart.customMeasurements ?? {}).map(([key, label]) => <span key={key}>{label}</span>)}</div>
                <footer><span>{chart.sizes.length} size{chart.sizes.length === 1 ? '' : 's'} · Stored in cm</span><div><button type="button" onClick={() => setEditing(chart)} title="Edit chart"><FiEdit3 /></button><button className="danger" type="button" onClick={() => void archive(chart)} title="Archive chart"><FiArchive /></button></div></footer>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="seller-empty"><span><FiGrid /></span><h2>{charts.length ? 'No matching charts' : 'Create your first size chart'}</h2><p>{charts.length ? 'Try another search or department filter.' : 'Choose a category, name your product, and enter its size measurements.'}</p>{!charts.length && <button className="seller-primary-button compact" type="button" onClick={() => setEditing('new')}><FiPlus /> Create size chart</button>}</section>
      )}

      {editing && <SizeChartModal chart={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={saveChart} />}
    </main>
  );
}

function SizeChartModal({ chart, onClose, onSaved }: {
  chart?: SellerSizeChart;
  onClose: () => void;
  onSaved: (chart: SellerSizeChart) => void;
}) {
  const initialDepartment: ProductDepartment = chart?.department === 'MEN' ? 'MEN' : 'WOMEN';
  const oldCategory = normalizeClothingChoice(chart?.mainCategory);
  const initialCategory = oldCategory && !isCustomClothingChoice(oldCategory) && categoryOptions(initialDepartment).some(option => option.key === oldCategory)
    ? oldCategory : 'tops';
  const initialKeys = chart?.measurementKeys.filter(isStandardKey) ?? [];
  const measurementDefaults = initialKeys.some(isFitMeasurement) ? initialKeys : defaults(initialDepartment, initialCategory);
  const [department, setDepartment] = useState<ProductDepartment>(initialDepartment);
  const [category, setCategory] = useState<StandardClothingChoice>(initialCategory);
  const [productRows, setProductRows] = useState<ProductRow[]>(() =>
    (chart ? chartProductNames(chart) : ['']).map((name, index) => ({
      id: `saved-${index}`, name,
      imageUrl: chart?.productDetails?.[name]?.imageUrl ?? '',
      productUrl: chart?.productDetails?.[name]?.productUrl ?? '',
    })),
  );
  const [tags, setTags] = useState((chart?.searchTags ?? []).join(', '));
  const [standardKeys, setStandardKeys] = useState<MeasurementFieldKey[]>(measurementDefaults);
  const [primaryKey, setPrimaryKey] = useState(measurementDefaults.find(key => isFitMeasurement(key) && chart?.primaryMeasurementKeys.includes(key)) ?? measurementDefaults.find(isFitMeasurement)!);
  const [unit, setUnit] = useState<Unit>('cm');
  const [basis, setBasis] = useState<'BODY' | 'GARMENT'>(chart?.measurementBasis || 'BODY');
  const [rows, setRows] = useState<FormRow[]>(chart?.sizes.map(size => ({ catalogId: size.catalogId, sizeLabel: size.sizeLabel, sizeSystem: size.sizeSystem || '', measurements: Object.fromEntries(Object.entries(size.measurements).map(([key, value]) => [key, String(value)])) })) || newRows());
  const [customMeasurements, setCustomMeasurements] = useState(
    Object.fromEntries(Object.entries(chart?.customMeasurements ?? {}).filter(([key]) => key.startsWith('custom_'))),
  );
  const [measurementName, setMeasurementName] = useState('');
  const [measurementNameError, setMeasurementNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const measurementKeys = [...standardKeys, ...Object.keys(customMeasurements)];
  const canAddMeasurement = Object.keys(customMeasurements).length < 24 && Boolean(measurementName.trim());
  const labelFor = (key: string) => customMeasurements[key] ?? (isStandardKey(key) ? DEFAULT_MEASUREMENT_LABELS[key] : titleCase(key));

  const setMeasurementFields = (keys: MeasurementFieldKey[], primary: MeasurementFieldKey) => {
    setStandardKeys(keys);
    setPrimaryKey(primary);
    setRows(current => current.map(row => ({
      ...row,
      measurements: Object.fromEntries(Object.entries(row.measurements).filter(([key]) => key in customMeasurements || (isStandardKey(key) && keys.includes(key)))),
    })));
  };

  const addMeasurement = () => {
    const label = measurementName.trim().replace(/\s+/g, ' ');
    if (!label) return;
    if (measurementKeys.some(key => labelFor(key).toLowerCase() === label.toLowerCase())) {
      setMeasurementNameError('This chart already has a measurement with that name.');
      return;
    }
    const key = `custom_${crypto.randomUUID().replaceAll('-', '')}`;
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
  const changeDepartment = (next: ProductDepartment) => {
    setDepartment(next);
    const nextCategory = categoryOptions(next).some(option => option.key === category) ? category : 'tops';
    setCategory(nextCategory);
    const keys = defaults(next, nextCategory);
    setMeasurementFields(keys, keys[0]);
  };

  const changeCategory = (next: StandardClothingChoice) => {
    setCategory(next);
    const keys = defaults(department, next);
    setMeasurementFields(keys, keys[0]);
  };

  const toggleMeasurement = (key: MeasurementFieldKey) => {
    const next = standardKeys.includes(key) ? standardKeys.filter(item => item !== key) : [...standardKeys, key];
    const nextPrimary = next.includes(primaryKey) ? primaryKey : next.find(isFitMeasurement);
    if (nextPrimary) setMeasurementFields(next, nextPrimary);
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

  const updateProduct = (id: string, changes: Partial<Omit<ProductRow, 'id'>>) =>
    setProductRows(current => current.map(row => row.id === id ? { ...row, ...changes } : row));

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    const productNames = productRows.map(row => row.name.trim());
    if (productNames.some(name => !name)) return setError('Enter a name for each product.');
    const nameKeys = productNames.map(name => name.toLowerCase().replace(/\s+/g, ' '));
    if (new Set(nameKeys).size !== nameKeys.length) return setError('Each product on this chart needs a unique name.');
    const searchTags = [...new Map(tags.split(',').map(tag => tag.trim()).filter(Boolean)
      .map(tag => [tag.toLowerCase(), tag])).values()];
    if (searchTags.length > 12 || searchTags.some(tag => tag.length > 60)) return setError('Use up to 12 search tags with at most 60 characters each.');
    if (!rows.length) return setError('Add at least one size row.');
    for (const row of rows) {
      if (!row.sizeLabel.trim()) return setError('Every row needs a size value.');
      if (!(Number(row.measurements[primaryKey]) > 0)) return setError(`Size ${displaySize(row)} needs a ${labelFor(primaryKey)} measurement.`);
    }
    const productDetails = Object.fromEntries(productRows.map(row => [row.name.trim(), {
      imageUrl: row.imageUrl.trim(), productUrl: row.productUrl.trim(),
    }]));
    const payload: SaveSellerSizeChart = {
      department, mainCategory: category, productNames, productDetails, searchTags,
      measurementKeys: standardKeys, primaryMeasurementKey: primaryKey,
      unit, measurementBasis: basis, customMeasurements,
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
              <label><span>Department</span><select value={department} onChange={event => changeDepartment(event.target.value as ProductDepartment)}>{departments.map(value => <option value={value} key={value}>{departmentLabels[value]}</option>)}</select></label>
              <label>
                <span>Clothing category</span>
                <select value={category} onChange={event => changeCategory(event.target.value as StandardClothingChoice)}>
                  {categoryOptions(department).map(option => <option value={option.key} key={option.key}>{option.label}</option>)}
                </select>
              </label>
              <fieldset className="seller-product-names seller-grid-wide">
                <legend>Products</legend>
                <p>All products listed here share this size chart.</p>
                {productRows.map((row, index) => (
                  <div key={row.id} className="seller-product-entry">
                    <div className="seller-product-row">
                      <input
                        aria-label={`Product name ${index + 1}`}
                        value={row.name}
                        onChange={event => updateProduct(row.id, { name: event.target.value })}
                        placeholder={index === 0 ? 'e.g. Classic Oxford Shirt' : 'Another product name'}
                        maxLength={160}
                        autoFocus={row.id.startsWith('new-')}
                        required
                      />
                      {productRows.length > 1 && (
                        <button type="button" className="seller-secondary-button small" aria-label={`Remove product ${index + 1}`}
                          onClick={() => setProductRows(current => current.filter(item => item.id !== row.id))}>
                          <FiTrash2 />
                        </button>
                      )}
                    </div>
                    <div className="seller-product-links">
                      <label>
                        <span>Photo URL <small>Optional</small></span>
                        <input type="url" value={row.imageUrl} maxLength={1000}
                          onChange={event => updateProduct(row.id, { imageUrl: event.target.value })} />
                      </label>
                      <label>
                        <span>Store URL <small>Optional</small></span>
                        <input type="url" value={row.productUrl} maxLength={1000}
                          onChange={event => updateProduct(row.id, { productUrl: event.target.value })} />
                      </label>
                    </div>
                  </div>
                ))}
                {productRows.length < maxProductNames && (
                  <button type="button" className="seller-secondary-button small" onClick={() => {
                    const id = `new-${crypto.randomUUID()}`;
                    setProductRows(current => [...current, { id, name: '', imageUrl: '', productUrl: '' }]);
                  }}><FiPlus /> Add product</button>
                )}
              </fieldset>
              <label><span>Search tags <small>Optional</small></span><input value={tags} onChange={event => setTags(event.target.value)} maxLength={731} placeholder="e.g. cotton, office, long sleeve" /><small>Separate tags with commas.</small></label>
              <label><span>Input unit</span><select value={unit} onChange={event => changeUnit(event.target.value as Unit)}><option value="cm">Centimetres (cm)</option><option value="in">Inches (in)</option></select></label>
              <label className="seller-grid-wide"><span>Measurement basis</span><div className="seller-segmented"><button type="button" className={basis === 'BODY' ? 'active' : ''} onClick={() => setBasis('BODY')}><strong>Body measurements</strong><small>Chart describes the wearer</small></button><button type="button" className={basis === 'GARMENT' ? 'active' : ''} onClick={() => setBasis('GARMENT')}><strong>Garment measurements</strong><small>Chart includes clothing ease</small></button></div></label>
            </div></section>

            <section className="seller-form-section"><div className="seller-section-heading chart"><div><h3>Size measurements</h3><p>Enter values in {unit === 'cm' ? 'centimetres' : 'inches'}. They will be stored in centimetres.</p></div><button type="button" className="seller-secondary-button small" onClick={() => setRows(current => [...current, { sizeLabel: '', sizeSystem: current[current.length - 1]?.sizeSystem || '', measurements: {} }])}><FiPlus /> Add size</button></div>
              <p className="seller-size-system-help" id="size-system-help">Choose or type a size system, then enter the size value, e.g. UK + 10 or EU + 38. Leave the system blank for S, M, L. Customers will see the full label.</p>
              <datalist id="seller-size-systems">{sizeSystems.map(system => <option value={system} key={system} />)}</datalist>
              <fieldset className="seller-measurement-options">
                <legend>Measurements for this chart</legend>
                <div>
                  {allMeasurementKeys.map(key => (
                    <label key={key}><input type="checkbox" checked={standardKeys.includes(key)} onChange={() => toggleMeasurement(key)} disabled={isFitMeasurement(key) && standardKeys.includes(key) && standardKeys.filter(isFitMeasurement).length === 1} />{labelFor(key)}</label>
                  ))}
                </div>
                <label className="seller-primary-measurement"><span>Required measurement</span>
                  <select value={primaryKey} onChange={event => setPrimaryKey(event.target.value as MeasurementFieldKey)}>
                    {standardKeys.filter(isFitMeasurement).map(key => <option key={key} value={key}>{labelFor(key)}</option>)}
                  </select>
                </label>
              </fieldset>
              <div className="seller-custom-measurements">
                <label>
                  <span>Custom measurement name</span>
                  <input value={measurementName} maxLength={60} placeholder="e.g. Armhole" onChange={event => {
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
                  <thead><tr><th scope="col">Size system<small>Optional</small></th><th scope="col">Size value</th>{measurementKeys.map(key => <th scope="col" key={key}>{labelFor(key)} {key === primaryKey && <b>*</b>}<small>{unit}</small></th>)}<th aria-label="Actions" /></tr></thead>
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
              <p className="seller-table-note"><b>*</b> The primary measurement is required for every size. Custom measurements are optional.</p>
            </section>
            {error && <div className="seller-form-error">{error}</div>}
          </div>
          <footer><button type="button" className="seller-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="seller-primary-button compact" disabled={saving}>{saving ? 'Saving chart…' : chart ? 'Save chart changes' : 'Publish size chart'}</button></footer>
        </form>
      </section>
    </div>
  );
}
