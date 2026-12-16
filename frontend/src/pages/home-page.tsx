import { useMemo, useState } from 'react';
import { FiArrowLeft, FiArrowRight, FiChevronDown, FiSearch, FiX } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';
import { Link, useSearchParams } from 'react-router-dom';

import { CategoryTile, DepartmentPicker, Garment, LoadState } from '@/components/finder-ui';
import { SizeDetails } from '@/components/size-details';
import { useAuth } from '@/context/auth-context';
import { CLOTHING_OPTIONS_BY_GENDER, isCustomClothingChoice, normalizeClothingChoice, normalizeGender } from '@/lib/measurement';
import { categoryProfile, chartFields, filterBrands, finderBrands, type FinderBrand, type FinderCategory } from '@/lib/size-finder';
import { useRecommendationData } from '@/lib/use-recommendation-data';

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="fit-search" role="search">
    <FiSearch aria-hidden="true" />
    <input type="search" value={value} onChange={event => onChange(event.target.value)}
      aria-label="Search brands, products or categories" placeholder="Search brands or products" />
    {value && <button aria-label="Clear search" onClick={() => onChange('')}><FiX /></button>}
  </div>;
}

function BrandCard({ brand, category }: { brand: FinderBrand; category: FinderCategory }) {
  const [selected, setSelected] = useState('');
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const multiple = brand.fits.length > 1;
  const fit = multiple ? brand.fits.find(f => f.id === selected) : brand.fits[0];
  const size = fit?.recommendation?.recommendedSize;
  const fields = fit ? chartFields(fit.rows, category.template) : [];
  const missing = fields.filter(field => field.isPrimary && !category.measurements[field.key]);

  return <article className="fit-brand">
    <div className="fit-identity">
      <div className="fit-brand-image">{brand.imageUrl && !failed ?
        <img src={brand.imageUrl} alt="" onError={() => setFailed(true)} /> : brand.brand.slice(0, 1)}</div>
      <h2>{brand.brand}</h2>
    </div>
    {multiple ?
      <div className="fit-select">
        <select aria-label={`Choose a product from ${brand.brand}`} value={fit?.id ?? ''}
          onChange={event => setSelected(event.target.value)}>
          <option value="">Choose a product</option>
          {brand.fits.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        <FiChevronDown />
      </div> : <p className="fit-product">{fit?.label}</p>}
    {!fit && <p className="fit-prompt">Select a product to check its size chart.</p>}
    {fit && <div className="fit-result" aria-live="polite">
      {size ? <>
        <div><span>Recommended size</span><strong>{size}</strong></div>
        <button className="fit-text" onClick={() => setOpen(true)}>Why this size?</button>
      </> : missing.length ?
        <button className="fit-button" onClick={() => setOpen(true)}>
          {missing.length > 1 ? 'Add measurements' : `Add ${missing[0].label.toLowerCase()}`} <FiArrowRight />
        </button> :
        <><span>No reliable match</span><button className="fit-text" onClick={() => setOpen(true)}>View chart</button></>}
    </div>}
    {fit && open && <SizeDetails key={fit.id} brand={brand} category={category} fit={fit}
      fields={fields} onClose={() => setOpen(false)} />}
  </article>;
}

export function HomePage() {
  const { user } = useAuth();
  const { measurementProfiles, brandRows, sellers, normalizedGender, loading, error } = useRecommendationData(user?.uid);
  const [params, setParams] = useSearchParams();
  const [savedOnly, setSavedOnly] = useState(false);
  const storedGender = normalizeGender(normalizedGender);
  const gender = storedGender ?? normalizeGender(params.get('department')) ?? 'women';
  const requested = normalizeClothingChoice(params.get('choice'));
  const choice = CLOTHING_OPTIONS_BY_GENDER[gender].find(item => item.key === requested)?.key;
  const search = params.get('q') ?? '';
  const searching = !!search.trim();
  const categories = useMemo(() => CLOTHING_OPTIONS_BY_GENDER[gender].flatMap(option => {
    if (isCustomClothingChoice(option.key)) return [];
    const category = categoryProfile(gender, option.key, measurementProfiles, brandRows);
    const brands = choice === option.key || (!choice && searching) ? finderBrands(category, brandRows, sellers) : [];
    return [{ choice: option.key, category, brands }];
  }), [gender, choice, searching, measurementProfiles, brandRows, sellers]);

  const current = categories.find(item => item.choice === choice);
  const hasSaved = categories.some(item => Object.keys(item.category.stored).length > 0);
  const updateSearch = (q: string) => {
    setSavedOnly(false);
    const next = new URLSearchParams(params);
    if (q) next.set('q', q);
    else next.delete('q');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const box = <SearchBox value={search} onChange={updateSearch} />;
  const back = new URLSearchParams(params);
  back.delete('choice');
  if (!current) {
    const visible = categories.flatMap(item => {
      const { category, brands } = item;
      const saved = Object.keys(category.stored).length > 0;
      if (!searching && savedOnly && !saved) return [];
      const matches = filterBrands(brands, category.template.label, search);
      const labelMatch = category.template.label.toLowerCase().includes(search.trim().toLowerCase());
      if (searching && !matches.length && !labelMatch) return [];
      return [{ ...item, saved, count: matches.length }];
    });

    return <main className="fit-width fit-home">
      <section className="fit-hero">
        <div className="fit-hero-copy">
          <h1>Find my <em>size</em></h1>
          <p>Get a size recommendation based on your measurements and each brand’s size chart.</p>
          {box}
        </div>
      </section>
      <section aria-labelledby="categories-heading">
        <div className="fit-row fit-browse">
          <h2 className="fit-title" id="categories-heading">{searching ? 'Search results' : 'Browse by category'}</h2>
          {!storedGender && !loading ?
            <DepartmentPicker gender={gender} onChange={department => setParams({ department, q: search })} /> :
            hasSaved && !searching ? <div role="group" aria-label="Categories" className="fit-toggle">
              <button aria-pressed={!savedOnly} onClick={() => setSavedOnly(false)}>All</button>
              <button aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>Saved</button>
            </div> : null}
        </div>
        {loading || error ? <LoadState error={error} /> : visible.length ?
          <div className="fit-categories">
            {visible.map(item => {
              const next = new URLSearchParams(params);
              next.set('choice', item.choice);
              return <CategoryTile key={item.choice} choice={item.choice} gender={gender} to={`/app/home?${next}`}
                saved={item.saved} subtitle={searching ? `${item.count} matching brand${item.count === 1 ? '' : 's'}` : undefined} />;
            })}
          </div> :
          <div className="fit-empty" role="status">
            <p>{searching ? 'No matches. Try a different brand or product.' : 'No saved categories yet.'}</p>
            <button className="fit-text" onClick={() => { updateSearch(''); setSavedOnly(false); }}>Show all categories</button>
          </div>}
      </section>
    </main>;
  }

  const { category, brands } = current;
  const matches = filterBrands(brands, category.template.label, search);
  return <main className="fit-width fit-page">
    <Link className="fit-back" to={{ pathname: '/app/home', search: back.toString() }}><FiArrowLeft /> All categories</Link>
    <div className="fit-row fit-category-head">
      <div className="fit-identity">
        <Garment choice={current.choice} gender={gender} />
        <div>
          <p className="fit-kicker">{gender === 'women' ? 'Women' : 'Men'}</p>
          <h1 className="fit-title">{category.template.label}</h1>
        </div>
      </div>
      {box}
    </div>
    {loading || error ? <LoadState error={error} /> : <>
      <div className="fit-row fit-section-head">
        <h2>Brands <span>({matches.length})</span></h2>
        <Link className="fit-text" state={{ finder: params.toString() }}
          to={`/app/add-preference?choice=${current.choice}&department=${gender}`}>
          <PiRuler />{category.saved ? 'Edit measurements' : 'Add measurements'}
        </Link>
      </div>
      {matches.length ? <div className="fit-brands">
        {matches.map(brand => <BrandCard key={`${current.choice}-${brand.id}`} brand={brand} category={category} />)}
      </div> :
        <div className="fit-empty" role="status">
          {brands.length ? <>
            <p>No products matched your search.</p>
            <button className="fit-text" onClick={() => updateSearch('')}>Clear search</button>
          </> : <>
            <p>No brands have published size charts in this category yet.</p>
            <Link className="fit-button" to="/app/home">Browse other categories <FiArrowRight /></Link>
          </>}
        </div>}
    </>}
  </main>;
}
