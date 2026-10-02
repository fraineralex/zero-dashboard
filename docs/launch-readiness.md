# Zero Dash: preparación del lanzamiento del MVP

Auditoría del 1 de octubre de 2026. Versión revisada: https://jevdash.vercel.app/.
El producto es una demostración con datos de una empresa ficticia dominicana, sin integración real con Odoo.

## La idea que merece mostrarse

Un contable o dueño de negocio describe la información que necesita y el mismo lienzo se reorganiza para mostrársela. El momento memorable es ver una petición hablada convertirse en una visualización útil. La publicación debería abrir con ese resultado y explicar la arquitectura después.

Posicionamiento: «Zero Dash. Un dashboard sin dashboard». La primera entrada no muestra métricas: pregunta qué quieres ver hoy.

## Evidencia de la versión publicada

| Petición probada en el navegador | Resultado observado | Observación |
| --- | --- | --- |
| Gráfico de tarta con el porcentaje de nómina por departamento | Tarta, cuatro departamentos identificados, importes y porcentajes | La base es nómina bruta de empleados de muestra sin período asignado; la UI lo explica. |
| Porcentaje de crecimiento de nómina del mes anterior respecto al mes actual | Variación +0.91%, octubre y septiembre con la misma definición de costo | Incluye fórmula y dos importes de respaldo. |
| Gráfico mostrando nómina vs compras vs ventas | Tres barras con importes y detalle de las bases de cálculo | El título decía octubre, pero el control de período mostraba septiembre. Corregido localmente: ya no se inventa una fecha cuando falta periodLabel. |

La inspección de texto incluía valores adicionales asociados a los gráficos. No se confirmó un total incorrecto visible; no debe presentarse como un bug contable sin reproducirlo visualmente.

## Prioridades antes de compartir el enlace

| Prioridad | Falta o mejora | Por qué importa | Estado |
| --- | --- | --- | --- |
| P0 | Unificar marca, título de la pestaña y nombre en el artículo | Nombre definitivo: Zero Dash. | Implementado localmente; el usuario cambiará la URL. |
| P0 | Unificar idioma del flujo principal | Entrada, Views, Undo, Reset y estados de composición están en inglés, mientras los datos y casos están en español. | Pendiente. |
| P0 | Probar voz española con micrófono real en navegador y dispositivo de la presentación | La disponibilidad y precisión dependen del servicio de voz del navegador. | Flujo simulado verificado; audio real pendiente. |
| P0 | Una historia de demo con datos coherentes, fechas estables y resultados comprobados | Hoy, este mes y la fecha del sistema cambian. El overview de octubre observado tenía un solo punto temporal. Conviene un reloj de demo explícito y suficientes registros para mostrar evolución. | Pendiente; se corrigió el período fijo incorrecto. |
| P0 | Estados de fallo que expliquen el dato o la precisión que falta y permitan reformular | Una tarjeta genérica de indisponibilidad rompe la demostración. Mostrar limitación concreta, período y alternativa pertinente. | Requiere auditoría más amplia con preguntas libres. |
| P1 | Primera experiencia guiada en una frase y tres preguntas útiles | Alguien que llega desde una red debería entender qué hacer inmediatamente. | Implementada: lienzo vacío, pregunta central, texto/voz y tres transformaciones. |
| P1 | Guardar y compartir un lienzo mediante enlace reproducible | El resultado compartido puede traer nuevos usuarios. El store actual mantiene el lienzo y su historial en memoria. | Pendiente. |
| P1 | Exportar una captura limpia y resultado tabular | Permite compartir la visualización. | PNG a doble resolución y PDF mediante impresión del navegador; filas visibles, no CSV. |
| P1 | Metadata social: imagen Open Graph, título y descripción específicos | Permite reconocer el producto al compartir el enlace. | Marca, metadata e imagen Open Graph implementadas localmente. |
| P1 | Capturar interés: lista de espera o contacto para pilotos | La publicación necesita un siguiente paso para convertir atención en conversaciones con empresas. | Pendiente; no se creó ni conectó un servicio externo. |
| P2 | Medir inicio, consulta, éxito, fallo y uso de voz sin guardar audio | Permite saber si los visitantes entienden la idea y dónde se atascan. | Pendiente. |

## Modo voz implementado localmente

