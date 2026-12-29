import { useState } from 'react';

/** Never substitutes a recreation, crops, or adds copy over the original JPG. */
export function NewsOriginalArtwork({ src, title }: { src?: string | undefined; title: string }) {
  return <OriginalImage key={src ?? 'missing'} src={src} title={title}/>;
}

function OriginalImage({ src, title }: { src?: string | undefined; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <div className="news-photo-placeholder" role="status">La imagen original de esta noticia todavía no está disponible.</div>;
  return <img className="news-original-image" src={src} alt={title} onError={() => { setFailed(true); }}/>;
}
