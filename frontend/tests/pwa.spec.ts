import { expect, test } from '@playwright/test';

declare global { interface Window { syntheticInstallCalls: number } }

for (const width of [390, 1440]) test(`marca Capital Humano cabe en el menú a ${String(width)} px`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await page.goto('/login');
  await page.getByLabel('Usuario', {exact: true}).fill('synthetic-hr');
  await page.getByLabel('Contraseña', {exact: true}).fill('Synthetic!2026');
  await page.getByRole('button', {name: 'Ingresar', exact: true}).click();
  await expect(page).toHaveURL(/\/$/);
  if (width < 992) await page.getByRole('button', {name: 'Abrir menú', exact: true}).click();
  const brand = page.getByRole('link', {name: 'Talca Capital Humano'});
  await expect(brand).toBeVisible();
  await expect(brand).toContainText('Capital Humano');
  expect(await brand.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({path: `test-results/brand-${String(width)}.png`, animations: 'disabled'});
});

test.use({ viewport: {width: 390, height: 844}, reducedMotion: 'reduce' });

test('instalación móvil usa manifiesto, iconos públicos y confirmación del usuario', async ({page}) => {
  await page.goto('/login');
  await expect(page).toHaveTitle('Talca Capital Humano');
  const favicon = page.locator('link[rel="icon"]');
  await expect(favicon).toHaveCount(1);
  await expect(favicon).toHaveAttribute('href', '/favicon-capital-humano.png');
  const faviconResponse = await page.request.get('/favicon-capital-humano.png');
  expect(faviconResponse.status()).toBe(200);
  expect(faviconResponse.headers()['content-type']).toContain('image/png');
  expect((await faviconResponse.body()).subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/api/v1/app-icons/180.png?v=ondas-rojas-1');
  expect((await page.request.get('/api/v1/app-icons/180.png?v=ondas-rojas-1')).status()).toBe(200);
  await expect(page.locator('.talca-login-brand')).toHaveAccessibleName('Talca Capital Humano');
  await expect(page.locator('.talca-login-brand')).toContainText('Capital Humano');
  await expect(page.locator('.talca-login-brand')).not.toContainText('Siempre con vos');
  await expect(page.getByRole('button', {name: 'Instalar aplicación', exact: true})).toBeVisible();
  // El acceso compacto no tapa el formulario de ingreso.
  await page.getByLabel('Usuario', {exact: true}).fill('synthetic');
  await page.getByLabel('Contraseña', {exact: true}).fill('Synthetic!2026');
  await expect(page.locator('.talca-login-card')).toHaveCSS('opacity', '1');
  await page.getByRole('button', {name: 'Ingresar', exact: true}).click({trial: true});
  const manifestResponse = await page.request.get('/manifest.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json() as {name: string; short_name: string; display: string; start_url: string; icons: Array<{src: string}>};
  expect(manifest.name).toBe('Talca Capital Humano');
  expect(manifest.short_name).toBe('Talca Capital Humano');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/');
  for (const icon of manifest.icons) {
    expect(icon.src).toContain('?v=ondas-rojas-1');
    const response = await page.request.get(icon.src);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/png');
  }
  await page.screenshot({path: 'test-results/pwa-android.png', fullPage: true, animations: 'disabled'});
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', {cancelable: true});
    Object.assign(window, {syntheticInstallCalls: 0});
    Object.assign(event, {
      prompt: () => {
        window.syntheticInstallCalls++;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({outcome: 'accepted', platform: 'web'}),
    });
    window.dispatchEvent(event);
  });
  expect(await page.evaluate(() => window.syntheticInstallCalls)).toBe(0);
  await page.getByRole('button', {name: 'Instalar aplicación', exact: true}).click();
  await expect(page.getByRole('complementary', {name: 'Instalar Talca Capital Humano'})).toHaveCount(0);
  expect(await page.evaluate(() => window.syntheticInstallCalls)).toBe(1);
});

test('iPhone explica Compartir y Agregar a inicio, sin desbordar ni pedir permisos', async ({browser}) => {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
  const page = await context.newPage();
  try {
    await page.goto('/login');
    await expect(page.getByRole('heading', {name: 'Bienvenido', exact: true})).toBeVisible();
    await expect(page.locator('.talca-login-card')).toHaveCSS('opacity', '1');
    await page.getByRole('button', {name: 'Instalar aplicación', exact: true}).click();
    const panel = page.getByRole('complementary', {name: 'Instalar Talca Capital Humano'});
    await expect(panel.getByText('Compartir', {exact: true})).toBeVisible();
    await expect(panel.getByText('Agregar a pantalla de inicio', {exact: true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    expect(await page.evaluate(() => 'caches' in window ? caches.keys() : [])).toEqual([]);
    await page.screenshot({path: 'test-results/pwa-iphone.png', fullPage: true, animations: 'disabled'});
    await page.getByRole('button', {name: 'Minimizar aviso de instalación'}).click();
    await expect(page.getByRole('button', {name: 'Instalar aplicación', exact: true})).toBeVisible();
  } finally { await context.close(); }
});
