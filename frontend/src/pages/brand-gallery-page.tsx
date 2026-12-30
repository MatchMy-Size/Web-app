import { useMemo, useState } from 'react';
import { FiArrowLeft, FiArrowUpRight } from 'react-icons/fi';
import { Link, useSearchParams } from 'react-router-dom';

import { DepartmentPicker, Garment, LoadState } from '@/components/finder-ui';
import { SizeDetails, SizeResult } from '@/components/size-details';
import { useAuth } from '@/context/auth-context';
import { getBrandLogo } from '@/lib/brand-logos';
import { CLOTHING_OPTIONS_BY_GENDER, isCustomClothingChoice, normalizeClothingChoice, normalizeGender } from '@/lib/measurement';
import { categoryProfile, chartFields, finderBrands, type FinderBrand, type FinderCategory } from '@/lib/size-finder';
import type { BrandFitOption } from '@/lib/size-recommendation';
import { useRecommendationData } from '@/lib/use-recommendation-data';

function webUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function ProductPhoto({ src, name, category }: { src: string | null; name: string; category: FinderCategory }) {
  const [failed, setFailed] = useState(false);
  const { choice, gender } = category.template;
  return <div className="fit-gallery-image">
    {src && !failed
      ? <img src={src} alt={name} loading="lazy" onError={() => setFailed(true)} />
      : !isCustomClothingChoice(choice) && <Garment choice={choice} gender={gender} />}
  </div>;
}

function GalleryProduct({ brand, category, fit, name, label, grouped }: {
  brand: FinderBrand;
  category: FinderCategory;
  fit: BrandFitOption;
  name: string;
  label: string;
  grouped: boolean;
}) {
  const [open, setOpen] = useState(false);
  const details = Object.hasOwn(fit.rows[0]?.productDetails ?? {}, name)
    ? fit.rows[0].productDetails?.[name] : undefined;
  const imageUrl = webUrl(details?.imageUrl);
  const storeUrl = webUrl(details?.productUrl);
  const fields = chartFields(fit.rows, category.template);
  const Title = grouped ? 'h3' : 'h2';

  return <article className="fit-gallery-product">
    <ProductPhoto key={imageUrl} src={imageUrl} name={name} category={category} />
    <div className="fit-gallery-body">
      <Title>{label}</Title>
      <SizeResult category={category} fit={fit} fields={fields} onOpen={() => setOpen(true)} />
      {storeUrl && <a href={storeUrl} target="_blank" rel="noopener noreferrer" className="fit-text fit-gallery-store"
        aria-label={`View product: ${name} on ${brand.brand}`}>
        View product <FiArrowUpRight aria-hidden="true" />
      </a>}
    </div>
    {open && <SizeDetails brand={brand} category={category} fit={{ ...fit, label }}
      fields={fields} onClose={() => setOpen(false)} />}
  </article>;
}

export function BrandGalleryPage() {
  const { user } = useAuth();
  const { measurementProfiles, brandRows, sellers, normalizedGender, loading, error } = useRecommendationData(user?.uid);
  const [params, setParams] = useSearchParams();
  const brandId = params.get('brand');
  const brandName = params.get('brandName')?.trim() || null;
  const publicBrandKey = params.get('publicBrand');
  const fromDirectory = !brandId && !!brandName;
  const hasCategory = params.has('choice');
  const department = normalizeGender(params.get('department'));
  const profileGender = normalizeGender(normalizedGender);
  const gender = (hasCategory ? profileGender ?? department : department ?? profileGender) ?? 'women';
  const requested = normalizeClothingChoice(params.get('choice'));

  const sections = useMemo(() => {
    if (!brandId && !brandName) return [];
    const sellerEntries = Object.entries(sellers);
    const directoryId = publicBrandKey
      ? sellerEntries.find(([, seller]) => seller.publicBrandKey === publicBrandKey)?.[0]
      : undefined;
    // A seller listed in the directory may not have any published charts yet.
    if (publicBrandKey && !directoryId && sellerEntries.some(([, seller]) => seller.publicBrandKey)) return [];

    let matchedId = brandId ?? directoryId;
    const name = brandName?.toLowerCase().replace(/\s+/g, ' ');
    const alias = getBrandLogo(brandName)?.key;

    return CLOTHING_OPTIONS_BY_GENDER[gender].flatMap(({ key }) => {
      if (isCustomClothingChoice(key) || (hasCategory && key !== requested)) return [];
      const category = categoryProfile(gender, key, measurementProfiles, brandRows);
      const brand = finderBrands(category, brandRows, sellers).find(item =>
        matchedId ? item.id === matchedId :
          item.brand.trim().toLowerCase().replace(/\s+/g, ' ') === name ||
          (!!alias && getBrandLogo(item.brand)?.key === alias),
      );
      if (!brand) return [];
      matchedId = brand.id;
      return [{ category, brand }];
    });
  }, [brandId, brandName, brandRows, gender, hasCategory, measurementProfiles, publicBrandKey, requested, sellers]);

  const back = new URLSearchParams(params);
  back.delete('brand');
  const backLabel = <><FiArrowLeft aria-hidden="true" /> Back to {fromDirectory ? 'brands' : 'results'}</>;
  const displayName = sections[0]?.brand.brand ?? brandName;

  return <main className="fit-width fit-page">
    {fromDirectory ? <a className="fit-back" href="/#brands">{backLabel}</a> :
      <Link className="fit-back" to={{ pathname: '/app/home', search: back.toString() }}>{backLabel}</Link>}
    {loading || error ? <LoadState error={error} /> : <>
      {displayName && <header className="fit-gallery-header">
        {hasCategory && sections[0] && <p className="fit-kicker">{sections[0].category.template.label}</p>}
        <h1 className="fit-title">{displayName}</h1>
        {!hasCategory && <DepartmentPicker gender={gender} onChange={value => {
          const next = new URLSearchParams(params);
          next.set('department', value);
          setParams(next, { replace: true, preventScrollReset: true });
        }} />}
      </header>}
      {sections.map(({ category, brand }) => (
        <section className="fit-gallery-category" key={category.template.choice} aria-label={category.template.label}>
          {!hasCategory && <h2 className="fit-gallery-category-title">{category.template.label}</h2>}
          <div className="fit-gallery-grid">
            {brand.fits.flatMap(fit => fit.productNames.map(name => (
              <GalleryProduct key={JSON.stringify([fit.id, name])} brand={brand} category={category}
                fit={fit} name={name} label={fit.productNames.length === 1 ? fit.label : name}
                grouped={!hasCategory} />
            )))}
          </div>
        </section>
      ))}
      {!sections.length && <div className="fit-empty" role="status">
        {!displayName && <h1>Brand unavailable</h1>}
        <p>{hasCategory
          ? 'This brand has no products available in this category.'
          : 'This brand has no products available in this department.'}</p>
      </div>}
    </>}
  </main>;
}
