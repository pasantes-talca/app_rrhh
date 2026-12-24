import { expect, test } from "@playwright/test";

test('editar Mendoza conserva el Draw.io y actualiza sus datos sin redistribuir cuadros ni líneas',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/estructura?sede=mendoza');
  await expect(page.locator('[data-diagram-node]')).toHaveCount(45);
  await expect(page.getByRole('button',{name:'Según el Draw.io',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Descargar PDF',exact:true})).toHaveAttribute('href','/api/v1/organization/pdf?site=mendoza');
  await page.evaluate(()=>document.fonts.ready);
  const geometry=()=>page.locator('.org-scheme-stage').evaluate(element=>({
    nodes:Array.from(element.querySelectorAll<HTMLElement>('[data-diagram-node]')).map(node=>({
      id:node.dataset['diagramNode'],x:parseFloat(node.style.left),y:parseFloat(node.style.top),width:parseFloat(node.style.width),height:parseFloat(node.style.height),
    })),
    edges:Array.from(element.querySelectorAll<SVGPolylineElement>('polyline')).map(line=>({
      source:line.dataset['source'],target:line.dataset['target'],
      points:Array.from({length:line.points.numberOfItems},(_,i)=>{const p=line.points.getItem(i);return [p.x,p.y];}),
      dashed:line.getAttribute('stroke-dasharray'),arrow:line.hasAttribute('marker-end'),
    })),
    overflow:Array.from(element.querySelectorAll<HTMLElement>('[data-diagram-node]')).filter(node=>node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1).map(node=>node.dataset['diagramNode']),
  }));
  const initial=await geometry();
  expect(initial.overflow).toEqual([]);
  await page.getByRole('button',{name:'Editar estructura',exact:true}).click();
  await page.getByRole('button',{name:'Edición con formularios',exact:true}).click();
  await page.getByLabel('Responsable',{exact:true}).first().fill('Responsable de revisión sintética');
  const firstBranch=page.locator('.org-branch-editor').first();
  await firstBranch.getByRole('textbox',{name:'Integrantes (uno por línea)',exact:true}).fill('Adrian Pamelin\nPersona agregada sintética');
  page.once('dialog',dialog=>{void dialog.accept();});
  const published=page.waitForResponse(response=>response.url().includes('/api/v1/organization?site=mendoza')&&response.request().method()==='PUT');
  await page.getByRole('button',{name:'Publicar cambios',exact:true}).click();
  expect((await published).status()).toBe(200);
  await expect(page.getByText('Responsable de revisión sintética',{exact:true})).toBeAttached();
  await expect(page.getByText('Persona agregada sintética',{exact:true})).toBeAttached();
  expect(await geometry()).toEqual(initial);
  await page.reload();
  await expect(page.getByText('Responsable de revisión sintética',{exact:true})).toBeAttached();
  expect(await geometry()).toEqual(initial);
  await page.getByRole('button',{name:'Inicio del esquema',exact:true}).click();
  await page.getByRole('searchbox',{name:'Buscar en el esquema'}).fill('Responsable de revisión');
  await page.locator('.org-scheme').screenshot({path:'test-results/organization-edited-preserved.png',animations:'disabled'});
  const pdf=await page.request.get('/api/v1/organization/pdf?site=mendoza');
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0,4).toString()).toBe('%PDF');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
  await page.getByRole('searchbox',{name:'Buscar en el esquema'}).fill('Persona agregada');
  await expect(page.locator('.org-scheme-match')).toContainText('Persona agregada sintética');
  await page.screenshot({path:'test-results/organization-edited-preserved-mobile.png',fullPage:true,animations:'disabled'});
});

