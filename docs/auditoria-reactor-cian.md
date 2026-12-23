# Auditoría de Reactor Cian en Esfera Studio

22 de diciembre de 2026. Rama `feat/native-3652-widgets`, commit `09c6ae0`. Comparación de la aplicación Windows abierta con el PNG original «Reloj mecánico futurista con núcleo cian», el proyecto editable activo y el ZIP FPRJ exportado. Mi Create se contrastó con su código público y su documentación. [Revisión consultada de Mi Create](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06).

## Resultado en el lienzo

| Pieza | Observación | Cambio propuesto |
| --- | --- | --- |
| Núcleo y agujas | Conservan el material, el contraste y la jerarquía del render. El segundero se mueve en la vista. | Usar una comparación con la referencia a la misma hora para revisar escala y giro. |
| Números 3 y 9 | Ambos PNG están presentes. El recorrido redondeado con margen de 49 px los sitúa bajo las cápsulas de pulso y pasos. Las marcas cardinales también se cruzan con el 12 y el 6. | Mover el 3 y el 9 hacia el borde con el X individual que ya existe. Mostrar las cuatro cifras importadas como atajos y advertir de solapes. Permitir posiciones por cifra en el manifiesto para conservar registros de la referencia. |
| Fecha | El render muestra mes abreviado y día en una línea, `MAR 22`. El editor muestra el ejemplo `18 / 12` y `VIE` en líneas separadas. El campo «Etiqueta» del inspector cambia el separador del grupo. | Añadir un selector «Formato» con `DD/MM`, `MM/DD`, `DD/MM/AAAA` y semana opcional. Ofrecer `MES DD` y `DD MES` tras demostrar una lista de meses etiquetados en el reloj. Hacer editables alineación y posición de los campos dentro de la cápsula. |
| Batería, pasos y pulso | El render coloca iconos grandes y cifras con unidades en una composición propia. La esfera usa el estilo estándar de etiqueta con icono y valor debajo. En batería, `%` está en `BAT %`, arriba de `87`. | Ofrecer disposiciones «Valor con unidad» e «Icono sobre valor». Dar control de tamaño y separación para cifras, iconos y unidades, junto a ejemplos de valores máximos. |
| Progreso | El proyecto conserva `progreso_battery.png`, `progreso_heart.png` y `progreso_steps.png`. La capa Progreso está oculta y su lista de widgets está vacía. El FPRJ exportado no contiene `Shape="42"`. | Mostrar las tres texturas sin vincular después de importar. Permitir «Crear arco desde esta textura» o «Asignar a un widget», con elección de métrica y confirmación de posición. |

El ZIP `reactor-cian-746573824.zip` contiene `analog-smoke.fprj`, recursos y vistas de exportación. El CRC es válido. Su XML incluye día, mes, semana, pasos, batería y pulso. El proyecto tiene una sola pantalla. El SHA-256 del BIN descargado corresponde al informe local `VALIDATION_OK`, con `device_tested: false`. La revisión del ZIP de entrada se apoyó en el documento editable que ya estaba abierto. En Descargas, el ZIP con nombre Reactor Cian corresponde a la exportación FPRJ.

## Cambios de interfaz por prioridad

1. **Revisión de importación.** Mostrar una vista de la referencia junto al lienzo a escala de reloj, el nombre del proyecto, los recursos asignados y las piezas pendientes. Dar una acción junto a cada incidencia. Reactor Cian debe mostrar los tres progresos pendientes y permitir abrir directamente los controles del 3 y el 9.
2. **Fecha y datos con formato visible.** Organizar el inspector en «Formato», «Disposición» y «Apariencia». Poner el orden, separador, cero inicial, alineación y unidad junto al valor de muestra. Dejar efectos, restablecer y quitar en sus secciones correspondientes. Añadir ejemplos de fecha y datos que incluyan cambio de mes, 100 % de batería y cinco cifras de pasos.
3. **Tipografía según su función.** En el dial, presentar arábiga, romana IV, romana IIII, imágenes importadas y sin cifras. Mostrar las horas presentes en una cuadrícula y acceder al X/Y y tamaño individual desde ella. En hora digital, ofrecer tipografía del proyecto o un juego de PNG 0–9 junto a los estilos Deportivo, Recto y Siete segmentos. Mantener el alcance actual `HH:MM` de 24 horas hasta verificar otros formatos nativos.
4. **Biblioteca del proyecto.** Buscar por nombre y filtrar por uso. Permitir asignar una textura, marco, icono o juego de cifras ya cargado desde el propio inspector. Mostrar las piezas que todavía no usa ninguna capa.

