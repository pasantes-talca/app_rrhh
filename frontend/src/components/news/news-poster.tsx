import { Baby, CalendarDays, Cake, Flag, HeartHandshake, MapPin, PartyPopper, Sparkles, Sun, TreePine, UserRound } from 'lucide-react';
import type { NewsDesign } from '../../lib/news-design';
import { isFixedNews, newsDate, newsMonths } from '../../lib/news-design';
import './news-design.css';
import './news-reference-styles.css';
import { PosterDecoration } from './poster-decoration';
import { NewsReferencePoster } from './news-reference-poster';
import { NewsOriginalArtwork } from './news-original-artwork';

type Props = { title: string; content: string; design?: NewsDesign | null | undefined; imageSrc?: string | undefined; preview?: boolean };

export function NewsPoster({ title, content, design, imageSrc, preview = false }: Props) {
  const template = design?.template ?? 'comunicado';
  const data = design?.data ?? { palette: 'azul' };
  const occasion = data.occasion ?? 'general';
  const Heading = preview ? 'h3' : 'h2';
  if (isFixedNews(design)) return <div className="news-fixed-artwork" data-original-artwork="true"><NewsOriginalArtwork src={imageSrc} title={`${title}\n${content}`}/></div>;
  if (design?.data.reference && template !== 'comunicado' && template !== 'afiche') return <NewsReferencePoster title={title} content={content} design={design} imageSrc={imageSrc} preview={preview}/>;
  if (template === 'comunicado' || template === 'afiche') return <div className={`news-plain news-plain--${template}`}>
    {template === 'comunicado' && <div className="news-general-brand"><span>Comunicado Talca</span><img src="/logo-talca.png" alt="Talca"/></div>}
    {imageSrc && <img src={imageSrc} alt={template === 'afiche' ? title || 'Afiche de la noticia' : ''} className="news-original-image" loading={preview ? 'eager' : 'lazy'}/>}
    {template === 'afiche' && !imageSrc && <div className="news-photo-placeholder"><Sparkles aria-hidden="true"/><span>Tu afiche completo aparecerá aquí</span></div>}
    <div className="news-plain-copy"><Heading>{title || (preview ? 'Título de la noticia' : '')}</Heading><p>{content || (preview ? 'El texto que acompañará a la publicación.' : '')}</p></div>
  </div>;
  const Icon = template === 'nacimiento' ? Baby : template === 'cumpleanos' ? Cake : template === 'evento' ? CalendarDays : template === 'efemeride' ? occasion === 'navidad' ? TreePine : occasion === 'patria' ? Sun : Flag : template === 'valor' ? HeartHandshake : template === 'bienvenida' ? UserRound : PartyPopper;
  const photo = imageSrc ? <img className="news-poster-photo" src={imageSrc} alt={data.person_name ? `Foto de ${data.person_name}` : ''} loading={preview ? 'eager' : 'lazy'}/> : null;
  return <div className={`news-poster news-poster--${template} news-palette--${data.palette} news-occasion--${occasion}${imageSrc ? ' has-photo' : ''}`}>
    <PosterDecoration template={template} occasion={occasion}/>
    {['jubilacion', 'efemeride'].includes(template) && photo}
    <div className="news-poster-sheet">
      <div className="news-poster-kicker"><Icon size={21} aria-hidden="true"/><span>{template === 'valor' ? 'Manifiesto Talca' : 'Somos Talca'}</span></div>
      {template === 'evento' && data.rescheduled && <span className="news-rescheduled">Reprogramado</span>}
      {template === 'aniversario' && <div className="news-anniversary-number"><strong>{data.years ?? '—'}</strong><span>años</span></div>}
      <Heading className="news-poster-title">{title || 'Título de la noticia'}</Heading>
      {template === 'bienvenida' && <div className="news-welcome-frame">{photo}<p>{data.person_name || 'Nombre de la persona'}</p></div>}
      {template === 'jubilacion' && <p className="news-person-name">{data.person_name || 'Nombre de la persona'}</p>}
      {template === 'nacimiento' && <><p className="news-baby-name">{data.person_name || 'Nombre del bebé'}</p><p className="news-baby-collaborator">Una alegría que compartimos con <strong>{data.collaborator || 'nombre del colaborador'}</strong>.</p>{data.event_date && <p className="news-date-ribbon">Nació el {newsDate(data.event_date)}</p>}</>}
      {template === 'cumpleanos' && <><p className="news-birthday-month">Cumpleaños de <strong>{newsMonths[(data.month ?? 1) - 1]}</strong></p><ul className="news-birthday-list">{(data.people ?? []).map((person, index) => <li key={index}><span>{String(person.day).padStart(2, '0')}/{String(data.month ?? 1).padStart(2, '0')}</span><div><strong>{person.name || 'Nombre de la persona'}</strong>{person.sector && <small>{person.sector}</small>}</div></li>)}</ul></>}
      <p className="news-poster-message">{content || 'El mensaje de tu noticia aparecerá aquí.'}</p>
      {template === 'bienvenida' && <p className="news-position"><small>Se suma al equipo como</small><strong>{data.position || 'Puesto de la persona'}</strong></p>}
      {template === 'evento' && <div className="news-event-details"><p><CalendarDays size={18} aria-hidden="true"/><span>{newsDate(data.event_date) || 'Fecha del encuentro'}{data.time_from && <strong>{data.time_from} a {data.time_until || '—'} h</strong>}</span></p><p><MapPin size={18} aria-hidden="true"/><span>{data.place || 'Lugar del encuentro'}</span></p>{data.rsvp && <p className="news-event-rsvp">{data.rsvp}</p>}</div>}
      {['nacimiento', 'valor', 'aniversario', 'evento'].includes(template) && photo}
      <footer className="news-poster-brand"><img src="/logo-talca.png" alt="Talca"/><span>Capital Humano</span></footer>
    </div>
  </div>;
}
