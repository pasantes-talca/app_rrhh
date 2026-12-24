import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { ValuesPage } from './values-page';

afterEach(cleanup);

test('presenta los cinco valores y conserva el contenido del manifiesto', () => {
  render(<ValuesPage/>);
  expect(screen.getByRole('heading', { level: 1, name: 'Valores' })).toBeVisible();
  const content = [
    ['Respeto por nuestra historia', 'Frente a un cambio, valorar los logros alcanzados y el esfuerzo de quienes construyeron la organización, integrando esa experiencia a las nuevas propuestas.'],
    ['Cuidado de los recursos', 'Utilizar correctamente las herramientas, vehículos, equipos e instalaciones de la empresa, informando cualquier desperfecto de manera inmediata.'],
    ['Transparencia', 'Actuar de manera coherente con lo que decimos. Lo que comunicamos es lo que hacemos.'],
    ['Orientación a las personas', 'Acompañar a los colaboradores que están teniendo dificultades, escuchándolos y acordando acciones concretas para mejorar su desempeño.'],
    ['Flexibilidad', 'Reorganizar rápidamente las tareas del equipo ante una situación imprevista, asegurando la continuidad de la operación.'],
  ];
  expect(screen.getAllByRole('article')).toHaveLength(5);
  for (const [title, message] of content) {
    if (!title || !message) throw new Error('Falta contenido del manifiesto');
    const card = screen.getByRole('article', { name: title });
    expect(within(card).getByRole('heading', { level: 2, name: title })).toBeVisible();
    expect(card.querySelector('.value-message')).toHaveTextContent(message);
  }
});
