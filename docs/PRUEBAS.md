# Pruebas del ERP

Todas las pruebas se ejecutan contra el proyecto Supabase real, crean sus propios
datos de prueba (empresa B, usuarios `*@erp-test.local`, facturas `FAC-9x-2026`)
y los borran al terminar.

Requisitos en `.env.local`: las claves de Supabase y OpenAI, más
`TEST_USER_EMAIL` (un usuario **propietario** de la empresa con el que probar).

| Comando | Qué prueba | Necesita |
|---|---|---|
| `npm test` | Calendario fiscal (plazos AEAT, inhábiles, avisos) y libros registro (orden, huecos de numeración, IVA por tipo, 303/111/115/130/347); vencimientos (30/60/90 días, día fijo, fin de mes, bisiestos, estados de cobro) y calculadora de mecanizado (pesos contra tablas de barras, tubos, pletinas, perfiles IPE; creces, medida comercial, piezas por barra, tiempos, tratamientos, ajuste de precio con el mercado) | nada |
| `npm run test:seguridad` | RLS y roles directamente contra la base de datos | nada |
| `npm run test:app` | Páginas, protección de rutas y asistente IA (envío de factura por correo con confirmación) | app arrancada en `BASE` (por defecto `http://localhost:3100`) |
| `npm run test:telegram` | Bot completo contra un Telegram simulado | app arrancada con las variables de abajo |
| `node scripts/pruebas/test_calculadora_marca.js` | Calculadora en navegador (peso, mercado, crear presupuesto) y cambio de logos con confirmación | app arrancada + Chrome |
| `npm run test:correo` | Correo libre a proveedor sin adjuntos salvo petición expresa; cálculo de peso desde el asistente | app arrancada |
| `npm run test:telegram-total` | Trabajar todo desde Telegram: informes por periodo, albaranes (facturar, PDF), presupuestos (aceptar, pasar a albarán), albarán/parte firmado por foto o PDF unido a su albarán y factura, expediente PDF, crear albarán en lenguaje natural y confirmar con «sí» | app arrancada como en `test:telegram` |
| `npm run test:firmados` | En Chrome: subir un parte firmado (la IA lo lee y propone a qué unirlo), cambiar la unión, sello FIRMADO en albaranes, expediente PDF, informes (todos los periodos, pestañas, cliente, mes concreto) y módulos opcionales | app arrancada + Chrome |
| `npm run test:logo` | Subir como logo una foto de móvil de 8 MB (antes se quedaba cargando) | app arrancada + Chrome |
| `npm run test:fiscal` | Sección Fiscal: calendario AEAT y aviso a menos de un mes (Inicio, Fiscal y Telegram, también con los avisos diarios apagados), paquete para el asesor en carpeta local (simulada con el almacenamiento privado de Chrome) y en ZIP, PDF resumen, Excel de libros registro cuadrado con la BD, foto de gasto convertida a PDF, «ya entregado» (web y Telegram), régimen autónomo/S.L. y móvil. Crea y borra sus propios datos | app arrancada como en `test:telegram` + Chrome |
| `npm run test:ui` | Interfaz en Chrome real: cobros, pagos parciales, agenda, catálogo, ficha de cliente, móvil y tema oscuro | app arrancada + Chrome (`CHROME_PATH`) |

`test:app --enviar` además confirma el envío y manda de verdad el correo al cliente de prueba.

Para `test:telegram`, arrancar la app así (el bot habla con un Telegram simulado en el puerto 3200):

```bash
npm run build
TELEGRAM_API_BASE=http://localhost:3200 TELEGRAM_BOT_TOKEN=TEST TELEGRAM_WEBHOOK_SECRET=secret-test CRON_SECRET=cron-test npx next start -p 3100
```

## Resultado de la última ejecución (22/09/2026)

