import { expect, test } from '@playwright/test';
// Independent literal fixtures: do not generate the expected copy with app code.
const pieces = [
  ['bienvenida', 'general', 'azul', 'DAMOS LA BIENVENIDA A', 'Que ha ingresado\na la empresa como:'],
  ['nacimiento', 'general', 'celeste', '¡Bienvenido!', 'Le damos la bienvenida a la familia Talca y felicitamos a nuestro Colaborador Persona colaboradora por el nacimiento de su hijo.\n\n¡Le enviamos nuestros mejores deseos!'],
  ['cumpleanos', 'general', 'azul', '¡CELEBRAMOS!', 'Cumpleaños de DICIEMBRE'],
  ['jubilacion', 'general', 'azul', 'CELEBRAMOS UNA NUEVA ETAPA', 'Después de tantos años\ncompartidos comienza una\nnueva etapa:\n\n¡FELIZ JUBILACIÓN!\n\nGRACIAS POR TANTO'],
  ['aniversario', 'general', 'azul', 'HOY CELEBRAMOS 21 AÑOS\nDE HISTORIA, COMPROMISO\nY CRECIMIENTO COMPARTIDO', 'Un camino construido sobre nuestros\nvalores y gracias a las personas que los\nhacen realidad cada día.\n\nDetrás de cada logro hay esfuerzo,\ndedicación y un equipo que hace posible\nque sigamos creciendo.\n\n21 AÑOS DE HISTORIA NOS UNEN.\n\nY muchos más nos esperan para seguir\nconstruyendo juntos.\n\n¡GRACIAS POR SER\nPARTE DE TALCA!'],
  ['evento', 'general', 'azul', 'QUEREMOS ENCONTRARNOS,\nCOMPARTIR UN LINDO\nMOMENTO Y CELEBRAR JUNTOS', 'TODO LO QUE VENIMOS\nCONSTRUYENDO COMO EQUIPO\n\nSerá una oportunidad para dejar por\nun ratito la rutina, reencontrarnos y\ndisfrutar de un espacio entre\ncompañeros.\n\n¡LOS ESPERAMOS\nPARA BRINDAR Y\nCELEBRAR JUNTOS!'],
  ['efemeride', 'patria', 'celeste', 'DÍA DE LA INDEPENDENCIA', 'Libres para elegir,\nunidos para trabajar.\n\nCelebremos nuestra\nindependencia con el\nsabor que nos identifica.\n\n¡FELIZ 9 DE JULIO!'],
  ['efemeride', 'san_martin', 'azul', 'GRAL. SAN MARTÍN', 'HONRAMOS LA\nGRANDEZA Y EL\nLIDERAZGO DEL\nPADRE DE LA PATRIA.\n\nUn ejemplo que nos inspira a\nsuperar cualquier desafío en equipo.'],
  ['efemeride', 'bandera', 'celeste', 'DÍA DE LA\nBANDERA', 'Un solo sentimiento, una\nmisma bandera. Orgullosos\nde los colores que nos unen\nen cada rincón del país.\n\n¡FELIZ DÍA!'],
  ['efemeride', 'revolucion_mayo', 'celeste', 'REVOLUCIÓN\nDE MAYO', '¡Un brindis con sabor\nnacional! Celebramos\nel orgullo de ser\nargentinos con el\ncompromiso de seguir\ncreciendo juntos.\n\n¡VIVA LA PATRIA,\nEQUIPO!'],
  ['efemeride', 'trabajador', 'azul', '1 DE MAYO', 'Feliz día del Trabajador.'],
  ['efemeride', 'aguas_gaseosas', 'azul', 'DÍA DEL\nTRABAJADOR\nDE AGUAS\nGASEOSAS', 'HOY QUEREMOS RECONOCER,\nCON MUCHO ORGULLO Y EMOCIÓN,\nA CADA PERSONA QUE FORMA\nPARTE DE ESTE EQUIPO\n\n¡FELIZ DÍA!'],
  ['efemeride', 'mujer', 'azul', 'DÍA DE\nLA MUJER', 'EN ESTE DÍA DE LA MUJER QUEREMOS\nRECONOCER Y AGRADECER LA\nDEDICACIÓN, LA SENSIBILIDAD,\nLA FUERZA Y EL COMPROMISO QUE\nCADA MUJER APORTA DÍA A DÍA.\n\n¡FELIZ DÍA!'],
  ['pausas_activas', 'general', 'verde', 'Pausas\nactivas', 'Por tres semanas las pausas serán\nlos días viernes y después\nretomamos a los\nMartes\nViernes 5/6\nViernes 12/6\nViernes 19/6\n\nMueve el cuerpo,\ndespeja la mente!'],
  ['efemeride', 'madre', 'azul', 'DÍA DE LA MADRE', 'Para las que tienen la\nreceta perfecta del amor\ny la paciencia.\n\n¡FELIZ DÍA A TODAS\nLAS MAMÁS DE\nNUESTRO EQUIPO!'],
  ['efemeride', 'padre', 'azul', 'DÍA DEL PADRE', 'A los papás que\nrefrescan nuestros días\ncon su esfuerzo y alegría\n\n¡FELIZ DÍA!\n\nGRACIAS POR\nSER PARTE DE LA\nFAMILIA TALCA.'],
  ['efemeride', 'ninez', 'azul', 'DÍA DE LA NIÑEZ', 'Que nunca falte la chispa\ny la alegría de jugar.\n\n¡FELIZ DÍA A LOS\nBAJITOS DE LA\nFAMILIA TALCA!\n\nSigamos compartiendo\nmomentos dulces.'],
  ['efemeride', 'navidad', 'azul', '¡FELIZ NAVIDAD, EQUIPO TALCA!', 'QUE ESTA NAVIDAD NOS ENCUENTRE\nCERCA DE QUIENES MÁS QUEREMOS,\nCOMPARTIENDO ABRAZOS, ALEGRÍA Y\nMOMENTOS QUE QUEDEN EN EL CORAZÓN.\n\nGRACIAS POR SER PARTE\nDE ESTA GRAN FAMILIA.\n\n¡LES DESEAMOS UNA\nHERMOSA NAVIDAD,\nLLENA DE AMOR Y PAZ!'],
  ['valor', 'respeto', 'azul', 'RESPETO\nPOR NUESTRA HISTORIA', 'FRENTE A UN CAMBIO,\n\nVALORAR LOS LOGROS\nALCANZADOS\n\ny el esfuerzo de quienes construyeron la\norganización, integrando esa experiencia\na las nuevas propuestas.'],
  ['valor', 'recursos', 'verde', 'CUIDADO\nDE LOS RECURSOS', 'UTILIZAR\nCORRECTAMENTE\nLAS HERRAMIENTAS,\n\nVEHÍCULOS, EQUIPOS E\nINSTALACIONES DE LA\nEMPRESA,\n\ninformando cualquier desperfecto\nde manera inmediata.'],
  ['valor', 'transparencia', 'gris', 'TRANSPARENCIA', 'ACTUAR DE MANERA\nCOHERENTE\n\nCON LO QUE DECIMOS\n\nlo que comunicamos es lo que hacemos.'],
  ['valor', 'personas', 'naranja', 'ORIENTACIÓN\nA LAS PERSONAS', 'ACOMPAÑAR A LOS\nCOLABORADORES\n\nQUE ESTÁN TENIENDO\nDIFICULTADES\n\nescuchándolos y acordando acciones\nconcretas para mejorar su desempeño.'],
  ['valor', 'flexibilidad', 'amarillo', 'FLEXIBILIDAD', 'REORGANIZAR\nRÁPIDAMENTE LAS\nTAREAS DEL EQUIPO\n\nANTE UNA SITUACIÓN\nIMPREVISTA,\n\nasegurando la continuidad de la operación.'],
] as const;

