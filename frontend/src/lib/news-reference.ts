import { newsMonths, newsTemplates, type NewsDesign } from './news-design';

type Block = { text: string; style: 'body' | 'strong' | 'highlight' | 'closing' };
export type ReferenceCopy = { title: string; content: string; blocks: Block[] };
// Multipart/browser line endings must not turn an original into a custom draft.
export const newsTextLines = (value: string) => value.replace(/\r\n?/g, '\n');
const block = (text: string, style: Block['style'] = 'body'): Block => ({ text, style });
const copy = (title: string, blocks: Block[]): ReferenceCopy => ({ title, blocks, content: blocks.map(item => item.text).join('\n\n') });

/** Text transcribed from the supplied pieces. Only explicit form data varies. */
export function newsReferenceCopy(design: NewsDesign): ReferenceCopy {
  const { template, data } = design;
  if (template === 'bienvenida') return copy('DAMOS LA BIENVENIDA A', [block('Que ha ingresado\na la empresa como:')]);
  if (template === 'nacimiento') {
    const daughter = data.birth_variant === 'hija';
    return copy(daughter ? '¡Bienvenida!' : '¡Bienvenido!', [
      block(`Le damos la bienvenida a la familia Talca y felicitamos a nuestro ${daughter ? 'colaborador' : 'Colaborador'} ${data.collaborator || '[nombre del colaborador]'} por el nacimiento de su ${daughter ? 'hija' : 'hijo'}.`),
      block('¡Le enviamos nuestros mejores deseos!', 'closing'),
    ]);
  }
  if (template === 'cumpleanos') return copy('¡CELEBRAMOS!', [block(`Cumpleaños de ${newsMonths[(data.month ?? 1) - 1]?.toUpperCase() ?? ''}`)]);
  if (template === 'jubilacion') return copy('CELEBRAMOS UNA NUEVA ETAPA', [
    block('Después de tantos años\ncompartidos comienza una\nnueva etapa:'),
    block('¡FELIZ JUBILACIÓN!', 'strong'), block('GRACIAS POR TANTO', 'strong'),
  ]);
  if (template === 'aniversario') return copy(`HOY CELEBRAMOS ${String(data.years ?? '—')} AÑOS\nDE HISTORIA, COMPROMISO\nY CRECIMIENTO COMPARTIDO`, [
    block('Un camino construido sobre nuestros\nvalores y gracias a las personas que los\nhacen realidad cada día.'),
    block('Detrás de cada logro hay esfuerzo,\ndedicación y un equipo que hace posible\nque sigamos creciendo.'),
    block(`${String(data.years ?? '—')} AÑOS DE HISTORIA NOS UNEN.`, 'strong'),
    block('Y muchos más nos esperan para seguir\nconstruyendo juntos.', 'strong'),
    block('¡GRACIAS POR SER\nPARTE DE TALCA!', 'closing'),
  ]);
  if (template === 'evento') return copy('QUEREMOS ENCONTRARNOS,\nCOMPARTIR UN LINDO\nMOMENTO Y CELEBRAR JUNTOS', [
    block('TODO LO QUE VENIMOS\nCONSTRUYENDO COMO EQUIPO'),
    block('Será una oportunidad para dejar por\nun ratito la rutina, reencontrarnos y\ndisfrutar de un espacio entre\ncompañeros.'),
    block('¡LOS ESPERAMOS\nPARA BRINDAR Y\nCELEBRAR JUNTOS!', 'closing'),
  ]);
  if (template === 'pausas_activas') return copy('Pausas\nactivas', [
    block('Por tres semanas las pausas serán\nlos días viernes y después\nretomamos a los\nMartes\nViernes 5/6\nViernes 12/6\nViernes 19/6', 'highlight'),
    block('Mueve el cuerpo,\ndespeja la mente!', 'closing'),
  ]);
  switch (data.occasion) {
    case 'bandera': return copy('DÍA DE LA\nBANDERA', [
      block('Un solo sentimiento, una\nmisma bandera. Orgullosos\nde los colores que nos unen\nen cada rincón del país.'),
      block('¡FELIZ DÍA!', 'closing'),
    ]);
    case 'revolucion_mayo': return copy('REVOLUCIÓN\nDE MAYO', [
      block('¡Un brindis con sabor\nnacional! Celebramos\nel orgullo de ser\nargentinos con el\ncompromiso de seguir\ncreciendo juntos.'),
      block('¡VIVA LA PATRIA,\nEQUIPO!', 'closing'),
    ]);
    case 'trabajador': return copy('1 DE MAYO', [block('Feliz día del Trabajador.', 'highlight')]);
    case 'aguas_gaseosas': return copy('DÍA DEL\nTRABAJADOR\nDE AGUAS\nGASEOSAS', [
      block('HOY QUEREMOS RECONOCER,\nCON MUCHO ORGULLO Y EMOCIÓN,\nA CADA PERSONA QUE FORMA\nPARTE DE ESTE EQUIPO'),
      block('¡FELIZ DÍA!', 'closing'),
    ]);
    case 'mujer': return copy('DÍA DE\nLA MUJER', [
      block('EN ESTE DÍA DE LA MUJER QUEREMOS\nRECONOCER Y AGRADECER LA\nDEDICACIÓN, LA SENSIBILIDAD,\nLA FUERZA Y EL COMPROMISO QUE\nCADA MUJER APORTA DÍA A DÍA.'),
      block('¡FELIZ DÍA!', 'closing'),
    ]);
    case 'patria': return copy('DÍA DE LA INDEPENDENCIA', [
      block('Libres para elegir,\nunidos para trabajar.'),
      block('Celebremos nuestra\nindependencia con el\nsabor que nos identifica.'),
      block('¡FELIZ 9 DE JULIO!', 'highlight'),
    ]);
    case 'san_martin': return copy('GRAL. SAN MARTÍN', [
      block('HONRAMOS LA\nGRANDEZA Y EL\nLIDERAZGO DEL\nPADRE DE LA PATRIA.', 'strong'),
      block('Un ejemplo que nos inspira a\nsuperar cualquier desafío en equipo.'),
    ]);
    case 'madre': return copy('DÍA DE LA MADRE', [
      block('Para las que tienen la\nreceta perfecta del amor\ny la paciencia.'),
      block('¡FELIZ DÍA A TODAS\nLAS MAMÁS DE\nNUESTRO EQUIPO!', 'strong'),
    ]);
    case 'padre': return copy('DÍA DEL PADRE', [
      block('A los papás que\nrefrescan nuestros días\ncon su esfuerzo y alegría'),
      block('¡FELIZ DÍA!', 'strong'),
      block('GRACIAS POR\nSER PARTE DE LA\nFAMILIA TALCA.', 'strong'),
    ]);
    case 'ninez': return copy('DÍA DE LA NIÑEZ', [
      block('Que nunca falte la chispa\ny la alegría de jugar.'),
      block('¡FELIZ DÍA A LOS\nBAJITOS DE LA\nFAMILIA TALCA!', 'strong'),
      block('Sigamos compartiendo\nmomentos dulces.'),
    ]);
    case 'navidad': return copy('¡FELIZ NAVIDAD, EQUIPO TALCA!', [
      block('QUE ESTA NAVIDAD NOS ENCUENTRE\nCERCA DE QUIENES MÁS QUEREMOS,\nCOMPARTIENDO ABRAZOS, ALEGRÍA Y\nMOMENTOS QUE QUEDEN EN EL CORAZÓN.'),
      block('GRACIAS POR SER PARTE\nDE ESTA GRAN FAMILIA.'),
      block('¡LES DESEAMOS UNA\nHERMOSA NAVIDAD,\nLLENA DE AMOR Y PAZ!', 'closing'),
    ]);
    case 'respeto': return copy('RESPETO\nPOR NUESTRA HISTORIA', [
      block('FRENTE A UN CAMBIO,', 'strong'),
      block('VALORAR LOS LOGROS\nALCANZADOS', 'highlight'),
      block('y el esfuerzo de quienes construyeron la\norganización, integrando esa experiencia\na las nuevas propuestas.'),
    ]);
    case 'recursos': return copy('CUIDADO\nDE LOS RECURSOS', [
      block('UTILIZAR\nCORRECTAMENTE\nLAS HERRAMIENTAS,', 'highlight'),
      block('VEHÍCULOS, EQUIPOS E\nINSTALACIONES DE LA\nEMPRESA,', 'strong'),
      block('informando cualquier desperfecto\nde manera inmediata.'),
    ]);
    case 'transparencia': return copy('TRANSPARENCIA', [
      block('ACTUAR DE MANERA\nCOHERENTE', 'highlight'),
      block('CON LO QUE DECIMOS', 'strong'),
      block('lo que comunicamos es lo que hacemos.'),
    ]);
    case 'personas': return copy('ORIENTACIÓN\nA LAS PERSONAS', [
      block('ACOMPAÑAR A LOS\nCOLABORADORES', 'highlight'),
      block('QUE ESTÁN TENIENDO\nDIFICULTADES', 'strong'),
      block('escuchándolos y acordando acciones\nconcretas para mejorar su desempeño.'),
    ]);
    case 'flexibilidad': return copy('FLEXIBILIDAD', [
      block('REORGANIZAR\nRÁPIDAMENTE LAS\nTAREAS DEL EQUIPO', 'highlight'),
      block('ANTE UNA SITUACIÓN\nIMPREVISTA,', 'strong'),
      block('asegurando la continuidad de la operación.'),
    ]);
    default: {
      const definition = newsTemplates.find(item => item.id === template);
      return copy(definition?.title ?? '', definition?.content ? [block(definition.content)] : []);
    }
  }
}