- **Vencimientos:** 14/14
- **Seguridad:** 26/26 — anónimo sin acceso; empresa A y B aisladas (lectura, escritura y archivos); solo lectura no escribe; comercial solo *propone* cobros; finanzas confirma; pagos parciales y saldo; idempotencia; anular cobro recalcula; auditoría no borrable; archivos privados con URL firmada temporal.
- **App + IA (producción):** 20/20 — el caso "Mándale un correo a la empresa A adjuntando la factura fac 01" prepara el envío, muestra destinatario/asunto/texto/PDF, y con "Ok, envíalo" **se envía de verdad**; repetir la confirmación no reenvía.
- **Telegram:** 38/38 — chat no vinculado; código temporal de un solo uso; panel y botones según rol; /vencidas, /hoy, /resumen, /cliente; /pagada con método y confirmación; botón pulsado dos veces no duplica; update_id duplicado ignorado; webhook sin secreto rechazado; pago parcial; comercial → propuesta → aviso a administración → confirmación; ticket PDF → gasto con proveedor y documento privado; justificante con «pagada»; nota de voz; lenguaje natural; cron diario; desvincular.
- **Interfaz:** dashboard "Control de hoy", aviso de vencidas (una vez al día), pago parcial y "Marcar como pagada" desde la web, agenda, catálogo, vencimiento automático a 60 días en factura nueva, ficha de cliente, móvil sin scroll horizontal, tema oscuro.

## Resultados 23/09/2026 (calculadora, marca, correo libre)

- **Unitarias:** 31/31 (14 vencimientos + 17 calculadora).
- **Calculadora + marca (navegador):** peso Ø40×120 C45 = 1,184 kg; bruto con creces y medida comercial Ø45×125; cotizaciones en €/kg; estimación de ciclo; precios al mercado guardados por empresa; presupuesto borrador creado con la línea de la pieza; logos de app y documentos solo tras confirmar, auditados, visibles en menú y acceso.
- **PDF con marca:** logo proporcionado, datos, color, IBAN, texto de factura y pie legal (46 KB).
- **Correo libre:** 4/4 — sin adjuntos por defecto; con adjunto solo si se pide; peso de barra Ø50×6000 C45 = 92,48 kg.

## Resultados 23/09/2026 (firmados, informes, módulos, Telegram total)

- **Unitarias:** 35/35 (14 vencimientos + 17 calculadora + 4 informes: periodos, periodo anterior, KPI, antigüedad de deuda, IVA, conversión).
- **Telegram total:** 31/31 · **Telegram:** 38/38 · **Seguridad:** 26/26 · **App + IA:** 19/19 (4 ejecuciones seguidas) · **Interfaz:** 21/21 · **Calculadora + marca:** 18/18 · **Correo libre:** 4/4.
- **Firmados + informes + módulos (Chrome):** 33/33. Expediente de 4 páginas (índice, factura, albarán, parte firmado).
- **Logo desde foto de 8,7 MB:** 6/6 (se guarda en ~1 s como JPEG de ~90 KB / ~380 KB).
- Bugs encontrados y corregidos: «sí» con tilde no confirmaba acciones; el listado de albaranes ocultaba los albaranes firmados; búsquedas por `albaran_ids` (jsonb) no funcionaban; el buscador global enlazaba a `?search=` que ninguna pantalla leía; subir una foto como logo superaba el límite de 1 MB de las server actions y se quedaba cargando.

## Pruebas manuales recomendadas tras cada despliegue

1. Entrar, ver el aviso de vencidas y cerrarlo (no debe volver a salir hasta mañana o hasta que venza otra factura).
2. Cobros → "Marcar pagada" en una factura → comprobar historial (lápiz → "Cobros y vencimiento").
3. Cliente → pestaña Pago → poner "60 días" → crear factura → el vencimiento debe salir solo.
4. Chat de El Maikel: "Mándale a <cliente> la factura <n> por correo" → revisar → Confirmar.
5. Telegram: `/inicio`, `/vencidas`, `/pagada <n>` → Marcar pagada.
6. Calculadora: elegir material y forma, poner medidas → comprobar peso y precio; «Crear presupuesto».
7. Ajustes → Marca y documentos: subir logo (vale una foto del móvil) → revisar la vista previa → Confirmar.
9. Albaranes y partes firmados: subir la foto de un albarán firmado → comprobar que propone su albarán → Guardar y unir → en Facturas, botón «Expediente».
10. Telegram: foto de un albarán con «firmado» en el pie → elegir destino → Guardar; `/informe marzo`; «factura el albarán X» → sí.
8. Ajustes → Usuarios: crear un usuario Comercial y comprobar que no ve importes ni puede confirmar cobros.

## Resultados 30/09/2026 (proyecto Supabase nuevo, prueba completa en producción)

