import { expect, test } from 'vitest';
import { newNewsDesign, newsOccasions } from './news-design';
import { newsReferenceCopy } from './news-reference';

test('las fechas especiales traen los textos originales, no un saludo genérico', () => {
  const samples = {
    patria: ['DÍA DE LA INDEPENDENCIA', 'Libres para elegir,\nunidos para trabajar.', '¡FELIZ 9 DE JULIO!'],
    san_martin: ['GRAL. SAN MARTÍN', 'HONRAMOS LA\nGRANDEZA Y EL\nLIDERAZGO DEL\nPADRE DE LA PATRIA.', 'Un ejemplo que nos inspira a\nsuperar cualquier desafío en equipo.'],
    bandera: ['DÍA DE LA\nBANDERA', 'Un solo sentimiento, una\nmisma bandera. Orgullosos\nde los colores que nos unen\nen cada rincón del país.', '¡FELIZ DÍA!'],
    revolucion_mayo: ['REVOLUCIÓN\nDE MAYO', '¡Un brindis con sabor\nnacional! Celebramos\nel orgullo de ser\nargentinos con el\ncompromiso de seguir\ncreciendo juntos.', '¡VIVA LA PATRIA,\nEQUIPO!'],
    trabajador: ['1 DE MAYO', 'Feliz día del Trabajador.', 'Feliz día del Trabajador.'],
    aguas_gaseosas: ['DÍA DEL\nTRABAJADOR\nDE AGUAS\nGASEOSAS', 'HOY QUEREMOS RECONOCER,\nCON MUCHO ORGULLO Y EMOCIÓN,\nA CADA PERSONA QUE FORMA\nPARTE DE ESTE EQUIPO', '¡FELIZ DÍA!'],
    mujer: ['DÍA DE\nLA MUJER', 'EN ESTE DÍA DE LA MUJER QUEREMOS\nRECONOCER Y AGRADECER LA\nDEDICACIÓN, LA SENSIBILIDAD,\nLA FUERZA Y EL COMPROMISO QUE\nCADA MUJER APORTA DÍA A DÍA.', '¡FELIZ DÍA!'],
    madre: ['DÍA DE LA MADRE', 'Para las que tienen la\nreceta perfecta del amor\ny la paciencia.', '¡FELIZ DÍA A TODAS\nLAS MAMÁS DE\nNUESTRO EQUIPO!'],
    padre: ['DÍA DEL PADRE', 'A los papás que\nrefrescan nuestros días\ncon su esfuerzo y alegría', 'GRACIAS POR\nSER PARTE DE LA\nFAMILIA TALCA.'],
    ninez: ['DÍA DE LA NIÑEZ', 'Que nunca falte la chispa\ny la alegría de jugar.', 'Sigamos compartiendo\nmomentos dulces.'],
    navidad: ['¡FELIZ NAVIDAD, EQUIPO TALCA!', 'GRACIAS POR SER PARTE\nDE ESTA GRAN FAMILIA.', '¡LES DESEAMOS UNA\nHERMOSA NAVIDAD,\nLLENA DE AMOR Y PAZ!'],
  };
  for (const occasion of newsOccasions.filter(item => item.template === 'efemeride')) {
    const result = newsReferenceCopy({ template: 'efemeride', data: { palette: occasion.palette, occasion: occasion.id } });
    const sample = samples[occasion.id as keyof typeof samples];
    expect(result.title).toBe(sample[0]);
    expect(result.content).toContain(sample[1]);
    expect(result.content).toContain(sample[2]);
    expect(result.content).not.toContain('Celebramos juntos esta fecha especial');
  }
});

test('pausas activas conserva el aviso, los tres encuentros y el cierre del afiche', () => {
  const design = newNewsDesign('pausas_activas');
  expect(design.data).toMatchObject({ reference: true, palette: 'verde', intro: 'NO TE PIERDAS DE\nNUESTROS\nPRÓXIMOS\nENCUENTROS', instructor: 'Profesora Julieta Annibaldi' });
  expect(newsReferenceCopy(design)).toMatchObject({ title: 'Pausas\nactivas', content: 'Por tres semanas las pausas serán\nlos días viernes y después\nretomamos a los\nMartes\nViernes 5/6\nViernes 12/6\nViernes 19/6\n\nMueve el cuerpo,\ndespeja la mente!' });
});

test('los cinco valores conservan su redacción y sus bloques destacados', () => {
  const endings = {
    respeto: 'y el esfuerzo de quienes construyeron la\norganización, integrando esa experiencia\na las nuevas propuestas.',
    recursos: 'informando cualquier desperfecto\nde manera inmediata.',
    transparencia: 'lo que comunicamos es lo que hacemos.',
    personas: 'escuchándolos y acordando acciones\nconcretas para mejorar su desempeño.',
    flexibilidad: 'asegurando la continuidad de la operación.',
  };
  for (const occasion of newsOccasions.filter(item => item.template === 'valor')) {
    const result = newsReferenceCopy({ template: 'valor', data: { palette: occasion.palette, occasion: occasion.id } });
    expect(result.blocks.at(-1)?.text).toBe(endings[occasion.id as keyof typeof endings]);
    expect(result.blocks.filter(item => item.style === 'highlight')).toHaveLength(1);
    expect(result.content).toBe(result.blocks.map(item => item.text).join('\n\n'));
  }
});

test('el nacimiento usa sólo el colaborador y el saludo elegidos, sin inferir datos', () => {
  const design = newNewsDesign('nacimiento');
  design.data.collaborator = 'Persona sintética';
  expect(newsReferenceCopy(design).content).toBe('Le damos la bienvenida a la familia Talca y felicitamos a nuestro Colaborador Persona sintética por el nacimiento de su hijo.\n\n¡Le enviamos nuestros mejores deseos!');
  design.data.birth_variant = 'hija';
  expect(newsReferenceCopy(design)).toMatchObject({ title: '¡Bienvenida!', content: 'Le damos la bienvenida a la familia Talca y felicitamos a nuestro colaborador Persona sintética por el nacimiento de su hija.\n\n¡Le enviamos nuestros mejores deseos!' });
});

test('el aniversario actualiza el número sin resumir el texto de la referencia', () => {
  const design = newNewsDesign('aniversario');
  design.data.years = 21;
  const result = newsReferenceCopy(design);
  expect(result.title).toBe('HOY CELEBRAMOS 21 AÑOS\nDE HISTORIA, COMPROMISO\nY CRECIMIENTO COMPARTIDO');
  expect(result.content).toContain('21 AÑOS DE HISTORIA NOS UNEN.');
  expect(result.content).toContain('¡GRACIAS POR SER\nPARTE DE TALCA!');
  design.data.years = 22;
  expect(newsReferenceCopy(design).content).toContain('22 AÑOS DE HISTORIA NOS UNEN.');
});
