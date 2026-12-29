import type { NewsDesign } from '../../lib/news-design';
import { newsReferenceCopy, newsTextLines } from '../../lib/news-reference';
import { PosterDecoration } from './poster-decoration';

type Props = { title: string; content: string; design: NewsDesign; imageSrc?: string | undefined; preview: boolean };

/** These pieces use their own paper/card layout; all copy remains editable text. */
export function NewsAdditionalReference({ title: savedTitle, content: savedContent, design, imageSrc, preview }: Props) {
  const title = newsTextLines(savedTitle), content = newsTextLines(savedContent);
  const { template, data } = design, occasion = data.occasion ?? 'general';
  const original = newsReferenceCopy(design);
  const Heading = preview ? 'h3' : 'h2';
  const logo = <img src="/logo-talca.png" alt="Talca"/>;
  const heading = <Heading className="news-poster-title" aria-label={title || 'Título de la noticia'}>{occasion === 'aguas_gaseosas' && title === original.title ? title.split('\n').map((line, index) => <span key={index}>{line}{index < 3 && <br/>}</span>) : title || 'Título de la noticia'}</Heading>;
  const message = <div className="news-reference-message">{content.split(/\n\s*\n/).filter(Boolean).map((text, index) => {
    // Emphasize the original phrases without injecting markup into custom copy.
    const inline = text === original.blocks[index]?.text && occasion === 'bandera' && index === 0 ? <>Un <strong>solo sentimiento,</strong> una{'\n'}<strong>misma bandera.</strong> Orgullosos{'\n'}de los colores que nos unen{'\n'}en cada rincón del país.</> : text === original.blocks[index]?.text && occasion === 'revolucion_mayo' && index === 0 ? <><strong>¡Un brindis con sabor{'\n'}nacional!</strong> Celebramos{'\n'}el orgullo de ser{'\n'}argentinos con el{'\n'}compromiso de seguir{'\n'}creciendo juntos.</> : text;
    return <p key={index} className={`news-copy-${original.blocks[index]?.style ?? 'body'}`}>{original.blocks[index]?.style === 'highlight' ? <span>{inline}</span> : inline}</p>;
  })}</div>;
  const flag = <svg className="news-reference-flag" viewBox="0 0 80 55" aria-hidden="true" focusable="false"><path fill="#fff" d="M0 0h80v55H0z"/><path fill="#80b6d6" d="M0 0h80v18H0zm0 37h80v18H0z"/><circle cx="40" cy="27.5" r="6" fill="#dfb244"/></svg>;
  return <div className={`news-poster news-reference news-additional-reference news-poster--${template} news-palette--${data.palette} news-occasion--${occasion}`}>
    <PosterDecoration template={template} occasion={occasion}/>
    {imageSrc && <img className="news-reference-existing-photo" src={imageSrc} alt=""/>}
    <div className="news-poster-sheet">
      {template === 'pausas_activas' ? <>
        {data.intro && <p className="news-pause-intro">{data.intro}</p>}
        {heading}{message}
        {data.instructor && <p className="news-pause-instructor">{data.instructor}</p>}
      </> : <>
        {occasion === 'revolucion_mayo' && <svg className="news-may-sun" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g stroke="#e7be5c" strokeWidth="2">{Array.from({ length: 32 }, (_, index) => <path key={index} d="M50 25q-5-8 0-22" fill="none" transform={`rotate(${String(index * 11.25)} 50 50)`}/>)}</g><circle cx="50" cy="50" r="24" fill="#e7be5c"/><path d="M38 46q5-5 10 0m4 0q5-5 10 0M50 46v10h-4m-2 5q6 5 12 0" stroke="#a6772b" strokeWidth="1.4" fill="none"/></svg>}
        {occasion === 'trabajador' && <div className="news-worker-brand">{logo}</div>}
        <div className="news-reference-card">
          {occasion === 'bandera' && flag}
          {occasion === 'aguas_gaseosas' && <span className="news-paper-pin" aria-hidden="true"/>}
          {occasion === 'mujer' && <p className="news-reference-kicker">8 DE MARZO</p>}
          {heading}{message}
          {occasion === 'bandera' && <footer className="news-poster-brand">{logo}</footer>}
        </div>
        {!['bandera', 'trabajador'].includes(occasion) && <footer className="news-poster-brand">{logo}</footer>}
      </>}
    </div>
  </div>;
}
