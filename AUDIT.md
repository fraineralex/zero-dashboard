# Auditoría funcional del canvas ERP — 25 septiembre 2026

## Seguimiento de producción — 29 septiembre 2026

Se reprodujo la consulta original: “grafico de tarta que distribuya las
categorias de gastos e nominas. sario, comisiones, horas extra, impuestos,
etc”. La captura inicial mostraba únicamente cinco categorías de gastos. En
la versión actual, la comprobación de producción por API y navegador mostró
un gráfico circular con diez porciones: cinco de gastos y cinco de nómina,
más una tabla de respaldo con módulo, base, importe y porcentaje para cada
rubro. El total visible reconcilia con las diez filas.

La regresión completa de producción quedó en 25/25 escenarios. Durante ella
se detectó y corrigió un límite de los tickets POS simulados: cerca de la
medianoche de Santo Domingo, los registros recientes podían caer en el día
anterior y dejar vacía la consulta de “hoy”. Se añadió una prueba controlada
a las 00:02; las pruebas locales terminaron en 336/336 y el build pasó.

En una pasada posterior, la variante “Quiero una tarta por rubro que reparta
el gasto corriente y el pago de personal de este mes” falló en producción con
“Falta información”. Se amplió la detección de sinónimos para costos de
personal y gastos corrientes, se agregó el caso a la regresión, y tras el
despliegue la batería quedó en 26/26; la suite local quedó en 337/337.

La siguiente pasada adversarial encontró dos fallos de flexión singular:
“costo laboral” y “gasto operacional” se rechazaban aunque sus plurales sí
estaban contemplados. Se corrigieron los patrones y se incorporaron ambas
variantes. Tras desplegar, las 28 evaluaciones de producción pasaron y la
suite local quedó en 339/339.

La siguiente evaluación comprobó “Qué porcentaje de mis costos mensuales se va en nómina y qué porcentaje en gastos operativos? Muéstralo como gráfico de tarta”. La expresión “costos mensuales ... y ...” se interpretaba erróneamente como una evolución de varios meses y rechazaba el gráfico por falta de datos alineados. Se acotó la detección de evolución mensual a señales explícitas de serie temporal y se añadió una composición de dos porciones para las participaciones de nómina y gastos operativos. La regresión específica pasó en producción; la batería completa quedó en 29/29 y la suite local en 341/341.

Una prueba exploratoria adicional encontró que “ordenado de mayor a menor” podía interpretarse como ascendente porque el clasificador priorizaba la palabra “menor”. Además, para “margen bruto por producto” el modelo podía inventar un límite de 10 filas aunque el usuario no lo pidiera. Se priorizaron las frases completas de dirección, se fijó el máximo visible de 30 productos cuando no se solicita una cantidad y se conserva el límite numérico explícito cuando sí lo hay. El evaluador confirma orden descendente y los 12 productos del catálogo demo; la batería completa quedó en 30/30, las pruebas locales en 346/346 y el build pasó.

Una prueba exploratoria de “tabla con salario base, comisiones y horas extra por departamento” devolvió falta de información aunque el catálogo demo contiene esos componentes. Se añadió un plan determinista de tabla con una medida filtrada por rubro y una fila por departamento; se amplió el límite de medidas a cinco para incluir además TSS e INFOTEP. La tabla divulga que los valores por departamento son asignaciones simuladas, no costos reales por centro contable. La suma de cada columna se contrasta contra el ledger de componentes y la suma de las cinco reconcilia con el costo empresarial de nómina; la evaluación de producción verifica los cinco importes por rubro y el total de RD$775,420. Ambas variantes pasaron en producción y la batería completa quedó en 32/32, con 349/349 pruebas locales y build exitoso.

