import { CalendarDays, Clock3, MapPin } from 'lucide-react';
import { newsDate, newsMonths, type NewsDesign } from '../../lib/news-design';
import { newsReferenceCopy, newsTextLines } from '../../lib/news-reference';
import { PosterDecoration } from './poster-decoration';
import './news-reference-poster.css';
import { NewsAdditionalReference } from './news-additional-reference';

type Props = { title: string; content: string; design: NewsDesign; imageSrc?: string | undefined; preview: boolean };
export function NewsReferencePoster({ title: savedTitle, content: savedContent, design, imageSrc, preview }: Props) {
  const title = newsTextLines(savedTitle), content = newsTextLines(savedContent);
  const { template, data } = design, occasion = data.occasion ?? 'general';
  if (template === 'pausas_activas' || ['bandera', 'revolucion_mayo', 'trabajador', 'aguas_gaseosas', 'mujer'].includes(occasion)) return <NewsAdditionalReference title={title} content={content} design={design} imageSrc={imageSrc} preview={preview}/>;
  const Heading = preview ? 'h3' : 'h2';
  const original = newsReferenceCopy(design);
  const paragraphs = content.split(/\n\s*\n/).filter(Boolean);
  const logo = <img src="/logo-talca.png" alt="Talca"/>;
  const photo = imageSrc ? <img className="news-poster-photo" src={imageSrc} alt={data.person_name ? `Foto de ${data.person_name}` : ''} loading={preview ? 'eager' : 'lazy'}/> : null;
  const heading = <Heading className="news-poster-title" aria-label={title || 'Título de la noticia'}>{occasion === 'navidad' && title === original.title ? <>¡FELIZ NAVIDAD,<br/>EQUIPO {logo}!</> : template === 'bienvenida' && title === original.title ? <><small>DAMOS LA</small>BIENVENIDA A</> : template === 'valor' && title === original.title && title.includes('\n') ? <>{title.split('\n')[0]}<small>{title.split('\n').slice(1).join('\n')}</small></> : title || 'Título de la noticia'}</Heading>;
  const message = <div className="news-reference-message">{paragraphs.map((text, index) => <p className={`news-copy-${original.blocks[index]?.style ?? 'body'}`} key={index}>{original.blocks[index]?.style === 'highlight' ? <span>{text}</span> : text}</p>)}</div>;
  const birthdaySummary = template === 'cumpleanos' && content === original.content;
  const eventDate = data.event_date ? new Date(`${data.event_date}T12:00:00-03:00`) : null;
  return <div className={`news-poster news-reference news-poster--${template} news-palette--${data.palette} news-occasion--${occasion}${imageSrc ? ' has-photo' : ''}`}>
    <PosterDecoration template={template} occasion={occasion}/>
    {['jubilacion', 'efemeride'].includes(template) && photo}
    <div className="news-poster-sheet">
      {['nacimiento', 'cumpleanos'].includes(template) && <div className="news-reference-top-brand">{logo}</div>}
      {template === 'evento' && data.rescheduled && <p className="news-rescheduled">REPROGRAMADO</p>}
      {template === 'aniversario' && <div className="news-anniversary-number"><strong>{data.years ?? '—'}</strong><span>AÑOS</span></div>}
      {occasion === 'patria' && <svg className="news-reference-sun" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g stroke="currentColor" strokeWidth="1.8">{Array.from({ length: 32 }, (_, index) => { const angle = index * Math.PI / 16; return <line key={index} x1={50 + 23 * Math.cos(angle)} y1={50 + 23 * Math.sin(angle)} x2={50 + 46 * Math.cos(angle)} y2={50 + 46 * Math.sin(angle)}/>; })}</g><circle cx="50" cy="50" r="24" fill="currentColor"/></svg>}
      {occasion === 'san_martin' && <svg className="news-reference-flag" viewBox="0 0 80 55" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="77" height="52" rx="1.5" fill="#fff" stroke="#fff" strokeWidth="3"/><path d="M3 3h74v15H3zm0 34h74v15H3z" fill="#80b6d6"/><g stroke="#d5a43b" strokeWidth="1">{Array.from({ length: 16 }, (_, index) => { const angle = index * Math.PI / 8; return <line key={index} x1={40 + 3 * Math.cos(angle)} y1={27.5 + 3 * Math.sin(angle)} x2={40 + 6 * Math.cos(angle)} y2={27.5 + 6 * Math.sin(angle)}/>; })}</g><circle cx="40" cy="27.5" r="3" fill="#e2b449"/></svg>}
      {['madre', 'padre', 'ninez'].includes(occasion) && <span className="news-reference-heart" aria-hidden="true">♥</span>}
      {heading}
      {template === 'bienvenida' && <><div className="news-welcome-frame">{photo}<p>{data.person_name || 'Nombre de la persona'}</p></div>{message}<p className="news-position"><strong>{data.position || 'Puesto de la persona'}</strong></p></>}
      {template === 'nacimiento' && <>
        <p className="news-baby-name">{data.person_name || 'Nombre del bebé'}</p>
        {paragraphs[0] && <p className="news-reference-birth-intro">{paragraphs[0]}</p>}
        {data.event_date && <p className="news-date-ribbon">Nació el {data.event_date.slice(8, 10)}/{data.event_date.slice(5, 7)}</p>}
        {paragraphs.slice(1).map((text, index) => <p key={index} className="news-reference-birth-wish">{text}</p>)}
        {photo}
      </>}
      {template === 'jubilacion' && <p className="news-person-name">{data.person_name || 'Nombre de la persona'}</p>}
      {template === 'cumpleanos' && <>
        <p className="news-birthday-month">Cumpleaños de <strong>{newsMonths[(data.month ?? 1) - 1]}</strong></p>
        <ul className="news-birthday-list">{(data.people ?? []).map((person, index) => <li key={index}><span>{String(person.day).padStart(2, '0')}/{String(data.month ?? 1).padStart(2, '0')}</span><div><strong>{person.name || 'Nombre de la persona'}</strong>{person.sector && <small> ({person.sector})</small>}</div></li>)}</ul>
      </>}
      {!['bienvenida', 'nacimiento'].includes(template) && !birthdaySummary && message}
      {template === 'evento' && <div className="news-event-details">
        <div className="news-reference-event-row">
          <time className="news-reference-event-date" dateTime={data.event_date} aria-label={newsDate(data.event_date) || 'Vista previa: fecha del encuentro'}><CalendarDays aria-hidden="true"/><span>{eventDate?.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long' })}</span><strong>{data.event_date?.slice(8, 10) || '—'}</strong><span>{newsMonths[(Number(data.event_date?.slice(5, 7)) || 1) - 1]}</span></time>
          <div className="news-reference-event-place"><p><Clock3 aria-hidden="true"/>{data.time_from || '—'} a {data.time_until || '—'}hs</p><p><MapPin aria-hidden="true"/>{data.place || 'Lugar del encuentro'}</p></div>
        </div>
        {data.rsvp && <p className="news-event-rsvp">{data.rsvp}</p>}
      </div>}
      {!['nacimiento', 'cumpleanos'].includes(template) && occasion !== 'navidad' && <footer className="news-poster-brand">{template === 'valor' && <span>NUESTROS<br/>VALORES</span>}{logo}{template === 'valor' && <span>MANIFIESTO<br/>TALCA</span>}{template === 'evento' && data.years && <div className="news-reference-event-anniversary"><strong>{data.years}</strong><span>AÑOS<br/>CRECIENDO<br/>JUNTOS</span></div>}</footer>}
    </div>
  </div>;
}
