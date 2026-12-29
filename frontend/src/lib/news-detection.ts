import { newNewsDesign, newsOccasions, type NewsDesign, type NewsOccasion, type NewsTemplate } from './news-design';

type Match = { template: NewsTemplate; occasion: NewsOccasion; palette: NewsDesign['data']['palette']; rescheduled?: boolean };
export type NewsDetection = { match: Match | null; ambiguous: boolean };
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const occasionRules: { occasion: NewsOccasion; expression: RegExp }[] = [
  { occasion: 'patria', expression: /\b(independencia|9 de julio|25 de mayo|revolucion de mayo|dia de la bandera|20 de junio|fecha patria)\b/ },
  { occasion: 'san_martin', expression: /\b(san martin|padre de la patria)\b/ },
  { occasion: 'madre', expression: /\b(dia de la madre|dia de las madres|feliz dia a (todas )?las mamas)\b/ },
  { occasion: 'padre', expression: /\b(dia del padre|dia de los padres|feliz dia a (todos )?los papas)\b/ },
  { occasion: 'ninez', expression: /\b(dia de la ninez|dia del nino|dia de las infancias|dia de los ninos)\b/ },
  { occasion: 'navidad', expression: /\b(navidad|nochebuena|saludo navideno|saludos navidenos|felicitacion navidena|felicitaciones navidenas)\b/ },
  { occasion: 'respeto', expression: /\b(respeto por nuestra historia)\b/ },
  { occasion: 'recursos', expression: /\b(cuidado de los recursos)\b/ },
  { occasion: 'transparencia', expression: /\btransparencia\b/ },
  { occasion: 'personas', expression: /\borientacion a las personas\b/ },
  { occasion: 'flexibilidad', expression: /\bflexibilidad\b/ },
];
const templateRules: { template: NewsTemplate; expression: RegExp }[] = [
  { template: 'nacimiento', expression: /\b(nacimiento|nacio|nacieron|bebe|recien nacido|recien nacida)\b/ },
  { template: 'jubilacion', expression: /\b(jubilacion|se jubila|se jubilo)\b/ },
  { template: 'cumpleanos', expression: /\b(cumpleanos|cumpleaneros|cumpleaneras|cumples del mes)\b/ },
  { template: 'aniversario', expression: /\b(aniversario|anos de historia|anos de talca)\b/ },
  { template: 'bienvenida', expression: /\b(bienvenid[oa]s?|nuevo ingreso|nuevos ingresos|se incorpora|se suma al equipo|ha ingresado|ingreso a la empresa)\b/ },
  { template: 'evento', expression: /\b(evento|invitacion|los esperamos|encuentro|brindis|reprogramad[oa]|fiesta|capacitacion)\b/ },
  { template: 'valor', expression: /\b(nuestros valores|manifiesto talca)\b/ },
];

/** Deterministic, local-only suggestion. Never chooses recipients or invents personal data. */
export function detectNewsDesign(title: string, content: string): NewsDetection {
  const heading = normalize(title), body = normalize(content);
  const candidates: { match: Match; score: number }[] = [];
  const add = (template: NewsTemplate, occasion: NewsOccasion, expression: RegExp) => {
    const score = expression.test(heading) ? 3 : expression.test(body) ? 1 : 0;
    if (!score) return;
    const palette = newsOccasions.find(item => item.id === occasion)?.palette ?? newNewsDesign(template).data.palette;
    candidates.push({ match: { template, occasion, palette, ...(template === 'evento' ? { rescheduled: /\breprogramad[oa]\b/.test(`${heading} ${body}`) } : {}) }, score });
  };
  for (const rule of occasionRules) {
    if (['transparencia', 'flexibilidad'].includes(rule.occasion) && heading !== rule.occasion && !/\b(valor|valores|manifiesto)\b/.test(`${heading} ${body}`)) continue;
    const definition = newsOccasions.find(item => item.id === rule.occasion);
    if (definition) add(definition.template, rule.occasion, rule.expression);
  }
  for (const rule of templateRules) add(rule.template, 'general', rule.expression);
  // A newborn's welcome is a birth; the company birthday is an anniversary.
  const birth = candidates.find(item => item.match.template === 'nacimiento');
  if (birth) candidates.splice(0, candidates.length, ...candidates.filter(item => item.match.template !== 'bienvenida'));
  if (/\bcumpleanos (de la empresa|de talca)\b/.test(`${heading} ${body}`)) {
    candidates.splice(0, candidates.length, ...candidates.filter(item => item.match.template !== 'cumpleanos'));
    candidates.push({ match: { template: 'aniversario', occasion: 'general', palette: 'azul' }, score: 3 });
  }
  const best = Math.max(0, ...candidates.map(item => item.score));
  const winners = candidates.filter(item => item.score === best);
  const templates = new Set(winners.map(item => item.match.template));
  const specific = winners.filter(item => item.match.occasion !== 'general');
  const ambiguous = templates.size > 1 || new Set(specific.map(item => item.match.occasion)).size > 1;
  return { match: ambiguous ? null : (specific[0] ?? winners[0])?.match ?? null, ambiguous };
}

export function detectedDesign(detection: NewsDetection, current: NewsDesign, drafts: Partial<Record<NewsTemplate, NewsDesign>> = {}): NewsDesign {
  const match = detection.match;
  if (!match) return current.template === 'comunicado' ? current : drafts.comunicado ?? newNewsDesign('comunicado');
  const sameTemplate = current.template === match.template;
  const previous = sameTemplate ? current : drafts[match.template] ?? newNewsDesign(match.template);
  const sameOccasion = (previous.data.occasion ?? 'general') === match.occasion;
  return { template: match.template, data: { ...previous.data,
    ...(!sameOccasion || !sameTemplate && !drafts[match.template] ? { palette: match.palette } : {}),
    occasion: match.occasion,
    ...(match.template === 'evento' && match.rescheduled ? { rescheduled: true } : {}),
  } };
}
