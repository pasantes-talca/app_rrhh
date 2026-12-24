import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Download, ImagePlus, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { NewsInput } from '../../api/rrhh';
import { newNewsDesign, newsMonths, newsOccasions, newsTemplates, paletteIds, type NewsDesign, type NewsOccasion, type NewsTemplate } from '../../lib/news-design';
import { detectedDesign, detectNewsDesign } from '../../lib/news-detection';
import { SearchableSelect } from '../ui/searchable-select';
import { NewsPoster } from './news-poster';
import { NewsHomePreview } from './news-home-preview';
import { downloadNewsPdf } from '../../lib/news-pdf';

type Props = { form: NewsInput; onChange: (value: NewsInput) => void; existingImage?: string | undefined; children?: ReactNode };
const colors = { azul: 'Azul Talca', celeste: 'Celeste', rosa: 'Rosa', lila: 'Lila', verde: 'Verde', amarillo: 'Amarillo', naranja: 'Naranja', gris: 'Gris' };

export function NewsDesigner({ form, onChange, existingImage, children }: Props) {
  const [imagePreview, setImagePreview] = useState<string>();
  const [mobilePreview, setMobilePreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<'full' | 'home'>('full');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const poster = useRef<HTMLDivElement>(null);
  const [automatic, setAutomatic] = useState(() => !form.title.trim() && !form.content.trim());
  const drafts = useRef<Partial<Record<NewsTemplate, NewsDesign>>>({});
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  const design = form.design ?? newNewsDesign('comunicado');
  const data = design.data;
  const detection = detectNewsDesign(form.title, form.content);
  const detectedName = newsOccasions.find(item => item.id === detection.match?.occasion)?.name ?? newsTemplates.find(item => item.id === detection.match?.template)?.name;
  const differentSuggestion = detection.match && (design.template !== detection.match.template || (design.data.occasion ?? 'general') !== detection.match.occasion);
  const applyDetected = () => {
    drafts.current[design.template] = design;
    setAutomatic(true);
    onChange({ ...form, design: detectedDesign(detection, design, drafts.current) });
  };
  const changeText = (key: 'title' | 'content', value: string) => {
    const next = { ...form, [key]: value };
    if (automatic) {
      drafts.current[design.template] = design;
      next.design = detectedDesign(detectNewsDesign(next.title, next.content), design, drafts.current);
    }
    onChange(next);
  };
  const changeData = (changes: Partial<NewsDesign['data']>) => { onChange({ ...form, design: { ...design, data: { ...data, ...changes } } }); };
  const choose = (template: NewsTemplate) => {
    setAutomatic(false);
    const definition = newsTemplates.find(item => item.id === template);
    const previous = newsTemplates.find(item => item.id === design.template);
    drafts.current[design.template] = design;
    onChange({ ...form,
      title: !form.title || form.title === previous?.title ? definition?.title ?? '' : form.title,
      content: !form.content || form.content === previous?.content ? definition?.content ?? '' : form.content,
      design: drafts.current[template] ?? newNewsDesign(template),
    });
  };
  const textField = (key: 'person_name' | 'position' | 'collaborator' | 'place' | 'rsvp', label: string, required = true) => <label>{label}<input value={data[key] ?? ''} required={required} maxLength={key === 'place' || key === 'rsvp' ? 240 : key === 'position' ? 160 : 140} onChange={event => { changeData({ [key]: event.target.value }); }}/></label>;
  const dateField = (key: 'event_date' | 'time_from' | 'time_until', label: string) => <label>{label}<input type={key === 'event_date' ? 'date' : 'time'} required value={data[key] ?? ''} onChange={event => { changeData({ [key]: event.target.value || undefined }); }}/></label>;
  const people = data.people ?? [];
  const exportPdf = async () => {
    const node = poster.current?.firstElementChild;
    if (!(node instanceof HTMLElement) || exporting) return;
    setExporting(true); setExportError('');
    try { await downloadNewsPdf(node, form.title || 'Noticia'); }
    catch { setExportError('No se pudo generar el PDF. Revisá que las imágenes estén cargadas y volvé a intentar.'); }
    finally { setExporting(false); }
  };
  return <div className="news-designer" data-mobile-preview={mobilePreview}>
    <div className="news-editor-mobile-tabs" aria-label="Vista del editor">
      <button type="button" aria-pressed={!mobilePreview} onClick={() => { setMobilePreview(false); }}>Completar datos</button>
      <button type="button" aria-pressed={mobilePreview} onClick={() => { setMobilePreview(true); }}>Ver vista previa</button>
    </div>
    <div className="news-design-workspace">
    <div className="news-editor-fields">
    <div className="news-brief-fields news-design-fields"><h3>1. Contá qué querés comunicar</h3>
      <label>Título<input value={form.title} onChange={event => { changeText('title', event.target.value); }} required maxLength={200} placeholder="Por ejemplo: Bienvenida a nuestro nuevo compañero"/></label>
      <label>Contenido<textarea aria-label="Contenido" value={form.content} onChange={event => { changeText('content', event.target.value); }} required rows={4} maxLength={100000} placeholder="Escribí el mensaje. El formato se adapta a la información que cargás."/><small>{design.template === 'afiche' ? 'Describí la información del afiche para que también se pueda leer como texto.' : 'Podés escribir con tus palabras; el sistema no modifica tu mensaje.'}</small></label>
    </div>
    <div className="news-auto-format"><label><input type="checkbox" checked={automatic} onChange={event => {
      setAutomatic(event.target.checked);
      if (event.target.checked) { drafts.current[design.template] = design; onChange({ ...form, design: detectedDesign(detection, design, drafts.current) }); }
    }}/><Sparkles size={17} aria-hidden="true"/>Elegir formato automáticamente</label>
      <p role="status">{!automatic ? 'Formato manual: se conserva tu elección aunque cambies el texto.' : detection.ambiguous ? 'El texto combina varios tipos de noticia. Elegí el formato adecuado abajo; por ahora se muestra como comunicado.' : detectedName ? `Formato detectado: ${detectedName}. Revisá la vista previa y completá los datos.` : 'Se aplica el diseño general de Talca. Para usar uno específico, indicá el tipo de noticia en el título o mensaje, o elegí una tarjeta.'}</p>
      {!automatic && differentSuggestion && <div className="news-format-suggestion"><p>Por el texto, esta noticia corresponde a <strong>{detectedName}</strong>. El formato guardado todavía no se cambió.</p><button type="button" onClick={applyDetected}><Sparkles size={16} aria-hidden="true"/>Aplicar formato: {detectedName}</button></div>}
      {automatic && !detection.match && !detection.ambiguous && <p className="news-format-examples">Por ejemplo: «Cumpleaños de diciembre», «Nacimiento», «Bienvenida al equipo» o «Día de la Madre». También podés elegir el tipo en las tarjetas de abajo.</p>}
      <small>Detección local, sin enviar información a servicios externos. Al editar una noticia guardada se conserva su formato.</small>
    </div>
    <details className="news-format-options"><summary>Cambiar formato</summary>
    <fieldset className="news-template-picker"><legend>Elegí el tipo de noticia</legend><p>Elegir una tarjeta desactiva la detección automática y respeta tu elección.</p>
      <div className="news-template-options">{newsTemplates.map(template => <label key={template.id} className={design.template === template.id ? 'is-selected' : ''}>
        <input type="radio" name="news-template" aria-label={template.name} value={template.id} checked={design.template === template.id} onChange={() => { choose(template.id); }}/>
        <span><strong>{template.name}</strong><small>{template.description}</small></span>{design.template === template.id && <Check size={16} aria-hidden="true"/>}
      </label>)}</div>
    </fieldset>
    </details>
      <div className="news-design-fields news-specific-fields"><h3>2. Personalizá tu noticia</h3>
        {['efemeride', 'valor'].includes(design.template) && <label>Diseño de la pieza<SearchableSelect value={data.occasion ?? 'general'} onChange={event => {
          const occasion = event.target.value as NewsOccasion;
          const definition = newsOccasions.find(item => item.id === occasion);
          setAutomatic(false); changeData({ occasion, palette: definition?.palette ?? data.palette });
        }}><option value="general">Diseño general</option>{newsOccasions.filter(item => item.template === design.template).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label>}
        {!['comunicado', 'afiche'].includes(design.template) && <fieldset className="news-palette-picker"><legend>Color de la pieza</legend><div>{paletteIds.map(palette => <button key={palette} type="button" className={`news-palette-swatch news-palette--${palette}`} aria-label={colors[palette]} aria-pressed={data.palette === palette} title={colors[palette]} onClick={() => { changeData({ palette }); }}>{data.palette === palette && <Check size={16} aria-hidden="true"/>}</button>)}</div></fieldset>}
        {['bienvenida', 'jubilacion', 'nacimiento'].includes(design.template) && textField('person_name', design.template === 'nacimiento' ? 'Nombre del bebé' : 'Nombre de la persona')}
        {design.template === 'bienvenida' && textField('position', 'Puesto o cargo')}
        {design.template === 'nacimiento' && <>{textField('collaborator', 'Nombre del colaborador o colaboradora')}{dateField('event_date', 'Fecha de nacimiento')}</>}
        {design.template === 'aniversario' && <label>Años que celebramos<input type="number" min={1} max={999} required value={data.years ?? ''} onChange={event => { const next = { ...data }; if (event.target.value) next.years = Number(event.target.value); else delete next.years; onChange({ ...form, design: { ...design, data: next } }); }}/></label>}
        {design.template === 'evento' && <>
          <label className="news-inline-check"><input type="checkbox" checked={data.rescheduled ?? false} onChange={event => { changeData({ rescheduled: event.target.checked }); }}/>Mostrar «Reprogramado»</label>
          {dateField('event_date', 'Fecha del encuentro')}
          <div className="news-two-fields">{dateField('time_from', 'Hora de inicio')}{dateField('time_until', 'Hora de finalización')}</div>
          {textField('place', 'Lugar')}{textField('rsvp', 'Cómo y hasta cuándo confirmar asistencia', false)}
          {!!data.time_from && !!data.time_until && data.time_until <= data.time_from && <p role="alert">La finalización debe ser posterior al inicio del evento.</p>}
        </>}
        {design.template === 'cumpleanos' && <>
          <label>Mes de cumpleaños<SearchableSelect value={data.month ?? 1} onChange={event => { changeData({ month: Number(event.target.value) }); }}>{newsMonths.map((month, index) => <option value={index + 1} key={month}>{month}</option>)}</SearchableSelect></label>
          <fieldset className="news-birthday-editor"><legend>Personas que cumplen años</legend><p>Agregá únicamente los datos que querés compartir. Esto no modifica las fichas de empleados.</p>
            {people.map((person, index) => <div className="news-birthday-edit-row" key={index}>
              <label>Día {index + 1}<input type="number" min={1} max={new Date(2028, data.month ?? 1, 0).getDate()} required value={person.day || ''} onChange={event => { changeData({ people: people.map((row, i) => i === index ? { ...row, day: Number(event.target.value) } : row) }); }}/></label>
              <label>Nombre {index + 1}<input value={person.name} maxLength={140} required onChange={event => { changeData({ people: people.map((row, i) => i === index ? { ...row, name: event.target.value } : row) }); }}/></label>
              <label>Sector {index + 1} (opcional)<input value={person.sector ?? ''} maxLength={120} onChange={event => { changeData({ people: people.map((row, i) => i === index ? { ...row, sector: event.target.value } : row) }); }}/></label>
              <button type="button" aria-label={`Quitar persona ${String(index + 1)}`} disabled={people.length <= 1} onClick={() => { changeData({ people: people.filter((_, i) => i !== index) }); }}><Trash2 size={16}/></button>
            </div>)}
            <button type="button" className="news-add-person" disabled={people.length >= 100} onClick={() => { changeData({ people: [...people, { day: 1, name: '', sector: '' }] }); }}><Plus size={16}/>Agregar persona</button>
          </fieldset>
        </>}
        <label className="news-image-upload"><ImagePlus size={21} aria-hidden="true"/><span>{design.template === 'afiche' ? 'Adjuntar afiche completo' : 'Agregar o reemplazar imagen'}<small>JPG, PNG, WebP o GIF · Máximo 10 MB</small></span><input aria-label={design.template === 'afiche' ? 'Adjuntar afiche completo' : 'Agregar o reemplazar imagen'} type="file" accept="image/jpeg,image/png,image/webp,image/gif" required={design.template === 'afiche' && !existingImage && !form.image} onChange={event => { const image = event.target.files?.[0]; if (image) { setImagePreview(URL.createObjectURL(image)); onChange({ ...form, image }); } }}/></label>
        {form.image && <p className="news-image-selection">{form.image.name}<button type="button" onClick={() => { const next = { ...form }; delete next.image; setImagePreview(undefined); onChange(next); }}>Quitar imagen elegida</button></p>}
        {existingImage && !form.image && <p className="news-design-hint">Se conserva la imagen actual si no elegís otra.</p>}
      </div>
      {children}
    </div>
      <aside className="news-live-preview" aria-label="Vista previa de la noticia">
        <div className="news-preview-heading"><span>Así se verá tu noticia</span><small>Formato aplicado: {newsOccasions.find(item => item.id === data.occasion)?.name ?? newsTemplates.find(item => item.id === design.template)?.name}</small><p>Se actualiza mientras completás los datos. Todavía no está publicada.</p></div>
        <div className="news-preview-modes" role="group" aria-label="Formato de la vista previa">
          <button type="button" aria-pressed={previewMode === 'full'} disabled={exporting} onClick={() => { setPreviewMode('full'); }}>Noticia completa</button>
          <button type="button" aria-pressed={previewMode === 'home'} disabled={exporting} onClick={() => { setPreviewMode('home'); }}>En Inicio</button>
        </div>
        {previewMode === 'full' && <div className="news-preview-download"><button type="button" disabled={exporting || !form.title.trim() || !form.content.trim()} onClick={() => { void exportPdf(); }}><Download size={16} aria-hidden="true"/>{exporting ? 'Generando PDF…' : 'Descargar PDF'}</button><small>Descarga la noticia completa, sin publicarla.</small></div>}
        {exportError && <p role="alert" className="news-export-error">{exportError}</p>}
        <div className="news-preview-content">
          {previewMode === 'full' ? <div ref={poster}><NewsPoster title={form.title} content={form.content} design={design} imageSrc={imagePreview ?? existingImage} preview/></div> : <NewsHomePreview form={form} imageSrc={imagePreview ?? existingImage}/>}
        </div>
      </aside>
    </div>
  </div>;
}