Una nueva solicitud, “Tabla de ventas de punto de venta por caja registradora este mes”, expuso que el esquema conocía `register`, pero el parser no reconocía esa identidad como dimensión pedida y la gramática priorizaba barras sobre la palabra explícita “tabla”. Se añadió el alias semántico de caja registradora, se compone el plan sobre tickets POS del período solicitado y se da precedencia a tablas/listas explícitas frente al gráfico predeterminado de una agrupación. La evaluación comprueba en la respuesta de producción que las tres cajas estén identificadas, que septiembre se conserve y que los importes concilien. La prueba visual del canvas confirmó título, período, nombres de caja, importes y total. Suite local: 350/350; batería de producción: 33/33; build exitoso.

Una variante lingüística del mismo análisis pidió la composición “en anillo” de gastos operativos y costo de nómina, por rubro. El parser reconocía solo términos como tarta/pie/donut, y la UI de la tarjeta circular dibujaba una pie sólida sin respetar la geometría donut. Se centralizaron los sinónimos de vistas circulares, se añadió `chartStyle=donut` al contrato validado de los planes de un módulo y multi-módulo, y se representó el orificio central con Recharts. También se corrigió el singular/plural de “pastel(es)” y se reconoce “nómina por rubro” como desglose de componentes. Producción verificada por API y navegador: diez categorías identificadas, porcentajes conciliados y donut visible. Suite local: 355/355; producción: 34/34; TypeScript, ESLint y build exitosos.

Al probar una tarta por caja registradora y método de pago, la semántica del plan y el canvas sí conservaban ambas dimensiones, pero los doce tickets demo asignaban caja, cajera y medio de pago con el mismo índice. Cada caja quedaba artificialmente asociada a un único método, haciendo inútil el porcentaje solicitado aunque la suma diera 100 %. Se desacoplaron las dimensiones de la muestra con una rotación determinista. En producción, cada una de las tres cajas muestra una tarta con tres métodos; la tabla contiene nueve combinaciones, los porcentajes suman 100 % por caja y cada gráfico concilia con sus filas. Verificación visual en navegador y batería completa: 35/35; suite local: 356/356; TypeScript, ESLint y build exitosos.

La reproducción de seguimiento volvió a confirmar en producción la solicitud original de tarta mixta de gastos y componentes de nómina (1/1 escenario). Una consulta distinta de tendencia mensual de pagos patronales TSS e INFOTEP falló: se confundían pagos con devengo y el planificador descartaba el cruce fecha-mes más tipo de impuesto. Se restringió esa solicitud al ledger de pagos, se añadió una composición determinista con dos líneas mensuales y tabla de 24 pagos, y se amplió la agrupación temporal para fuentes con fechas diarias. La evaluación de producción verificó la tendencia y la tarta original; la revisión visual encontró “type” sin traducir, que se cambió a “tipo de impuesto”. El navegador confirma el título localizado, 12 puntos mensuales, ambas series y registros detallados. Se añadió además una paráfrasis adversarial del objetivo inicial (“egresos”, “planilla”, “gráfico de pastel” y partes porcentuales): producción muestra los diez rubros, una tabla auditable, 100 % de participación y RD$924,420 conciliados. Batería completa de producción: 37/37; suite local: 358/358; TypeScript, ESLint y build exitosos.

La siguiente consulta, “Tabla dinámica de órdenes de compra de este mes, proveedores como filas y estado de la orden como columnas, usando el importe”, evidenció que la selección de fuente era ambigua y que las dimensiones escritas como filas/columnas no entraban al plan determinista. Se añadió la extracción de ambos ejes, prioridad para órdenes de compra y composición matricial sin depender del modelo. El plan ahora mantiene proveedor en filas, estado en columnas, importe y período actual; también conserva la granularidad diaria solicitada en matrices temporales y valida la equivalencia de ejes transpuestos sin exigir títulos idénticos. Pruebas locales: 360/360; ESLint, TypeScript y build: correctos. La evaluación enfocada de API pasó 1/1 y el navegador mostró 12 proveedores identificados, cuatro estados y totales por fila y columna. La batería local amplia pasó 32/38: sus seis fallos corresponden a rutas Luna/Jev que el entorno declara sin credenciales del AI Gateway, por lo que no se consideran evidencia de regresión ni de éxito. Desplegado en producción zero-dashboard-m1cm y validada la batería completa: 38/38; la inspección del despliegue lo confirma Ready y no reportó logs de error en la última hora.