Base recreada desde `supabase/00…09` en el proyecto `frwzmvzuphwbuhkaofio` (organización Free). Además de las baterías,
se probó a mano por la interfaz (Chrome) creando datos de demo que se quedan: 3 clientes, 2 proveedores, 4 artículos de
catálogo, 3 presupuestos (2 aceptados → albarán → factura), 1 factura directa vencida, cobro parcial y total, 1 gasto,
1 evento, PDFs de los 8 documentos, expediente y envío real de FAC-01-2026 por correo con El Maikel.

- **Unitarias:** 35/35 · **Seguridad:** 26/26 · **App + IA:** 19/19 · **Correo libre:** 4/4 · **Interfaz:** 21/21
- **Calculadora + marca:** 18/18 · **Firmados + informes:** 33/33 · **Logo:** 6/6 · **Telegram:** 38/38 · **Telegram total:** 31/31
- Bugs encontrados y corregidos: crear una factura desde la web fallaba siempre («Fecha no válida: Tue Sep 29», la web manda
  un `Date` y se cortaba como texto); las fechas se guardaban en UTC (entre las 00:00 y las 02:00 los documentos quedaban
  con el día anterior); guardar un documento sin cliente o con una línea vacía no hacía nada y no avisaba.
- `test_firmados_informes_ui` esperaba 2,5 s fijos tras «Unir»; contra producción no daba tiempo. Ahora espera a que termine.

## Revisión completa 10/10/2026

Nuevas baterías: `npm run test:importes` (importes y reglas fiscales de punta a punta), `npm run test:botones`
(recorre las 21 pantallas y pulsa todos los botones no destructivos buscando errores de JavaScript y peticiones
fallidas) y `npm run test:planos` (presupuesto desde plano con IA real: pieza, mesa de inox y esquema eléctrico;
`SOLO=mesa` para un caso, `VER=1` para ver lo leído).

- **Unitarias:** 57/57 · **Seguridad:** 26/26 · **App + IA:** 19/19 · **Telegram:** 38/38 · **Telegram total:** 31/31
- **Correo:** 4/4 · **Calculadora + marca:** 18/18 · **Interfaz:** 21/21 · **Firmados + informes:** 33/33 · **Logo:** 6/6
- **Fiscal:** 42/42 · **Importes:** 12/12 · **Planos:** 16/16 (gpt-5.4) · **Botones:** 160 pulsados, 0 errores
- Bugs corregidos: IVA 0 % pasaba a 21 % (formulario, edición, PDF, OCR); totales sin redondear y líneas con importe 0;
  gasto dictado solo con el total quedaba con base e IVA a 0; la retención de IRPF de los gastos no se recogía en
  ningún sitio (modelos 111/115 siempre a 0); se podía borrar cualquier factura (huecos en la numeración y número
  reutilizado) y su albarán quedaba «traspasado» para siempre; «Beneficio neto» del Inicio sumaba el IVA y las
  anuladas; numeración por año del reloj del servidor; El Maikel no encontraba artículos del catálogo salvo con la
  frase exacta; presupuesto → factura sin control de duplicados; diálogo de vista previa sin título accesible.
- Pruebas que fallaban por la fecha (escritas en septiembre) o por el aviso de vencidas: corregidas.
- Pregunta-trampa a El Maikel (clientes inexistentes, precios no dados, datos que no hay): no inventa nada.

## Revisión 08/11/2026 (lo que vende la web frente a lo que hace la app)

Novedades: firma del cliente en la pantalla del móvil (PDF del albarán + hoja de conformidad con firma, DNI,
incidencias, hora y huella SHA-256, unido a su albarán/factura y al expediente), «Coste de un trabajo» en la
Calculadora de costes (material + horas + otros + margen, decimales con coma), exportar todos los datos (ZIP con
CSV + JSON, solo propietario/administrador), planes Básico/Profesional/Pro (`empresas.modulos`, `plan_contratado`;
`PLAN_EDITABLE=1` solo en la demo), nombre del asistente (`empresas.asistente_nombre`, migración 11) y aviso de
gastos repetidos (mismo archivo, mismo proveedor y nº, o mismo proveedor, fecha e importe) en web, Telegram y asistente.
El alta manual de gastos pasa por el servidor (antes se guardaba sin numeración G-xx ni auditoría).

