import { z } from 'zod';

export const templateIds = ['comunicado', 'bienvenida', 'nacimiento', 'cumpleanos', 'jubilacion', 'aniversario', 'evento', 'pausas_activas', 'efemeride', 'valor', 'afiche'] as const;
export const paletteIds = ['azul', 'celeste', 'rosa', 'lila', 'verde', 'amarillo', 'naranja', 'gris'] as const;
export const occasionIds = ['general', 'patria', 'san_martin', 'bandera', 'revolucion_mayo', 'trabajador', 'aguas_gaseosas', 'mujer', 'madre', 'padre', 'ninez', 'navidad', 'respeto', 'recursos', 'transparencia', 'personas', 'flexibilidad'] as const;
export const newsDesignSchema = z.object({
  template: z.enum(templateIds),
  data: z.object({
    palette: z.enum(paletteIds).default('azul'),
    reference: z.boolean().optional(),
    fixed_artwork: z.boolean().optional(),
    birth_variant: z.enum(['hijo', 'hija']).optional(),
    occasion: z.enum(occasionIds).optional(),
    person_name: z.string().optional(), position: z.string().optional(), collaborator: z.string().optional(),
    event_date: z.string().optional(), time_from: z.string().optional(), time_until: z.string().optional(),
    place: z.string().optional(), rsvp: z.string().optional(), rescheduled: z.boolean().optional(),
    intro: z.string().max(240).optional(), instructor: z.string().max(140).optional(),
    years: z.number().optional(), month: z.number().optional(),
    people: z.array(z.object({ day: z.number(), name: z.string(), sector: z.string().optional() })).optional(),
  }),
});
export type NewsDesign = z.infer<typeof newsDesignSchema>;
export type NewsTemplate = NewsDesign['template'];
export type NewsOccasion = NonNullable<NewsDesign['data']['occasion']>;
export const fixedNewsOccasions: readonly NewsOccasion[] = ['trabajador', 'revolucion_mayo', 'ninez', 'madre', 'navidad', 'patria', 'aguas_gaseosas', 'padre', 'san_martin', 'bandera', 'mujer'];
export const isFixedNews = (design?: NewsDesign | null) => design?.template === 'efemeride' && !!design.data.fixed_artwork && !!design.data.occasion && fixedNewsOccasions.includes(design.data.occasion);
export const newsOccasions: { id: NewsOccasion; name: string; template: 'efemeride' | 'valor'; palette: NewsDesign['data']['palette'] }[] = [
  { id: 'patria', name: 'Día de la Independencia', template: 'efemeride', palette: 'celeste' },
  { id: 'san_martin', name: 'Gral. San Martín', template: 'efemeride', palette: 'azul' },
  { id: 'bandera', name: 'Día de la Bandera', template: 'efemeride', palette: 'celeste' },
  { id: 'revolucion_mayo', name: 'Revolución de Mayo', template: 'efemeride', palette: 'celeste' },
  { id: 'trabajador', name: 'Día del Trabajador', template: 'efemeride', palette: 'azul' },
  { id: 'aguas_gaseosas', name: 'Día del Trabajador de Aguas Gaseosas', template: 'efemeride', palette: 'azul' },
  { id: 'mujer', name: 'Día de la Mujer', template: 'efemeride', palette: 'azul' },
  { id: 'madre', name: 'Día de la Madre', template: 'efemeride', palette: 'azul' },
  { id: 'padre', name: 'Día del Padre', template: 'efemeride', palette: 'azul' },
  { id: 'ninez', name: 'Día de la Niñez', template: 'efemeride', palette: 'azul' },
  { id: 'navidad', name: 'Navidad', template: 'efemeride', palette: 'azul' },
  { id: 'respeto', name: 'Respeto por nuestra historia', template: 'valor', palette: 'azul' },
  { id: 'recursos', name: 'Cuidado de los recursos', template: 'valor', palette: 'verde' },
  { id: 'transparencia', name: 'Transparencia', template: 'valor', palette: 'gris' },
  { id: 'personas', name: 'Orientación a las personas', template: 'valor', palette: 'naranja' },
  { id: 'flexibilidad', name: 'Flexibilidad', template: 'valor', palette: 'amarillo' },
];
export const newsMonths = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const newsTemplates: { id: NewsTemplate; name: string; description: string; title: string; content: string; palette: NewsDesign['data']['palette'] }[] = [
  { id: 'comunicado', name: 'Comunicado', description: 'Diseño general de Talca', title: '', content: '', palette: 'azul' },
  { id: 'bienvenida', name: 'Nuevo ingreso', description: 'Nombre y puesto, sin foto adjunta', title: '¡Damos la bienvenida!', content: 'Nos alegra que seas parte de la familia Talca. ¡Te deseamos un gran comienzo!', palette: 'azul' },
  { id: 'nacimiento', name: 'Nacimiento', description: 'Una nueva alegría en la familia', title: '¡Bienvenido a la familia Talca!', content: 'Felicitamos a nuestro colaborador por esta nueva llegada. ¡Les enviamos nuestros mejores deseos!', palette: 'celeste' },
  { id: 'cumpleanos', name: 'Cumpleaños del mes', description: 'Lista de personas y días', title: '¡Celebramos!', content: '¡Feliz cumpleaños a quienes celebran este mes! Sigamos compartiendo buenos momentos.', palette: 'azul' },
  { id: 'jubilacion', name: 'Jubilación', description: 'Trayectoria y una nueva etapa', title: 'Celebramos una nueva etapa', content: 'Después de tantos años compartidos comienza una nueva etapa. ¡Feliz jubilación! Gracias por tanto.', palette: 'azul' },
  { id: 'aniversario', name: 'Aniversario', description: 'Años de historia y crecimiento', title: 'Creciendo juntos', content: 'Celebramos nuestra historia, compromiso y crecimiento compartido. ¡Gracias por ser parte de Talca!', palette: 'azul' },
  { id: 'evento', name: 'Evento o invitación', description: 'Día, horario, lugar y confirmación', title: '¡Los esperamos!', content: 'Una oportunidad para encontrarnos, compartir y celebrar todo lo que construimos como equipo.', palette: 'azul' },
  { id: 'pausas_activas', name: 'Pausas activas', description: 'Aviso, días y fechas de los encuentros, y persona que coordina', title: 'Pausas\nactivas', content: '', palette: 'verde' },
  { id: 'efemeride', name: 'Fecha especial', description: 'Fechas patrias, Navidad y días especiales', title: 'Una fecha para compartir', content: 'Celebramos juntos esta fecha especial. Gracias por ser parte de la familia Talca.', palette: 'celeste' },
  { id: 'valor', name: 'Nuestros valores', description: 'Un mensaje de nuestra cultura', title: 'Nuestros valores', content: 'Compartí el valor y una acción concreta que lo represente en nuestro trabajo diario.', palette: 'amarillo' },
  { id: 'afiche', name: 'Afiche ya diseñado', description: 'Subí la pieza completa, sin recortes', title: '', content: '', palette: 'azul' },
];