La batería adversarial posterior reprodujo tres fallos nuevos. “Productos que necesitan reposición” devolvía el catálogo completo y no calculaba la brecha al mínimo; ahora solo lista SKUs bajo mínimo e incluye `mínimo − disponible`. “Notas de crédito … que sigue sin consumirse, ordenado de mayor a menor” no entraba a la gramática composicional, podía medir lo aplicado y el modelo reducía el límite a una fila; ahora agrupa por cliente, usa el remanente, ordena antes de limitar y conserva hasta 30 clientes salvo que se pida un top-N. “Ausencias y tardanzas …” terminaba en una explicación genérica tras el rechazo del plan; ahora una regla de disponibilidad de fuente se ejecuta antes del modelo y aclara que no se puede inferir una ausencia de un día sin marcación, indicando que hace falta el calendario laboral o el módulo de ausencias. La interacción de ausencias también se verificó en navegador.

Despliegue final `dpl_DegSm1dmtevZbAWqy74MCnRZKrQy` quedó Ready bajo `https://zero-dashboard-m1cm.vercel.app/`. La batería completa del endpoint de producción pasó **41/41**, incluyendo los tres casos adversariales y el gráfico original combinado de gastos y componentes de nómina. La verificación local terminó en 363/363 pruebas; ESLint, TypeScript y build pasaron. La consulta de logs de error del despliegue en la última hora no encontró registros.

La siguiente variación probó si el rechazo de ausencias sobrevivía a sinónimos: “tasa de ausentismo por departamento”, “inasistencias por empleado” y “faltas injustificadas del personal”. Se agregó una detección compartida para clasificar estas preguntas en asistencia y evitar que el modelo elija otra fuente. Las tasas no se calculan sin jornadas u horas programadas como denominador. El nuevo despliegue `dpl_EnToGkgxDtrMcLxAC5zrg395ao4u` quedó Ready; producción pasó **42/42**, incluida la variante nueva. La comprobación manual en navegador mostró la explicación de calendario y denominador. Suite local: 366/366; ESLint, TypeScript y build pasaron; no se encontraron logs de error en la última hora.

Esto verifica los fallos observados, no cobertura universal. Siguen vigentes
los límites de los puntos 1–6 siguientes, en especial que no hay una conexión
real a Odoo ni almacenamiento compartido de recetas.

## Objetivo y método

Se contrastó la pregunta con el origen, el período, los filtros, la medida,
la visualización y los registros de respaldo. Se ejecutaron 90 pruebas de
Vitest, build y lint; se enviaron consultas al `/api/compose` local y se
inspeccionaron las vistas en navegador de escritorio y móvil (390 × 844).
Una respuesta HTTP 200 no cuenta como éxito si devuelve una vista distinta a
la solicitada.
La pasada automática de accesibilidad no encontró infracciones confirmadas;
el contraste de texto dentro de gráficos SVG quedó como revisión manual
pendiente porque el analizador no pudo determinar su fondo.

## Resultado de la segunda pasada

