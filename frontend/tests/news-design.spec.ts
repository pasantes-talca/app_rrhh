import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

async function login(page: Page, username = 'synthetic-hr') {
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/noticias');
}

test('prueba 3 usa diseño general y permite aplicar un formato específico al editar', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
  await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('comunicado');
  await expect(page.getByLabel('Elegir formato automáticamente', { exact: true })).toHaveCount(0);
  await page.getByLabel('Título', { exact: true }).fill('prueba 3');
  await page.getByLabel('Contenido', { exact: true }).fill('Texto de prueba');
  const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
  await expect(preview.getByText('Comunicado Talca', { exact: true })).toBeVisible();
  await expect(preview.getByText('Formato aplicado: Comunicado', { exact: true })).toBeVisible();
  await preview.screenshot({ path: 'test-results/news-prueba-3-general.png', animations: 'disabled' });
  const saving = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
  const saved = await saving;
  expect(saved.status()).toBe(201);
  const item = await saved.json() as { id: number };
  await page.reload();
  const card = page.locator(`[data-notification-record="${String(item.id)}"]`);
  await expect(card.getByText('Comunicado Talca', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Contenido', { exact: true }).fill('Celebramos juntos el Día de la Madre.');
  await expect(page.getByLabel('Tipo de noticia', { exact: true })).toHaveValue('comunicado');
  await expect(page.getByRole('button', { name: /Aplicar formato/ })).toHaveCount(0);
  await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('efemeride');
  await page.getByLabel('Diseño de la pieza', { exact: true }).selectOption('madre');
  await expect(preview.locator('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/madre');
  await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Guardar cambios', exact: true })).toBeEnabled();
  const updating = page.waitForResponse(response => response.url().endsWith(`/api/v1/news/${String(item.id)}`) && response.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  expect((await updating).status()).toBe(200);
  await page.reload();
  await expect(card.locator('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/${String(item.id)}/image?manage=1`);
});

test('el selector aplica las variantes, se guardan y editar texto conserva el diseño', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
  await expect(page.getByLabel('Elegir formato automáticamente', { exact: true })).toHaveCount(0);
  const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
  const samples = [
    ['Día de la Independencia', 'efemeride', 'patria'], ['Día del Padre', 'efemeride', 'padre'],
    ['Día de la Madre', 'efemeride', 'madre'], ['Día de la Niñez', 'efemeride', 'ninez'],
    ['¡Feliz Navidad, equipo Talca!', 'efemeride', 'navidad'],
    ['Gral. San Martín', 'efemeride', 'san_martin'], ['Respeto por nuestra historia', 'valor', 'respeto'],
    ['Transparencia', 'valor', 'transparencia'], ['Orientación a las personas', 'valor', 'personas'],
    ['Flexibilidad', 'valor', 'flexibilidad'], ['Cuidado de los recursos', 'valor', 'recursos'],
  ];
  for (const sample of samples) {
    const [title, template, occasion] = sample;
    if (!title || !template || !occasion) throw new Error('Falta un dato de prueba');
    const patriotic = ['patria', 'san_martin'].includes(occasion);
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption(patriotic ? 'dias_patrios' : template);
    await page.getByLabel(patriotic ? 'Día patrio' : 'Diseño de la pieza', { exact: true }).selectOption(occasion);
    if (template === 'efemeride') {
      await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
      await expect(preview.locator('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/artworks/${occasion}`);
    } else {
      await page.getByLabel('Título', { exact: true }).fill(title);
      await page.getByLabel('Contenido', { exact: true }).fill('Un mensaje de prueba para compartir con nuestro equipo.');
      await expect(preview.locator(`.news-poster--${template}.news-occasion--${occasion}`)).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await preview.screenshot({ path: `test-results/news-selected-${occasion}.png`, animations: 'disabled' });
    await page.setViewportSize({ width: 320, height: 800 });
    await page.getByRole('button', { name: 'Ver vista previa', exact: true }).click();
    await expect(preview.locator(template === 'efemeride' ? '.news-fixed-artwork' : `.news-occasion--${occasion}`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Completar datos', exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 960 });
  }
  const title = `Cuidado de los recursos - ${String(Date.now())}`;
  await page.getByLabel('Título', { exact: true }).fill(title);
  const saved = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
  const response = await saved;
  expect(response.status()).toBe(201);
  const item = await response.json() as { id: number; design: { template: string; data: { occasion: string; palette: string } } };
  expect(item.design).toMatchObject({ template: 'valor', data: { occasion: 'recursos', palette: 'verde' } });
  await page.reload();
  const card = page.locator(`[data-notification-record="${String(item.id)}"]`);
  await expect(card.locator('.news-occasion--recursos')).toBeVisible();
  await card.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(page.getByLabel('Elegir formato automáticamente', { exact: true })).toHaveCount(0);
  await page.getByLabel('Contenido', { exact: true }).fill('Este texto ahora menciona cumpleaños y conserva el diseño guardado.');
  await expect(preview.locator('.news-occasion--recursos')).toBeVisible();
});

test('Días patrios publica Independencia y San Martín y conserva la selección al editar', async ({ page }) => {
  await login(page);
  for (const [occasion, title] of [['patria', 'DÍA DE LA INDEPENDENCIA'], ['san_martin', 'GRAL. SAN MARTÍN']]) {
    if (!occasion || !title) throw new Error('Falta un dato del día patrio');
    await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption({ label: 'Días patrios' });
    await page.getByLabel('Día patrio', { exact: true }).selectOption(occasion);
    await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('complementary').locator('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/artworks/${occasion}`);
    await expect(page.getByRole('button', { name: 'Publicar ahora', exact: true })).toBeEnabled();
    const saving = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
    const response = await saving;
    expect(response.status()).toBe(201);
    const item = await response.json() as { id: number; content: string; design: { template: string; data: { occasion: string; reference: boolean } } };
    expect(item.content).toContain(occasion === 'patria' ? '¡FELIZ 9 DE JULIO!' : 'PADRE DE LA PATRIA.');
    expect(item).toMatchObject({ title, design: { template: 'efemeride', data: { occasion, reference: true, fixed_artwork: true } } });
    await page.reload();
    const card = page.locator(`[data-notification-record="${String(item.id)}"]`);
    await expect(card.locator('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/${String(item.id)}/image?manage=1`);
    await card.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByLabel('Tipo de noticia', { exact: true })).toHaveValue('dias_patrios');
    await expect(page.getByLabel('Día patrio', { exact: true })).toHaveValue(occasion);
    await expect(page.getByLabel('Contenido', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('complementary').locator('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/${String(item.id)}/image?manage=1`);
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  }
});

test('publica todos los formatos, conserva los datos al editar y el personal ve el mismo diseño', async ({ page, browser }) => {
  await login(page);
  const templates = ['Comunicado', 'Nuevo ingreso', 'Nacimiento', 'Cumpleaños del mes', 'Jubilación', 'Aniversario', 'Evento o invitación', 'Fecha especial', 'Nuestros valores', 'Afiche ya diseñado'];
  const titles: string[] = [];
  for (let index = 0; index < templates.length; index++) {
    const name = templates[index];
    if (!name) throw new Error('Falta el nombre de una plantilla');
    const title = `Formato ${String(index)} - ${String(Date.now())}`;
    titles.push(title);
    await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption({ label: name });
    await page.getByLabel('Título', { exact: true }).fill(title);
    await page.getByLabel('Contenido', { exact: true }).fill('Mensaje sintético de la comunicación.');
    if (['Nuevo ingreso', 'Jubilación'].includes(name)) await page.getByLabel('Nombre de la persona', { exact: true }).fill('Persona de prueba');
    if (name === 'Nuevo ingreso') await page.getByLabel('Puesto o cargo', { exact: true }).fill('Puesto de prueba');
    if (name === 'Nacimiento') {
      await page.getByLabel('Nombre del bebé', { exact: true }).fill('Nombre sintético');
      await page.getByLabel('Nombre del colaborador o colaboradora', { exact: true }).fill('Colaborador de prueba');
      await page.getByLabel('Fecha de nacimiento', { exact: true }).fill('2026-12-24');
    }
    if (name === 'Cumpleaños del mes') {
      await page.getByLabel('Nombre 1', { exact: true }).fill('Persona cumpleañera');
      await page.getByLabel('Sector 1 (opcional)', { exact: true }).fill('Área de prueba');
    }
    if (name === 'Aniversario') await page.getByLabel('Años que celebramos', { exact: true }).fill('21');
    if (name === 'Evento o invitación') {
      await page.getByLabel('Mostrar «Reprogramado»', { exact: true }).check();
      await page.getByLabel('Fecha del encuentro', { exact: true }).fill('2027-01-10');
      await page.getByLabel('Hora de inicio', { exact: true }).fill('18:00');
      await page.getByLabel('Hora de finalización', { exact: true }).fill('20:00');
      await page.getByLabel('Lugar', { exact: true }).fill('Planta de prueba');
      await page.getByLabel('Cómo y hasta cuándo confirmar asistencia', { exact: true }).fill('Confirmar con RRHH.');
    }
    if (name === 'Afiche ya diseñado') await page.getByLabel('Adjuntar afiche completo', { exact: true }).setInputFiles(fileURLToPath(new URL('../public/logo-talca.png', import.meta.url)));
    const saved = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
    expect((await saved).status(), name).toBe(201);
    await expect(page.getByRole('heading', { level: 2, name: title, exact: true })).toBeVisible();
  }
  await page.reload();
  const eventCard = page.locator('[data-notification-record]').filter({ has: page.getByRole('heading', { name: titles[6], exact: true }) });
  await eventCard.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(page.getByLabel('Tipo de noticia', { exact: true })).toHaveValue('evento');
  await expect(page.getByLabel('Hora de inicio', { exact: true })).toHaveValue('18:00');
  await expect(page.getByLabel('Lugar', { exact: true })).toHaveValue('Planta de prueba');
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const employee = await browser.newContext();
  try {
    const personal = await employee.newPage();
    await login(personal, 'synthetic');
    await expect(personal.getByRole('heading', { name: titles[1], exact: true })).toBeVisible();
    await expect(personal.getByRole('heading', { name: titles[6], exact: true })).toBeVisible();
    await expect(personal.getByRole('button', { name: 'Publicar noticia', exact: true })).toHaveCount(0);
    expect(await personal.locator('.news-poster--evento .news-event-details').innerText()).toContain('18:00 a 20:00');
  } finally { await employee.close(); }
});

for (const mobile of [false, true]) {
  for (const dark of [false, true]) {
    test(`editor de noticias ${mobile ? 'celular' : 'escritorio'} ${dark ? 'oscuro' : 'claro'}`, async ({ page }) => {
      await page.setViewportSize({ width: mobile ? 390 : 1440, height: 960 });
      await page.goto('/login');
      await page.evaluate(value => { localStorage.setItem('talca-theme', value ? 'dark' : 'light'); }, dark);
      await login(page);
      const errors: string[] = [];
      page.on('pageerror', error => { errors.push(error.message); });
      await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
      await expect(page.locator('[data-notification-record]')).toHaveCount(0);
      await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('bienvenida');
      await page.getByLabel('Nombre de la persona', { exact: true }).fill('Persona de prueba');
      await page.getByLabel('Puesto o cargo', { exact: true }).fill('Ayudante de reparto');
      if (mobile) await page.getByRole('button', { name: 'Ver vista previa', exact: true }).click();
      await page.getByRole('complementary', { name: 'Vista previa de la noticia' }).scrollIntoViewIfNeeded();
      const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
      await expect(preview).toContainText('Persona de prueba');
      if (!mobile) {
        const left = await page.locator('.news-editor-fields').boundingBox();
        const right = await preview.boundingBox();
        if (!left || !right) throw new Error('Faltan las columnas del editor');
        expect(left.x + left.width).toBeLessThanOrEqual(right.x);
        await page.getByLabel('Título', { exact: true }).scrollIntoViewIfNeeded();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/news-designer-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.png`, animations: 'disabled' });
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByRole('button', { name: 'Completar datos', exact: true }).click();
        await expect(page.getByLabel('Nombre de la persona', { exact: true })).toHaveValue('Persona de prueba');
      }
      expect(errors).toEqual([]);
    });
  }
}