for (const mobile of [false, true]) test(`piezas de referencia conservan textos y bloques ${mobile ? 'celular' : 'escritorio'}`, async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: mobile ? 390 : 1440, height: 1000 });
  const fixtures = pieces.map(([template, occasion, palette, title, content], index) => ({ id: 8000 + index, title, content,
    design: { template, data: { reference: true, occasion, palette, intro: 'NO TE PIERDAS DE\nNUESTROS\nPRÓXIMOS\nENCUENTROS', instructor: 'Profesora Julieta Annibaldi', person_name: 'Persona de prueba', collaborator: 'Persona colaboradora', position: 'Ayudante de reparto', event_date: '2026-12-10', time_from: '18:00', time_until: '20:00', place: 'Nuestra planta', rsvp: 'CONFIRMAR ASISTENCIA EN RRHH\nHASTA EL VIERNES 4/12', rescheduled: true, years: 21, month: 12, people: [{ day: 4, name: 'Persona de prueba', sector: 'finanzas' }] } },
    has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: null }));
  await page.route('**/api/v1/news?manage=1', route => route.fulfill({ json: fixtures }));
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill('synthetic-hr');
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/noticias');
  for (const item of fixtures) {
    const poster = page.locator(`[data-notification-record="${String(item.id)}"] .news-reference`);
    await expect(poster).toBeVisible();
    await expect(poster.getByRole('heading', { level: 2 })).toHaveAccessibleName(item.title);
    await expect(poster).not.toContainText('Somos Talca');
    await expect(poster).not.toContainText('Capital Humano');
    if (item.design.template !== 'cumpleanos') {
      const text = (await poster.innerText()).replace(/\s+/g, ' ');
      for (const block of item.content.split('\n\n')) expect(text).toContain(block.replace(/\s+/g, ' '));
    }
    const key = item.design.data.occasion === 'general' ? item.design.template : item.design.data.occasion;
    await poster.screenshot({ path: `test-results/reference-${key}-${mobile ? 'mobile' : 'desktop'}.png`, animations: 'disabled' });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
