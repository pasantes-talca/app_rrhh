# Talca Capital Humano

Sistema interno de Recursos Humanos de TALCA.

## Sectores según organigramas — 29/12/2026

Primero se aplicaron 108 actualizaciones por área completa sobre `rrhh.empleados`.
Tras la aclaración de RRHH, se aplicaron **35 correcciones** para conservar los
**sectores específicos**, sin sumar estas cifras como si fueran personas distintas.
La comprobación posterior encuentra **115 fichas coincidentes y cero correcciones
inequívocas pendientes** bajo las decisiones revisadas.

Se mantienen Soplado separado de Producción, Almacén separado de Supply Chain y
Expedición separada del área logística general, entre otras ramas explícitas. Los
responsables y subordinados de una rama comparten su sector; los cargos no crean
sectores automáticamente. Las reglas son específicas de cada área: el auxiliar de
Sistemas con tareas de facturación sigue en Sistemas. Compras y Facturación se
incorporaron como sectores propios por figurar como ramas concretas. No se borran
sectores generales existentes ni se alteran las asignaciones de personas ajenas al
organigrama. Se actualizan juntos `sector_id`, `sector` y `actualizado_en`;
supervisores, estados, plazas, usuarios y la réplica Trilay no se modifican.
No se crearon tablas ni migraciones.

La asignación es puntual, **no una sincronización automática al iniciar ni al
editar el organigrama**. El comando `assign_organization_sectors` prepara por
defecto un informe JSON en `PRIVATE_UPLOAD_ROOT/organization-sector-plans/`;
no actualiza datos. `--apply NOMBRE --confirm SHA256` requiere el hash del plan
revisado y `--create-missing` explícito si hay que crear sectores. Relee y verifica
las fichas, el catálogo y ambas versiones antes de aplicar; un cambio concurrente
invalida el plan. Guarda un respaldo privado previo y una auditoría por ficha,
todo dentro de una transacción. Los informes y respaldos están fuera de Git y no
tienen una ruta pública. No editar la réplica para corregir el sector del portal.

Los nombres se cruzan por palabras completas, admitiendo tildes, orden y nombres
adicionales, sin aproximaciones generales. Las coincidencias con homónimos
inactivos y los IDs ya verificados del padrón de operarios permiten desambiguar
sin crear fichas. Si una persona aparece en distintas áreas, no se escoge una
por su cuenta: `--resolutions` admite decisiones explícitas ID → área de origen,
o se puede repetir `--resolve ID=AREA`. `--defer ID` deja una ficha expresamente
pendiente, aunque se pudiera deducir un sector por otra regla. La política por
defecto es `--sector-level specific`; el agrupamiento `area` sólo se conserva
como opción explícita. El nivel, las resoluciones y los pendientes forman parte
del plan protegido por hash y no se cambian al aplicarlo.

Por indicación expresa, **Hugo Portal y Felipe Olivares quedaron en Distribución**.
Pendientes, sin modificar: Miguel Barbero, Manuel Castillo, Damián Díaz, Jorge
Guillén y Patricia Nicastro. Celeste Rosales y Julieta Aparicio no tienen coincidencia en las fichas
maestras; no se dieron de alta. Por indicación explícita posterior, Sol Alonso
quedó en **Presidencia** e Ignacio Díaz en **Gerencia**, con respaldo privado y
auditoría; sus cargos, supervisores, estados y permisos no cambiaron. Estas dos
asignaciones son manuales: no se deducen de su posición por encima de las áreas.
Las personas no nominadas
en ninguno de los dos organigramas permanecen sin cambios.

## Noticias: selección automática de JPG fijos — 29/12/2026

Las nuevas noticias de **Trabajador, Revolución de Mayo, Niñez, Madre, Navidad,
Independencia, Trabajador de Aguas Gaseosas, Padre, San Martín, Bandera y Mujer**
usan automáticamente su JPG original al elegir la ocasión. En esos once casos
no se ofrecen título, mensaje, paleta ni imagen adjunta: no se recompone el diseño
con HTML/CSS ni se agrega texto o logotipo sobre el JPG. Los campos de audiencia,
fecha/hora y confirmación de lectura siguen disponibles.

**Pendiente de archivos:** los JPG adjuntados en el chat no están en las rutas
locales proporcionadas. No se incluyeron recreaciones ni sustitutos. Incorporar
una sola vez los originales en `backend/noticias/originales/`, con los nombres del
[catálogo de imágenes fijas](backend/noticias/originales/LEEME.md). Luego basta con
seleccionar la ocasión; no se adjunta un archivo en cada publicación. Si falta o
es inválido, el editor avisa y bloquea publicación/PDF; el servidor también lo
valida. El servidor efímero de Playwright usa fixtures sintéticos en su carpeta
temporal, nunca en el catálogo real.

La noticia completa muestra únicamente la imagen, con el texto transcrito como
alternativa accesible. Inicio la contiene entera en su tarjeta horizontal, sin
recortarla. El PDF incrusta los bytes JPEG originales en una sola página, sin
canvas ni recompresión. Cada publicación guarda su propia copia privada: cambiar
el catálogo no altera publicaciones anteriores. Las rutas conservan permisos,
audiencia y programación. `fixed_artwork` se guarda en el JSON existente, sin
tablas ni migraciones nuevas. Actualizar backend y frontend juntos.

Las publicaciones históricas sin `fixed_artwork` no se convierten al abrirlas.
Elegir explícitamente una de estas ocasiones aplica el JPG al borrador. Las
descripciones HTML/CSS de la sección siguiente corresponden a los diseños
editables y a las publicaciones históricas, no a las nuevas piezas fijas.

## Noticias: formatos editables de Talca — 24/12/2026

Desde **Noticias → Publicar noticia**, las cuentas autorizadas pueden elegir
comunicado, nuevo ingreso, nacimiento, cumpleaños del mes, jubilación,
aniversario, evento/invitación, pausas activas, fecha especial, valores o afiche ya diseñado.
El editor muestra una vista previa y ofrece los campos correspondientes, colores
y una imagen opcional. Los afiches completos se muestran sin recortarlos.
No se publican los ejemplos enviados por RRHH ni se modifican fichas personales.

**Días patrios** aparece como categoría propia en Tipo de noticia. Su selector
**Día patrio** ofrece **Día de la Independencia**, **Gral. San Martín**,
**Día de la Bandera** y **Revolución de Mayo**, precargados
con sus textos de referencia y símbolos argentinos. Las demás fechas especiales
siguen en su categoría. Un día patrio guardado anteriormente se reconoce sin
reescribirlo. La categoría es sólo de interfaz: se conserva el formato almacenado
`efemeride` + ocasión, sin tablas ni migraciones nuevas.

Ampliación del 28/12/2026: **Fecha especial** también incluye **Día del Trabajador**,
**Día del Trabajador de Aguas Gaseosas** y **Día de la Mujer**. Cada uno carga sus
textos literales y su composición propia (franja roja, nota con chinche o tarjeta
clara). **Pausas activas** tiene tipo propio, fondo verde y amarillo, aviso y persona
que coordina editables; los días, fechas y cierre se cambian en Contenido. Las fechas
y el nombre precargados provienen del afiche de ejemplo y deben revisarse antes de
publicar; no crean eventos ni publicaciones por sí solos. No se exige una fecha,
hora o lugar de evento que no aparece en esa referencia. No requieren imagen adjunta.
Todos funcionan en la vista completa, Inicio y PDF. Las fotografías de bandera y
planta se representan con motivos SVG, no con las fotos originales; estas últimas
no estaban disponibles en las rutas locales indicadas. Para conservar un JPG exacto
se mantiene Afiche ya diseñado. Actualizar y reiniciar ambos servicios: las nuevas
ocasiones y `pausas_activas` deben ser reconocidas por frontend y backend juntos.

Las nuevas piezas cargan los textos transcritos de las referencias, con sus
párrafos, destacados y cierres, no mensajes genéricos. Nacimiento permite elegir
«¡Bienvenido!» / «¡Bienvenida!» y completar el nombre del colaborador; aniversario
inserta los años indicados. Estos datos actualizan el texto mientras sea el original;
un mensaje personalizado no se pisa. Título y contenido conservan saltos de línea.
Se quitaron los rótulos de interfaz que no estaban en las piezas («Somos Talca»,
«Capital Humano»). La pieza completa y su PDF usan el mismo componente.
Los fondos y adornos son una recreación HTML/CSS/SVG, no una copia pixel a pixel de
las fotos. Para publicar la imagen original sin alteraciones se usa Afiche ya diseñado.

Las noticias ya guardadas conservan su texto y presentación. Al editarlas,
«Restaurar textos y diseño de referencia» aplica explícitamente la nueva pieza al
borrador, sin guardarlo ni publicarlo hasta confirmar. `reference` y `birth_variant`
se guardan como campos opcionales del JSON existente; no hay migración ni tabla nueva.
Actualizar backend y frontend juntos, recompilar y reiniciar el servidor.

Al crear una noticia se elige primero **Tipo de noticia** en un desplegable. Hasta
elegirlo no aparecen los datos ni los controles de publicación. Después se muestran
sólo los campos correspondientes, seguidos de título, mensaje, destinatarios y
horarios. Al editar se conserva el tipo guardado. El formato se elige únicamente
desde **Tipo de noticia** y, para fechas especiales o valores, **Diseño de la pieza**.
No hay una opción de detección automática ni sugerencias según el título o mensaje:
escribir o corregir el texto nunca cambia el formato elegido. La vista previa
indica el formato efectivamente aplicado. Comunicado usa una cabecera y colores de Talca.
Se preservan los campos cargados al alternar tipos durante la edición. No se
deducen nombres, fechas, destinatarios ni otros datos personales del mensaje.

Hay variantes visuales para fechas patrias, San Martín, Madre, Padre, Niñez y
los cinco valores, además de los formatos de nacimiento, ingreso, cumpleaños,
jubilación, aniversario y evento. Usan HTML/CSS/SVG editable (franjas, sellos,
papel rasgado, nubes y cintas), con los colores y composiciones de referencia,
sin incrustar el texto de los JPG originales. RRHH adjunta las fotos necesarias;
no se reutilizan imágenes personales de las referencias automáticamente.

En **Inicio**, la noticia destacada conserva su plantilla, paleta e información
en una composición horizontal compacta, con foto o decoración a un lado y el
mensaje al otro. En celular se apila sin desbordar. Los afiches se ven completos;
los mensajes y listas extensas se resumen y enlazan a la publicación completa.
No se vuelve a detectar el tipo ni cambian los permisos de acceso o destinatarios.

La tarjeta **Novedades** de Inicio permite deslizar todas las noticias visibles
publicadas en los últimos siete días (sin el límite anterior de tres). Incluye
flechas, contador y navegación por teclado; en celular admite deslizamiento
vertical. No avanza automáticamente. Las publicaciones anteriores siguen
disponibles en el muro; las programadas, vencidas o ajenas a la audiencia no se
incluyen. Los estados de carga y error se distinguen de una semana sin noticias.

La creación y edición se abren en una pantalla dedicada: todos los datos,
destinatarios y horarios quedan a la izquierda y la vista previa en vivo a la
derecha, visible al desplazarse. El muro no se renderiza mientras se carga la
noticia; vuelve al cancelar, cerrar o guardar. «Tipo de noticia» permite cambiar
el formulario sin perder los datos específicos de cada borrador. En celular se alterna entre
«Completar datos» y «Ver vista previa» sin perder los valores cargados.

Desde la vista previa se alterna **Noticia completa** / **En Inicio**: la segunda
usa el mismo componente de Inicio, a escala y sin un enlace navegable ni fecha
de publicación inventada. En celular representa su disposición apilada.
**Descargar PDF** guarda la versión completa que se está viendo, con fotos,
tipografías y colores; no incluye los controles, no guarda ni publica la noticia.
Se genera localmente en el navegador con `html-to-image` y `jsPDF`, cargadas sólo
al descargar. Es una copia visual rasterizada en A4: las piezas comunes caben
completas en una hoja y el contenido largo continúa en hojas adicionales.
Las imágenes de noticias guardadas conservan su ruta privada y permisos.

Se agregó **Navidad** a Fecha especial, disponible en Diseño de la pieza. Mantiene
el azul Talca y un marco SVG de ramas, esferas, bastones y regalos inspirado en
la referencia, tanto en la pieza completa como en Inicio y PDF. El texto sigue
siendo editable; no se publica el saludo de ejemplo automáticamente. Esta variante
también requiere actualizar backend y frontend juntos; no agrega tablas.

La carga de fotos se ofrece sólo en **Jubilación**, como opción, y en **Afiche ya
diseñado**, donde el archivo es necesario. Nacimiento y las demás plantillas se
arman con sus datos, sin pedir imagen ni mostrar un espacio vacío para fotos.
Las imágenes de noticias anteriores se conservan. Al cambiar de plantilla, una
foto recién elegida queda en el borrador de su tipo y no se adjunta a otro anuncio.

No hay tablas, columnas ni migraciones nuevas. Sólo las noticias creadas o
editadas con plantilla guardan un documento versionado en el `contenido`
existente (`TALCA_NEWS_V1`, texto más configuración JSON validada). Los endpoints
devuelven `content` como texto normal y `design` por separado; avisos y destacados
siguen recibiendo texto legible. Los textos anteriores se leen sin reescribirlos.
Cambiar a Comunicado retira el diseño. Un cliente anterior que omita `design`
conserva la plantilla al editar. No se admite HTML, scripts ni URLs de imagen
en la configuración; las imágenes usan la carga privada existente.

Se mantienen destinatarios, exclusiones, período de publicación y confirmaciones
de lectura. Cambiar los datos de una pieza invalida su confirmación anterior.
La lista de cumpleaños es manual y no importa ni altera fechas de nacimiento.
Las fechas del evento son distintas de la vigencia de publicación; vincular al
calendario conserva su control explícito. Para desplegar, actualizar backend y
frontend juntos, compilar y reiniciar. Un backend anterior no interpreta el
documento enriquecido, por lo que no debe desplegarse separado del nuevo código.

## Valores — 24/12/2026

El módulo **Valores** (`/valores`) está en el menú común para todos los usuarios
autenticados, sin restricciones por rol. Presenta los cinco valores del
Manifiesto Talca y sus textos: respeto por nuestra historia, cuidado de los
recursos, transparencia, orientación a las personas y flexibilidad.
Las tarjetas mantienen los colores de las piezas proporcionadas, con texto
accesible y diseño adaptable a celular, tanto en modo claro como oscuro.
No requiere tablas, migraciones ni configuración de permisos. Para publicarlo,
actualizar el código y compilar el frontend en el servidor.

## Nómina de RRHH: directorio y ficha lateral — 24/12/2026

La nómina administrativa reúne búsqueda por nombre, legajo o DNI, filtros
buscables de empresa/plaza y botones de estado laboral. Muestra foto o iniciales,
legajo, empresa/plaza, sector/puesto y estado; en celular se adapta a tarjetas.
«Sin empresa» conserva su visibilidad exclusiva para RRHH.

- **Ver ficha** o el nombre abre un panel lateral de consulta sin perder la
  búsqueda, los filtros ni la página de la lista.
- **Datos** permite editar; **Supervisor** abre directamente su asignación y
  **Estado laboral** mantiene separados los controles de acceso/baja.
- Las acciones de cada fila son **Ver ficha** y el lápiz de **Editar datos**.
  La supervisión sigue dentro de la ficha, no como acción separada en el listado.
- **Agregar empleado** abre el formulario en el mismo panel y, al guardar,
  muestra la nueva ficha, incluso si no coincide con los filtros de la lista.
- El panel conserva la navegación por teclado, se cierra con Escape y confirma
  antes de descartar cambios; durante el guardado impide salir.

El endpoint de listado incluye `plaza`; no se agregan columnas, tablas ni
migraciones. Se mantienen los permisos del backend y la vista personal de los
empleados sin acceso administrativo. El acceso directo `/empleados/<id>` sigue
disponible. Para producción, actualizar código, compilar frontend y reiniciar
el servidor con el procedimiento habitual.

Actualización 29/12/2026:

- Estado laboral es un desplegable (**Todos / Activos / Inactivos**) junto a los
  selectores de empresa y plaza; pueden combinarse y restablecerse.
- **Descargar Excel** abre una ventana para elegir **todos los empleados
  filtrados, de todas las páginas**, o **empleados puntuales** con selección
  persistente al buscar/paginar. Respeta empresa, plaza, estado y alcance
  autorizado. La búsqueda del selector no elimina personas ya marcadas.
- Los campos se eligen por grupos; por defecto sólo identificación básica y
  datos laborales, sin DNI/CUIL, salud, domicilio ni banco. No se exportan
  credenciales ni se agregan columnas desconocidas automáticamente.
- Rutas: `GET /api/v1/employees/export/options` y
  `POST /api/v1/employees/export?filter_context=roster&...`. Exige RRHH o
  Administración y permisos `empleados.consultar` y `empleados.exportar`.
  XLSX privado en memoria, con trazabilidad, fechas reales y ceros iniciales
  preservados; las cadenas que empiezan con `=` son texto, no fórmulas.
  No requiere migraciones ni cambia las fichas.

## Vacaciones: registro manual y feriados — 29/12/2026

En **Vacaciones → Gestión del personal → Registrar vacaciones**, RRHH y
Administración eligen empleado, Desde y Hasta y una observación opcional. Se
guarda una licencia **Aprobada**, con supervisión **No requerido** y responsable
RRHH; no se envía al supervisor. Se controla saldo disponible (incluyendo
reservas), empleado activo, ingreso, superposiciones con solicitudes/históricos,
restricciones del sector y alcance de empresa/plaza. Otra persona de RRHH debe
registrar las vacaciones de quien opera; no se habilita autoaprobación.

El rango ingresado define los días de saldo. Los **feriados nacionales
inamovibles** se excluyen de su consumo y extienden el último día de goce; también
se revisan los feriados que caen en esa extensión. Sábados y domingos cuentan;
trasladables, turísticos, locales y días no laborables no se adicionan. Es la
regla interna solicitada, no una afirmación sobre el régimen legal de vacaciones.
Ejemplo: 28/12/2026–05/01/2027 = 9 días de saldo, último día 06/01 y regreso 07/01.
Puede cruzar de año; se utiliza el saldo del año de inicio, igual que en el
cálculo existente. Se admiten hasta 365 días, entre 2018 y 2099.