- Círculo con apariencia propia que reacciona a la amplitud del micrófono; panel compacto visible junto al dashboard.
- Sesión persistente en español: escucha, ejecuta la frase reconocida al terminar y vuelve a escuchar.
- Envía la petición directamente con source=voice; no rellena ni envía el textbox.
- La energía del micrófono, el silencio y los resultados provisionales no disparan llamadas de composición.
- Se descartan frases de relleno, resultados de baja confianza y peticiones demasiado largas. Se permiten peticiones breves como «inventario» o «nómina».
- Escape y Terminar descartan una petición todavía pendiente, liberan el micrófono y eliminan timers. Cambiar a una pestaña oculta termina la sesión.
- El medidor de amplitud es local y la app no guarda ni sube grabaciones. El reconocimiento SpeechRecognition puede usar un servicio remoto del navegador.
- La supresión de ruido ayuda, pero no distingue de forma garantizada al usuario de una conversación o televisión de fondo. No prometer «cero activaciones accidentales».
- Verificado en navegador con reconocimiento simulado: frase final = una llamada, textbox vacío, dashboard actualizado, regreso a escucha, provisional = cero llamadas, relleno = cero llamadas, baja confianza = cero llamadas, cierre antes del envío = cero llamadas, permiso denegado = error legible. Layout revisado en claro, oscuro y 390×844 sin desborde horizontal.

Referencia de compatibilidad y reconocimiento remoto: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition

## Guion cerrado de vídeo: 39 segundos

| Tiempo | Acción | Resultado que debe verse |
| --- | --- | --- |
| 00–05 | Inicio vacío. Texto: «Un dashboard sin dashboard». | Zero Dash pregunta qué quieres ver hoy. |
| 05–14 | Voz: «Muéstrame un gráfico de anillo del costo de nómina de este mes por departamento». | Cuatro departamentos, porcentajes y total conciliado con el costo de nómina del mes. |
| 14–24 | Texto: «Gráfico mostrando nómina vs compras vs ventas». | Tres barras distintas, mismo mes y moneda, con bases de cálculo identificadas. |
| 24–34 | Voz: «Muéstrame los 5 clientes que más facturaron este mes con nombres y montos». | Ranking de cinco clientes identificables y facturación exacta del período. |
| 34–39 | Exportar PNG y cierre «¿Qué quieres ver hoy?». | Lienzo compartible y marca Zero Dash; añadir la URL definitiva al editar el vídeo. |

Estas tres transformaciones se resuelven con planes de datos reutilizables, no respuestas prefabricadas con números incrustados. Las pruebas de showcase verifican ambos orígenes (texto y voz), el período, la forma solicitada, nombres, cantidades y conciliación contra los registros de muestra. No requieren llamadas a un modelo para estos casos preparados. Las demás consultas mantienen el flujo semántico existente.

Grabar únicamente después de probar esas frases con el micrófono real. Pueden mostrarse pausas reales o cortes claramente editoriales; no presentar cortes como tiempos de respuesta medidos. Usar subtítulos y que la vista conserve los nombres y números legibles en móvil.

## Estructura del blog

Título: «Construí un dashboard que cambia cuando le haces una pregunta».

Abrir con el vídeo o GIF. Contar el problema: cada área necesita vistas distintas y pequeños cambios suelen depender de alguien que programe o configure reportes. Mostrar las tres consultas anteriores y explicar por qué el resultado responde a la pregunta.

Después explicar el recorrido: petición → plan de datos → consulta sobre datos de muestra → validación de fidelidad → composición de componentes. Explicar la ventaja de reutilizar vistas y generar nuevas composiciones dentro de un sistema visual consistente.

Cerrar con lo que falta para producción: conexión real, permisos por empresa y usuario, trazabilidad, precisión de las métricas y cobertura de preguntas. Invitar a dueños de negocios y contables a proponer una pregunta o conversar sobre un piloto.

No afirmar que ya se conecta a Odoo, que genera cualquier componente arbitrario ni que responde el 100% de las preguntas. Mostrarlo como el MVP que permite experimentar la idea.

## Texto inicial para redes

«Construí un dashboard que cambia cuando le haces una pregunta.

En esta demo puedo pedir por voz una distribución de nómina, comparar compras y ventas o ver la variación mensual, y la misma pantalla se reorganiza para responder.

Usa datos de una empresa ficticia. Lo estoy preparando para validar la idea con contables y dueños de negocios.

¿Qué pregunta le harías a los datos de tu empresa?»

Adjuntar el vídeo y el enlace. Priorizar respuestas concretas de posibles usuarios sobre una promesa de viralidad.

## Cierre de esta iteración

Los cambios de voz, marca, inicio vacío, exportación y showcase están en local. No se publicó contenido ni se ejecutó un despliegue. La revisión valida estos casos, no una cobertura universal de preguntas empresariales.

La suite completa ejecutada el 1 de octubre inicialmente mostró 387 aprobadas y 31 fallidas. Una expectativa antigua rechazaba precisamente la tarta mensual ahora soportada y se actualizó para verificar el plan correcto. Las otras fallas incluyen expectativas fijas de septiembre, ventanas temporales y contratos de consultas fuera del showcase; no declarar la suite completa verde. La voz con micrófono físico sigue requiriendo una prueba en el equipo y navegador de grabación.
