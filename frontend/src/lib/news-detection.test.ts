import { expect, test } from 'vitest';
import { newNewsDesign } from './news-design';
import { detectedDesign, detectNewsDesign } from './news-detection';

test.each([
  ['Damos la bienvenida a una nueva compañera', 'bienvenida', 'general', 'azul'],
  ['¡Nació un bebé!', 'nacimiento', 'general', 'celeste'],
  ['Cumpleaños de diciembre', 'cumpleanos', 'general', 'azul'],
  ['¡Feliz jubilación!', 'jubilacion', 'general', 'azul'],
  ['21 años de historia', 'aniversario', 'general', 'azul'],
  ['Evento reprogramado', 'evento', 'general', 'azul'],
  ['Día de la Independencia', 'efemeride', 'patria', 'celeste'],
  ['¡Feliz 9 de julio!', 'efemeride', 'patria', 'celeste'],
  ['Gral. San Martín', 'efemeride', 'san_martin', 'azul'],
  ['DÍA DE LA MADRE', 'efemeride', 'madre', 'azul'],
  ['Día del Padre', 'efemeride', 'padre', 'azul'],
  ['Día de la Niñez', 'efemeride', 'ninez', 'azul'],
  ['¡Feliz Navidad, equipo Talca!', 'efemeride', 'navidad', 'azul'],
  ['Saludos navideños', 'efemeride', 'navidad', 'azul'],
  ['Nochebuena en familia', 'efemeride', 'navidad', 'azul'],
  ['Respeto por nuestra historia', 'valor', 'respeto', 'azul'],
  ['Cuidado de los recursos', 'valor', 'recursos', 'verde'],
  ['Transparencia', 'valor', 'transparencia', 'gris'],
  ['Orientación a las personas', 'valor', 'personas', 'naranja'],
  ['Flexibilidad', 'valor', 'flexibilidad', 'amarillo'],
])('detecta el formato de %s', (title, template, occasion, palette) => {
  expect(detectNewsDesign(title, '').match).toMatchObject({ template, occasion, palette });
});

test('también reconoce el mensaje y prioriza un título claro', () => {
  expect(detectNewsDesign('Una alegría para compartir', 'Felicitaciones por el nacimiento de su hija.').match?.template).toBe('nacimiento');
  expect(detectNewsDesign('Cumpleaños de diciembre', 'Los esperamos para compartir.').match?.template).toBe('cumpleanos');
  expect(detectNewsDesign('¡Bienvenida!', 'Felicitamos por el nacimiento de su hija.').match?.template).toBe('nacimiento');
  expect(detectNewsDesign('Cumpleaños de Talca', '').match?.template).toBe('aniversario');
});

test.each(['', 'Aviso general', 'Licencia por paternidad', 'Flexibilidad horaria para el equipo', 'Nueva política de transparencia de viáticos'])('no fuerza un afiche para un texto sin señal clara: %s', title => {
  expect(detectNewsDesign(title, '').match).toBeNull();
});

test('los anuncios mixtos se señalan, sin elegir arbitrariamente un tipo', () => {
  expect(detectNewsDesign('Cumpleaños y jubilación', '')).toEqual({ match: null, ambiguous: true });
  expect(detectNewsDesign('Día de la madre y día del padre', '').ambiguous).toBe(true);
});

test('preserva campos, color elegido y borradores al cambiar de tipo', () => {
  const draft = { ...newNewsDesign('bienvenida'), data: { palette: 'rosa' as const, person_name: 'Persona de prueba', position: 'Cargo' } };
  expect(detectedDesign(detectNewsDesign('Bienvenida', ''), draft).data).toMatchObject(draft.data);
  const birth = detectedDesign(detectNewsDesign('Nacimiento', ''), draft);
  expect(detectedDesign(detectNewsDesign('Bienvenida', ''), birth, { bienvenida: draft }).data).toMatchObject(draft.data);
  expect(detectedDesign(detectNewsDesign('', ''), birth).template).toBe('comunicado');
});

test('el valor cambia de paleta por variante y reconoce la reprogramación', () => {
  const green = detectedDesign(detectNewsDesign('Cuidado de los recursos', ''), newNewsDesign('comunicado'));
  expect(green.data).toMatchObject({ palette: 'verde', occasion: 'recursos' });
  expect(detectedDesign(detectNewsDesign('Transparencia', ''), green).data).toMatchObject({ palette: 'gris', occasion: 'transparencia' });
  expect(detectedDesign(detectNewsDesign('Evento reprogramado', ''), newNewsDesign('evento')).data.rescheduled).toBe(true);
});