// Editor categories can be clearer without changing the saved design format.
export type NewsEditorType = NewsTemplate | 'dias_patrios';
type EditorType = { id: NewsEditorType; name: string; description: string };
export const newsEditorTypes: EditorType[] = newsTemplates.flatMap((template): EditorType[] => template.id === 'efemeride' ? [
  { id: 'dias_patrios', name: 'Días patrios', description: 'Independencia, San Martín, Bandera y Revolución de Mayo' },
  { ...template, description: 'Días de la Madre, del Padre, de la Niñez, de la Mujer, del Trabajador, de Aguas Gaseosas y Navidad' },
] : [template]);
export const isPatrioticOccasion = (occasion?: NewsOccasion) => ['patria', 'san_martin', 'bandera', 'revolucion_mayo'].some(value => value === occasion);
export const newsEditorType = (design: NewsDesign): NewsEditorType => design.template === 'efemeride' && isPatrioticOccasion(design.data.occasion) ? 'dias_patrios' : design.template;

export function newNewsDesign(template: NewsTemplate): NewsDesign {
  const definition = newsTemplates.find(item => item.id === template);
  return { template, data: { palette: definition?.palette ?? 'azul',
    ...(!['comunicado', 'afiche'].includes(template) ? { reference: true } : {}),
    ...(template === 'cumpleanos' ? { month: new Date().getMonth() + 1, people: [{ day: 1, name: '', sector: '' }] } : {}),
    ...(template === 'pausas_activas' ? { intro: 'NO TE PIERDAS DE\nNUESTROS\nPRÓXIMOS\nENCUENTROS', instructor: 'Profesora Julieta Annibaldi' } : {}),
  } };
}

export function newsDate(value: string | undefined) {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00-03:00`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric' });
}
