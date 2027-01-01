import { useState } from 'react';
import { Link, type To } from 'react-router-dom';

export function BrandCard({ name, imageUrl, to, className = 'fit-brand fit-identity' }: {
  name: string;
  imageUrl: string | null;
  to: To;
  className?: string;
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  return <Link className={className} to={to}>
    <span className="fit-brand-image" aria-hidden="true">
      {imageUrl && imageUrl !== failedImageUrl
        ? <img src={imageUrl} alt="" loading="lazy" onError={() => setFailedImageUrl(imageUrl)} />
        : name.slice(0, 1)}
    </span>
    <h2>{name}</h2>
  </Link>;
}