`npm run test:novedades` (Chrome, app arrancada): 40/40.

- **Unitarias:** 66/66 · **Seguridad:** 26/26 · **App + IA:** 19/19 · **Importes:** 12/12 (3 seguidas) · **Interfaz:** 21/21
- **Calculadora + marca:** 18/18 · **Firmados + informes:** 33/33 · **Correo:** 4/4 · **Logo:** 6/6 · **Planos (mesa):** 8/8
- **Telegram:** 38/38 · **Telegram total:** 31/31 · **Fiscal:** 38/38 · **Botones:** 155 pulsados, 0 errores
- Pruebas arregladas: usaban «EMPRESA A» (ahora CLIENTE DEMO 1), test_telegram tenía el puerto fijo y test_fiscal
  dependía de la fecha (ahora calcula los plazos con el propio calendario de la app).

## Resultados 30/11/2026 (módulos extra, marca y lo que enseñan los reels)

Revisión de la app frente a lo que se promete en los reels e historias de Instagram, con estos cambios:
- **Módulos extra** (se contratan aparte del plan; el plan ya no los activa ni los quita): Calculadora de costes, Presupuesto desde plano y **Documentos** (nuevo: IndunexIA Documentos dentro del ERP).
- **Documentos**: varias fotos o PDF de proveedor de golpe → lectura con un modelo barato (una llamada por documento, ~0,2 céntimos), cuentas/CIF/repetidos comprobados por el código, facturas y tickets a Gastos sin revisar, archivo por carpetas (tipo/año/trimestre/proveedor), listado CSV y ZIP para la gestoría o directo a una carpeta del PC. También por Telegram (foto con «proveedor» en el pie o /documentos). Cada documento tiene su ficha (`archivo/meta/<id>.json`) y el índice se recompone solo si el almacén lo sirve viejo.
- **Presupuesto desde plano, barato**: una llamada por plano (~7 céntimos), el mismo plano nunca se vuelve a leer (se reutiliza la lectura: 2 s y 0 €), tope de planos al mes por empresa (40 por defecto, en «Mis precios y ajustes») y coste real apuntado con su modelo. También por Telegram (/plano o foto con «plano» en el pie) y en el aviso de las 8:00 («presupuestos mientras duermes»).
- **Aviso diario a las 8:00** de Madrid (cron 07:00 UTC; antes 06:00 = 7:00), con los planos leídos desde ayer y los documentos por revisar.
- **Reclamar pago**: botones «Más cercano», «Más firme», «Más corto» o «con tus palabras» (modelo barato); en Telegram, el asistente reescribe el correo si se le pide.
- **Informes**: mejor mes y mes más flojo.
- **Marca**: colores de transformaconia.com e Instagram (morado #9a1ae6, rosa, índigo y noche), títulos en Poppins, Tuerqui como asistente (botón, cabecera del chat, acceso y menú), firma «IndunexIA Gestión de Transforma con IA». El asistente se llama Tuerqui por defecto.
- **Arreglado**: `actions/plano-ia.ts` reexportaba un tipo (`export type {…}`) en un archivo `'use server'` y la página del plano no cargaba.

| Prueba | Resultado |
|---|---|
| `npm test` (unitarias, + 13 de Documentos) | 104/104 |
| `node scripts/pruebas/test_telegram.js` | 38/38 |
| `node scripts/pruebas/test_telegram_total.js` (números de prueba pasados a 87 para no chocar con ALB-97/FAC-97 de la demo) | 31/31 |
| `node scripts/pruebas/test_modulos_extra.js` (nuevo: /plano, plano reutilizado sin IA, /documentos, factura de proveedor archivada y a Gastos, mismo archivo no se relee) | 11/11 |
| `node scripts/pruebas/test_marca_y_modulos_ui.js` (nuevo, Chrome real: marca, Tuerqui, Documentos en frío con factura y albarán, plano, informes y módulos extra) | 11/11 |
| `node scripts/pruebas/test_app.js` | 19/19 |
| `node scripts/pruebas/test_seguridad.js` | 26/26 |

Coste real de IA medido: documento ≈ 0,002 € (gpt-5.4-mini) · plano nuevo ≈ 0,07 € (gpt-5.4) · plano repetido 0 €.
