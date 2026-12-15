# Talca Personas

Sistema interno de Recursos Humanos de TALCA.

## Mi perfil completo — 15/12/2026

“Mi perfil” muestra las 87 columnas verificadas de `rrhh.empleados`, incluidos
contacto de emergencia, formación, salud, cobertura y datos bancarios. Los bloques
se pueden plegar y el formulario tiene desplazamiento interno. Los campos técnicos
(`id`, `id_empleado`, `usuario_trilay`, fechas de creación/actualización) son de
consulta; el estado de alta/baja continúa bajo gestión de RRHH. Los demás datos
se editan sobre la ficha del usuario autenticado; nunca sobre la réplica Trilay.

Cada guardado con cambios genera un aviso privado a RRHH con empleado, campo,
valor anterior y nuevo. Respeta los permisos y el alcance nominal de cada cuenta.
Guardar sin cambios no genera avisos. Ficha, auditoría y avisos se guardan en una
misma transacción; no se incluyen contraseñas ni valores personales en la auditoría.
Las cuentas sin ficha vinculada conservan sus datos en su perfil personal, sin
crear empleados ni vincular identidades por nombre. No requiere nuevas columnas
en la BD verificada ni modifica datos existentes durante la instalación.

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
- Los estados laborales disponibles son Activo, Inactivo y Dado de baja (valor
  histórico `Baja` en la BD). Inactivo y Baja bloquean acceso y cierran sesiones.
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
No agrega firmas, constancias de lectura ni edición del contenido por API.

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
- Publicar, editar o retirar noticias exige pertenecer a `TALCA_NEWS_PUBLISHERS`
  (usuarios exactos separados por comas). Sin configurar esa lista, nadie publica,
  tampoco Administrador. RRHH conserva la administración de fechas importantes.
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
  RRHH (incluido el rol adicional) y Administración pueden usar **Empleados →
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

Actualizar el código y el `.env` privado del servidor. Desde `backend`, en una
terminal PowerShell adicional que debe permanecer abierta:

```powershell
.\.venv\Scripts\python.exe manage.py sync_trilay --apply --worker
```

Con `TRILAY_SYNC_ENABLED=true`, ejecuta al arrancar y luego cada 3600 segundos
como mínimo. Reintenta después de errores sin publicar credenciales ni modificar
SQL Server. No ejecutar simultáneamente un worker Flask antiguo. El renombrado
conserva consultas antiguas, pero los upserts con `ON CONFLICT` requieren el código
actualizado y la tabla física nueva. Para servicio permanente o inicio con Windows,
configurar ese mismo comando en el servidor con Sistemas. Esta sesión no instaló
ni activó tareas o servicios en el servidor; iniciar el frontend/backend no inicia
automáticamente la sincronización.

El worker también crea una ficha en `rrhh.empleados` para cada ID de Trilay
**nuevo en la réplica**. No vuelve a cargar los registros históricos excluidos
del Excel ni sobrescribe fichas existentes, bajas o correcciones de RRHH. El DNI
se comprueba sin puntos/separadores. Si ya existe, no duplica la persona; si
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

### Baja y reactivación de empleados — 03/12/2026

RRHH (incluido como rol adicional) y Administración pueden abrir una ficha en
**Empleados → Estado laboral** y usar **Dar de baja** o **Dar de alta nuevamente**,
con confirmación. Se aplica el permiso individual `empleados.editar`, el filtro
de empresa y el control de rol en backend. No se permite la propia baja desde
esta acción ni afectar cuentas protegidas/administradoras. El estado también
se muestra en el directorio; no se borran fichas, contraseñas, roles ni historial.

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
Archivo privado abre `documentos?vista=privado`; su autorización sigue en backend.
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
