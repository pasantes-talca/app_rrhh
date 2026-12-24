import { useEffect, useRef, useState } from 'react';
import type { NewsInput, NewsItem } from '../../api/rrhh';
import { NewsBanner } from './news-banner';

/** Uses the actual home component at desktop width, scaled to fit the editor. */
export function NewsHomePreview({ form, imageSrc }: { form: NewsInput; imageSrc?: string | undefined }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ available: 400, width: 1000, height: 300 });
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const available = outer.current?.clientWidth || 400;
      const width = window.innerWidth <= 767 ? available : 1000;
      const height = inner.current?.offsetHeight || 300;
      setSize(previous => previous.available === available && previous.width === width && previous.height === height ? previous : { available, width, height });
    });
    if (outer.current) observer.observe(outer.current);
    if (inner.current) observer.observe(inner.current);
    return () => { observer.disconnect(); };
  }, []);
  const item: NewsItem = { id: 0, title: form.title || 'Título de la noticia', content: form.content || 'El texto que acompañará a la publicación.', design: form.design, has_image: !!imageSrc, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: null };
  const scale = Math.min(1, size.available / size.width);
  return <div className="news-home-preview" ref={outer}>
    <p className="news-home-preview-note">La misma tarjeta de Inicio, a escala. La fecha de publicación aparecerá cuando se publique.</p>
    <div style={{ height: size.height * scale }} className="news-home-preview-frame">
      <div ref={inner} className="original-dashboard" style={{ width: size.width, transform: `scale(${String(scale)})`, transformOrigin: 'top left' }}>
        <NewsBanner item={item} imageSrc={imageSrc} preview/>
      </div>
    </div>
    <p className="news-home-preview-note">Inicio muestra las novedades recientes. Se respetan los destinatarios y las fechas de publicación que elijas.</p>
  </div>;
}
