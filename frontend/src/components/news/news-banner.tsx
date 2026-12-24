import { ArrowRight, Baby, CalendarDays, Cake, Flag, HeartHandshake, MapPin, Megaphone, PartyPopper, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { NewsItem } from '../../api/rrhh';
import { newsDate, newsMonths, newsOccasions, newsTemplates } from '../../lib/news-design';
import { PosterDecoration } from './poster-decoration';
import './news-design.css';
import './news-banner.css';

/** Landscape summary of the saved design; it never reclassifies or mutates news. */
export function NewsBanner({ item, preview = false, imageSrc }: { item: NewsItem; preview?: boolean; imageSrc?: string | undefined }) {
  const template = item.design?.template ?? 'comunicado';
  const data = item.design?.data;
  const occasion = data?.occasion ?? 'general';
  const label = newsOccasions.find(value => value.id === occasion)?.name ?? newsTemplates.find(value => value.id === template)?.name ?? 'Noticias';
  const Icon = template === 'nacimiento' ? Baby : template === 'cumpleanos' ? Cake : template === 'evento' ? CalendarDays : template === 'efemeride' ? Flag : template === 'valor' ? HeartHandshake : template === 'bienvenida' ? UserRound : template === 'aniversario' || template === 'jubilacion' ? PartyPopper : Megaphone;
  const published = item.published_at ? new Date(item.published_at).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) : null;
  const people = data?.people ?? [];
  const hasImage = preview ? !!imageSrc : item.has_image;
  const className = `news-banner news-banner--${template} news-banner-occasion--${occasion} news-palette--${data?.palette ?? 'azul'}${hasImage ? ' news-banner-has-image' : ''}`;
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
        {data?.person_name && ['bienvenida', 'nacimiento', 'jubilacion'].includes(template) && <p className="news-banner-person">{data.person_name}{template === 'bienvenida' && data.position && <span>{data.position}</span>}</p>}
        {template === 'nacimiento' && <p className="news-banner-details">{data?.collaborator && <span>Una alegría que compartimos con {data.collaborator}.</span>}{data?.event_date && <span>Nació el {newsDate(data.event_date)}</span>}</p>}
        <p className="news-banner-message">{item.content.length > 280 ? `${item.content.slice(0, 280).trimEnd()}…` : item.content}</p>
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