test("Mendoza y Salta mantienen vistas, PDF y versiones independientes", async ({ page }) => {
  const errors: string[] = [];
  page.on("response", response => { if (response.status() >= 500) errors.push(response.url()); });
  await page.goto("/login");
  await page.getByLabel("Usuario", {exact:true}).fill("synthetic-hr");
  await page.getByLabel("Contraseña", {exact:true}).fill("Synthetic!2026");
  await page.getByRole("button", {name:"Ingresar",exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/estructura?sede=mendoza");
  await expect(page.getByRole("button", {name:"Ver organigrama de Mendoza"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole('button',{name:'Esquema jerárquico',exact:true})).toHaveAttribute('aria-pressed','true');
  const scheme=page.getByRole('region',{name:'Esquema con desplazamiento horizontal y vertical'});
  await expect(scheme).toBeVisible();
  // The source opens as a full overview; at 100% it remains scrollable.
  await page.getByRole('button',{name:'Inicio del esquema',exact:true}).click();
  await expect(page.getByLabel('Nivel de zoom')).toHaveText('100%');
  await expect.poll(()=>scheme.evaluate(element=>element.scrollWidth>element.clientWidth&&element.scrollHeight>element.clientHeight)).toBe(true);
  await expect(page.locator('[data-diagram-node]')).toHaveCount(45);
  const arrowMarker=page.locator('.org-scheme-lines marker');
  await expect(arrowMarker).toHaveAttribute('markerUnits','userSpaceOnUse');
  await expect(arrowMarker).toHaveAttribute('refX','9');
  await expect(page.locator('.org-scheme-edge-functional').first()).toHaveAttribute('stroke-dasharray','3 6');
  await expect(page.locator('.org-scheme-edge-functional[marker-end]')).toHaveCount(0);
  await expect(page.locator('.org-scheme-edge[marker-end]').first()).toHaveAttribute('stroke-width','1.5');
  await page.getByRole('searchbox',{name:'Buscar en el esquema'}).fill('Celeste Rosales');
  await expect(page.locator('.org-scheme-match')).toContainText('Celeste Rosales');
  await scheme.scrollIntoViewIfNeeded();
  const initialScroll=await scheme.evaluate(element=>element.scrollLeft);
  const box=await scheme.boundingBox();
  if(!box)throw new Error('Falta la ventana del esquema');
  await page.mouse.move(box.x+180,box.y+180);
  await page.mouse.down();
  await page.mouse.move(box.x+80,box.y+120,{steps:8});
  await page.mouse.up();
  expect(await scheme.evaluate(element=>element.scrollLeft)).toBeGreaterThan(initialScroll);
  await page.getByRole('button',{name:'Acercar organigrama',exact:true}).click();
  await expect(page.getByLabel('Nivel de zoom')).toHaveText('125%');
  await page.getByRole('button',{name:'Inicio del esquema',exact:true}).click();
  await page.getByRole('button',{name:'Ampliar ventana',exact:true}).click();
  await expect(page.getByRole('button',{name:'Reducir ventana',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Ampliar ventana',exact:true})).toBeVisible();
  await page.getByRole('searchbox',{name:'Buscar en el esquema'}).fill('');
  await page.screenshot({path:'test-results/organization-mendoza-scheme.png',fullPage:false,animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  await expect.poll(async()=>{
    const root=await page.locator('[data-diagram-node="b4K4k2bPxyqR2nurqcy7-1"]').boundingBox();
    const frame=await scheme.boundingBox();
    return root&&frame ? Math.abs(root.x+root.width/2-(frame.x+frame.width/2)) : 999;
  }).toBeLessThan(20);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBeFalsy();
  await page.screenshot({path:'test-results/organization-mendoza-scheme-mobile.png',fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:1280,height:900});
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  await expect(page.getByText('Calidad y Jarabe',{exact:true})).toBeVisible();
  await expect(page.getByText('Higiene y Seguridad',{exact:true})).toBeVisible();
  await expect(page.getByText('Sistemas',{exact:true})).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Áreas y equipos',exact:true})).toBeVisible();
  await expect(page.getByRole('img',{name:/Mendoza · Vista general/})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Vista del documento',exact:true})).toHaveCount(0);
  const before = await (await page.request.get('/api/v1/organization?site=mendoza')).json() as {version:string;areas:unknown[]};
  await page.getByRole("button", {name:"Ver organigrama de Salta"}).click();
  await expect(page).toHaveURL(/sede=salta/);
  await expect(page.getByRole("button", {name:"Ver organigrama de Salta"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("link", {name:"Descargar PDF"})).toHaveAttribute("href","/api/v1/organization/pdf?site=salta");
  await expect(page.getByRole('button',{name:'Vista del documento',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  const search = page.getByRole('searchbox');
  await search.fill('Adolfo Li');
  await expect(page.getByText('Adolfo Li',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", {name:"Ver organigrama de Salta"})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole('button',{name:'Esquema jerárquico',exact:true})).toHaveAttribute('aria-pressed','true');
  // The published Salta diagram must keep arrows outside every intervening box.
  const crossingConnections=await page.locator('.org-scheme-stage').evaluate(stage=>{
    const nodes=Array.from(stage.querySelectorAll<HTMLElement>('[data-diagram-node]')).map(node=>({
      id:node.dataset['diagramNode'],x:parseFloat(node.style.left),y:parseFloat(node.style.top),
      width:parseFloat(node.style.width),height:parseFloat(node.style.minHeight),
    }));
    const crossed:string[]=[];
    for(const line of Array.from(stage.querySelectorAll<SVGPolylineElement>('polyline'))) {
      const points=Array.from({length:line.points.numberOfItems},(_,index)=>{
        const point=line.points.getItem(index);return [point.x,point.y];
      });
      for(let i=1;i<points.length;i++) {
        const a=points[i-1];const b=points[i];
        for(const n of nodes) {
          const hit=a[0]===b[0]
            ? a[0]>n.x&&a[0]<n.x+n.width&&Math.max(a[1],b[1])>n.y&&Math.min(a[1],b[1])<n.y+n.height
            : a[1]>n.y&&a[1]<n.y+n.height&&Math.max(a[0],b[0])>n.x&&Math.min(a[0],b[0])<n.x+n.width;
          if(hit)crossed.push(`${line.dataset['source']??''}:${line.dataset['target']??''} -> ${n.id??''}`);
        }
      }
    }
    return crossed;
  });
  expect(crossingConnections).toEqual([]);
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  await expect(page.getByText('Adolfo Li',{exact:true})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
  await page.screenshot({path:'test-results/organization-salta-cards-mobile.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Esquema jerárquico',exact:true}).click();
  await page.getByRole('button',{name:'Acercar organigrama',exact:true}).click();
  const viewport=page.getByRole('region',{name:'Esquema con desplazamiento horizontal y vertical'});
  await expect.poll(()=>viewport.evaluate(element=>element.scrollWidth>element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
  await page.screenshot({path:'test-results/organization-salta-mobile.png',fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Ver completo',exact:true}).click();
  await page.setViewportSize({width:1280,height:900});
  await page.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
  await page.screenshot({path:'test-results/organization-salta-dark.png',fullPage:false,animations:'disabled'});
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  await page.getByRole('button',{name:'Editar estructura',exact:true}).click();
  await page.getByRole('button',{name:'Edición con formularios',exact:true}).click();
  await page.getByLabel('Área',{exact:true}).first().fill('Contabilidad Salta de prueba');
  const firstBranch=page.locator('.org-branch-editor').first();
  await firstBranch.getByRole('button',{name:'Agregar subrama',exact:true}).click();
  const child=firstBranch.locator('.org-branch-editor').first();
  await child.getByLabel('Equipo / rama',{exact:true}).fill('Subrama de prueba');
  await child.getByLabel('Integrantes (uno por línea)',{exact:true}).fill('Persona nueva del organigrama');
  page.once('dialog', dialog => { void dialog.accept(); });
  await page.getByRole('button',{name:'Publicar cambios',exact:true}).click();
  await expect(page.getByRole('button',{name:'Esquema jerárquico',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  await expect(page.getByText('Contabilidad Salta de prueba',{exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Secciones y equipos',exact:true}).click();
  await expect(page.getByText('Contabilidad Salta de prueba',{exact:true})).toBeVisible();
  await page.getByRole('searchbox').fill('Persona nueva del organigrama');
  await expect(page.getByText('Persona nueva del organigrama',{exact:true})).toBeVisible();
  const saved=await (await page.request.get('/api/v1/organization?site=salta')).json() as {areas:{teams:{children?:{title:string;members:string[]}[]}[]}[]};
  expect(saved.areas[0]?.teams[0]?.children?.[0]?.members).toEqual(['Persona nueva del organigrama']);
  const pdf=await page.request.get('/api/v1/organization/pdf?site=salta');
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect((await pdf.body()).subarray(0,4).toString()).toBe('%PDF');
  await page.getByRole('button',{name:'Ver organigrama de Mendoza'}).click();
  await expect(page.getByRole('button',{name:'Ver organigrama de Mendoza'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('Contabilidad Salta de prueba',{exact:true})).toHaveCount(0);
  const after = await (await page.request.get('/api/v1/organization?site=mendoza')).json() as {version:string;areas:unknown[]};
  expect(after.version).toEqual(before.version);
  expect(after.areas).toEqual(before.areas);
  await expect(page.getByRole('link',{name:'Descargar PDF'})).toHaveAttribute('href','/api/v1/organization/pdf?site=mendoza');
  await page.getByRole('button',{name:'Esquema jerárquico',exact:true}).click();
  await expect(page.getByRole('link',{name:'Descargar PDF'})).toHaveAttribute('href','/api/v1/organization/pdf?site=mendoza');
  expect(errors).toEqual([]);
});
