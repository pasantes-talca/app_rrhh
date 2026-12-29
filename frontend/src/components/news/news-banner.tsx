import { ArrowRight, Baby, CalendarDays, Cake, Flag, HeartHandshake, MapPin, Megaphone, PartyPopper, TreePine, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { NewsItem } from '../../api/rrhh';
import { isFixedNews, newsDate, newsMonths, newsOccasions, newsTemplates } from '../../lib/news-design';
import { PosterDecoration } from './poster-decoration';
import { newsReferenceCopy } from '../../lib/news-reference';
import './news-design.css';
import './news-banner.css';
import { NewsOriginalArtwork } from './news-original-artwork';

/** Landscape summary of the saved design; it never reclassifies or mutates news. */
export function NewsBanner({ item, preview = false, imageSrc }: { item: NewsItem; preview?: boolean; imageSrc?: string | undefined }) {
  const template = item.design?.template ?? 'comunicado';
  const data = item.design?.data;
  const occasion = data?.occasion ?? 'general';
  const label = newsOccasions.find(value => value.id === occasion)?.name ?? newsTemplates.find(value => value.id === template)?.name ?? 'Noticias';
  const Icon = template === 'nacimiento' ? Baby : template === 'cumpleanos' ? Cake : template === 'evento' ? CalendarDays : template === 'efemeride' ? occasion === 'navidad' ? TreePine : Flag : template === 'valor' ? HeartHandshake : template === 'bienvenida' ? UserRound : template === 'aniversario' || template === 'jubilacion' ? PartyPopper : Megaphone;
  const published = item.published_at ? new Date(item.published_at).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) : null;
  const people = data?.people ?? [];
  const hasImage = preview ? !!imageSrc : item.has_image;
  const birthdaySummary = template === 'cumpleanos' && item.design?.data.reference && item.content === newsReferenceCopy(item.design).content;
  if (isFixedNews(item.design)) {
    const original = <article className="news-banner-layout"><div className="news-banner-visual"><NewsOriginalArtwork src={preview ? imageSrc : hasImage ? `/api/v1/news/${String(item.id)}/image` : undefined} title={item.title}/></div><div className="news-banner-copy"><div className="news-banner-meta"><span>{label}</span>{published && <time dateTime={item.published_at ?? undefined}>{published}</time>}</div><h3>{item.title}</h3><span className="news-banner-cta">Ver imagen completa <ArrowRight size={14} aria-hidden="true"/></span></div></article>;
    return preview ? <div className={`news-banner news-banner-fixed news-banner-occasion--${occasion}`} aria-label="Noticia destacada en Inicio">{original}</div> : <Link to={`/noticias?referencia=${String(item.id)}`} className={`news-banner news-banner-fixed news-banner-occasion--${occasion}`} aria-label={`Leer noticia: ${item.title}`}>{original}</Link>;
  }
  const className = `news-banner news-banner--${template} news-banner-occasion--${occasion} news-palette--${data?.palette ?? 'azul'}${hasImage ? ' news-banner-has-image' : ''}${data?.reference ? ' news-banner-reference' : ''}`;
  const content = <article className="news-banner-layout">
      <div className="news-banner-visual">
        <PosterDecoration template={template} occasion={occasion}/>
        {hasImage ? <img className="news-banner-photo" src={preview ? imageSrc : `/api/v1/news/${String(item.id)}/image`} alt={template === 'afiche' ? `Afiche: ${item.title}` : data?.person_name ? `Foto de ${data.person_name}` : ''}/> :
          <div className="news-banner-symbol" aria-hidden="true">
            {template === 'aniversario' && data?.years ? <><strong>{data.years}</strong><span>años creciendo juntos</span></> : <><Icon strokeWidth={1.3}/><span>{template === 'cumpleanos' ? newsMonths[(data?.month ?? 1) - 1] : label}</span></>}
          </div>}
        <img className="news-banner-logo" src="/logo-talca.png" alt="Talca"/>
      </div>
      <div className="news-banner-copy">
        <div className="news-banner-meta"><span>{label}</span>{published && <time dateTime={item.published_at ?? undefined}>{published}</time>}</div>
        {template === 'evento' && data?.rescheduled && <span className="news-banner-rescheduled">Reprogramado</span>}
        <h3>{item.title}</h3>
        {template === 'pausas_activas' && data?.intro && <p className="news-banner-pause-intro">{data.intro}</p>}
        {data?.person_name && ['bienvenida', 'nacimiento', 'jubilacion'].includes(template) && <p className="news-banner-person">{data.person_name}{template === 'bienvenida' && data.position && <span>{data.position}</span>}</p>}
        {template === 'nacimiento' && <p className="news-banner-details">{!data?.reference && data?.collaborator && <span>Una alegría que compartimos con {data.collaborator}.</span>}{data?.event_date && <span>Nació el {data.reference ? `${data.event_date.slice(8, 10)}/${data.event_date.slice(5, 7)}` : newsDate(data.event_date)}</span>}</p>}
        {!birthdaySummary && <p className="news-banner-message">{data?.reference || item.content.length <= 280 ? item.content : `${item.content.slice(0, 280).trimEnd()}…`}</p>}
        {template === 'pausas_activas' && data?.instructor && <p className="news-banner-pause-instructor">{data.instructor}</p>}
        {template === 'evento' && <div className="news-banner-event">
          {data?.event_date && <span><CalendarDays size={15} aria-hidden="true"/>{newsDate(data.event_date)}{data.time_from ? ` · ${data.time_from}${data.time_until ? ` a ${data.time_until}` : ''} h` : ''}</span>}
          {data?.place && <span><MapPin size={15} aria-hidden="true"/>{data.place}</span>}
        </div>}
        {template === 'cumpleanos' && <div className="news-banner-birthdays"><p>Cumpleaños de {newsMonths[(data?.month ?? 1) - 1]}</p><ul>{people.slice(0, 3).map((person, index) => <li key={index}><span>{String(person.day).padStart(2, '0')}/{String(data?.month ?? 1).padStart(2, '0')}</span>{person.name}</li>)}</ul>{people.length > 3 && <small>Y {people.length - 3} {people.length === 4 ? 'persona' : 'personas'} más · Ver lista completa</small>}</div>}
        <span className="news-banner-cta">Leer noticia completa <ArrowRight size={14} aria-hidden="true"/></span>
      </div>
    </article>;
  return preview ? <div className={className} aria-label="Noticia destacada en Inicio">{content}</div> : <Link to={`/noticias?referencia=${String(item.id)}`} className={className} aria-label={`Leer noticia: ${item.title}`}>{content}</Link>;
}