| Solicitud | Resultado comprobado |
| --- | --- |
| 10 clientes que más facturaron este mes | 10 clientes identificables ordenados por suma de facturas emitidas; gráfico de barras y tabla, no MRR. |
| Clientes que más facturaron hoy | Solo facturas de hoy, con nombre e importe; sin sustituir otro día. |
| Crecimiento de nómina respecto al mes anterior | Fórmula, porcentaje, importes de ambos meses y dos registros de respaldo. |
| Notas de crédito emitidas y consumidas este mes | Emitido, aplicado y disponible reconciliados, con detalle por nota. |
| Cuentas por cobrar / facturas de proveedor pendientes | Se excluyen facturas pagadas; el importe usa solo documentos abiertos. |
| Facturas vencidas | Se exige estado abierto y vencimiento anterior a hoy; si la muestra no contiene registros, se indica explícitamente. |
| Cuentas por cobrar vs cuentas por pagar | Gráfico conjunto de saldos abiertos y tabla que define cada base; no se confunde con cobros o pagos. |
| Gastos por categoría | Origen ERP demo en RD$, agrupado por categoría, sin cifras SaaS en USD. |
| POS de ayer | Solo tickets de ayer; si no existen, se muestra ausencia del período. |
| Productos sin stock por almacén / tardanzas por departamento | Conteo virtual tras filtrar registros; dimensión y gráfico solicitados. |
| Nómina bruta por departamento | Suma de bruto por departamento en gráfico de barras y tabla de respaldo, no lista genérica de empleados. |
| Torta del porcentaje de nómina por departamento, incluso con errores de escritura | Gráfico de cuatro porciones, importes brutos y porcentajes por departamento que suman 100 %; también se comprobó la variante de nómina neta en pruebas. |
| Facturas pagadas por cliente en tarta | Solo estado Pagada, agrupación por cliente y componente circular. |

## Seguimiento de producción — 29 de septiembre de 2026

Una regresión de consulta mostró que “Lista cada factura de proveedor que está vencida, con su fecha de vencimiento, monto y días de atraso” podía terminar como una lista genérica de facturas recientes. El parser ahora filtra facturas abiertas con vencimiento anterior a la fecha de corte, conserva todas las coincidencias cuando no se pide un top-N, calcula días de atraso por documento y ordena por mayor antigüedad. La validación de fidelidad rechaza una respuesta sin esos filtros o columna.

El cambio se publicó en `dpl_4zrGD7ZLVHzRF85vocK4cfJP4t3p` desde commit `4345e56`. Producción pasó **43/43** evaluaciones, incluida la solicitud objetivo del gráfico circular combinado de gastos y componentes de nómina y su paráfrasis; la suite local pasó **367/367**, y ESLint, TypeScript y el build de Vercel completaron correctamente. En navegador se verificaron cuatro facturas vencidas abiertas con proveedor, monto, fecha y días de atraso; también se comprobó el gráfico circular con diez categorías identificables, tabla auditable y total conciliado de RD$924,420. No se encontraron errores de runtime en los logs consultados durante la última hora.

Esta verificación confirma el conjunto actual, no el universo ilimitado de preguntas. Los datos continúan siendo simulados; siguen abiertos los límites de conexión real a Odoo, cobertura de campos/módulos y generación fuera del catálogo declarativo descritos arriba.

Una prueba exploratoria de “unidades vendidas frente a utilidad por producto en dispersión, con tabla” se rechazó en la UI de producción aunque el catálogo soportaba ambos componentes. El contrato de rentabilidad podía convertir “margen” en un porcentaje, descartar el eje de unidades, conservar una fuente/agrupación sugerida por el modelo y tratar la tabla de respaldo como visualización primaria. Se ajustó la resolución para usar líneas de venta con costo histórico, fijar producto como identidad cuando se pide ese nivel, mantener cantidad y utilidad bruta como ejes separados, dar prioridad al gráfico explícito y exigir la tabla adicional cuando se solicita. No se permite inferir el margen neto ni inventar componentes.

El despliegue `dpl_35SrbVJw3zy3QZRZheQaG8wEaYdU` quedó Ready. Producción pasó **44/44** evaluaciones, incluidas las 43 anteriores y la nueva dispersión; la suite local pasó **368/368**, y ESLint, TypeScript y build pasaron. La UI mostró 12 productos identificados, unidades en X, utilidad bruta en RD$ en Y y la tabla de respaldo. Los logs de error consultados para la última hora no mostraron eventos.