Fuente: [Argentina.gob.ar/feriados](https://www.argentina.gob.ar/feriados),
mediante su JSON público `holidays-{año}-es.json`, únicamente tipo `inamovible`.
Se consulta con timeout y caché por año. Si falta el año (2027 aún devuelve 404
al verificar el 29/12/2026) o falla la fuente, se aplican las fechas recurrentes
del art. 1 de la [Ley 27.399](https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835/texto),
incluidos Carnaval y Viernes Santo por cálculo gregoriano. La vista previa
identifica ese respaldo, sin presentarlo como calendario anual publicado.

Rutas nuevas: `GET /api/v1/vacations/preview` y
`POST /api/v1/vacations/manual`. La personal conserva su aprobación habitual;
no se habilita un bypass para Gerencia o empleados. Fechas efectivas y cálculo
se archivan en las constancias existentes, se muestran en solicitudes,
calendario, PDF y Excel. **No se recalculan registros previos**, ni se modifican
saldos importados o crean tablas/migraciones. Compilar frontend y reiniciar el
servidor para habilitar las nuevas rutas.

La ficha también muestra las relaciones de supervisión compartida ya existentes,
en vez de anunciarlas como «Sin asignar». En Producción puede revisar cualquiera
de los cuatro supervisores; una sola primera resolución mueve la solicitud a
RRHH y ya no puede resolverla otro supervisor. No se exige que aprueben los cuatro.
Reemplazar ese equipo por un supervisor individual exige una selección explícita
y confirmación de RRHH. Las horas extra con varios revisores válidos ya no generan
el falso aviso «revisar supervisor» por tener `supervisor_id` individual vacío.

## Edición de fichas por RRHH — 24/12/2026

Desde **Nómina → nombre del empleado / Ver ficha**:

- **Editar datos** permite corregir datos cargados y completar los vacíos,
  incluidos los grupos de identificación, contacto, datos laborales, salud y banco.
  Guarda sólo las columnas modificadas en `rrhh.empleados`, con validaciones
  de identidad/catálogos y auditoría sin copiar valores sensibles al registro.
- **Supervisor para solicitudes → Asignar supervisor / Cambiar supervisor**
  muestra la asignación actual, permite buscar por nombre y confirmar con
  **Guardar supervisor**. Actualiza `empleados.supervisor_id`; no redibuja el
  organigrama ni cambia usuarios/contraseñas. Advierte si el supervisor no tiene
  cuenta activa vinculada. No admite autorreferencias ni ciclos; sólo admite
  nuevos supervisores activos, no consultoras y dentro del alcance permitido.
- El estado laboral conserva su control independiente de Activo/Inactivo/Baja.

La edición administrativa corresponde a RRHH y Administrador, respetando los
permisos individuales y límites de empresa. Gerencia sin RRHH y empleados no
obtienen acceso al editor ni sus datos privados. La autogestión de Mi perfil
mantiene la regla de completar vacíos y solicitar aprobación para corregir.
Las fichas cambiadas desde otra sesión producen un conflicto, sin sobrescribir
los cambios recientes; el editor permite recargar la versión vigente.

Endpoints: `GET/PATCH /api/v1/employees/<id>/edit` y
`PATCH /api/v1/employees/<id>/supervisor`. No requieren tablas o migraciones
nuevas, ni modifican la réplica de Trilay. Verificado con SQLite y fichas
sintéticas de navegador; no se editaron empleados de la BD corporativa.

## Campanita e historial de notificaciones — 24/12/2026

La campanita muestra avisos recientes con fecha de Argentina y acciones para
marcar como leído o quitar sólo de esa lista. «Ver historial completo» abre
`/notificaciones`, con filtros Todas/Sin leer/Leídas y páginas de 20 avisos,
incluidos los quitados de la campanita; también permite volver a mostrarlos.
La cruz no borra el mensaje original ni lo marca automáticamente como leído.
Los controles siguen respetando el destinatario, los permisos y la vigencia
de las noticias: el historial no habilita acceso a información revocada.

La persistencia de avisos ocultos está preparada en
`tramites/0003_notification_dismissals.py` (`rrhh.notificaciones_ocultas`:
usuario, ID del aviso y fecha; sin duplicar mensajes). **No se aplicó en la BD
corporativa: está pendiente confirmar la alternativa de almacenamiento y
autorizar el respaldo/migración.** Sin esa migración, campana e historial
continúan funcionando y quitar/restaurar devuelve un aviso explícito, sin
borrar registros. No ejecutar migraciones corporativas sin la confirmación.
Las verificaciones utilizan SQLite y avisos sintéticos en navegador.

## Editor visual del organigrama — 23/12/2026

Actualización 29/12/2026: **Descargar PDF** conserva el esquema completo de la
sede elegida en **una sola hoja horizontal de gran formato**, sin dividirlo por
áreas ni convertirlo en una captura. Usa los mismos rectángulos y conectores de
la distribución publicada, con nombres centrados, la fuente Inter local embebida
y texto vectorial seleccionable. Las versiones iniciales de Mendoza y Salta se
exportan a 14 puntos, sin achicarlas para encajarlas en A4. Si una revisión fuera
vertical, se amplía el ancho de la hoja sin girar ni redistribuir sus cuadros.
La impresión ajustada a papel A4 reduce la letra; el PDF conserva la nitidez al
ampliar. No se cambian revisiones, empleados, permisos ni archivos originales.

«Editar estructura» abre un lienzo con cuadrícula, lista de cuadros y panel de
propiedades, sin tener que recorrer todos los formularios. Permite seleccionar,
arrastrar, redimensionar, acercar/alejar, agregar áreas y subramas, quitar ramas y
deshacer/rehacer. Doble clic enfoca los datos; las flechas mueven la caja enfocada.
Las posiciones no cambian las dependencias: para eso se usa «Depende de»,
«Conectar cuadros» (responsable y luego dependiente) o el punto inferior de la
caja. Se bloquean ciclos y conexiones incompatibles con la estructura de áreas.
La edición anterior sigue disponible en «Edición con formularios».

La vista previa usa PUT `/api/v1/organization/preview?site=...`, con los mismos
permisos, CSRF y control de versión, sin escribir revisiones ni tocar empleados.
Sólo acepta posición/tamaño numéricos y acotados de cuadros conocidos. El backend
genera las líneas y conserva los cuadros y conectores no afectados. Publicar
guarda esa distribución en el JSON versionado existente; consulta y PDF la usan
al recargar. Mendoza y Salta mantienen versiones independientes. No requiere
migración ni nuevas dependencias; no se publicó ningún organigrama corporativo.

Pruebas: casos de geometría, permisos, conflictos, vista previa sin escrituras,
PDF, identidades y ciclos, más edición real en navegador con SQLite sintético.
Para desplegar: actualizar backend/frontend, ejecutar `npm.cmd run build` en
frontend y reiniciar el backend; el nuevo endpoint debe actualizarse junto al
editor. La función no es una integración completa con Draw.io ni importa archivos
.drawio arbitrarios: es un editor visual de la estructura propia del sistema.

## Menú lateral continuo al desplazarse — 23/12/2026

El menú permanece pegado al borde superior y ocupa la altura visible completa.
`overflow-x: clip` evita crear un contenedor de scroll artificial que anulaba
su posición sticky. Sólo se desplaza la lista de módulos cuando no entra;
la marca, Mi perfil y Cerrar sesión quedan fuera de esa lista. En celular
continúa como panel fijo desplegable; entrar a Mi perfil también lo cierra.
Sin cambios en datos, permisos ni orden de secciones. Probado en páginas largas,
pantallas de poca altura y celular, con temas claro y oscuro.

## Noticias: destinatarios y período de publicación — 23/12/2026

El formulario permite «Todos los empleados» con exclusiones, o «Solo empleados
seleccionados», con búsqueda por nombre, legajo, empresa o plaza. Usa IDs de la
ficha maestra, no nombres ni cuentas de Trilay. La lista y la validación respetan
el alcance obligatorio del publicador y excluyen inactivos y consultoras.
La gestión de noticias sigue habilitada a RRHH, Gerencia y Administración.
Los gestores pueden administrar todas las publicaciones, pero no se consideran
destinatarios por ese privilegio; RRHH/Admin pueden seguir lecturas sin confirmar
una lectura propia cuando no son destinatarios.

«Pedir que confirmen que leyeron la noticia» explica el botón Confirmar lectura
y el seguimiento de confirmados/pendientes. No es firma digital. La programación
ofrece «Publicar ahora» o «Programar fecha y hora», con horario argentino (UTC−3).
Al elegir una fecha futura, «Guardar programación» guarda la noticia y confirma
cuándo se publicará automáticamente, sin volver a entrar ni dejar el navegador
abierto. El servidor debe permanecer encendido. No requiere una tabla nueva.
El fin es opcional y exclusivo: a esa hora se oculta, sin borrar el historial.
Inicio, destacados, calendario, imágenes, confirmaciones y avisos revalidan
audiencia y vigencia en el backend; no alcanza con ocultar una tarjeta.
Las noticias anteriores conservan su audiencia hasta editarlas explícitamente.

La migración `tramites.0002_news_publication` agrega únicamente
`rrhh.noticias_publicacion` y `rrhh.noticias_destinatarios`. Aplicada con autorización
el 23/12, luego de respaldo completo privado verificado con pg_restore --list
(no sustituye una prueba completa de restauración). Se mantuvieron 381 empleados
y la noticia existente. Respaldo fuera de Git, en
`.test-artifacts/news-publication-backup-20261223/`; conservarlo con acceso privado.

Para desplegar en el servidor: actualizar código, compilar `frontend` con
`npm.cmd run build` y reiniciar `ejecutar_rrhh.bat`. No repetir la migración en
esta misma BD. El lanzador agrega `--news-worker`: un proceso genera avisos de
noticias programadas cada minuto, sin duplicarlos, y se detiene junto con el
sistema. Si se inicia Waitress manualmente, ejecutar también
`python manage.py publicar_noticias --worker --settings=config.production`.
La visibilidad a la hora exacta no depende de ese proceso; sólo los avisos pueden
demorar hasta un minuto. En desarrollo se puede ejecutar el comando sin --worker
para una comprobación única. Sin migrar, las lecturas anteriores siguen funcionando
y la nueva configuración devuelve un error claro, sin escribir parcialmente.

Prueba de navegador con datos sintéticos: `npx playwright test tests/news-publication.spec.ts`.
La prueba separada de cuentas históricas usa
`npx playwright test --config playwright.personal.config.ts`, con fixture propio.

## Vacaciones sin habilitación manual del catálogo — 23/12/2026

Solicitar vacaciones no requiere que RRHH cargue o active un tipo en Licencias.
El esquema compartido necesita una referencia técnica: se reutiliza el tipo de
vacaciones existente, aunque esté inactivo, sin modificar su configuración.
Si falta, se crea automáticamente al guardar la primera solicitud válida, dentro
de la misma transacción y con bloqueo de concurrencia en PostgreSQL. Consultar
pantallas o enviar solicitudes inválidas no crea tipos. No requiere migración.

Se conservan los saldos por persona, las reservas, las fechas permitidas por
sector, el adjunto opcional y las aprobaciones de supervisor y RRHH. No se
cargan cupos de vacaciones en el catálogo ni se cambian saldos históricos.

## Solicitudes personales para todos los roles — 23/12/2026

Licencias y Vacaciones muestran el botón de solicitud para toda cuenta habilitada,
incluidos RRHH, Gerencia, Supervisores y Administración. La autogestión propia no
queda bloqueada por tener permisos configurados en otros módulos; se mantienen
las denegaciones individuales explícitas, el alcance del personal y las dos
etapas de aprobación. El rol de gestión nunca excluye a la persona de solicitar.

Las cuentas históricas con `empleado2_id` pero sin `empleado_id` resuelven la ficha
maestra por DNI/CUIL comprobados y legajo coherente. Si Trilay guardó el CUIL
completo como DNI, se reconoce únicamente cuando su columna CUIL lo corrobora.
También se admite la asignación única del campo de sistema `usuario_trilay`.
No se enlaza por nombres parecidos, no se sobreescriben vínculos existentes ni se
crean empleados duplicados. Una consulta sólo resuelve en memoria; login o envío
de una solicitud guardan el vínculo verificado con auditoría y transacción.
Las cuentas sin coincidencia inequívoca requieren asignación administrativa;
no se concede acceso a fichas ajenas, inactivas, dadas de baja o consultoras.

Se completó el vínculo comprobado de `lliguori` con la ficha maestra existente,
sin tocar contraseña, roles, saldo ni la otra cuenta histórica. Las demás cuentas
se resuelven individualmente al usar el código actualizado; no se hizo una
reescritura masiva de usuarios ni una importación de empleados.

## Navegación y solicitudes pendientes — 23/12/2026

- Se retiraron los avisos de vinculación de las vistas personales de Licencias
  y Vacaciones. Esto no crea asociaciones ni permite solicitar a nombre de una
  ficha ajena. Los botones y la resolución de cuentas históricas se completaron
  en el cambio «Solicitudes personales para todos los roles» descrito arriba.
- El menú de cuenta permite abrir con mouse, clic o teclado, resalta Mi perfil
  y Cerrar sesión al pasar el cursor/enfocar, y cierra con Escape o clic exterior.
- La flecha Volver de la barra superior regresa en el historial interno. En un
  enlace directo sin historial vuelve a Inicio; no sale a sitios externos.
- Las nuevas solicitudes de vacaciones no pueden incluir días de noviembre
  ni diciembre, excepto cuando `empleados.sector_id` referencia un sector cuyo
  nombre sea Administración, Sistemas, Compras, Ventas, Finanzas, Contabilidad
  o Gerencia (sin distinguir mayúsculas o tildes).
  No se deduce la excepción del rol, puesto ni texto histórico; sector faltante
  o no reconocido no obtiene la excepción. Se valida en la interfaz y en ambas
  rutas del backend, incluidas vacaciones enviadas desde Licencias. La regla
  corresponde al período solicitado, no al mes de envío; no altera solicitudes
  históricas, saldos ni la doble aprobación supervisor/RRHH.

Verificado con fixtures sintéticos/SQLite, sin escrituras en la BD corporativa.
Para desplegar: actualizar código, ejecutar `npm.cmd run build` en `frontend` y
reiniciar el backend. No requiere migración de tablas.

## Nómina completa de RRHH: fichas sin empresa — 22/12/2026

En Nómina, «Todas las empresas» incluye también las fichas sin empresa para
RRHH autorizado, de modo que un alta sin empresa no desaparezca al buscarla por
nombre o DNI. «Sin empresa» sigue siendo una opción del desplegable, combinable
con otras empresas. Elegir una empresa concreta, plaza o estado conserva esos
filtros. Esto sólo afecta al contexto `roster`: no amplía el directorio global,
el inicio, Administración sin RRHH, Gerencia sola ni cuentas nominalmente
restringidas. No asigna empresas ficticias ni crea registros o cuentas nuevas.
Los errores de DNI/CUIL/legajo duplicados indican revisar la ficha existente,
sin mostrar nombres internos del modelo. No requiere migración de BD.

## Altas automáticas de Trilay — 22/12/2026

`ejecutar_rrhh.bat` inicia las dos entradas web y un único worker de sincronización
cuando `TRILAY_SYNC_ENABLED=true` y están configuradas las variables privadas
`TRILAY_SQLSERVER_*` y `TRILAY_NEW_USER_PASSWORD`. Hace la consulta inicial y luego
cada hora como mínimo. No instala un servicio de Windows: al cerrar el lanzador
se detienen sus procesos. Una falla del worker no detiene el portal.

Para cada ID **nuevo** en la réplica, el proceso crea o reutiliza una ficha de
`rrhh.empleados` por identidad comprobada y vincula la cuenta de `rrhh.usuarios`
con esa ficha y con `rrhh.empleados_trilay`. El nombre de acceso es `codUsuario`
(con las excepciones locales existentes), rol Empleado y contraseña temporal
configurada, con cambio obligatorio. Nunca copia contraseñas de Trilay ni
restablece contraseñas, roles o estados de las cuentas existentes.

Según lo confirmado por RRHH, las altas nuevas quedan **sin empresa y sin plaza**,
sin inferirlas del domicilio o la jerarquía. Se consultan en Nómina → empresas →
Sin empresa (solo RRHH), hasta su clasificación. La lista abierta de Nómina se
actualiza cada minuto; esto no cambia la consulta horaria a Trilay. No se conceden
cuentas nuevas a bajas, inactivos ni personal identificado como consultora.
Conflictos de DNI/CUIL/legajo, cuentas duplicadas o identidades sin ficha quedan
en los contadores de revisión, sin crear cuentas huérfanas o fusionar personas.
No se reimportan las fichas históricas excluidas ni se modifican datos en SQL Server.

Cada incorporación nueva con ficha comprobada genera un aviso interno a las
cuentas activas de RRHH y Administración autorizadas a consultar esa ficha,
incluidos roles adicionales. Informa nombre, DNI/CUIL, legajo, fecha de ingreso,
contacto, estado, empresa/plaza pendientes y usuario vinculado; nunca contraseñas
ni datos bancarios o de salud. El aviso abre la ficha sin heredar filtros de
presentación, pero conserva el alcance obligatorio y los permisos de la cuenta.
Se revalidan al consultar/abrir notificaciones; no se envía a Gerencia sola,
cuentas inactivas o destinatarios nominalmente restringidos fuera de su alcance.
Las ejecuciones repetidas no reenvían el mismo aviso. Ficha, cuenta y aviso se
confirman juntos en la transacción; una simulación no notifica y un fallo no
anuncia altas que no se guardaron. No requiere nuevas tablas ni migraciones.

Se verificó el circuito con datos sintéticos. Esta modificación no ejecutó una
sincronización ni creó cuentas en la BD corporativa. Para activarla en el servidor,
actualizar el proyecto y arrancar el nuevo `ejecutar_rrhh.bat`; no ejecutar además
otro worker o el sincronizador Flask antiguo.

## Organigramas: editar sin redistribuir el esquema — 22/12/2026

Cada versión conserva la geometría en `contenido.saved_layout` y las identidades
de áreas/ramas en `contenido.layout_ids`. Modificar nombres, cargos o integrantes
actualiza los cuadros existentes sin recalcular sus posiciones ni conexiones.
El esquema muestra siempre los datos publicados, no un documento original viejo.
Mendoza parte de los 45 cuadros y 46 conexiones del Draw.io; Salta conserva su
árbol independiente. Las revisiones antiguas sin geometría se adaptan en lectura,
sin reemplazarlas ni cambiar empleados o supervisores.

Reordenar una lista no cambia las posiciones de los cuadros. Una rama nueva se
ubica en espacio libre a la derecha sin desplazar las anteriores; se puede
recorrer con zoom y barras. Cambiar expresamente una dependencia reemplaza su
conector, evitando atravesar cuadros, sin redistribuir el resto. El PDF publicado
usa la misma geometría y los textos vigentes. Los textos largos se ajustan al
cuadro para mantener sus puntos de conexión. Las posiciones no provienen del
cliente: el backend las deriva de la versión anterior y mantiene los controles
de permisos y conflictos de publicación.

Para desplegar: actualizar el código, compilar `frontend` con `npm.cmd run build`
y reiniciar el backend. No requiere migraciones de BD.

## Organigrama: lectura de JSON histórico — 22/12/2026

El error 500 `the JSON object must be str, bytes or bytearray, not dict` al
consultar `/api/v1/organization` ocurre cuando PostgreSQL devuelve `contenido`
ya decodificado desde una columna JSON histórica. El modelo del organigrama usa
ahora `LegacyJSONField`, compatible con objetos ya decodificados y con el texto
JSON de JSONB/SQLite. Se conserva el cast usado para filtrar las versiones por sede.
No requiere migración, ALTER TABLE ni reemplazar el organigrama guardado.

Publicar el código actualizado y reiniciar el backend con el lanzador habitual.
Los errores 403 de sesión/acceso son independientes: volver a ingresar y, si
persisten, revisar la respuesta del servidor; no desactivar los controles de acceso
ni la política CSP para intentar corregir un error del organigrama.

## Columna numero_tarjeta retirada de empleados — 22/12/2026

La BD corporativa ya no contiene `rrhh.empleados.numero_tarjeta` por decisión
expresa. Se retiró del modelo Django y del catálogo de campos del perfil para
que las consultas completas de empleados no fallen con `UndefinedColumn`.
No se recrea la columna, no se modifica ninguna otra y no se ejecuta una migración
de BD. El perfil contempla ahora 86 columnas y rechaza escrituras o solicitudes
de corrección del campo retirado; los historiales existentes no se borran.

Para publicar: subir este cambio, actualizar la rama `nuevaarq` en el servidor,
compilar `frontend` y reiniciar el sistema. Verificar después la lectura de
empleados y las pantallas que devolvían 500. Si la consulta informa otra columna
faltante, confirmar el esquema real antes de aplicar cambios adicionales.

## Vacaciones: adjunto opcional — 18/12/2026

La solicitud de vacaciones se puede enviar sin documento, incluso si el tipo
Vacaciones conserva `requiere_adjunto=true` en el catálogo histórico. El formulario
lo indica como opcional. Si se adjunta un archivo, se mantienen la validación de
formato/tamaño, privacidad y limpieza ante errores. No cambia el catálogo, los
saldos ni el circuito supervisor → RRHH. Actualizar backend y frontend compilado
y reiniciar el arranque habitual para publicar; no requiere migraciones.

## Nómina: Sin empresa dentro del selector — 18/12/2026

No hay botón ni casilla independiente para incluir empleados sin empresa.
En Nómina, RRHH elige «Sin empresa» desde el mismo desplegable de empresas,
sola o combinada con otras empresas; se pueden cruzar estado y plaza.
La opción no aparece en otros roles, incluido Administrador sin rol adicional
de RRHH. Se mantienen los alcances particulares de las cuentas restringidas.
El servidor también impide que esos roles eludan la restricción mediante el
parámetro antiguo `include_unassigned=true`. No se crea una empresa ficticia
ni se reasignan fichas. Por defecto, se muestran sólo empleados con empresa.

Si aún se ve el botón anterior, actualizar también la copia desplegada del
frontend, ejecutar allí `npm.cmd run build`, actualizar backend, reiniciar el
arranque habitual y recargar con Ctrl+F5. Compilar en otra PC no actualiza el
servidor. Este cambio no necesita migraciones ni cambios en Cloudflare/puertos.

## Mi perfil: completar vacíos y solicitar correcciones — 18/12/2026

Los datos ya cargados se muestran como solo lectura. Se pueden completar los
campos vacíos, pero no reemplazar ni borrar valores existentes desde el formulario
personal. El servidor valida la misma regla, incluso si se intenta evitar la interfaz.
Cero es un dato cargado; sólo `null` y texto vacío/en blanco se consideran vacíos.

«Solicitar cambio a RRHH» permite elegir un dato cargado, proponer su nuevo valor
y explicar el motivo. Siempre genera un trámite privado: no desbloquea la ficha ni
aplica el valor antes de que otra persona autorizada de RRHH lo apruebe. RRHH recibe
la notificación y ve el valor anterior, el propuesto y el motivo en el trámite.
Un rechazo o cancelación conserva el dato actual. Si la ficha cambió mientras se
revisaba, se impide sobrescribirla silenciosamente. No se permiten autoaprobaciones.

Supervisor, estado laboral y campos técnicos mantienen sus restricciones previas;
no se pueden solicitar cambios de supervisor por este circuito. Foto y contraseña
conservan sus controles propios. La carga inicial de vacíos conserva el circuito
existente de revisión configurado en `PROFILE_REVIEW_REQUIRED`.

No se modifican datos existentes ni se agregan tablas. Se reutilizan las tablas de
trámites ya instaladas; si faltan, las correcciones fallan sin guardar cambios.
Para publicar: actualizar backend/frontend, compilar con `npm.cmd run build`
en `frontend` y reiniciar el arranque habitual. No se cambia el puerto 5000.

## Carga manual de Ausentismo — 30/12/2026

RR. HH. y Administración disponen de «Cargar ausentismo»: empleado de la ficha
maestra, tipo del catálogo existente, fecha de inicio y cantidad entera de días
corridos. La fecha final es inclusiva y se calcula automáticamente, siguiendo
la estructura de HECHOS del libro de ausentismo. No genera solicitudes,
aprobaciones ni descuentos de vacaciones. Gerencia sin RR. HH. sólo consulta.
Se respetan el alcance de empresa/plaza y las denegaciones explícitas de crear.
La carga queda auditada y un reintento del mismo envío no la duplica.

La columna nullable `rrhh.ausencias.empleado_id` vincula las nuevas cargas a
`rrhh.empleados`, sin inventar relaciones con Trilay ni modificar importados.
La consulta histórica sigue disponible si la columna aún no está habilitada.
Para habilitar: respaldo privado verificado con el cliente PostgreSQL de versión
compatible, luego `manage.py enable_manual_absence --backup-manifest RUTA --apply`.
El comando sin `--apply` sólo verifica el respaldo. La migración aditiva es
`backend/ausentismo/migrations/20261230_carga_manual.sql`; no requiere tablas nuevas.
La lista permite elegir año y recorrer páginas para consultar las cargas guardadas.

Habilitado el 30/12/2026, previa autorización del respaldo privado y la columna.
Se verificó la conservación de los 566 registros históricos y de los 14 tipos
del catálogo; no se cargaron pruebas en la BD corporativa. Respaldo privado:
`.backups/talca-20261230-141150-8b8a48c3/manifest.json`.
Para el respaldo se usó el cliente portable PostgreSQL 18, con checksum y firma
de EDB verificados, guardado en `.backups/postgres-client-18`; no se instaló ni
se inició un servidor adicional. El intento previo con el cliente 13 falló sin
modificar el origen y su carpeta parcial se conserva para revisión.

## Instalar en el celular — 17/12/2026

Abrir `https://rrhh.talca.com.ar` desde el navegador del celular y tocar
«Instalar aplicación». Cuando el navegador lo permite, abre su confirmación
nativa. En iPhone muestra los pasos de Safari → Compartir → Agregar a pantalla
de inicio → Agregar (activar «Abrir como app web» si está disponible).
Si el navegador no ofrece diálogo automático, se muestran las instrucciones
para su menú. Dentro de la app instalada el acceso de instalación se oculta.

Usa el logo TALCA, manifiesto público y apertura sin barra de navegador.
Es una app web instalable, no un APK ni una publicación en las tiendas.
Requiere Internet, el mismo usuario y los mismos permisos que la web.
No registra service workers, no guarda datos privados para uso sin conexión
y no agrega notificaciones push ni permisos del dispositivo.

La IP HTTP interna sigue funcionando como web, pero la instalación debe hacerse
desde el dominio HTTPS. No se cambian Cloudflare, el puerto 5000, cookies ni BD.
Para desplegar: actualizar backend, ejecutar `npm.cmd run build` en frontend,
y reiniciar el arranque habitual. Los iconos PNG se generan únicamente desde
el logo corporativo público; no se usan fotos de empleados.

El favicon conserva el diseño anterior (`favicon-capital-humano.png`). El ícono
de iPhone (180 px) y los de instalación (192/512 px) usan
`logo-talca-capital-humano-ondas.png`, sin modificar el PNG original.
Las URLs de instalación están versionadas para renovar la caché. En accesos ya
instalados puede ser necesario quitar el acceso y volver a agregarlo para
ver el nuevo ícono; esto no elimina la cuenta ni sus datos del servidor.

## Restablecimiento administrativo de contraseñas — 17/12/2026

Administración → Usuarios ofrece «Restablecer contraseña» también en cuentas
protegidas de empleados, RRHH y gerencia, sin permitir editar sus roles o datos
protegidos. Sólo un administrador puede hacerlo. Se conserva la política de
contraseñas, auditoría, cierre de sesiones y cambio obligatorio al ingresar.
No habilita cuentas de consultoras ni restablece cuentas técnicas de administrador;
la propia contraseña se cambia desde Mi perfil. Este cambio no restablece ninguna
contraseña automáticamente ni requiere migraciones.

## Supervisor: gestión exclusiva de RRHH — 17/12/2026

En Mi perfil, tanto el supervisor asignado como el texto de origen son de solo
lectura. No se aceptan cambios por la API personal, ni solicitudes para cambiarlo
mediante la revisión de datos. Los trámites anteriores tampoco pueden aplicar
esos cambios. Se conserva la asignación administrativa autorizada de RRHH con
validación de alcance y de ciclos; no se cambian supervisores existentes.

## Arranque Windows: dominio HTTPS e IP interna — 17/12/2026

Desde la raíz del proyecto actualizado en el servidor, en PowerShell o CMD:

```powershell
.\ejecutar_rrhh.bat
```

Primero detener con Ctrl+C el Waitress anterior que ocupa el puerto 5000.
Si se actualizó React, compilar una vez desde `frontend` con `npm.cmd run build`.
No hace falta instalar herramientas nuevas ni ejecutar migraciones por este cambio.
No alcanza con copiar sólo el `.bat`: necesita los archivos actualizados de `backend`.

El lanzador inicia dos procesos propios y conserva **el puerto 5000**:

- `127.0.0.1:5000`, con `config.production`: Cloudflare sigue apuntando a
  `http://127.0.0.1:5000` y los usuarios usan `https://rrhh.talca.com.ar`.
  Se mantienen HTTPS obligatorio, cookies Secure, HSTS y el origen de passkeys.
- `10.242.4.13:5000`, con `config.production_lan`: permite
  `http://10.242.4.13:5000` desde la subred `10.242.4.0/24` de forma predeterminada.
  Es HTTP **sin cifrado**, autorizado para uso interno: usuarios, contraseñas y
  datos pueden ser observados por alguien con acceso al tráfico de esa red.
  Tiene cookies y firma de sesión separadas; las cookies LAN no sirven para
  autenticarse en el dominio. Passkeys/Face ID no se habilitan por IP HTTP.

No se escucha en `0.0.0.0`, no se confía en encabezados de proxy enviados al
listener LAN y se rechazan IPs de origen fuera de la lista autorizada, aunque
falsifiquen `X-Forwarded-For`. El dominio no acepta el perfil HTTP interno.
Ambas entradas conservan los mismos permisos, cuentas y datos de la aplicación.

La consola debe permanecer abierta. Ctrl+C detiene únicamente los dos procesos
creados por ese arranque. Si uno falla, se cierran ambos y se informa el error.
No se inicia el sincronizador de Trilay, no se toca la BD y no se modifican
Cloudflare, servicios de Windows, tareas programadas ni reglas de firewall.

Comando equivalente, desde `backend`:

```powershell
.\.venv\Scripts\python.exe manage.py servir_rrhh --lan --settings=config.production
```

Para conservar únicamente el acceso HTTPS anterior, omitir `--lan`.
El alias `manage.py serve --settings=config.production` también usa ahora
`127.0.0.1:5000`, no el antiguo puerto 8000.

Si la IP o las subredes de clientes son distintas, Sistemas puede configurar en
el `.env` privado del servidor (sin cambiar secretos existentes):

```dotenv
TALCA_LAN_HOST=10.242.4.13
TALCA_LAN_ALLOWED_NETWORKS=10.242.4.0/24
```

Se admiten varias subredes privadas CIDR separadas por comas, verificadas con
Sistemas; por ejemplo, agregar `192.168.10.0/24` sólo si es realmente la red de
los equipos autorizados. No usar redes públicas, comodines ni `0.0.0.0/0`.
No agregar `TALCA_LAN_HTTP_ENABLED=true` al `.env` general: el lanzador lo
habilita solamente en el proceso LAN cuando se solicita `--lan`.

Si el dominio funciona y desde otro equipo la IP sigue rechazando la conexión,
verificar el firewall del servidor. Esta regla **opcional** se ejecuta una sola
vez en PowerShell como administrador, y sólo si Sistemas autoriza esa subred:

```powershell
New-NetFirewallRule -DisplayName "TALCA RRHH HTTP LAN 5000" -Direction Inbound -Action Allow -Protocol TCP -LocalAddress 10.242.4.13 -LocalPort 5000 -RemoteAddress 10.242.4.0/24 -Profile Domain,Private
```

No abrir el puerto a Internet ni cambiar el perfil de red de Windows sin revisión.
Una regla para una subred distinta debe coincidir con la lista autorizada del
proceso LAN. La aplicación no crea estas reglas automáticamente.

## Dos circuitos de horas extra y planillas — 16/12/2026

- Manual: operario habilitado informa fecha y cantidad → supervisor actual aprueba
  o rechaza → RRHH realiza una **segunda aprobación obligatoria** → queda habilitado
  para la planilla. Se notifica en cada etapa; no hay autoaprobaciones, revisión de
  personal ajeno ni aprobación directa de RRHH antes del supervisor. Sin supervisor
  asignado o sin cuenta activa, se informa la incidencia a RRHH y no se salta la etapa.
- Veotime: RRHH sube el reporte → se respeta la jornada y el cálculo existentes →
  se cargan las filas válidas como importadas → se inicia automáticamente la descarga
  del ZIP. No requiere un formulario personal ni dos aprobaciones por cada marcación.

RRHH tiene las vistas «Solicitudes de operarios» e «Importación Veotime», filtros
de fechas para las planillas y botón «Generar planillas». Cada ZIP incluye la
liquidación por sector y la hoja de impresión. Si hay varias semanas, se separan en
carpetas semanales (lunes a domingo); no se mezclan horas de distintas semanas en
una misma columna. El supervisor recibe una vista de revisión de su equipo, no las
herramientas de importación/liquidación ni permiso para presentar horas propias.

Si existe declaración manual no rechazada para una persona y fecha, Veotime la
omite con aviso de conciliación; la carga manual tampoco duplica una importación
o declaración vigente. Reimportar el mismo reporte no duplica registros. El origen
no se deduce del rol actual del cargador: el formulario no genera marcaciones y la
importación siempre guarda hora de entrada. Se conservan los históricos aprobados.

La selección de cada reporte se guarda en `MEDIA_ROOT/overtime-reports` (metadatos
privados, solo IDs). Su enlace firmado vence en 24 horas y exige la misma cuenta,
los permisos de exportación y su alcance vigente; no es un enlace público. El código
usa las columnas existentes y la auditoría, sin migraciones ni cambios masivos en
la BD. No se asignan supervisores ni se aprueban registros reales automáticamente.

Las filas omitidas se muestran y no se presentan como liquidadas. Si falla generar
el ZIP, los registros importados se conservan para revisión/reintento. Se mantienen
las plantillas originales y el bloqueo de importes de Salta hasta que RRHH confirme
su fórmula; no se aplican tarifas de Mendoza ni fórmulas inventadas.

## Solicitud de horas extra solo para operarios — 16/12/2026

Se contrastaron el Draw.io de Mendoza y el PDF de Salta con las fichas de
`rrhh.empleados`. El padrón protegido `backend/horas_extra/operator_roster.json`
contiene los IDs de los 45 operarios nominados de Mendoza: Producción, Soplado,
Mantenimiento, Expedición, Almacén y Calidad/Jarabe. Incluye las huellas SHA-256
de ambos documentos. Salta no identifica operarios por nombre: no se habilitan
supervisores, líderes ni subordinados por deducción.

La sesión informa `can_request_overtime`; solo los habilitados ven «Mis horas
extra» y su formulario. Los supervisores asignados disponen de «Revisión de horas
extra», solo para revisar su equipo, con `can_review_overtime`; no habilita una
solicitud personal. El servidor valida ambos alcances también por URL/API. Nombre,
puesto editable, rol Empleado, `empleado2_id` y supervisor no conceden este permiso.
Se respetan además las restricciones individuales. RRHH y Administración conservan
consulta, revisión, importación y exportación, sin habilitarse la solicitud personal.
Los registros históricos no se eliminan ni se alteran las reglas de Veotime.

El padrón está ligado a los IDs verificados de esta BD, no se infieren permisos
por coincidencias de nombres en cada acceso. Cambios de organigrama, nuevas altas,
bajas, cambio de función o migraciones a otra BD requieren revisar y actualizar
ese padrón protegido y reiniciar el backend. La edición visual del organigrama no
asigna permisos automáticamente. No se modificaron datos ni roles en la BD.

## Licencias, noticias y fechas en Inicio — 16/12/2026

Licencias consulta los campos existentes de `rrhh.tipos_licencia`: descripción,
días por solicitud, saldo anual, saldo excepcional y tipo de días. El saldo personal
del año seleccionado resta aprobadas y pendientes; rechazadas no consumen.
Se valida el cupo también en el servidor, serializando las reservas de cada persona.
Las solicitudes que cruzan el año distribuyen su consumo entre ambos períodos.
Los días corridos incluyen ambos extremos; hábiles cuenta lunes a viernes y excluye
los feriados registrados. El cupo excepcional se informa pero no se aplica sin una
regla de elegibilidad validada por RRHH. Vacaciones conserva su módulo y sus saldos propios.

La primera consulta de solo lectura del 16/12 encontró las columnas indicadas,
pero cero registros en `tipos_licencia`. Tras informar el usuario una nueva carga,
la segunda consulta encontró un bloqueo exclusivo de una transacción abierta
(`idle in transaction`). Tras confirmar el usuario su Commit, se verificaron nueve
tipos activos y la ausencia del bloqueo. No se insertaron tipos ni cupos inventados,
ni se cancelaron sesiones ajenas. La pantalla explica el catálogo vacío y permite reintentar si falla la
consulta. No se modificó la BD corporativa desde esta implementación.

Noticias permite publicar, editar y eliminar a RRHH, Gerencia y Administrador,
sin depender de la lista nominal. Se conservan restricciones individuales explícitas.
Fechas importantes ya no aparece en el menú ni como pantalla independiente;
su URL anterior lleva al calendario de Inicio. Se conservan feriados, noticias y
eventos del calendario. Después de publicar el código, recompilar frontend y
reiniciar el backend con el comando habitual en el puerto **5000**.

## Manual sin constancia de lectura — 16/12/2026

Se retiraron la constancia, la confirmación y el seguimiento de lectura del manual
para todos los roles. El contenido íntegro, índice y desplazamiento interno se
conservan. Ya no se realizan solicitudes ni se admiten nuevos acuses del manual;
los históricos existentes no se eliminan. Los acuses opcionales de Noticias no
cambian. No requiere migraciones ni modificaciones de datos.

## Organigramas fieles a los documentos — 16/12/2026

La vista inicial vuelve al diseño de tarjetas de áreas y equipos, con sus
responsables, dependencias y subramas. La estructura actual y la edición de RRHH
se conservan sin alterar personas, supervisores ni versiones guardadas.
«Vista del documento» permite consultar íntegramente los PDF proporcionados: Mendoza (13 páginas,
con vista general y cada sección) y Salta (una lámina completa). Se pueden elegir
secciones, ampliar y recorrer el esquema dentro de la tarjeta, también en celular.
Las copias y sus páginas se incluyen en `backend/estructura/references`, con el
SHA-256 de cada original. No dependen de la carpeta Downloads ni de servicios externos;
se sirven únicamente a usuarios autenticados con permiso de consulta.

«Secciones y equipos» conserva la vista accesible, buscable y editable por los
roles ya autorizados. Se corrigieron las dependencias de Salta: Contabilidad,
Finanzas y Supply Chain dependen de Gerencia General; Cobranzas/Tesorería,
Abastecimiento/Almacén/Expedición y Preventa conservan sus subramas. Se representa
el segundo vínculo de Mónica Jiménez con Operaciones y la relación funcional de
Seguridad e Higiene. Estos cambios no reasignan supervisores, plazas o permisos
de las fichas de empleados.

La descarga inicial es el PDF original sin alteraciones. Cuando RRHH publica una
versión diferente, se conserva el documento de referencia, se informa la diferencia
y se descarga el esquema de esa versión editada, con sus dependencias y ramificaciones.
Reordenar/mover ramas conserva el vínculo adicional con la misma rama; nunca se
reutiliza su posición para vincular otra persona. No se sobrescribe el historial
ni se requieren migraciones. Publicar todos los archivos de frontend y backend,
incluidas las referencias, compilar y reiniciar el backend habitual en el puerto 5000.

## Calendario de noticias y personal — 16/12/2026

Las noticias publicadas aparecen en su fecha de publicación y, si se indica,
también en su fecha importante, sin duplicarse cuando coinciden. Se respeta la
audiencia de Noticias: los borradores y comunicaciones no autorizadas no aparecen.

Los aniversarios laborales no aparecen en el calendario para ningún rol, tampoco
en su leyenda. Se conservan la tarjeta de próximos aniversarios laborales y las
fechas de ingreso de la BD; los cumpleaños personales siguen en el calendario.

RRHH (también como rol adicional) y Administración ven cada día de las solicitudes
de vacaciones y licencias pendientes o aprobadas, con empleado, período, estado y
enlace al registro. No se incluyen rechazadas/canceladas ni motivos, diagnósticos
o adjuntos en el calendario. Se mantienen el alcance autorizado y los permisos
individuales; Gerencia por sí sola no obtiene estos eventos de personal.

Cada empleado, incluyendo RRHH y Gerencia, ve además sus propias licencias y
vacaciones pendientes o aprobadas. Sus eventos no desaparecen al filtrar otra
empresa/plaza; los eventos ajenos conservan el alcance autorizado. El calendario
distingue explícitamente las solicitudes pendientes de las aprobadas.

Al tocar una fecha se abre un detalle con enlaces, también utilizable con teclado
y en celular. Las listas largas tienen desplazamiento interno. Publicar/editar/
eliminar noticias y gestionar solicitudes actualiza la caché del calendario;
el inicio abierto consulta novedades cada minuto. No requiere migraciones ni
cambia el puerto 5000: actualizar, compilar frontend y reiniciar backend para publicar.

## Inicio personal — 16/12/2026

**Indicadores del proyecto eliminado el 16/12/2026**: retirados el menú, el acceso
desde Indicadores, la pantalla y su API de consulta/carga de mediciones. Las URLs
anteriores de la pantalla vuelven a Inicio. Se conservan los datos históricos de
líneas base, sin migraciones ni borrado de tablas. Los indicadores laborales de
ausentismo, horas extra y vacaciones continúan funcionando sin cambios.

**Legajo de ingreso retirado de la interfaz para todos los roles**: ya no aparece
en el menú, Documentos ni en la ficha del empleado. Sus rutas y la configuración
de requisitos redirigen a Inicio. Se conservan los documentos, requisitos y
presentaciones existentes en la BD y su consulta histórica desde Mis solicitudes;
no se borraron datos ni se cambiaron los restantes circuitos de revisión.

El Inicio muestra, en orden: Novedades; checklist y calendario lado a lado en
escritorio (apilados en celular); bloque Empleados con los filtros autorizados
de empresa y plaza; tarjetas de resumen; cumpleaños personales y
aniversarios laborales con su presentación habitual. Se retiraron de Inicio los
paneles Mis solicitudes, Pendientes de mi aprobación y las listas de licencias,
horas extra y documentos recibidos. No se eliminaron solicitudes ni historiales.
Las notificaciones conservan la campanita y el historial para todos los roles;
no se muestra un widget adicional en Inicio. No se eliminaron avisos ni se
cambiaron sus permisos o filtros del servidor.
**Mis solicitudes** conserva su pantalla `/mis-solicitudes`, accesible desde
Documentos y Mi perfil; no se agregó una entrada al menú lateral. Los detalles y
los permisos para adjuntar respaldos, cancelar o revisar trámites se conservan.

La API de **Pendientes de mi aprobación**, aunque ya no se muestra en Inicio, conserva los trámites de
perfil/legajo/documentación, licencias, vacaciones y horas extra manuales que
corresponde revisar al usuario. Supervisión solo recibe solicitudes de personas
directamente a cargo en su primera etapa; RRHH recibe las licencias/vacaciones
tras la aprobación del supervisor. Se respetan permisos individuales, empresas y
plazas autorizadas, sin autoaprobaciones ni información médica en el resumen.
No aparecen como pendientes de aprobación los casos ya resueltos ni los que
están esperando documentación del empleado. El resumen se actualiza cada minuto
y al gestionar solicitudes; no agrega permisos ni requiere migraciones.

El checklist personal está disponible para todas las cuentas habilitadas,
incluidas las que tienen permisos individuales restringidos. Cada usuario puede
crear, completar y eliminar únicamente sus propias tareas; se mantienen la
autenticación, CSRF y el cambio obligatorio de contraseña. No se modifican tareas
existentes ni permisos de otros módulos.

Checklist y calendario comparten una fila en escritorio y se apilan en celular.
El calendario no se repite al final del inicio. Se retiraron los accesos rápidos
inferiores de todos los roles, conservando el menú lateral y las demás tarjetas.
No requiere migraciones; para publicarlo hay que actualizar frontend y backend,
compilar React y reiniciar con el comando habitual del puerto 5000.

## Menú común y Nómina — 15/12/2026

Actualización 30/12/2026: todas las cuentas habilitadas ven **Inicio primero**;
los demás módulos visibles se ordenan alfabéticamente en español, por el nombre
que ve cada usuario (incluidos tildes y nombres personales como «Mis documentos»).
Se conserva el mismo orden en escritorio y celular, sin agregar ni quitar
accesos. «Mi perfil» y «Cerrar sesión» siguen como acciones de cuenta al pie.

`/nomina` conserva el directorio y el alta de empleados para RRHH/Administrador,
con los permisos y filtros existentes. Las otras cuentas consultan únicamente su
propia ficha laboral desde el perfil autenticado, sin abrir el directorio general
ni aceptar el ID de otra persona desde la URL. Licencias y Vacaciones conservan
sus vistas personales y de gestión autorizadas. No se ampliaron permisos por
mostrar el menú común. Las direcciones anteriores `/empleados` y sus fichas
siguen funcionando; no se modificó la BD ni el puerto 5000 por este cambio.

## Trámites y legajos — actualización 15/12/2026

Se incorporaron los circuitos faltantes de la primera etapa del documento
“Proyecto RRHH Digital (2)”, sin lanzar Recibos de sueldo ni cambiar el puerto 5000:

- **Mis solicitudes** reúne trámites de perfil/documentos, vacaciones, licencias y
  horas extra personales, con estado, observaciones y enlace al registro concreto.
  RRHH dispone de su propia bandeja de revisión de presentaciones.
- **Legajo de ingreso (retirado de la interfaz el 16/12/2026)** ofrecía formularios y documentos por empresa, campos
  obligatorios, checklist de faltantes, entrega privada de archivos, correcciones,
  aprobación/rechazo e historial. Las carpetas son agrupaciones automáticas por
  ficha en Legajos digitales; no usan nombres personales en rutas públicas.
- **Requisitos de ingreso** permite a RRHH configurar documentos y declaraciones,
  texto, campos, obligatoriedad y referencia de validación. Cada cambio conserva
  las presentaciones anteriores y requiere presentar la versión vigente.
  No se inventaron textos legalmente aprobados ni requisitos de TALCA: RRHH debe
  configurarlos antes de considerar completos los legajos.
- **Mi perfil** presenta los cambios a RRHH, con valor anterior/propuesto y
  respaldo opcional. Solo una aprobación aplica los cambios a la ficha maestra.
  El rechazo mantiene los datos originales. Nadie aprueba su propia ficha, incluso
  usando otra cuenta vinculada al mismo empleado. Los conflictos concurrentes no
  sobrescriben cambios posteriores.
- **Vacaciones** incorpora constancia PDF privada y archivada por versión, con
  estado de supervisión/RRHH. Una constancia pendiente no autoriza vacaciones.
  Los días utilizados incluyen gozos históricos del año sin duplicar solicitudes.
  La aprobación final exige revisión favorable del supervisor; RRHH puede asignarlo
  desde la ficha del empleado, impidiendo relaciones circulares.
- **Comunicaciones** permite pedir acuse explícito de lectura en noticias.
  El manual es solo de consulta, sin constancia de lectura. Conserva texto, versión, cuenta y fecha de los acuses de noticias;
  una modificación del texto exige otro acuse. RRHH consulta el seguimiento de las
  cuentas habilitadas dentro de su alcance. No equivale a firma digital certificada.
- **Indicadores del proyecto (eliminado el 16/12/2026)** mostraba las seis metas propuestas en el documento,
  con mediciones y fuentes registradas por RRHH. Sin línea base comparable muestra
  “Sin medición”; no inventa porcentajes ni compara un filtro parcial con una base global.

Los formularios, observaciones y archivos respetan propietario, rol y alcance de
RRHH en el backend. Gerencia por sí sola no accede a datos personales confidenciales
ni a los respaldos de estas presentaciones. Se mantienen los controles existentes
de consultoras, estado laboral, contraseña temporal y permisos individuales.

### Base de datos y publicación

`tramites.0001_initial` agrega siete tablas en el esquema **rrhh**:
`requisitos_legajo`, `tramites_personal`, `tramites_eventos`,
`lecturas_comunicaciones`, `comunicaciones_configuracion`,
`vacaciones_constancias` y `proyecto_lineas_base`, más índices y restricciones.
No elimina tablas ni modifica fichas, cuentas, ausentismos o saldos existentes.
La instalación no genera presentaciones, acuses ni aprobaciones ficticias.

El 15/12/2026, con autorización expresa, se respaldó íntegramente PostgreSQL y se
aplicó esta migración en `recursos_humanos`. Se verificó la presencia de las siete
tablas y que no queden migraciones de esta app pendientes. Respaldo restringido:
`.test-artifacts/talca-20261215-143945-39895d0d/`; incluye `database.dump` y manifiesto
con SHA-256 y verificación de lectura completa mediante `pg_restore`, sin restaurar
datos. Este respaldo previo a la migración es **solo BD**; no sustituye el respaldo
completo del servidor con sus archivos privados.

Para otro ambiente: respaldar primero y ejecutar en `backend`:

```powershell
.\.venv\Scripts\python.exe manage.py migrate tramites --settings=config.production
```

Después, en `frontend`, ejecutar `npm.cmd run build`, desplegar los archivos
actualizados y reiniciar el backend con el mismo comando acordado:

```powershell
$env:DJANGO_SETTINGS_MODULE = "config.production"
.\.venv\Scripts\python.exe -m waitress --listen=127.0.0.1:5000 --trusted-proxy=127.0.0.1 --trusted-proxy-count=1 --trusted-proxy-headers=x-forwarded-proto config.wsgi:application
```

Cloudflare continúa apuntando a `http://127.0.0.1:5000`. No se cambió el puerto ni
se reiniciaron servicios ajenos. Los indicadores/plantillas requieren configuración
real por RRHH; el código no confirma procedimientos internos ni aprobación legal.
Para volver a la versión anterior, conservar las tablas y desplegar el código
anterior coordinadamente. **No** ejecutar `migrate tramites zero`: borraría el historial.

### Respaldo y recuperación operativa

El nuevo comando `backup_portal` respalda la BD PostgreSQL completa y, por defecto,
los archivos privados actuales y los dos orígenes históricos locales. Usa una
instantánea consistente de la BD, verifica el dump y cada archivo del ZIP, guarda
SHA-256 y restringe acceso al usuario que ejecuta y SYSTEM (Windows). No imprime
contraseñas, no copia `.env` y no elimina respaldos anteriores. Si falla queda
marcado como incompleto/fallido; nunca debe usarse como recuperación verificada.

Ejemplo desde `backend`, indicando carpetas reales del servidor:

```powershell
.\.venv\Scripts\python.exe manage.py backup_portal --output-root "D:\RespaldosRRHH" --postgres-bin "C:\Program Files\PostgreSQL\18\bin" --settings=config.production
```

La carpeta destino debe existir y no estar dentro de archivos públicos ni uploads.
Usar un cliente PostgreSQL compatible con la versión del servidor. Ejecutar en
ventana de mantenimiento, sin escrituras del portal ni de la sincronización,
para coordinar la BD con los archivos. El manifiesto indica qué orígenes estaban
disponibles en esa máquina: un respaldo en una PC que no tiene los uploads del
servidor **no** acredita su recuperación. Conservar una copia cifrada fuera del
servidor y custodiar `.env` y claves por un canal seguro separado.

Sistemas debe programar la periodicidad acordada (por ejemplo, mediante el
Programador de tareas), responsables, alertas, retención y copia externa. No se
instaló una tarea programada ni se fijó una política de borrado automáticamente.
Para comprobar recuperación: verificar los hashes del manifiesto, restaurar el
dump con `pg_restore --exit-on-error` en una **BD aislada nueva**, recuperar cada
`root-N` del ZIP en un directorio privado de prueba según el manifiesto, configurar
esas rutas y credenciales de prueba y comprobar acceso, historial y apertura de
documentos. Nunca restaurar sobre producción ni conectar la prueba a Trilay.
Registrar la fecha y el resultado; recorrer el dump no sustituye este simulacro.

### Decisiones externas que siguen pendientes

RRHH/Legales debe validar los textos y formalidades de declaraciones, requisitos
por empresa, acceso confidencial, plazos de conservación y responsables. No hay
borrado automático de documentos o evidencias. La integración con SAP requiere
una fuente y acceso oficiales confirmados; no se implementó una conexión ficticia.
Veotime sin API sigue mediante importación. Recibos conserva “Pendiente ·
Próximamente su lanzamiento” y no se habilita con esta actualización.

Validación: **367 pruebas Django** y **79 pruebas unitarias React** aprobadas,
compilación y lint correctos. Se comprobaron **10 pruebas de navegador** (7 de
regresión y 3 nuevas), incluyendo presentación → corrección → nueva presentación → aprobación,
perfil pendiente → aprobación, acuse de lectura y PDF. Las pruebas nunca se
ejecutan contra empleados ni documentos reales. La suite nueva del navegador se
ejecuta en `frontend` con `npm.cmd run test:workflows`; usa puertos de prueba
4173/8098 y no cambia el puerto productivo 5000.

## Mi perfil completo — 15/12/2026

“Mi perfil” muestra las 86 columnas vigentes de `rrhh.empleados` (se retiró
`numero_tarjeta` el 22/12/2026), incluidos
contacto de emergencia, formación, salud, cobertura y datos bancarios. Los bloques
se pueden plegar y el formulario tiene desplazamiento interno. Los campos técnicos
(`id`, `id_empleado`, `usuario_trilay`, fechas de creación/actualización) son de
consulta; el estado de alta/baja continúa bajo gestión de RRHH. Desde el 18/12,
los demás datos sólo se completan si están vacíos; las correcciones requieren
solicitud y aprobación de RRHH sobre la ficha propia, nunca sobre la réplica Trilay.

Cada guardado con cambios genera una solicitud privada de revisión para RRHH con
empleado, campo y valor anterior/propuesto. Los datos vigentes cambian únicamente
después de una aprobación, según el circuito anterior. Guardar sin cambios no
genera solicitudes. Aprobación, ficha, auditoría y avisos se guardan en una misma
transacción; no se incluyen contraseñas ni valores personales en la auditoría.
Las cuentas sin ficha vinculada conservan sus datos en su perfil personal, sin
crear empleados ni vincular identidades por nombre. No agrega columnas a empleados;
el circuito de revisión sí requiere las tablas nuevas descriptas arriba.

Para publicarlo: `npm.cmd run build` en `frontend` y reiniciar el backend con el
comando habitual de Waitress en **127.0.0.1:5000**.

## Actualización funcional — 15/12/2026

- RRHH puede editar ambos organigramas: áreas, responsables, equipos, integrantes,
  subramas (hasta 8 niveles), orden y traslado de ramas entre equipos o áreas.
  Se conservan versiones independientes y el control de ediciones concurrentes.
  El PDF ahora es vectorial, con cuadros y conectores: vista general y detalle
  paginado por área. No crea fichas ni cambia supervisores/permisos automáticamente.
- Las licencias pasan primero al supervisor y, si aprueba, a RRHH. La decisión
  final se notifica al empleado y al supervisor. Una solicitud sin supervisor queda
  bloqueada para resolución hasta revisar su asignación; no salta la primera etapa.
  Se usa primero `empleados.supervisor_id`, con respaldo de relaciones explícitas
  de Trilay cuando no hay supervisor maestro. Nadie resuelve su propia solicitud.
- Los estados laborales disponibles son Activo e Inactivo. Desde el 28/12, el
  valor histórico `Baja` se muestra como Inactivo; ambos bloquean el acceso y
  cierran sesiones. Los nuevos egresos y reingresos requieren su fecha.
  El directorio permite filtrar estado e incluir fichas sin empresa dentro del
  alcance autorizado. La reactivación no habilita cuentas de consultoras.
- Se marcaron **117 fichas sin empresa como Inactivo**, con respaldo completo
  verificado y auditoría. No se borraron fichas, cuentas ni contraseñas; las fichas
  con empresa no se modificaron. Respaldo local en
  `.test-artifacts/test-data-cleanup-backup-20261215-094522-174066/`.
- Indicadores tiene tres vistas principales: Ausentismo, Horas extra y Vacaciones.
  La tendencia anual sigue disponible dentro de Ausentismo.

Para publicar esta actualización: compilar el frontend con `npm.cmd run build`
y reiniciar Django/Waitress con el comando habitual en **127.0.0.1:5000**.

## Manual del trabajador

Disponible en el menú común y en `/manual-del-trabajador` para todas las cuentas
habilitadas, sin exigir un rol de gestión ni permisos de módulos administrativos.
Conserva las guardas de autenticación, baja y cambio obligatorio de contraseña.
Incluye íntegramente los 10 capítulos del texto proporcionado, con índice,
numeración, listas, negritas y desplazamiento interno, en modo claro y oscuro.
No agrega firmas ni edición del contenido por API. Desde el 16/12/2026 se retiró
la constancia de lectura del manual para todos los roles; solo es de consulta.

El original se conserva en `backend/core/content/worker-handbook.json`, sin
correcciones editoriales; `content` mantiene exactamente el texto adjunto.
SHA-256 UTF-8: `ed15509c8679c2a313ed9a38dc53f493924b14c8856c0429275b933579654eab`.
Se entrega únicamente mediante `GET /api/v1/worker-handbook` autenticado y con
`Cache-Control: private, no-store`, no como archivo público del frontend.

## Acuerdos de reunión — implementación 11/12/2026

Estos cambios corresponden a React + Django, sin alterar el puerto de producción **5000**.
Las intervenciones de datos posteriores se documentan en la actualización funcional anterior.

- Actualización 14/12: empresa y plaza son selectores múltiples combinables.
  Empresas usa los `empresa_id` reales del catálogo que tengan fichas en
  `rrhh.empleados`; plazas muestra los valores laborales no vacíos de `plaza`,
  sin agrupar Mendoza/San Juan/San Luis como Cuyo ni usar el domicilio personal.
  Las selecciones anteriores se migran sin dejar filtros ocultos.
- Actualización 15/12: los selectores de empresa y plaza son exclusivos del rol
  **Gerencia**, también si es un rol adicional. RRHH o Administrador sin Gerencia
  no los ven ni pueden modificarlos por API; los filtros antiguos de sus sesiones
  dejan de limitar sus consultas, sin quitarles sus funciones habituales.
  Las cuentas verificadas `salonso` (Sol) e `idbraceli` (Ignacio) quedan restringidas
  a **Oeste y Oelsas** y a las plazas de sus empleados, incluso sin filtros o con otros
  roles adicionales. `TALCA_WEST_ONLY_MANAGEMENT_USERS` (nombre histórico) configura estas cuentas
  (por defecto ambas); no se identifican por el nombre visible ni se cambian roles.
- Gerencia sin RRHH/Administrador consulta únicamente Oeste y Oelsas. RRHH y los
  perfiles combinados conservan el alcance global. Una cuenta declarada en
  `TALCA_LIMITED_MANAGEMENT_USERS` queda restringida incluso si combina roles.
- Officient y Bakim no pueden iniciar sesión; las sesiones existentes también se
  bloquean al consultar la API. La sincronización no les crea cuentas ni contraseñas;
  Administración tampoco permite crearles cuentas, activarlas ni restablecer claves.
  no se eliminan cuentas históricas ni se cambian claves existentes. Se conservan sus fichas y horas extra. Desde el
  14/12 el directorio incluye todas las fichas con `empresa_id`, y el contador del
  inicio cuenta las activas dentro del alcance/filtros seleccionados, incluidas
  consultoras y PCM. Esto no habilita cuentas externas, vacaciones, recibos ni
  alertas generales para consultoras, ni modifica permisos de aprobación.
- RRHH, Gerencia y Administrador pueden publicar, editar y retirar noticias.
  `TALCA_NEWS_PUBLISHERS` conserva las delegaciones nominales adicionales;
  las restricciones individuales explícitas de RRHH/Gerencia se respetan.
  Fechas importantes permanece en Inicio y su calendario, no como módulo del menú.
  Falta confirmar los usuarios exactos de Ignacio y Sol; no se asignan por nombre.
- Gerencia conserva la consulta de vacaciones; la resolución final exige el permiso
  individual `vacaciones.editar` validado por RRHH, además del alcance y la revisión
  del supervisor. RRHH/Administrador mantienen la gestión final. Todos conservan
  las solicitudes personales y nadie puede aprobar las propias.
- Mi perfil permite descargar una declaración jurada de domicilio con los datos
  guardados del usuario autenticado. Debe imprimirse, firmarse físicamente y
  entregarse a RRHH. La descarga no marca una declaración como firmada.
- Indicadores → Horas extra muestra cantidades registradas por región y sector,
  incluyendo consultoras para los perfiles globales. No presenta importes como
  cero: están pendientes de fórmulas/tarifas regionales confirmadas. La exportación
  monetaria con personal de Salta se bloquea hasta definir su fórmula salarial;
  no se le aplican las tarifas de Mendoza. Las cantidades siguen consultables.

### Recibos de sueldo — pendiente de lanzamiento

La sección sigue visible para todos los usuarios habilitados y anuncia
**Pendiente · Próximamente su lanzamiento**, sin carga, firma ni descargas.
`TALCA_PAYROLL_RECEIPTS_ENABLED` es `false` por defecto: la API también bloquea las
operaciones y los PDF (incluso por Documentos), oculta las alertas de recibos del
inicio y deshabilita el registro de passkeys. No borra recibos ni firmas existentes.
`RECEIPT_PASSKEY_ENABLED=true` por sí solo **no** habilita este módulo.
El flujo desarrollado se conserva sin enrutar en `ReceiptsWorkflow`; su lanzamiento
requiere una decisión expresa y habilitar coordinadamente la interfaz y el backend.

#### Confirmación nominal preparada para una etapa futura

El modo actual permanece `passkey` por compatibilidad. Para habilitar expresamente
la confirmación con nombre y apellido, primero respaldar el ambiente destino y aplicar
`backend/documentos/migrations/20261211_recibos_confirmacion_nominal.sql` con
`psql -v ON_ERROR_STOP=1 -f <ruta-del-SQL>`. Después configurar en el `.env`:

```dotenv
TALCA_RECEIPT_SIGNATURE_MODE=name
```

Reiniciar Django/Waitress conservando el 5000. Esta migración **no está aplicada**
en la base corporativa y `manage.py migrate` no ejecuta estos SQL manuales.
La nueva constancia guarda usuario, nombre, consentimiento, fecha UTC, respuesta,
hash del original, IP y agente de navegador. Conserva las firmas anteriores y genera
la copia con nombre abajo a la derecha; no afirma verificación biométrica ni firma
digital certificada. Se mantiene el bloqueo del PDF del empleado hasta confirmar.
Volver a `passkey` suspende nuevas confirmaciones nominales sin borrar las existentes.

### Pendiente de validación funcional con RRHH

Usuarios exactos y alcance de Ignacio, Sol y Marco Cortez; tarifas/fórmula salarial
por región; convenios, excepciones y lista de fuera de convenio. El organigrama actual
contiene nombres libres, no identidades verificadas: no se asignan automáticamente
supervisores, roles o aprobaciones por similitud de nombre. Se conserva el circuito
de supervisores explícitos existente; falta validar el mapa real de responsables.
Evaluaciones de desempeño, sanciones y automatización de pagos continúan como etapas
posteriores; esta entrega no las acredita como implementadas por el solo cronograma.

Para publicar esta entrega: actualizar el código del servidor, ejecutar `npm.cmd run build`
en `frontend` y reiniciar el proceso Django/Waitress existente en **127.0.0.1:5000**.
Cloudflare debe seguir apuntando al mismo servicio. No se cambia al puerto 8000.

## Uso diario local en VS Code / Git Bash

Terminal del backend, partiendo de la raíz del proyecto:

```bash
cd backend
source .venv/Scripts/activate
python manage.py runserver
```

Otra terminal para el frontend, partiendo de la raíz:

```bash
cd frontend
npm run dev
```

Abrir **http://127.0.0.1:5000**. React utiliza el 5000 y Django el 8000, comunicados
por el proxy de Vite. No se inicia Flask. Los dos procesos deben quedar abiertos;
para detenerlos, `Ctrl+C` en cada terminal. Si quedaron terminales de un arranque
anterior, cerrarlas antes para no ocupar el mismo puerto. Estos comandos son para
desarrollo local, no sustituyen el procedimiento de producción bajo HTTPS.

El arranque principal utiliza React y Django REST Framework. Flask se conserva
únicamente como alternativa explícita de reversión. La base operativa sigue siendo
PostgreSQL y Trilay sigue siendo una fuente SQL Server de solo lectura.

## Empleados y sincronización — revisión 02/12/2026

### Empresas y perfiles combinados

RRHH y Gerencia disponen de un selector **Empresa de los empleados** en las
pantallas de datos de personal. También está disponible para Administración.
Permite consultar Oeste, Consultora, PCM, OELSA o todas las empresas. La selección
se guarda en la sesión firmada y se aplica en el backend a listados, totales,
calendario de vacaciones, indicadores y exportación de horas extra; no filtra
solamente la tabla que ya está cargada en el navegador. El organigrama continúa
siendo corporativo y los permisos de cada rol y propietario siguen vigentes.

Se agrupan variantes como `Oeste`/`OESTE` sin fusionar ni modificar el catálogo.
Las fichas sin empresa conocida solo se incluyen al consultar todas. Para datos
de Trilay se prioriza la empresa de la ficha operativa vinculada; sin vínculo,
se utiliza el valor explícito de empresa, nunca semejanza de nombres o legajos.
PCM/OELSA pueden mostrar cero resultados hasta completar las asignaciones reales.
El Excel final recibido sigue pendiente de resolver sus duplicados y conflictos;
esta mejora no lo importa ni inventa empresas para sus empleados.

`rrhh.usuarios_roles` agrega roles complementarios conservando `usuarios.rol_id`.
La migración aditiva está en
`backend/usuarios/migrations/20261202_roles_adicionales.sql`. Se respaldó la base
antes de aplicarla. `lliguori` conserva Gerencia como rol principal y tiene RRHH
como adicional. Las APIs y la navegación utilizan la unión de roles, manteniendo
las restricciones individuales. Un rol adicional no puede otorgar Administración
de Sistemas. No se cambió ninguna contraseña por esta asignación.

Para revertir la asignación, retirar únicamente la membresía adicional autorizada;
conservar la tabla y su historial, sin borrar usuarios ni modificar su rol principal.
El respaldo previo se conserva de forma privada en
`.test-artifacts/company-roles-backup-*`, excluido de Git. No se cambió SQL Server.

- `rrhh.empleados` es la ficha operativa y la fuente del directorio y sus fichas.
  RRHH (incluido el rol adicional) y Administración pueden usar **Nómina →
  Agregar empleado**. Gerencia sin RRHH conserva la consulta. Nombre y apellido
  y DNI son obligatorios; se validan DNI, CUIL y legajo únicos y catálogos activos.
  El alta es transaccional y auditada: no modifica Trilay, no crea cuentas de
  acceso ni altera registros anteriores. No necesita una migración SQL nueva.
  Las empresas del directorio se filtran por `empleados.empresa_id`.
  El 03/12/2026 se cargaron las 310 filas y 69 columnas de `Empleados final.xlsx`,
  con los tres legajos duplicados corregidos según autorización. Se conservaron
  los IDs internos comprobados por DNI; `id_empleado` guarda la numeración del
  archivo. Las 20 cuentas excluidas se conservaron, desvinculadas de las fichas
  retiradas. Hay un respaldo privado previo y verificación completa del archivo.
- `rrhh.empleados_trilay` es la tabla antes llamada `empleados2`. El cambio de
  nombre conserva la misma tabla, IDs y relaciones. `rrhh.empleados2` queda como
  vista de compatibilidad, no como otra copia de empleados. No borrar esta vista
  hasta comprobar que no quedan consumidores del nombre anterior.
- Origen: SQL Server, base `erp`, tabla `dbo.Usuario`. El conector selecciona una
  lista explícita de campos y nunca consulta ni importa contraseñas del ERP.
- Los registros históricos fuera de la instantánea no se eliminan. Se conservan
  las exclusiones previas autorizadas y los vínculos de vacaciones/documentos.
- Las cuentas siguen en `rrhh.usuarios`: se utiliza `codUsuario` de Trilay, con
  la excepción local autorizada `gbonora`. No se generan usuarios por semejanza de
  nombres ni se cambian roles existentes. Los campos internos `empleado2_id`
  conservan su nombre por compatibilidad; apuntan a la tabla renombrada.
- La contraseña temporal para altas se configura únicamente en el `.env` privado
  mediante `TRILAY_NEW_USER_PASSWORD`. Se guarda con Argon2id, sal individual y
  cambio obligatorio. El restablecimiento masivo autorizado fue una operación
  puntual: el worker nunca vuelve a cambiar contraseñas existentes.

El respaldo completo previo al cambio y restablecimiento quedó en una carpeta
privada dentro de `.test-artifacts/trilay-cleanup-backup-*`, excluida de Git.
Conservarlo fuera de repositorios públicos y no borrarlo durante la limpieza.

La migración SQL está en
`backend/empleados/migrations/20261202_empleados_trilay.sql`. Fue aplicada en la
base configurada; no repetir sobre otras bases sin respaldo y comprobación previa.
Es un cambio de nombre, no una recreación de la tabla. Para revertir, detener el
worker y coordinar con Sistemas la retirada de la vista de compatibilidad y el
renombrado inverso, junto con el código anterior; no restaurar todo el respaldo
sobre una base en uso ni eliminar filas para volver atrás.

### Mantener las altas de Trilay actualizadas en el servidor

El lanzador actualizado `ejecutar_rrhh.bat` lo inicia automáticamente si está
habilitado y configurado. Como alternativa, sin usar ese arranque automático,
desde `backend` en una terminal PowerShell adicional que debe permanecer abierta:

```powershell
.\.venv\Scripts\python.exe manage.py sync_trilay --apply --worker
```

Con `TRILAY_SYNC_ENABLED=true`, ejecuta al arrancar y luego cada 3600 segundos
como mínimo. Reintenta después de errores sin publicar credenciales ni modificar
SQL Server. No ejecutar simultáneamente un worker Flask antiguo. El renombrado
conserva consultas antiguas, pero los upserts con `ON CONFLICT` requieren el código
actualizado y la tabla física nueva. Para servicio permanente o inicio con Windows,
configurar ese mismo comando en el servidor con Sistemas. Esta sesión no instaló
ni activó tareas o servicios en el servidor. `runserver`, Vite y Waitress directos
no inician el worker; el lanzador lo hace mediante `servir_rrhh --sync-trilay`.

El worker también crea una ficha en `rrhh.empleados` para cada ID de Trilay
**nuevo en la réplica**. No vuelve a cargar los registros históricos excluidos
del Excel ni sobrescribe fichas existentes, bajas o correcciones de RRHH. El DNI
se comprueba sin puntos/separadores. Si ya existe y no hay contradicciones, se
vincula sin duplicar ni sobrescribir la persona; si
faltan nombre/DNI o hay un conflicto de legajo/CUIL, informa cantidades en
`fichas_para_revision` y no inventa datos. Esos casos requieren revisión de RRHH;
corregir posteriormente una ficha ya existente en la réplica no dispara un alta.
Las empresas, puestos y supervisores no se deducen de códigos de jerarquía.
La cuenta nueva se vincula a su ficha creada y conserva la contraseña inicial
configurada y el cambio obligatorio; nunca se copia una contraseña de Trilay.
Toda la instantánea se publica en una transacción. La simulación sin `--apply`
no escribe en ninguna tabla. Reiniciar el worker con el código actualizado para
habilitar este paso; no requiere DDL adicional.

## Normalización de empleados y limpieza de pruebas — revisión 02/12/2026

La ficha operativa `rrhh.empleados` ya referencia empresas, sectores, puestos,
jornadas y supervisor mediante claves foráneas. Separar columnas en muchas
tablas 1 a 1, por sí solo, no mejora la normalización. La réplica
`empleados_trilay` conserva el contrato del origen y no se debe transformar en
la ficha editable ni reestructurar junto con ella.

Para incorporar los campos adicionales del Excel, la propuesta **todavía no
aplicada** es conservar `empleados.id` y sus vínculos, y crear relaciones para
contactos de emergencia (1 a N), cuentas bancarias (1 a N, acceso restringido),
y, si se requiere conservar cambios, historial laboral (1 a N). Los datos de
salud deben tener permisos específicos. La separación por confidencialidad es
una decisión adicional a la normalización; una tabla separada no restringe por
sí sola el acceso. Se deben resolver primero las identidades y legajos
conflictivos del Excel y aprobar el mapeo de campos. No se ejecutó DDL por esta
revisión ni se importó el Excel pendiente.

La limpieza debe distinguir solicitudes de prueba de históricos de vacaciones
importados y saldos calculados. No utilizar `TRUNCATE ... CASCADE`, ni borrar
usuarios, empleados, ausentismos, credenciales passkey, catálogos, feriados o
auditoría por considerarlos sobrantes. Antes de ejecutar: confirmar el alcance,
detener temporalmente escrituras/worker, generar y verificar un respaldo privado
de PostgreSQL y de los archivos afectados, comprobar dependencias y ejecutar
la eliminación delimitada en una transacción. Conservar las evidencias firmadas
en el respaldo privado y verificar los registros protegidos después. Las
notificaciones relacionadas deben limpiarse por referencia, no borrar avisos
ajenos indiscriminadamente.

El usuario confirmó la limpieza de pruebas el 02/12/2026 y pidió conservar los
históricos y saldos de vacaciones. Se aplicó en la base configurada con respaldo
completo verificado y bloqueo transaccional de los conjuntos afectados: documentos,
recibos y sus constancias/desafíos vinculados, noticias, solicitudes de licencia,
sanciones, checklist y avisos que referenciaban los registros eliminados. No se
reiniciaron secuencias ni se modificaron tablas o contraseñas. Se verificaron por
conteo y huella los conjuntos protegidos y se agregó un evento de auditoría.
El respaldo y su manifiesto están en `.test-artifacts/test-data-cleanup-backup-*`,
con permisos privados y excluidos de Git. Se copiaron los archivos disponibles
en esta PC, pero no se borró ningún original físico local o remoto. Los archivos
del servidor que no estuvieran disponibles en esta PC requieren conservarse en
su ubicación: el dump de PostgreSQL no incluye su contenido binario. Para
recuperar, restaurar primero en una base aislada y coordinar la recuperación
selectiva con Sistemas; no sobrescribir la base en uso con todo el respaldo.

Para empleados, un recibo sin constancia de passkey verificada no habilita
vista ni descarga, tampoco por la ruta genérica de Documentos. Una conformidad
manual histórica no sustituye la firma. RRHH conserva el acceso de gestión a
los recibos de terceros, pero no puede abrir su propio recibo pendiente. La
copia firmada incluye el nombre capturado al firmar, abajo a la derecha,
fecha UTC y referencia de constancia, sin sobrescribir el PDF original. WebAuthn
exige verificación del usuario; el dispositivo decide si usa Face ID, huella o
código. No se guarda biometría ni se afirma que esto sea una firma digital
certificada. Las pruebas automatizadas usan autenticadores sintéticos, no
validan un dispositivo físico ni el despliegue HTTPS del servidor.

### Notificaciones con acceso al registro — 04/12/2026

Al abrir un aviso se marca leído y se navega al registro concreto, también si
ya estaba leído. El backend resuelve destinos internos para documentos, recibos,
licencias/vacaciones, horas extra, sanciones, noticias y fichas de empleados,
comprobando permisos actuales. El aviso puede identificar el documento y su
empleado cuando el destinatario tiene acceso; no se aceptan URLs libres del
contenido de la notificación. Si la referencia falta, fue eliminada o ya no es
accesible, se informa sin enviar a un registro ajeno.

Los enlaces llevan una referencia que centra el registro y permite **Ver todos**.
Documentos abre la carpeta y el estado correspondientes; las consultas conservan
los permisos y el filtro de empresa. Si el filtro excluye el destino, se indica
que puede estar fuera de la selección, sin restablecer el filtro automáticamente.
Los recibos pendientes abren su ficha de firma, nunca el PDF sin autorización.
No requiere cambios de esquema ni modificar las notificaciones existentes.

### Vacaciones personales y gestión — 04/12/2026

Actualización 29/12/2026: en **Vacaciones → Gestión del personal**, RRHH y
Gerencia disponen de **Descargar Excel** (también Administración). El archivo
`vacaciones-AAAA.xlsx` incluye **Saldos** del año seleccionado en el calendario
e **historial completo de Solicitudes**, como en la pantalla. El selector de
empleado filtra ambas hojas y se mantienen los filtros de empresa/plaza y el
alcance obligatorio de cada cuenta. Requiere `vacaciones.consultar` y
`vacaciones.exportar`; no habilita exportación a empleados ni supervisores por
tener permisos sueltos. La sesión informa `can_export_vacations` para mostrar
la acción sólo cuando corresponde.

`GET /api/v1/vacations/export?year=AAAA&employee_id=ID` genera el XLSX en memoria,
sin publicar archivos ni cambiar saldos. Se audita la descarga y se responde
con `Cache-Control: private, no-store`. Los saldos se calculan en lote con la
misma lógica que la consulta individual, sin duplicar movimientos históricos.
Se conservan legajos con ceros iniciales y todos los textos se exportan como
texto, sin ejecutar fórmulas. La verificación se realiza con SQLite y datos
sintéticos; no requiere migraciones ni conexiones a la base corporativa.

Actualización 16/12/2026: Licencias también separa **Mis licencias** de
**Gestión del personal**. RRHH conserva sus solicitudes propias y puede enviarlas
igual que cualquier empleado con ficha vinculada; no puede resolver las suyas.
Los filtros solo aparecen en gestión, para quienes ya tengan permiso de usarlos.
En todos los módulos, incluida Nómina, empresa y plaza usan el mismo bloque
«Empleados» de Inicio: opciones por nombre, sin avatares, ayudas ni botón
«Listo». La selección se aplica directamente, sin reconstruir la pantalla;
Nómina conserva sus filtros locales y no cambia la selección global de Gerencia.
Supervisión se determina por la relación explícita de la ficha maestra
(`empleados.supervisor_id`), con respaldo de relaciones explícitas de Trilay
cuando falte el vínculo maestro. La vista del equipo no exige un rol adicional
si la persona tiene empleados directamente a cargo; tampoco amplía su alcance.

En ambos módulos la secuencia es empleado → supervisor → RRHH (o la delegación
expresamente validada que ya existía para vacaciones). Aprobar supervisión no
autoriza aún la ausencia: la solicitud sigue pendiente hasta la resolución final.
También el rechazo final de RRHH exige que se haya completado la primera etapa.
No hay una variable de entorno que permita omitir supervisión. Si falta supervisor
o no tiene cuenta activa, se avisa a RRHH para regularizarlo sin autoaprobar.
La decisión final se notifica a la persona y a su supervisor, y los enlaces abren
la vista personal o de gestión según corresponda. No se modificaron vínculos
reales, saldos históricos ni tablas; requiere compilar frontend y reiniciar backend.

Todos los roles conservan **Mis vacaciones**: saldo anual, días reservados,
solicitudes propias y calendario histórico. RRHH, Gerencia y Administración
tienen además **Gestión del personal**, con selector de empleado, saldo y
solicitudes para aprobar o rechazar, respetando el filtro de empresa y permisos
individuales. La ampliación de Gerencia es solo de vacaciones: no habilita
licencias médicas ni adjuntos de terceros. Nadie resuelve sus propias vacaciones.

Las nuevas solicitudes se validan contra la ficha operativa vinculada, el saldo
disponible y los períodos pendientes/aprobados; no se acepta elegir otro
empleado ni alterar la cantidad de días enviada por cliente. Se mantiene el
cómputo de días corridos del formulario anterior y se pide un período dentro
del mismo año. La supervisión configurada sigue siendo necesaria antes de
aprobar; si no hay asignación se informa como tal. Se pueden adjuntar documentos
PDF, Word o imágenes hasta 10 MB y se respeta el requisito del tipo de licencia.

El saldo mostrado parte del saldo histórico importado o del cálculo existente,
reserva las solicitudes pendientes y descuenta las aprobadas que aún no estén
asentadas como movimientos, evitando el doble descuento. No se reescriben los
saldos/movimientos originales importados. Una cuenta sin vínculo operativo
puede consultar su saldo histórico, si existe vínculo a la réplica, pero RRHH
debe regularizar su ficha antes de solicitar vacaciones. No se deducen vínculos
por nombre o por igualdad de IDs entre ambas tablas.

No requiere DDL ni una importación masiva. Para desplegar: actualizar código,
compilar frontend y reiniciar el comando Waitress acordado en **puerto 5000**.
Las verificaciones utilizan SQLite/personas sintéticas, no solicitudes reales.

### Edición del perfil personal — 03/12/2026

Los campos personales de Mi perfil son editables también cuando la cuenta no
tiene una ficha operativa vinculada. En ese caso se guardan exclusivamente para
el usuario autenticado en `rrhh.perfiles_personales`; no se modifica SQL Server,
la réplica, otra persona ni se crea una ficha fuera de la nómina autorizada.
La vinculación con una ficha de empleados requiere comprobación de RRHH.
Si ya existe vínculo, los cambios actualizan la ficha propia como antes.
Cambiar el legajo no renombra la cuenta de acceso. Roles, permisos, vínculo a
otra persona y baja/alta no se editan desde este formulario.

El almacenamiento requiere `backend/perfil/migrations/20261203_perfiles_personales.sql`.
Fue aplicado a la base configurada con respaldo previo; para otro destino,
respaldar y aplicar antes de desplegar este código. No contiene cambios a datos
existentes ni credenciales. Los valores personales no se incluyen en auditoría.

### Estado laboral, egresos y reingresos — 28/12/2026

RRHH (incluido como rol adicional) y Administración pueden abrir una ficha en
**Nómina → Ficha → Estado laboral** y usar **Desactivar empleado** o **Registrar reingreso**,
con confirmación. Se aplica el permiso individual `empleados.editar`, el filtro
de empresa y el control de rol en backend. No se permite la propia baja desde
esta acción ni afectar cuentas protegidas/administradoras. El estado también
se muestra en el directorio; no se borran fichas, contraseñas, roles ni historial.

Los únicos estados del formulario y de las nuevas escrituras son **Activo** e
**Inactivo**. Una baja corresponde a Inactivo; no se ofrece como tercer estado.
Las fichas históricas con `Baja` o `Dado de baja` se muestran y filtran como
Inactivo sin una actualización masiva de datos. El endpoint admite `Baja` de
clientes anteriores como alias y guarda Inactivo, no el valor histórico.

Al elegir **Inactivo** se pide **Fecha de egreso** de
forma obligatoria. La confirmación muestra la fecha elegida y el servidor guarda
estado, `rrhh.empleados.fecha_egreso` y la marca de actualización en la misma
transacción, junto con la auditoría y el cierre de sesiones. No requiere tablas,
columnas ni migraciones nuevas. Se rechazan fechas inválidas o anteriores al
ingreso, sin aplicar una baja parcial. La fecha se muestra al consultar la ficha
y en el resumen de Nómina; en una ficha ya dada de baja se puede corregir
explícitamente con **Guardar fecha de egreso**.

Al volver a **Activo**, se exige **Fecha de reingreso**, posterior al último
egreso. Se conserva `empleados.fecha_ingreso` como ingreso original. El egreso
anterior y la nueva fecha quedan en el **Historial laboral**; `fecha_egreso` se
limpia como egreso vigente de una ficha que ya está activa. Un egreso posterior
se compara con el último reingreso, no solo con el ingreso original. Los
movimientos se guardan explícitamente en `auditoria` como `movimiento_laboral`
(solo tipo de movimiento y fechas laborales), sin otra tabla. Los respaldos y
la retención deben conservar estos registros: contienen el historial de períodos.
La interfaz muestra el último reingreso y el historial. No se deducen movimientos
históricos que no estén registrados; una ficha antigua conserva su último egreso
en el movimiento de reingreso. Crear una ficha inactiva también exige egreso.

Estas fechas son datos laborales: desactivar o registrar un reingreso se aplica
al confirmar, no programa bloqueos ni accesos para fechas futuras.
Las pruebas de esta ampliación usan sólo SQLite y empleados sintéticos.

Si se inactiva un supervisor, se avisa a cada empleado activo que queda **sin
supervisor disponible** y a las cuentas de RRHH autorizadas para esa ficha. La
campana y el historial de RRHH enlazan a la sección para asignar supervisor en
Nómina. El empleado recibe un aviso personal sin datos del motivo del egreso.
Se respetan roles adicionales, permisos individuales, alcance por empresa y
cuentas inactivas; el alcance se vuelve a verificar al consultar los avisos.
En supervisión compartida no se informa «sin supervisor» mientras quede otro
disponible. Una asignación manual sigue prevaleciendo sobre el organigrama.
No se elige un reemplazo automáticamente ni se elimina el vínculo histórico;
RRHH reasigna explícitamente. Las solicitudes pendientes no omiten la revisión
por la pérdida de la cuenta del supervisor. Repetir la misma baja no duplica el
aviso; un egreso posterior a un reingreso sí constituye un evento nuevo.
Estado, fechas, auditoría, cierre de sesiones y avisos se guardan en la misma
transacción. Se usa el orden de bloqueo de la asignación de supervisores para
serializar cambios simultáneos. La réplica de Trilay no se modifica.

`empleados.estado = 'Baja'` bloquea a todas las cuentas vinculadas mediante
`usuarios.empleado_id`, independientemente de su rol. El login sólo informa la
baja después de validar credenciales; la sesión anterior se revoca y cada
petición autenticada vuelve a comprobar la condición laboral. React muestra el
aviso de acceso bloqueado y retira los módulos; comprueba la sesión cada 30 s y
también reacciona al rechazo de cualquier petición. No permite cambios de estado
desde Mi perfil. No se considera la verificación visual un sustituto del control
de backend. Las cuentas sin vínculo operativo deben regularizarse: no se asignan
identidades automáticamente por similitud ni por coincidencia de IDs con Trilay.

Reactivar pone la ficha en Activo y permite un nuevo login, pero no recupera
sesiones revocadas ni modifica una cuenta desactivada por Sistemas. El worker de
Trilay no debe sobrescribir esta baja de la ficha operativa. No requiere DDL
nuevo; en esta implementación se probaron exclusivamente personas sintéticas,
sin dar de baja o reactivar empleados reales. Las comprobaciones corresponden
al arranque nativo Django/React; el rollback Flask no debe exponerse como una
vía alternativa a este control sin validar su autorización y seguridad.

### Cumpleaños personales y aniversarios laborales — 03/12/2026

Las tarjetas de listas del inicio (cumpleaños, aniversarios, actividad, checklist
y sanciones) limitan el cuerpo a 420 px o 60 % del alto de la pantalla, lo que
sea menor. Si el contenido excede ese espacio, se desplaza dentro de la tarjeta;
encabezados y avisos permanecen fuera de la zona desplazable. Se admite rueda,
gesto táctil y teclado con foco visible. La utilidad `card-scroll-body` permite
reutilizar el comportamiento en nuevos cuerpos de tarjetas, sin recortar
formularios o aplicar límites indiscriminados a todos los contenedores.
Las dos tarjetas de cumpleaños/aniversarios comparten una altura total de
580 px o 80 % de la pantalla, lo que sea menor. Sus listas ocupan el espacio
restante con flex, aunque una tarjeta tenga más avisos que la otra; la barra
interna llega al borde inferior sin dejar una franja vacía.

El saludo del inicio usa el primer nombre de `empleados_trilay.nombre` cuando
está disponible. Si ese campo contiene apellidos o está desordenado, una
preferencia confirmada en `configuracion_sistema`, clave
`saludo_nombre_usuario_<id_usuario>`, tiene prioridad sin modificar la identidad
ni el origen. No se adivina el nombre desde una ficha de nombre completo;
sin nombre estructurado o preferencia se utiliza la cuenta. El selector de
empresa del inicio se presenta debajo del saludo; los demás módulos mantienen
su filtro en la cabecera. Los accesos Empleados/Subir documento fueron retirados
sólo del saludo de gestión, no del menú ni de sus pantallas.

El inicio y el calendario distinguen cumpleaños (`empleados.fecha_nacimiento`)
de aniversarios laborales (`empleados.fecha_ingreso`). Los cumpleaños muestran
día/mes y “Cumple X años”, calculado con el año de nacimiento al próximo
cumpleaños; los aniversarios muestran “Cumple X años en la empresa”, calculado
con la fecha de ingreso, nunca con la edad de la persona. Ambos consideran empleados
activos y respetan el filtro de empresa y la ventana de próximos 30 días. No se
usa la fecha de ingreso como reemplazo de un nacimiento faltante.

Las fechas de nacimiento futuras, iguales/posteriores al ingreso o exactamente
01/01/1900 se señalan para revisión y no generan cumpleaños ni felicitaciones.
Esto es un filtro de publicación, no una corrección de los registros: no se
intercambian fechas ni se calcula un nacimiento supuesto. RRHH/Administración
ven los contadores de faltantes y revisión. Los aniversarios comienzan con el
primer año cumplido; un ingreso futuro o el primer día de trabajo no es un
aniversario. Se conserva la convención previa del 28/02 en años no bisiestos
para las fechas 29/02. La revisión no ejecutó escrituras en la BD corporativa.

## Estado real de la migración — 30/11/2026

### Presentación — revisión 01/12/2026

La capa `frontend/src/portal-modules.css` unifica las pantallas internas con las
superficies, tipografías, formularios, tablas y estados claros/oscuros del portal.
El organigrama recupera dirección, conectores, áreas coloreadas y equipos
desplegables; mantiene la edición versionada y el PDF. Licencias recupera una
tabla de seguimiento con acciones por etapa y el directorio permite paginar sin
quedar limitado a los primeros 25 empleados. La búsqueda del directorio agrupa
las pulsaciones para evitar una petición por letra. No se alteraron permisos,
reglas de aprobación ni datos corporativos.

Playwright recorre 15 pantallas de administración y 8 de empleado, verifica
encabezados/errores y ausencia de desbordamiento móvil, y conserva los circuitos
de login, administración, horas/sanciones y passkeys. Son datos sintéticos: no
reemplaza la aceptación de RRHH con sus recorridos reales. También se verificó
la página React y el health check de la API en el puerto local 5000.

El menú, encabezado y dashboard React reutilizan la estructura y los estilos del
portal original de puerto 5000, en lugar de la presentación simplificada de la
primera migración. `frontend/src/original-portal.css` conserva esos estilos con
alcance CSS limitado (`@scope`) para convivir con Tailwind. Bootstrap se reutiliza
solo como CSS del dashboard, sin su JavaScript ni dependencia de Flask. Las
fuentes Inter y Montserrat se sirven desde `frontend/public/fonts/`, con sus
licencias, sin llamadas de los usuarios a Google Fonts.

El inicio recupera cuatro indicadores de gestión, novedades, checklist/calendario,
bandejas recientes, cumpleaños, fechas importantes y accesos rápidos. Django
entrega las bandejas con el alcance del usuario; el conteo de documentos recibidos
por RRHH excluye cargas hechas por RRHH, igual que el portal original. El enlace
El menú lateral no incluye «Archivo privado». Se conserva el botón «Privado»
dentro de Legajos digitales (`documentos?vista=privado`), con autorización en backend.
Estos cambios no certifican igualdad visual de todos los formularios y módulos:
la comparación integral de las pantallas restantes sigue pendiente. No se
usa un proxy hacia Flask ni se sustituye Django por Flask.

**React + Django es el arranque predeterminado del repositorio.** El usuario informó
haber completado la revisión funcional previa. El cambio del proxy HTTPS, del
proceso del servidor y de la tarea de sincronización no se ejecutó desde este
equipo: requiere aplicar el procedimiento de corte indicado más abajo. Flask y sus
archivos originales siguen disponibles para reversión; no se borraron datos.

Avances implementados en Django y React en esta revisión:

- Rutas de colecciones compatibles con las direcciones que consume React, sin
  redirecciones que pierdan cuerpos de solicitudes.
- Login con token CSRF también para solicitudes anónimas; orígenes de Vite
  autorizados explícitamente y rechazo de orígenes ajenos. La configuración usa
  `CSRF_TRUSTED_ORIGINS` o, por defecto, los orígenes permitidos de CORS.
- Organigrama: consulta, búsqueda, edición por Gerencia/Administración, versiones
  inmutables, conflictos de publicación y exportación PDF. Reutiliza la tabla
  aditiva propuesta para Flask; sin ella se conserva la consulta y el PDF.
- Noticias y fechas importantes: modelos sobre tablas existentes, validación,
  publicación/edición, notificaciones, permisos y archivos privados. La audiencia
  no se amplía por coincidencias entre empresas o sectores nulos. Las imágenes
  nuevas conservan rutas compatibles con el portal anterior.
- Consulta paginada de ausentismo: búsqueda, período, planta, tipo y totales.
- Indicadores: reglas originales trasladadas a Django, cuatro gráficos de
  ausentismo, tendencia mensual, matriz por día de semana e indicadores de
  vacaciones. Filtros por año, mes y planta; datos accesibles además de gráficos.
- Parámetros inválidos de empleados, vacaciones, inicio e indicadores producen
  errores de validación, no excepciones de conversión sin controlar.
- Perfil: consulta y actualización propias, catálogos, fotos privadas y cambio de
  contraseña. La ficha de `empleados2` se mantiene de solo lectura; se conserva
  la regla anterior de actualizar el usuario desde el legajo solo cuando no hay
  vínculo con esa ficha de origen. Las claves nuevas se almacenan con Argon2id;
  el lector de contraseñas de Flask admite tanto Argon2id como Werkzeug.
- Documentos: carga, consulta por empleado, carpetas, archivo privado de RRHH,
  edición y archivo/restauración. El empleado no puede elegir otro destinatario.
  Los recibos se excluyen de la lista genérica y no pueden reemplazarse ni
  archivarse desde sus rutas. Un tipo “Recibo de sueldo” exige usar su publicación
  dedicada, para no evitar el circuito de firma.
- Recibos y passkeys: publicación y notificación, registro del dispositivo desde
  Mi perfil, desafío de tres minutos ligado a usuario/sesión/PDF/respuesta,
  verificación criptográfica con presencia/verificación de usuario, consumo único,
  control de intentos y persistencia atómica. No existe confirmación alternativa.
  La firma, respuesta, contador y notificación se confirman juntos o se revierten.
- Copia PDF firmada: nombre inmutable abajo a la derecha, original intacto y
  verificación de su hash. El empleado no accede por URL directa ni por Documentos
  antes de firmar. RRHH puede administrar originales ajenos. Se conserva la
  ratificación de confirmaciones históricas sin passkey y la revisión explícita
  de constancias antiguas que no guardaron nombre.
- Auditoría de las operaciones nuevas de perfil, contraseña, foto, documentos,
  publicación, registro de passkey y firma. Guarda actor, acción e identificador,
  no formularios, contraseñas, claves, tokens ni datos personales del contenido.
- Administración nativa: cuentas, búsqueda, roles asignables, contraseñas Argon2id,
  permisos individuales, auditoría/actividad con CSV, revisión de incidencias,
  políticas, sesiones y estado de la base. La cuenta administradora está protegida;
  no se permiten nuevas cuentas con ese rol desde el formulario/API. Los vínculos
  existentes con empleados2 se conservan. Se listan todas las cuentas existentes,
  no se generan cuentas ni se sincroniza al abrir una pantalla.
- Sesiones Django registradas en `rrhh.sesiones_usuario`, con cierre administrativo,
  vencimiento por inactividad, revocación por desactivación/restablecimiento y
  cambio obligatorio de contraseñas temporales. El cierre se comprueba en cada
  petición; no basta con ocultar el menú. Las cookies Django antiguas sin registro
  requieren volver a iniciar sesión. Las sesiones registradas del portal anterior
  también quedan cerradas al restablecer la clave desde Django.
- Permisos granulares comprobados centralmente en las API de negocio, además del
  rol y propietario que valida cada vista. Una configuración vacía deniega acceso;
  un permiso individual no concede funciones de RRHH a un empleado. Se conservan
  las excepciones de Gerencia del sistema anterior.
- Horas extra: carga propia (0,25 a 16 horas, sin fecha futura), duplicados,
  aprobaciones/rechazos, notificaciones, importación CSV/XLS/XLSX/HTML Voetime,
  redondeo original y exportación con jornada, tarifas y feriados de las tablas
  originales. Reimportar el mismo día/horario no duplica registros; una identidad
  ambigua se informa y no se asigna por semejanza. Se conservan las acciones
  originales de eliminación seleccionada y vaciado con confirmación explícita;
  no se ejecutaron sobre la base corporativa durante esta revisión.
  Se admite también el reporte Veotime «002 - Carga Horaria» distribuido como
  HTML con extensión `.xls`, con encabezado y tabla por empleado. Se leen todos
  los bloques y el CUIL personal (no el CUIT de la empresa), legajo o nombre
  completo único, sin asignaciones por coincidencia parcial. Los días sin
  marcaciones se omiten; las identidades ambiguas, inconsistencias y múltiples
  marcaciones se informan para revisión, sin inventar horarios. El cálculo
  conserva `Total Hs`, la jornada configurada y el redondeo originales. La
  adaptación del formato no modifica las tarifas ni importa automáticamente
  datos en producción; no requiere migración de base de datos.
  Desde el 04/12/2026, el cálculo y la salida siguen la referencia
  `pasantes-talca/horas_extra` (`app.py` e `impresion.py`): total trabajado menos
  jornada configurada, fracción desde 45 minutos redondeada hacia arriba, también
  en sábados, domingos y feriados. Si falta jornada, se informa y omite la fila;
  ya no se asumen 9 horas. El botón **Descargar ZIP** entrega un Excel semanal por
  sector más `impresion_rrhh.xlsx`, con tarifas de empresa por tipo de día.
  La columna de identificación semanal utiliza legajo, o DNI si falta legajo.
  Se conservan los permisos, el filtro de empresa y la aprobación de cargas
  manuales de empleados; los registros sin sector se agrupan como «Sin sector».
  La impresión usa la plantilla original `formatosugerido_impresion.xlsx`
  (`TALCA_OVERTIME_PRINT_TEMPLATE` permite otra ubicación del mismo formato),
  limpia sus fórmulas/datos anteriores y no genera firmas. No se recalculan
  automáticamente horas ya importadas ni se cambian tarifas de la base.
  La importación distingue lectura del archivo de coincidencia de empleados:
  si crea cero registros o hay errores, presenta una advertencia (no un éxito
  verde), con nombre del reporte, motivo y cantidad de filas agrupadas en una
  tarjeta desplazable. No agrega fichas ausentes ni inventa jornadas; los casos
  sin coincidencia en `empleados` deben conciliarse con RRHH antes de importar.
  El filtro permite seleccionar varias empresas mediante casillas, ofreciendo
  solo las cuatro de Nómina Giuli: Oeste, Oelsas, Consultora Officient y
  Consultora Bakim. Combina resultados por unión, guarda la selección en sesión
  y ofrece seleccionar todas o quitar el filtro. Sin selección no filtra.
  Los clientes antiguos conservan compatibilidad de consulta con PCM y el grupo
  Consultora, pero esas opciones ya no aparecen en el selector. Se mantiene compatibilidad
  con el nombre anterior OELSA y las selecciones guardadas. Los filtros precisos
  usan la empresa vinculada de la ficha, no asignan personas por su nombre ni
  convierten automáticamente empleados de la consultora genérica en una razón
  social concreta. Las identidades pendientes de conciliar siguen pendientes.
  Junto al selector de empresas se ofrece el filtro de plaza: Mendoza, Salta,
  San Juan o San Luis. Se combina por intersección con las empresas seleccionadas
  y mantiene su valor al navegar. «Todas las plazas» quita solo ese filtro.
  Usa `empleados.plaza`, no la provincia del domicilio. En históricos ligados a
  Trilay solo incluye vínculos explícitos con una ficha operativa de esa plaza;
  las fichas sin plaza y los vínculos no comprobados no se deducen ni se completan
  automáticamente. El campo plaza ya fue creado con el SQL de empleados del
  04/12/2026; este ajuste no modifica datos de la nómina.
- Sanciones: borradores, notificaciones, archivo, suspensiones, validación de
  período/días, adjuntos privados y consulta propia de medidas notificadas. Las
  observaciones internas nunca se devuelven al empleado. Los adjuntos reemplazados
  se conservan físicamente para permitir reversión.
- Trilay: comando nativo `manage.py sync_trilay`, simulación predeterminada,
  `--apply` explícito y worker con intervalo mínimo de una hora. Comparte el bloqueo
  PostgreSQL con el sincronizador anterior y conserva columnas permitidas,
  exclusiones y la excepción de usuario gbonora. No actualiza campos ajenos al
  origen, no borra empleados, no restablece claves existentes ni cambia roles.
  Las instantáneas vacías/duplicadas/inválidas cancelan la operación. El regreso
  de un registro ausente vuelve a marcarlo presente aunque conserve su huella.
- Inicio consulta los mismos conteos mediante ORM nativo; se verificó su respuesta
  en los recorridos de navegador, no solo el arranque de la aplicación.

Registro de verificaciones operativas antes de borrar la versión de reversión:

| Circuito | Trabajo pendiente |
| --- | --- |
| Documentos y recibos | Comparación completa con todos los recorridos originales, permisos granulares y archivos históricos en PostgreSQL de QA; verificación física de Face ID/huella bajo HTTPS corporativo |
| Perfil | Validación de datos, catálogos, conflictos y rutas históricas en QA; recuperación de dispositivo con un procedimiento aprobado de identidad (sin bypass automático) |
| Administración | Validación PostgreSQL QA y revisión de todos los perfiles/permisos corporativos; endurecimiento y captura integral de errores de operación |
| Horas extra | Plantilla original recuperada del historial Git; cotejar liquidaciones y tarifas con RRHH en QA |
| Sanciones | Cotejar documentos históricos, permisos y notificaciones en QA |
| Integración Trilay | Validar el comando en QA y coordinar reemplazo del worker/tarea anterior; configurar una contraseña inicial por secreto antes de crear cuentas nuevas |
| Módulos ya iniciados | Regresión completa de inicio, licencias/aprobaciones, vacaciones, empleados y notificaciones; archivos, concurrencia, roles múltiples y permisos granulares |
| Presentación | Comparación visual y responsive de todos los recorridos con el portal estable |
| Operación | Prueba de integración en PostgreSQL de QA, despliegue, HTTPS, sesiones y reversión |

La existencia de una pantalla React o de un archivo `views.py` no significa que su
circuito esté migrado. `backend/legacy-flask/` no se importa para servir los módulos
Django. El prototipo FastAPI sin uso se retiró en la limpieza del 01/12/2026.
No se aplicaron migraciones, no se ejecutó sincronización ni se modificaron datos
corporativos durante esta revisión. Se preservaron los cambios locales anteriores.

Validación local de esta revisión: **133 pruebas de Django, 30 de React y 8 de
Playwright aprobadas**; compilación y lint verificados. La regresión seleccionada
del portal Flask conserva 56 pruebas aprobadas y 2 fallos esperados preexistentes.

`manage.py test` selecciona por defecto `config.test_settings`: SQLite en memoria,
sin red, con datos sintéticos y archivos temporales. Su runner rechaza cualquier
destino distinto antes de crear las tablas efímeras de los modelos unmanaged.
Las pruebas de integración ejercitan autenticación/CSRF, ORM, transacciones,
registro WebAuthn, firmas ES256 reales, evidencia, PDF, auditoría y aislamiento
entre empleados. Las pruebas puras anteriores conservan sus dobles y comparan las
fórmulas de indicadores con el código original sin iniciar Flask. Si se fuerza
otra configuración, las pruebas de integración aisladas se omiten.

Playwright levanta una API sintética en `127.0.0.1:8098` y Vite en
`http://localhost:4173`, sin reutilizar servicios existentes. Usa un autenticador
virtual de Chromium para registrar una passkey, firmar y descargar el PDF. Comprueba
además el acceso anónimo, el circuito empleado→RRHH de horas/sanciones y las
secciones/alta de cuentas de Administración. El ancho móvil se comprueba en
perfil, recibos, administración, horas extra y sanciones a 390 píxeles. El helper
`backend/scripts/offline_preview.py` no se utiliza para operación ni se publica.
Estas pruebas no sustituyen la integración con PostgreSQL de QA, la validación de
concurrencia/bloqueos de PostgreSQL ni la prueba física de Face ID.

Comandos para verificar los avances (Git Bash):

```bash
# Terminal backend, desde la raíz
cd backend
.venv/Scripts/python.exe manage.py test --noinput

# Terminal frontend, desde la raíz
cd frontend
npm run build
npm run test -- --run
npm run lint
npm run test:e2e
```

No ejecutar `manage.py migrate` sobre la base corporativa para intentar completar
la migración de código. Los modelos agregados mapean tablas existentes con
`managed=False`; cualquier cambio de esquema debe revisarse y autorizarse aparte.

### Configuración de firma en React/Django

No se necesita una nueva migración SQL para estos modelos: utilizan las mismas
tablas de documentos, recibos, auditoría y passkeys existentes. Las dos migraciones
de passkeys documentadas más abajo siguen siendo requisito; la API no crea tablas
desde una solicitud web. Instalar las dependencias actualizadas de ambos backends
antes de probar cambios de contraseña o firma:

```bash
# Desde la raíz; entorno Windows/Git Bash
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
backend/.venv/Scripts/python.exe -m pip install -r backend/legacy-flask/requirements.txt
```

Para DEV, la firma desde React requiere entrar por `http://localhost:5000` y usar
`RECEIPT_PASSKEY_ENABLED=true`, `WEBAUTHN_RP_ID=localhost` y
`WEBAUTHN_ORIGIN=http://localhost:5000`. Flask es solo una alternativa de reversión
y no debe ejecutarse en paralelo en ese puerto. En el servidor se
debe conservar el dominio HTTPS definitivo: cambiar el dominio/RP invalida la
posibilidad de usar allí las credenciales previamente registradas.

El registro requiere la contraseña actual; no permite reemplazar una clave ya
asociada. El dispositivo decide si usa rostro, huella o código: el servidor exige
verificación de usuario pero no puede certificar qué método biométrico se utilizó.
No se incluyen datos biométricos ni claves privadas en la base. La constancia PDF
visible no es una firma digital certificada.

Fotos y documentos nuevos se guardan en el mismo depósito privado de Flask,
respetando `UPLOAD_FOLDER` o `TALCA_PRIVATE_UPLOAD_ROOT`. No borrar ni mover esos
archivos durante el retiro del código anterior sin una migración de rutas aprobada.
Las fotos anteriores se conservan físicamente cuando se desvinculan; los originales
de documentos tampoco se sobrescriben al reemplazar un archivo normal.

Compatibilidad de contraseñas: desplegar también el lector Argon2id de Flask antes
de permitir cambios desde Django. Una reversión no puede quitar ese lector después
de que existan hashes Argon2id. No es posible reconstruir la contraseña ni convertir
el hash a Werkzeug sin que el usuario vuelva a proporcionarla. El cambio mantiene
la sesión Django actual e invalida sus otras sesiones Django. También cierra los
registros de otras sesiones del usuario en la tabla compartida; el portal Flask
actual comprueba ese cierre. Las cookies Flask antiguas sin `sesion_id` requieren
una revisión de expiración antes de una transición productiva.

### Sincronizador nativo y plantilla de horas extra

No se inició ningún worker nuevo ni se modificó el Programador de tareas. No correr
el worker Flask y el Django en paralelo: aunque comparten bloqueo, deben tener un
único responsable de operación. El comando no se inicia con `runserver`.

Desde `backend`, primero con configuración y base de **QA**, nunca como paso de
instalación sobre producción:

```bash
# Consulta/simulación: no actualiza PostgreSQL.
.venv/Scripts/python.exe manage.py sync_trilay

# Solo tras validar la simulación y autorizar expresamente el destino de escritura:
.venv/Scripts/python.exe manage.py sync_trilay --apply

# Operación continua aprobada, cada 3600 segundos como mínimo:
.venv/Scripts/python.exe manage.py sync_trilay --apply --worker
```

En PowerShell, desde `backend`:
`.\.venv\Scripts\python.exe manage.py sync_trilay`.

Utiliza las variables `TRILAY_SQLSERVER_*`, `TRILAY_SYNC_ENABLED` y
`TRILAY_SYNC_INTERVAL_SECONDS` existentes. Las cuentas de SQL Server deben tener
solo permisos de lectura: `ApplicationIntent=ReadOnly` no reemplaza esos permisos.
Para crear cuentas nuevas se requiere `TRILAY_NEW_USER_PASSWORD`, definida como
secreto fuera de Git; no hay una contraseña compartida incrustada en el código
nativo. Si falta y se necesita un alta, se revierte la transacción completa. Las
cuentas nuevas quedan obligadas a cambiarla. Las cuentas ya vinculadas no cambian
de clave y las colisiones de usuario se informan por cantidad, sin tomar otra cuenta.

La ejecución puntual falla de forma segura si hay un error. En modo worker,
registra un mensaje sin datos sensibles y reintenta en el siguiente intervalo.
Se verificó la lectura real del origen y se ejecutó la sincronización real contra
la tabla renombrada el 02/12/2026, sin modificar SQL Server ni la ficha operativa.
Las nuevas altas y los rechazos se cubren además con fixtures sintéticos. Esta
comprobación no configura por sí sola un servicio periódico en el servidor.

La plantilla original `formatosugerido.xlsx` fue recuperada del commit `63cc522`
en `backend/legacy-flask/static/excel_templates/formatosugerido.xlsx`. Se comprobó
que su contenido es idéntico al archivo histórico y que Openpyxl puede abrirlo.
Para el arranque principal se copió, junto con la plantilla de impresión, a
`backend/resources/excel_templates`. Django usa esa carpeta y Flask conserva la
original; no hace falta modificar `.env` si no se configuró otra ruta con
`TALCA_OVERTIME_TEMPLATE`.
No se reemplazó por `formatosugerido_impresion.xlsx`, que tiene otra distribución.
La recuperación no certifica importes de liquidación: siguen pendientes su cotejo
con RRHH y la validación en QA. Las pruebas de coordenadas/filtros usan además una
plantilla sintética temporal y comprueban que una plantilla faltante no se sustituye.

## Estructura

- `frontend/`: React, TypeScript, Vite y Tailwind CSS.
- `backend/`: Django, Django REST Framework y aplicaciones organizadas por módulo.
- `backend/legacy-flask/`: versión anterior Flask/Jinja, conservada para comparación y reversión explícita, no para el arranque principal.
- `backend/resources/excel_templates/`: plantillas originales de liquidación e impresión.
- `backend/storage/private/`: archivos privados de operación, fuera de Git y sin URL pública.
- `backend/scripts/`: scripts auxiliares de inicio.
- `backend/docs/`: documentación técnica y seguimiento de la migración.
- `.env.example`: referencia de configuración sin credenciales reales.

## Configuración

Crear el archivo `.env` en la raíz y completar las variables necesarias. No se deben guardar credenciales reales en Git.

La aplicación utiliza, entre otras, las variables `SECRET_KEY`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `TRILAY_SYNC_ENABLED`.

PostgreSQL utiliza la base `recursos_humanos` y el schema `rrhh`. La sincronización con Trilay debe permanecer desactivada en entornos de prueba salvo autorización específica.

## Arranque principal: React + Django

### Limpieza del 01/12/2026

Se retiraron el prototipo FastAPI (`backend/app`), su configuración Alembic y
`pyproject.toml`, sus pruebas específicas (`backend/tests`), notas obsoletas de
esa etapa, un reexportador TypeScript sin consumidores y los alias redundantes
`start-django.ps1` de la raíz y `backend/scripts/start-backend.ps1`.
Las dependencias del backend operativo se instalan únicamente desde
`backend/requirements.txt`. No se desinstalaron paquetes del entorno existente.

Antes de retirarlos se guardó una copia local en
`.test-artifacts/cleanup/before-cleanup-20261201-092546.zip`, excluida de Git;
incluye los cambios locales anteriores de esos archivos. No contiene la base de
datos ni `.env`, y no reemplaza un backup operativo. Para recuperarlos, extraer
primero en una carpeta temporal y revisar los destinos antes de copiar.

Se preservan Flask para reversión, las migraciones SQL, documentos privados,
plantillas Excel, backups, pruebas Django/React/Playwright y los estilos usados
por la interfaz actual. Las notas de migración vigentes se concentran en este
README; la comparación integral de presentación sigue pendiente según la tabla.

En desarrollo, desde la raíz con PowerShell: `.\start.ps1`.
Este comando no ejecuta Flask, migraciones de BD ni sincronizadores. Los alias
redundantes se retiraron; los comandos manuales de las dos terminales no cambian.

En Git Bash/VS Code, las dos terminales habituales siguen funcionando:

```bash
# Backend
cd backend
source .venv/Scripts/activate
python -m pip install -r requirements.txt
python manage.py runserver 127.0.0.1:8000
```

```bash
# Frontend, otra terminal
cd frontend
npm ci
npm run dev
```

React: http://127.0.0.1:5000. API Django: http://127.0.0.1:8000.
`npm run dev` usa el puerto 5000 con `strictPort`: si está ocupado, detener la
terminal anterior de Flask/Vite antes de iniciar, sin matar procesos ajenos.
`python manage.py runserver` sin argumentos conserva el puerto 8000. No ejecutar
ambos procesos en el mismo puerto. No es necesario instalar paquetes ni compilar
de nuevo en cada arranque de desarrollo; `npm ci` y `pip install` son de instalación
o actualización de dependencias.

## Producción desde terminal, sin Docker

React se compila una vez; Django sirve ese build y la API desde el mismo proceso.
En producción **no** se deja abierto Vite, ni se usa `runserver`.
Se utiliza [Waitress](https://docs.pylonsproject.org/projects/waitress/en/stable/usage.html),
compatible con Windows, y se conserva el proxy HTTPS corporativo.
Ver también el [checklist oficial de despliegue de Django](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/).

Configuración privada requerida en el `.env` del **servidor**, nunca en Git:

- `TALCA_PUBLIC_ORIGIN=https://rrhh.talca.com.ar`
- `SECRET_KEY`: valor aleatorio privado de al menos 50 caracteres, diferente de DEV.
  No sirve una palabra o una contraseña corta. Cambiarlo invalida las cookies
  existentes; coordinarlo en la ventana de corte.
- Mantener las variables `DB_*` del destino autorizado y las de Trilay existentes.
- Mantener `RECEIPT_PASSKEY_ENABLED=true` si la firma ya fue habilitada.
  Producción obtiene RP ID/origen del dominio HTTPS, sin cambiar las credenciales
  WebAuthn existentes del mismo dominio.
- `TALCA_PRIVATE_UPLOAD_ROOT` es opcional: por defecto usa
  `backend/storage/private`. Si existe una personalización anterior que apunta a
  `legacy-flask/uploads`, revisarla antes del corte; no se sobrescribió `.env`.
- `TRILAY_NEW_USER_PASSWORD` es un secreto necesario para altas de cuentas nuevas,
  como se explica en la sección del sincronizador.

PowerShell en el servidor, desde la raíz del proyecto:

```powershell
# Actualizar dependencias locales y compilar. No cambia la BD.
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Push-Location frontend
npm.cmd ci
npm.cmd run build
Pop-Location

# Desde backend: inspeccionar y después copiar archivos conservando originales.
Push-Location backend
.\.venv\Scripts\python.exe manage.py migrate_private_storage
.\.venv\Scripts\python.exe manage.py migrate_private_storage --apply
.\.venv\Scripts\python.exe manage.py check --deploy --settings=config.production
Pop-Location

# Proceso productivo en esta terminal; Ctrl+C lo detiene.
.\start.ps1 -Production
```

El backend escucha **solo en 127.0.0.1:8000**. El proxy local existente debe enviar
todo el sitio (incluidas `/api/` y `/assets/`) a ese puerto, conservando `Host` y
estableciendo `X-Forwarded-Proto: https`. Waitress solo confía en el proxy local
para ese encabezado. No publicar el puerto 8000 directamente ni abrir reglas de
firewall como sustituto del proxy.

`backend/deployment/nginx-rrhh.conf.example` es una plantilla **inactiva**, no una
configuración instalada. Hay que integrar el cambio en el proxy real (Nginx, IIS
u otro que administre Sistemas), mantener el certificado y las restricciones de
red corporativa/VPN. La plantilla deniega acceso externo hasta que Sistemas
configure sus redes autorizadas. No se cambió DNS, TLS ni firewall.

### Corte y sincronización única

1. Mantener respaldo de BD y archivos, y congelar temporalmente las cargas.
2. Detener el proceso web anterior y el worker/tarea anterior, identificando su
   comando y ruta exactos. No matar procesos por nombre ni deshabilitar otras tareas.
3. Repetir la copia verificada de archivos para incluir las últimas cargas.
4. Iniciar `.\start.ps1 -Production`, ajustar el proxy y verificar login, archivos,
   firma y roles desde el dominio corporativo.
5. Validar la simulación y, con el destino de escritura autorizado, iniciar **un**
   proceso de sincronización en otra terminal:

```powershell
.\backend\scripts\start-sync.ps1
# Solo después de revisar la simulación y con autorización para escribir:
.\backend\scripts\start-sync.ps1 -Apply -Worker
```

No se ejecutaron esos pasos sobre el servidor desde este equipo. Las terminales
deben permanecer abiertas; cerrar PowerShell detiene el proceso. El alta de un
servicio o tarea persistente, y la desactivación de la tarea antigua, se coordina
con Sistemas sin cambiar otras tareas corporativas.

### Archivos privados independientes y compatibilidad

Los archivos nuevos se guardan fuera del código anterior, en
`backend/storage/private`, ignorado por Git. El comando de copia conserva los
originales, verifica SHA-256, no sobrescribe conflictos y es repetible. No publica
copias parciales ni modifica rutas guardadas en PostgreSQL. El resolvedor nativo
lee rutas históricas permitidas y prefiere la copia nueva cuando corresponde.

Se copiaron **7 archivos locales**, y una segunda pasada confirmó 0 pendientes
y 7 idénticos. Esto no copia los archivos del servidor: allí debe repetirse el
procedimiento. Respaldar `backend/storage/private` además de PostgreSQL.
No crear una URL pública para esa carpeta: las descargas requieren autorización.

Ambas plantillas de Excel están también en `backend/resources/excel_templates`.
Django usa la plantilla de liquidación de esa carpeta; no depende de los estáticos
de Flask para exportar. Los archivos originales no se borraron.

## Reversión explícita: Flask

`backend/legacy-flask` no se inicia desde el arranque principal. Se conserva para
reversión/referencia, sin eliminar sus archivos. El prototipo FastAPI anterior no
es necesario para esta reversión: la alternativa estable es Flask.

Si se necesita volver atrás, detener primero Django y el worker nuevo, restaurar
el destino anterior del proxy y arrancar `.\start-legacy.ps1` (Flask, puerto 5000).
Antes de permitir nuevas cargas en Flask, configurar su `UPLOAD_FOLDER` con la
ruta absoluta del almacenamiento privado nuevo para leer recibos/fotos nuevos.
Conservar también los uploads antiguos: noticias y adjuntos históricos pueden
guardar rutas absolutas o relativas a la aplicación anterior. No revertir el
lector compatible con Argon2id. Validar el acceso a ambos grupos de archivos y las
sesiones antes de reabrir el portal; no ejecutar trabajadores duplicados ni
restaurar una BD antigua por el simple cambio de framework.

## Pruebas

Pruebas de Django:

```bash
cd backend
.venv/Scripts/python.exe manage.py test
```

Pruebas y validaciones del frontend:

```bash
cd frontend
npm run lint
npm run build
npm run test -- --run
```

Regresión de Flask:

```bash
cd backend/legacy-flask
../.venv/Scripts/python.exe -m pip install -r requirements-test.txt
../.venv/Scripts/python.exe -m pytest -q
```

Alternativa sin Pytest:

```bash
cd backend/legacy-flask
../.venv/Scripts/python.exe -m unittest discover -s tests -p "test_*.py" -v
```

Las pruebas de Flask utilizan reglas puras, metadatos ORM, análisis estático y SQLite en memoria. La barrera `tests/safety.py` impide ejecutar la suite con Trilay activo, redes corporativas o una base PostgreSQL cuyo nombre no corresponda a pruebas.

## Seguridad

- No guardar `.env`, contraseñas, tokens ni datos personales en Git.
- No escribir en SQL Server; Trilay es una fuente de solo lectura.
- No ejecutar pruebas contra información productiva.
- No aplicar migraciones destructivas ni eliminar registros sin autorización.
- Los permisos deben validarse en el backend, no solo ocultarse en la interfaz.

## Documentación relacionada

Las referencias a Flask que siguen documentan el funcionamiento histórico y la
reversión. Para el arranque principal usar `backend/requirements.txt` y los
comandos React/Django anteriores; no iniciar Flask automáticamente ni reaplicar
migraciones ya presentes en la base.

### Organigrama editable y PDF

Desde el 14/12/2026, Estructura organizacional permite alternar entre **Mendoza**
(organigrama original, conservando sus versiones) y **Salta** (según el PDF recibido).
La vista inicial usa `empleados.plaza` del usuario: Salta cuando corresponda y
Mendoza en los demás casos; ambas se pueden consultar mediante el selector y
enlaces `/estructura?sede=mendoza` y `/estructura?sede=salta`.
Las funciones corporativas de Mendoza presentes en el documento de Salta se
mantienen en esa vista, sin alterar la plaza ni asignaciones de sus fichas.

La API recibe `site=mendoza|salta` en consulta, publicación y PDF. Cada sede
conserva su historial y control de concurrencia propios en
`rrhh.organigrama_versiones`: los registros anteriores sin `site` pertenecen a
Mendoza; las publicaciones nuevas guardan esa etiqueta dentro de `contenido`.
No requiere agregar columnas ni migrar/borrar versiones existentes. Se mantienen
los permisos de consulta, edición y descarga; editar una sede no cambia la otra,
supervisores, roles ni permisos. El PDF descargado corresponde a la sede visible.

En React/Django y en el portal Flask de respaldo, RRHH, Gerencia y Administración disponen de **Estructura organizacional →
Editar estructura** y **Descargar PDF**. El editor permite modificar dirección, operaciones,
áreas, responsables, equipos e integrantes. El PDF incluye el organigrama completo,
independientemente de la búsqueda y las tarjetas cerradas. Las demás cuentas conservan
la consulta de la estructura publicada.

Para habilitar la persistencia, respaldar el ambiente destino y aplicar
`backend/legacy-flask/migrations/20261127_organigrama_editable.sql`. Instalar las dependencias
actualizadas de `backend/legacy-flask/requirements.txt` (incluye ReportLab) y reiniciar Flask.
Sin la tabla, se conserva la vista y descarga del organigrama base, y el editor indica que
falta preparar la base; no se crea estructura de base de datos desde una solicitud web.

La migración agrega únicamente `rrhh.organigrama_versiones`, con contenido JSON, referencia
a la versión anterior, autor y fecha UTC. No cambia tablas existentes ni importa datos.
Cada publicación agrega una versión; no sobrescribe el historial. La versión anterior única
evita que dos publicaciones simultáneas pisen cambios. El formulario exige CSRF y el backend
verifica el rol; empleados y supervisores conservan únicamente permisos de consulta.
Los nombres publicados se validan como texto, sin HTML ejecutable.

Esta edición corresponde al organigrama visible. No modifica empleados2, asignaciones de
supervisores, roles ni aprobaciones de vacaciones. Estos cambios deben administrarse por
sus circuitos correspondientes; no se infiere identidad a partir de los nombres escritos.

Rollback: desplegar el código anterior restaura su vista base sin eliminar versiones.
Conservar la tabla nueva y sus datos en los respaldos; no es necesario borrarla para revertir.
La migración no se aplica automáticamente a la base corporativa.

Validación: 14 pruebas del editor/PDF aprobadas (permisos, CSRF, validación y conflictos).
Prueba en Chromium a 390 y 1440 píxeles: edición, publicación y descarga de PDF correctas,
con base SQLite en memoria y personas sintéticas. La base corporativa no se modificó.

### Recibos con verificación del dispositivo

El portal Flask incorpora registro de passkey y confirmación de recibos mediante WebAuthn.
Face ID se utiliza cuando el dispositivo lo ofrece; el sistema operativo puede ofrecer huella
o PIN. El servidor verifica una firma criptográfica y la verificación de usuario, sin recibir
rostros, huellas ni la clave privada. No puede determinar qué método biométrico se utilizó.
La evidencia criptográfica se conserva en la base. Al visualizar o descargar se genera una
copia PDF con una franja inferior en la última página: nombre del firmante abajo a la derecha,
fecha UTC, respuesta y referencia de la constancia. La franja se agrega fuera del contenido
original para no tapar datos; el original y su hash se conservan sin cambios. El nombre se
toma de la ficha del empleado al verificar la passkey y se guarda en la evidencia existente,
por lo que un cambio posterior del perfil no cambia la firma visible. No es una firma digital
certificada incrustada en el PDF.

El empleado no puede ver ni descargar el PDF antes de firmar, incluso accediendo por enlaces
directos de Documentos. La pantalla avisa que la firma se realiza sin vista previa. RRHH y
Administración pueden administrar originales ajenos aún sin firma y descargar la copia
firmada después. Los recibos publicados no pueden reemplazarse ni eliminarse por las rutas
genéricas de Documentos. La API en migración rechaza las rutas de archivo de recibos y dirige
al portal estable, evitando entregar un original por una ruta alternativa.

Una confirmación histórica hecha solo con el botón no habilita el PDF: el empleado puede
ratificarla ahora con passkey y se conserva la confirmación previa dentro de la nueva
evidencia. Las verificaciones WebAuthn antiguas que no guardaron nombre necesitan revisión
para emitir una copia con firma visible; no se inventa un nombre histórico.

La función queda desactivada hasta preparar el ambiente:

1. Instalar `backend/legacy-flask/requirements.txt` en el entorno del backend.
2. Respaldar la base destino y, previa aprobación para ese ambiente, aplicar
   `backend/legacy-flask/migrations/20261126_recibos_passkeys.sql` y luego
   `backend/legacy-flask/migrations/20261127_passkeys_perfil.sql`.
3. Configurar `WEBAUTHN_RP_ID` (dominio sin protocolo ni puerto),
   `WEBAUTHN_ORIGIN` (origen exacto con protocolo y puerto) y `RECEIPT_PASSKEY_ENABLED=true`.
4. Reiniciar Flask y validar con un empleado y un recibo de pruebas.

Para pruebas locales usar `WEBAUTHN_RP_ID=localhost` y
`WEBAUTHN_ORIGIN=http://localhost:5000`, entrando exactamente por esa dirección.
Un teléfono necesita una dirección HTTPS accesible desde él; su localhost apunta al propio
teléfono. Usar el dominio definitivo antes de registrar claves destinadas a producción.

Impacto del esquema: agrega `rrhh.recibo_credenciales`, `rrhh.recibo_desafios` y
`rrhh.recibo_firmas`, con claves foráneas a usuarios y recibos. No altera datos ni columnas
de tablas existentes en la primera migración. La segunda permite `recibo_id` nulo en
`recibo_desafios`, exclusivamente para registrar la passkey desde Mi perfil sin recibo.
El primer registro de dispositivo exige la contraseña actual;
no se admite reemplazar una clave desde el flujo de recibos. Recuperación por pérdida del
dispositivo requiere un procedimiento de identidad a cargo de Sistemas; no hay un bypass
de firma por contraseña. No se ofrecen mecanismos automáticos de recuperación todavía.

Cada desafío dura tres minutos y está ligado a usuario, sesión, PDF, recibo y respuesta.
La constancia y la respuesta se guardan juntas, con control de concurrencia en PostgreSQL.
El empleado registra la passkey en **Mi perfil → Face ID y firma de recibos**, sin necesitar
un recibo pendiente. Al responder cada recibo debe verificar su identidad nuevamente.
El endpoint antiguo de Flask y la API de respuesta en migración quedan bloqueados siempre.
Si la función está desactivada, la pantalla informa que falta habilitarla y conserva el recibo
pendiente; ya no ofrece confirmar sin verificación. Los recibos respondidos previamente
conservan su historial y no se presentan como firmados con passkey.

Rollback operativo: desactivar la variable y reiniciar suspende las nuevas firmas y mantiene
los recibos pendientes. Para volver al código anterior se requiere una decisión explícita,
porque aquella versión permite responder sin passkey. Conservar las tres
tablas y sus constancias; no ejecutar un borrado de esquema para revertir la aplicación.
Los respaldos deben incluir esas tablas y sus datos, con acceso restringido.

Para este cambio de acceso y firma visible no hay migración adicional: el nombre se guarda
en el JSON de evidencia ya existente. Actualizar `legacy-flask/requirements.txt` (incluye
ReportLab y pypdf), subir el código y reiniciar Flask. Mantener las migraciones previas de
passkeys aplicadas. La prueba real con Face ID físico debe realizarse mediante HTTPS válido.

Validación de firma visible: bloqueo de archivo antes de firmar, identidad inmutable,
integridad posterior, preservación del original, acceso por rol, ratificación de confirmación
histórica y PDF multipágina con rotaciones 0/90/180/270. Se usan datos sintéticos.

### Uso desde celulares

`static/css/responsive.css` adapta el menú desplegable, encabezado, formularios, tarjetas,
recibos y contenedores de tablas para pantallas pequeñas. Las tablas conservan desplazamiento
horizontal dentro de su contenedor. Bootstrap 5.3.0 y Bootstrap Icons 1.10.5 se sirven desde
`static/vendor/` (licencia MIT incluida en los archivos), evitando depender de un CDN externo
para la distribución y los controles de navegación. Las fuentes de Google conservan fuentes
del sistema como alternativa. Las pruebas visuales se realizan con registros sintéticos.

Validación del 27/11/2026: 31 pruebas aprobadas y 2 fallos esperados preexistentes en el
conjunto de regresión ejecutado. Se comprobaron 40 combinaciones de pantallas de empleado
y RRHH en anchos 360, 390, 768 y 1440, sin desbordamiento horizontal de página y con menú
móvil funcional. Se validó el flujo perfil → registro de passkey → firma del recibo →
constancia usando un autenticador virtual de Chromium. Esto no sustituye la prueba en un
iPhone físico ni valida el despliegue HTTPS corporativo. Las pruebas no usan datos del ERP
ni la base corporativa.

Los documentos de `backend/docs/migration/` registran la línea base y el plan de retiro de Flask. El estado comprobado de esta revisión figura al comienzo de este README; las propuestas anteriores no acreditan paridad terminada.