## Diferencias con Mi Create y con la integración anterior

| Función | Esfera Studio en `09c6ae0` | Trabajo recomendado |
| --- | --- | --- |
| Número digital con fuente de datos y lista de PNG | Los indicadores usan fuentes y estilos del editor. El FPRJ se emite centrado y con espaciado cero. La importación usa alineación y espaciado para calcular la posición y reconstruye el indicador con el estilo de Esfera. | Permitir elegir una lista 0–9 y conservar alineación, espaciado, cantidad de cifras y ceros iniciales en el intercambio. Validar cada opción contra el compilador y su fuente. |
| Lista de imágenes indexada | Ya genera la lista semanal. El importador admite `Shape="31"` para el día semanal. | Añadir un editor de índice, imagen predeterminada y vista por estado. Priorizar meses y conexión Bluetooth. Validar el rango de cada fuente y probar físicamente las nuevas combinaciones antes de ofrecerlas como compatibles. |
| Unidad asociada a un valor | Etiquetas e iconos se posicionan según el estilo del módulo. | Permitir un sufijo o icono alineado al valor. Mi Create previsualiza esto mediante `_ref[...]`. Comprobar el soporte 3652 antes de adoptar esa representación nativa. |
| Arcos, barras y AOD | Ya están integrados en la rama actual. | Mejorar asignación y vista previa. La prioridad en Reactor Cian son las texturas que quedaron sin widget. |
| Copia y biblioteca de widgets | `feat/mi-create` ofrecía «Guardar widget», «Cargar widget», copiar entre pantallas y duplicar tema en el diálogo de intercambio. `09c6ae0` retiró ese diálogo y convirtió los FPRJ a capas nativas. | Recuperar primero copiar entre Activa y AOD y guardar un módulo con sus recursos para reutilizarlo. El historial conserva la referencia en `feat/mi-create` (`7c3a369`). |
| Contenedores, animaciones y disparadores | Mi Create expone contenedores y anima listas en vista previa. El importador nativo actual valida un conjunto acotado de formas y rechaza disparadores de visibilidad. | Dejar estos widgets para después de cifras, fecha e importación. La disponibilidad en Mi Create abarca varios modelos. |