Para no pagar la latencia del modelo en esta pregunta inequívoca, se añadió una ruta rápida determinista que reutiliza el mismo plan validado, catálogo y renderer. Solo se activa si la solicitud nombra unidades, utilidad monetaria, producto y dispersión; las ambigüedades y otros ejes continúan por planificación semántica. En `dpl_2mGgUeAtqncofPq834eg9wJXTEUN`, las 44 evaluaciones volvieron a pasar y la ruta reportó `erp-data-contract`. La inspección del navegador midió 113 ms al primer spec y 149 ms total, con los mismos 12 productos y la tabla. Suite local: 368/368; lint sin advertencias, TypeScript y build correctos; sin errores de runtime en la hora consultada.

El flujo ERP nuevo usa `BusinessPlan`: campos autorizados, filtros tipados,
período, agrupación, medida, límite y tipo de vista. El servidor ejecuta el
plan sobre un proveedor de solo lectura, genera componentes declarativos
controlados y compara la salida con los registros. Luna puede generar un plan
si no existe uno preparado; Jev evalúa en paralelo si puede reutilizar una
receta. Ninguno ejecuta JSX, SQL ni llamadas arbitrarias al ERP generadas por
el modelo. Las preguntas ERP no cubiertas dejan de caer en un dashboard SaaS
genérico: sin un plan válido o sin el modelo configurado se explica el límite.

## Hallazgos todavía abiertos

1. **No hay Odoo conectado.** Todos los importes indicados como demo son
   simulados. Para contestar cualquier pregunta del negocio hacen falta
   adaptadores autenticados y limitados por empresa para los modelos de Odoo,
   además de definiciones acordadas de devengo, cobro, saldo, impuestos y
   moneda. No se puede verificar cobertura universal con esta muestra.
2. **No existe memoria compartida durable de recetas.** El registro actual
   vive en el código. Jev puede detectar un hueco, pero una receta nueva no
   se guarda ni se reutiliza entre usuarios. Requiere base de datos,
   versionado, aislamiento por empresa, revisión y migración de esquemas.
3. **La generación visual está acotada al catálogo.** Luna genera planes y
   composiciones declarativas; no crea componentes React nuevos en producción.
   Para capacidades no representables hay que ampliar el catálogo seguro o
   diseñar un formato declarativo de interacciones con validación y sandbox.
4. **No hay sesión/autorización ni persistencia segura del canvas.** La
   historia se pierde al recargar. Guardar datos contables en `localStorage`
   sería una mala solución para una integración real; debe persistirse en el
   servidor bajo identidad, permisos y empresa.
5. **Períodos y consultas complejas:** los flujos heredados aún tienen
   muestras fijas de septiembre de 2026. Uniones arbitrarias, series mensuales
   de módulos que solo tienen registros de un mes y preguntas de pagos sin
   fecha de pago verificable se rechazan en vez de inventarse. Hay que ampliar
   cobertura de eventos y un motor de relaciones/medidas tipadas.
6. **Operación:** el límite por minuto es local al proceso, no distribuido;
   falta telemetría de fidelidad por consulta, evaluación contra un conjunto
   amplio de preguntas reales y pruebas del camino Luna/Jev con credenciales
   del entorno desplegado. El reconocimiento de voz se configuró en `es-DO`,
   pero depende del navegador y no se verificó con audio humano.

## Criterio para la siguiente fase

Antes de prometer “cualquier pregunta”, conectar un entorno Odoo de prueba,
definir los permisos y el diccionario semántico, registrar trazas sin datos
sensibles, y evaluar un conjunto representativo de preguntas con validación
humana. La aceptación debe medir exactitud de datos **y** forma solicitada,
no solo que se haya renderizado una tarjeta o un gráfico.
