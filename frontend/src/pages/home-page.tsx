import { useMemo, useState } from 'react';
import { FiArrowLeft, FiArrowRight, FiSearch, FiX } from 'react-icons/fi';
import { PiRuler } from 'react-icons/pi';
import { Link, useSearchParams } from 'react-router-dom';

import { BrandCard } from '@/components/brand-card';
import { CategoryTile, DepartmentPicker, Garment, LoadState } from '@/components/finder-ui';
import { useAuth } from '@/context/auth-context';
import { CLOTHING_OPTIONS_BY_GENDER, isCustomClothingChoice, normalizeClothingChoice, normalizeGender } from '@/lib/measurement';
import { categoryProfile, filterBrands, finderBrands, type FinderBrand } from '@/lib/size-finder';
import { useRecommendationData } from '@/lib/use-recommendation-data';

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="fit-search" role="search">
    <FiSearch aria-hidden="true" />
    <input type="search" value={value} onChange={event => onChange(event.target.value)}
      aria-label="Search brands, products or categories" placeholder="Search brands or products" />
    {value && <button aria-label="Clear search" onClick={() => onChange('')}><FiX /></button>}
  </div>;
}

function FinderBrandCard({ brand, search }: { brand: FinderBrand; search: URLSearchParams }) {
  const galleryParams = new URLSearchParams(search);
  galleryParams.set('brand', brand.id);
  return <BrandCard name={brand.brand} imageUrl={brand.imageUrl}
    to={{ pathname: '/app/home/brand', search: galleryParams.toString() }} />;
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
    const matchingBrands = new Map<string, FinderBrand>();
    if (searching) {
      for (const { brands } of categories) {
        for (const brand of filterBrands(brands, '', search)) {
          if (!matchingBrands.has(brand.id)) matchingBrands.set(brand.id, brand);
        }
      }
    }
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
      {!loading && !error && matchingBrands.size > 0 && <section aria-labelledby="brand-search-heading" className="fit-brand-search">
        <h2 className="fit-title" id="brand-search-heading">Matching brands</h2>
        <div className="fit-brands">
          {[...matchingBrands.values()].map(brand => <FinderBrandCard key={brand.id} brand={brand} search={back} />)}
        </div>
      </section>}
      <section aria-labelledby="categories-heading">
        <div className="fit-row fit-browse">
          <h2 className="fit-title" id="categories-heading">{searching ? 'Matching categories' : 'Browse by category'}</h2>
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
        {matches.map(brand => <FinderBrandCard key={`${current.choice}-${brand.id}`} brand={brand} search={params} />)}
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
