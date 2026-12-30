import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronUp, ChevronDown, Megaphone } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getFeaturedNews, type NewsItem } from '../../api/rrhh';
import { NewsBanner } from '../news/news-banner';
import './news-carousel.css';

export function NewsCarousel({ management }: { management: boolean }) {
  const news = useQuery({ queryKey: ['featured-news'], queryFn: getFeaturedNews, refetchInterval: 60_000 });
  const items = news.data ?? [];
  return <section className="dashboard-news-featured dashboard-news-card card no-hover" aria-labelledby="dashboard-news-heading">
    <header className="dashboard-news-card-header">
      <div className="dashboard-news-heading"><span className="dashboard-news-heading-icon" aria-hidden="true"><Megaphone size={25} strokeWidth={1.8}/></span><div className="dashboard-news-heading-copy"><h2 id="dashboard-news-heading">Novedades</h2></div></div>
      <Link to="/noticias">{management ? 'Ver muro' : 'Ver todas las noticias'} <ArrowRight size={14} aria-hidden="true"/></Link>
    </header>
    {news.isPending && <p role="status" className="dashboard-news-message">Cargando novedades…</p>}
    {news.isError && <div className="dashboard-news-message"><p role="alert">No fue posible actualizar las novedades.</p><button type="button" onClick={() => { void news.refetch(); }} disabled={news.isFetching}>Reintentar</button></div>}
    {items.length > 0 ? <NewsSlides key={items.map(item => item.id).join(',')} items={items}/> : !news.isPending && !news.isError && <div className="dashboard-news-empty"><Megaphone aria-hidden="true"/><div><strong>Sin noticias en los últimos siete días</strong><span>Podés consultar las anteriores en el muro de noticias.</span></div></div>}
  </section>;
}

function NewsSlides({ items }: { items: NewsItem[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const goTo = (next: number) => {
    const element = viewport.current;
    if (!element) return;
    const target = Math.max(0, Math.min(items.length - 1, next));
    const slide = element.children.item(target);
    if (slide instanceof HTMLElement) element.scrollTo({ top: slide.offsetTop, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  return <div className="dashboard-news-carousel" role="group" aria-roledescription="carrusel" aria-label="Noticias de los últimos siete días">
    <div ref={viewport} className="dashboard-news-viewport" tabIndex={0} aria-label="Deslizar noticias" onScroll={event => {
      const element = event.currentTarget;
      let current = 0;
      Array.from(element.children).forEach((slide, position) => {
        if (slide instanceof HTMLElement && slide.offsetTop <= element.scrollTop + 1) current = position;
      });
      setIndex(current);
    }} onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const next = event.key === 'ArrowDown' || event.key === 'PageDown' ? index + 1 : event.key === 'ArrowUp' || event.key === 'PageUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null;
      if (next !== null) { event.preventDefault(); goTo(next); }
    }}>
      {items.map((item, position) => <div key={item.id} className="dashboard-news-slide" role="group" aria-roledescription="diapositiva" aria-label={`${String(position + 1)} de ${String(items.length)}`} aria-hidden={position !== index} inert={position !== index}><NewsBanner item={item}/></div>)}
    </div>
    <footer className="dashboard-news-navigation">
      <span role="status" aria-live="polite" aria-atomic="true">{index + 1} de {items.length}</span>
      {items.length > 1 && <div><button type="button" aria-label="Noticia anterior" disabled={index === 0} onClick={() => { goTo(index - 1); }}><ChevronUp size={20} aria-hidden="true"/></button><button type="button" aria-label="Noticia siguiente" disabled={index === items.length - 1} onClick={() => { goTo(index + 1); }}><ChevronDown size={20} aria-hidden="true"/></button></div>}
    </footer>
  </div>;
}
