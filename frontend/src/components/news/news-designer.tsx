import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Download, ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { NewsInput } from '../../api/rrhh';
import { fixedNewsOccasions, isFixedNews, isPatrioticOccasion, newNewsDesign, newsEditorType, newsEditorTypes, newsMonths, newsOccasions, newsTemplates, paletteIds, type NewsDesign, type NewsEditorType, type NewsOccasion, type NewsTemplate } from '../../lib/news-design';
import { SearchableSelect } from '../ui/searchable-select';
import { NewsPoster } from './news-poster';
import { NewsHomePreview } from './news-home-preview';
import { downloadNewsPdf } from '../../lib/news-pdf';
import { newsReferenceCopy, newsTextLines } from '../../lib/news-reference';

type Props = { form: NewsInput; onChange: (value: NewsInput) => void; existingImage?: string | undefined; children?: ReactNode; onPublishReadyChange?: (ready: boolean) => void };
const colors = { azul: 'Azul Talca', celeste: 'Celeste', rosa: 'Rosa', lila: 'Lila', verde: 'Verde', amarillo: 'Amarillo', naranja: 'Naranja', gris: 'Gris' };

export function NewsDesigner({ form, onChange: commitForm, existingImage, children, onPublishReadyChange }: Props) {
  const [imagePreview, setImagePreview] = useState<string>();
  const [mobilePreview, setMobilePreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<'full' | 'home'>('full');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const poster = useRef<HTMLDivElement>(null);
  const [typeChosen, setTypeChosen] = useState(() => !!form.title.trim() || !!form.content.trim());
  const drafts = useRef<Partial<Record<NewsEditorType, NewsDesign>>>({});
  const imageDrafts = useRef<Partial<Record<NewsTemplate, File>>>({});
  const initialFixedOccasion = useRef(isFixedNews(form.design) ? form.design?.data.occasion : undefined);
  const [originalStatus, setOriginalStatus] = useState<{ src: string; loaded: boolean; failed: boolean }>();
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  const design = form.design ?? newNewsDesign('comunicado');
  const data = design.data;
  const fixed = isFixedNews(design);
  const editableExistingImage = initialFixedOccasion.current ? undefined : existingImage;
  const originalSrc = fixed ? existingImage && initialFixedOccasion.current === data.occasion ? existingImage : `/api/v1/news/artworks/${data.occasion ?? ''}` : undefined;
  const publishReady = !fixed || (!!originalSrc && originalStatus?.src === originalSrc && originalStatus.loaded);
  useEffect(() => { onPublishReadyChange?.(publishReady); }, [onPublishReadyChange, publishReady]);
  const previewImage = fixed ? originalSrc : imagePreview ?? editableExistingImage;
  const editorType = newsEditorType(design);
  const occasionLabel = editorType === 'dias_patrios' ? 'Día patrio' : 'Diseño de la pieza';
  const occasions = newsOccasions.filter(item => item.template === design.template && (editorType === 'dias_patrios' ? isPatrioticOccasion(item.id) : !isPatrioticOccasion(item.id)));
  const acceptsImage = ['jubilacion', 'afiche'].includes(design.template);
  const onChange = (next: NewsInput) => {
    const template = next.design?.template ?? 'comunicado';
    if (template !== design.template) {
      // Keep a picked file in its own draft, never attach it to another type.
      if (form.image) imageDrafts.current[design.template] = form.image;
      const image = ['jubilacion', 'afiche'].includes(template) ? imageDrafts.current[template] : undefined;
      const updated = { ...next };
      delete updated.image;
      if (image) updated.image = image;
      setImagePreview(image ? URL.createObjectURL(image) : undefined);
      commitForm(updated);
    } else commitForm(next);
  };
  const changeText = (key: 'title' | 'content', value: string) => {
    onChange({ ...form, [key]: value });
  };
  const withReferenceText = (nextDesign: NewsDesign) => {
    const previous = newsReferenceCopy(design), next = newsReferenceCopy(nextDesign);
    return { ...form, design: nextDesign,
      title: isFixedNews(nextDesign) || !form.title || newsTextLines(form.title) === previous.title ? next.title : form.title,
      content: isFixedNews(nextDesign) || !form.content || newsTextLines(form.content) === previous.content ? next.content : form.content,
    };
  };
  const changeData = (changes: Partial<NewsDesign['data']>) => {
    const nextDesign = { ...design, data: { ...data, ...changes } };
    onChange(nextDesign.data.reference ? withReferenceText(nextDesign) : { ...form, design: nextDesign });
  };
  const choose = (template: NewsEditorType) => {
    setTypeChosen(true);
    drafts.current[editorType] = design;
    const draft = drafts.current[template] ?? (template === 'dias_patrios' ? { template: 'efemeride', data: { reference: true, fixed_artwork: true, occasion: 'patria', palette: 'celeste' } } satisfies NewsDesign : newNewsDesign(template));
    const nextDesign = draft.template === 'efemeride' && draft.data.occasion && fixedNewsOccasions.includes(draft.data.occasion) ? { ...draft, data: { ...draft.data, fixed_artwork: true } } : draft;
    onChange(withReferenceText(nextDesign));
  };
  const restoreReference = () => {
    const palette = design.template === 'nacimiento' && data.birth_variant === 'hija' ? 'rosa' : newsOccasions.find(item => item.id === data.occasion)?.palette ?? newsTemplates.find(item => item.id === design.template)?.palette ?? 'azul';
    const nextDesign = { ...design, data: { ...data, reference: true, palette } };
    const original = newsReferenceCopy(nextDesign);
    onChange({ ...form, design: nextDesign, title: original.title, content: original.content });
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
    <section className="news-type-panel news-design-fields" aria-labelledby="news-type-title"><h3 id="news-type-title">1. Tipo de noticia</h3>
      <label>Tipo de noticia<SearchableSelect aria-label="Tipo de noticia" required value={typeChosen ? editorType : ''} onChange={event => { choose(event.target.value as NewsEditorType); }}><option value="" disabled>Seleccioná el tipo de noticia</option>{newsEditorTypes.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</SearchableSelect></label>
      <p className="news-design-hint">{typeChosen ? newsEditorTypes.find(item => item.id === editorType)?.description : 'Primero elegí qué querés comunicar. Después completá los datos de esa noticia.'}</p>
      {typeChosen && ['efemeride', 'valor'].includes(design.template) && <label>{occasionLabel}<SearchableSelect aria-label={occasionLabel} value={data.occasion ?? 'general'} onChange={event => {
        const occasion = event.target.value as NewsOccasion;
        const definition = newsOccasions.find(item => item.id === occasion);
        changeData({ occasion, palette: definition?.palette ?? data.palette, ...(design.template === 'efemeride' ? { reference: true, fixed_artwork: fixedNewsOccasions.includes(occasion) } : {}) });
      }}>{editorType !== 'dias_patrios' && <option value="general">Diseño general</option>}{occasions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label>}
    </section>
    {typeChosen && <>
      <div className="news-design-fields news-specific-fields"><h3>2. Datos de la noticia</h3>
        {fixed ? <>
          <p>Se seleccionó automáticamente el JPG original de esta noticia. Sus textos, colores y diseño no se modifican. Solo completá los destinatarios y cuándo publicarla.</p>
          <img key={originalSrc} src={originalSrc} alt="" hidden data-original-probe="true" onLoad={() => { if (originalSrc) setOriginalStatus({ src: originalSrc, loaded: true, failed: false }); }} onError={() => { if (originalSrc) setOriginalStatus({ src: originalSrc, loaded: false, failed: true }); }}/>
          {!publishReady && <p role="status">{originalStatus?.src === originalSrc && originalStatus?.failed ? 'Falta incorporar el JPG original de esta noticia al catálogo. No se puede publicar ni descargar hasta que esté disponible.' : 'Comprobando la imagen original…'}</p>}
        </> : <>
        {['bienvenida', 'jubilacion', 'nacimiento'].includes(design.template) && textField('person_name', design.template === 'nacimiento' ? 'Nombre del bebé' : 'Nombre de la persona')}
        {design.template === 'bienvenida' && textField('position', 'Puesto o cargo')}
        {design.template === 'nacimiento' && <>{data.reference && <label>Saludo de nacimiento<SearchableSelect aria-label="Saludo de nacimiento" value={data.birth_variant ?? 'hijo'} onChange={event => { changeData({ birth_variant: event.target.value as 'hijo' | 'hija', palette: event.target.value === 'hija' ? 'rosa' : 'celeste' }); }}><option value="hijo">¡Bienvenido! · Hijo</option><option value="hija">¡Bienvenida! · Hija</option></SearchableSelect></label>}{textField('collaborator', 'Nombre del colaborador o colaboradora')}{dateField('event_date', 'Fecha de nacimiento')}</>}
        {design.template === 'aniversario' && <label>Años que celebramos<input type="number" min={1} max={999} required value={data.years ?? ''} onChange={event => { changeData({ years: event.target.value ? Number(event.target.value) : undefined }); }}/></label>}
        {design.template === 'pausas_activas' && <>
          <label>Aviso de los encuentros<textarea aria-label="Aviso de los encuentros" value={data.intro ?? ''} rows={4} maxLength={240} onChange={event => { changeData({ intro: event.target.value }); }}/></label>
          <label>Quién coordina<input value={data.instructor ?? ''} maxLength={140} onChange={event => { changeData({ instructor: event.target.value }); }}/></label>
          <p className="news-design-hint">En Contenido podés cambiar los días, las fechas y el mensaje final. Las fechas del ejemplo son las del afiche de referencia: revisalas antes de publicar. No hace falta adjuntar una imagen.</p>
        </>}
        {design.template === 'evento' && <>
          <label className="news-inline-check"><input type="checkbox" checked={data.rescheduled ?? false} onChange={event => { changeData({ rescheduled: event.target.checked }); }}/>Mostrar «Reprogramado»</label>
          {dateField('event_date', 'Fecha del encuentro')}
          <div className="news-two-fields">{dateField('time_from', 'Hora de inicio')}{dateField('time_until', 'Hora de finalización')}</div>
          {textField('place', 'Lugar')}{textField('rsvp', 'Cómo y hasta cuándo confirmar asistencia', false)}
          {data.reference && <label>Años del aniversario (opcional)<input type="number" min={1} max={999} value={data.years ?? ''} onChange={event => { changeData({ years: event.target.value ? Number(event.target.value) : undefined }); }}/></label>}
          {!!data.time_from && !!data.time_until && data.time_until <= data.time_from && <p role="alert">La finalización debe ser posterior al inicio del evento.</p>}
        </>}
        {design.template === 'cumpleanos' && <>
          <label>Mes de cumpleaños<SearchableSelect aria-label="Mes de cumpleaños" value={data.month ?? 1} onChange={event => { changeData({ month: Number(event.target.value) }); }}>{newsMonths.map((month, index) => <option value={index + 1} key={month}>{month}</option>)}</SearchableSelect></label>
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
        <label>Título<textarea aria-label="Título" value={form.title} onChange={event => { changeText('title', event.target.value); }} required rows={2} maxLength={200} placeholder="Título que verá el equipo"/></label>
        <label>Contenido<textarea aria-label="Contenido" value={form.content} onChange={event => { changeText('content', event.target.value); }} required rows={4} maxLength={100000} placeholder="Escribí el mensaje que querés compartir."/><small>{design.template === 'afiche' ? 'Describí la información del afiche para que también se pueda leer como texto.' : 'Podés escribir con tus palabras; el sistema no modifica tu mensaje.'}</small></label>
        {!['comunicado', 'afiche'].includes(design.template) && <div className="news-reference-reset"><p>Los textos y la distribución de referencia se conservan al completar los datos. Si los editaste, podés recuperarlos acá.</p><button type="button" onClick={restoreReference}>Restaurar textos y diseño de referencia</button></div>}
        {!['comunicado', 'afiche'].includes(design.template) && <fieldset className="news-palette-picker"><legend>Color de la pieza</legend><div>{paletteIds.map(palette => <button key={palette} type="button" className={`news-palette-swatch news-palette--${palette}`} aria-label={colors[palette]} aria-pressed={data.palette === palette} title={colors[palette]} onClick={() => { changeData({ palette }); }}>{data.palette === palette && <Check size={16} aria-hidden="true"/>}</button>)}</div></fieldset>}
        {acceptsImage ? <label className="news-image-upload"><ImagePlus size={21} aria-hidden="true"/><span>{design.template === 'afiche' ? 'Adjuntar afiche completo' : 'Foto para la jubilación (opcional)'}<small>JPG, PNG, WebP o GIF · Máximo 10 MB</small></span><input aria-label={design.template === 'afiche' ? 'Adjuntar afiche completo' : 'Foto para la jubilación (opcional)'} type="file" accept="image/jpeg,image/png,image/webp,image/gif" required={design.template === 'afiche' && !editableExistingImage && !form.image} onChange={event => { const image = event.target.files?.[0]; if (image) { setImagePreview(URL.createObjectURL(image)); onChange({ ...form, image }); } }}/></label> : <p className="news-design-hint">Este formato no necesita foto ni imagen adjunta. Se arma con los datos que completás.</p>}
        {acceptsImage && form.image && <p className="news-image-selection">{form.image.name}<button type="button" onClick={() => { const next = { ...form }; delete next.image; Reflect.deleteProperty(imageDrafts.current, design.template); setImagePreview(undefined); onChange(next); }}>Quitar imagen elegida</button></p>}
        {editableExistingImage && !form.image && <p className="news-design-hint">{acceptsImage ? 'Se conserva la imagen actual si no elegís otra.' : 'Esta noticia ya tenía una imagen guardada; se conserva sin pedirte otra.'}</p>}
        </>}
      </div>
      {children}
    </>}
    </div>
      <aside className="news-live-preview" aria-label="Vista previa de la noticia">
        <div className="news-preview-heading"><span>Así se verá tu noticia</span><small>Formato aplicado: {newsOccasions.find(item => item.id === data.occasion)?.name ?? newsTemplates.find(item => item.id === design.template)?.name}</small><p>Se actualiza mientras completás los datos. Todavía no está publicada.</p></div>
        <div className="news-preview-modes" role="group" aria-label="Formato de la vista previa">
          <button type="button" aria-pressed={previewMode === 'full'} disabled={exporting} onClick={() => { setPreviewMode('full'); }}>Noticia completa</button>
          <button type="button" aria-pressed={previewMode === 'home'} disabled={exporting} onClick={() => { setPreviewMode('home'); }}>En Inicio</button>
        </div>
        {previewMode === 'full' && <div className="news-preview-download"><button type="button" disabled={exporting || !publishReady || !form.title.trim() || !form.content.trim()} onClick={() => { void exportPdf(); }}><Download size={16} aria-hidden="true"/>{exporting ? 'Generando PDF…' : 'Descargar PDF'}</button><small>Descarga la noticia completa, sin publicarla.</small></div>}
        {exportError && <p role="alert" className="news-export-error">{exportError}</p>}
        <div className="news-preview-content">
          {previewMode === 'full' ? <div ref={poster}><NewsPoster title={form.title} content={form.content} design={design} imageSrc={previewImage} preview/></div> : <NewsHomePreview form={form} imageSrc={previewImage}/>}
        </div>
      </aside>
    </div>
  </div>;
}