[Propiedades FPRJ de Mi Create](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/fprj/propertiesFprj.json) · [Números digitales](https://ooflet.github.io/docs/widgets/number/) · [Recursos y configuración de widgets](https://ooflet.github.io/docs/quickstart/intro/#adding-and-configuring-widgets) · [Funciones de la versión 1.1](https://github.com/ooflet/Mi-Create/releases/tag/v1.1).

[Importador de paquetes IA](../editor/src/assetPack.ts) · [Importador FPRJ](../editor/src/exchange/layers.ts) · [Controles por cifra](../editor/src/NumberingControls.tsx) · [Generación de indicadores](../src/watchfaces/complications.py).

## Alcance de un cambio en el frontend

- **Progreso y numeración del dial.** Los widgets de progreso que se añaden a mano tienen un ID nuevo. El render y la exportación buscan la textura por ese ID, mientras que Reactor Cian conserva las texturas en `progress-battery`, `progress-heart` y `progress-steps`. Vincular cada recurso con su widget y exponer los X/Y individuales de las cifras se puede resolver en el frontend conservando los datos que recibe el exportador.
- **Fecha numérica y juegos de cifras.** Un selector puede traducir `DD/MM`, `MM/DD` y `DD/MM/AAAA` a módulos nativos independientes. Una comprobación de `read_modules` y `write_widgets` generó los campos `1812`, `1012` y `812` en las posiciones previstas para esas tres variantes. El separador se puede rasterizar en el fondo. El frontend puede entregar el juego personalizado 0–9 en el mismo formato PNG, tamaños y nombres que ya usa para los glifos generados.
- **Propiedades nativas de Mi Create.** El payload actual rechaza alineación, espaciado y ceros iniciales configurables. Esos controles requieren llevar los campos al FPRJ y verificarlos en el BIN. `MES DD` necesita una lista indexada de meses y confirmar cómo devuelve el mes el dispositivo. Una unidad decorativa puede ir en una posición fija desde el frontend. Si debe seguir la última cifra de un valor variable, hay que verificar la opción nativa del perfil. Esta comprobación de formatos numéricos se limitó al XML generado.

## Integración y pruebas del 22 de diciembre

- Se integraron la creación de arcos y barras desde texturas pendientes, los accesos directos a las cifras importadas, tres formatos numéricos de fecha y el indicador en fila con unidad fija. Los juegos `0.png` a `9.png` se pueden cargar por indicador y alternar con la tipografía.
- La validación FPRJ reconstruye y compara los descriptores. Al incluir el año, la generación mantiene el orden canónico de descriptores del 3652. Día, mes y año siguen siendo fuentes del reloj. La composición de la fecha se conserva como grupo en el proyecto editable.
- Chrome con el servidor local verificó persistencia, exportación de `Shape="42"` desde una textura pendiente, posiciones distintas para 3 y 9, los tres formatos con y sin semana y los píxeles del juego de cifras tras exportar. Pasaron 11 pruebas de navegador, 36 pruebas de TypeScript y 191 pruebas de Python. Se omitió la prueba de rutas de Wine en Windows.
- La copia de Reactor Cian se abrió desde el documento guardado, se corrigió en Chrome y llegó a `VALIDATION_OK` con EasyFace 4.51. El mes abreviado, la alineación nativa configurable y el sufijo que sigue a las cifras quedan pendientes de evidencia para el perfil 3652. La prueba física corresponde al propietario.
- La revisión final oculta las cuatro marcas que atravesaban los números cardinales. Se compilaron `DD/MM/AAAA` como comprobación y `DD/MM` en la copia entregada. El BIN final mide 242 348 B, con SHA-256 `6ba1b190849efd416bab7fb0321cd63b5652ede93c0d5fd5c7cb1f74e6e292f8`. El proyecto y la captura están en `out/reactor-cian-integracion/`.
- El instalador y la edición portable se generaron en `out/windows/reactor-cian/`. La autoprueba de la portable con WebView2 y las herramientas vinculadas verificó el inicio, la persistencia, la exportación FPRJ y una compilación `VALIDATION_OK`. Los hashes de ambos paquetes están en `SHA256SUMS.txt`.

## Mes abreviado para el 3652

Después de respaldar la integración anterior en `a6bce58`, se añadieron `MES DD`, `DD MES` y el indicador independiente **Mes abreviado**. El 3652 declara la fuente `1012`. ObsidianChrono y HorizonPulse usan esa fuente con `Shape="31"` e índices `1` a `12`. Esfera Studio genera las doce abreviaturas españolas. El día mantiene la fuente numérica `1812`. [Ejemplo FPRJ fijado en `305ef1d`](https://github.com/small2cats/xiaomi-watchface-toolkit/blob/305ef1dee1a98cd84f2471b4b378aff318636d15/examples/generate_showcase_faces.py#L240-L250).

EasyFace 4.51 escribe los índices como enteros de 32 bits al final del descriptor. Para doce meses, el descriptor ocupa 64 bytes. El verificador compara los índices, las referencias y los recursos decodificados. Chrome exportó los dos órdenes y reabrió el FPRJ. Al reabrirlo, el mes y el día aparecen como indicadores independientes. El grupo editable se conserva mediante `.esfera.json`.

La copia `Reactor-Cian-Mes.esfera.json` utiliza `MES DD` y muestra `DIC 18` en el lienzo. En `out/reactor-cian-mes/`, el BIN `reactor-cian-mes-746581055.bin` obtuvo `VALIDATION_OK` con fecha y los tres arcos de la revisión anterior. Tamaño 235 276 B. SHA-256 `41af100dc4e1cea39a3789d9d863f8005e263748b1f882b724086dcd24ac7e8f`. Núcleo también obtuvo `VALIDATION_OK` con `DD MES` y el día de la semana. Sigue pendiente la prueba física.

El instalador y la edición portable actualizados quedaron en `out/windows/reactor-cian-mes/`. La autoprueba de WebView2 abrió la versión portable y completó las exportaciones FPRJ y BIN con las herramientas vinculadas.
