# Evolución de Esfera Studio

## 21 de diciembre de 2026 · Eliminación de restricciones visuales heredadas y línea de investigación

Se retiraron las dos restricciones estéticas heredadas del primer prototipo analógico de fondo negro:

- **Pivote exclusivamente lógico:** `src/watchfaces/validate.py` ya no exige píxeles opacos en la coordenada central ni que el `bbox` contenga el eje. Solo verifica que la manecilla tenga contenido visible, que el pivote esté dentro de las dimensiones del recurso y que el radio real de los píxeles visibles (`alpha > 16`) no exceda `max_radius`. Esto admite manecillas con arandela hueca, curvas o separadas del eje.
- **Fondo libre de cualquier color opaco:** se eliminó la exigencia de esquinas y centro negros en `validate.py` y el sobrescrito de píxeles a negro en `src/watchfaces/editor.py` (`quantize_rgba(background, 256)`). Se conservan las validaciones técnicas: dimensiones `410 × 502`, canal alfa opaco en fondo / transparente en tapa, complicaciones y manecillas, límite de 256 colores indexados nativos, límite de ranura (`0xC7000`) y verificación del compilador.

### Perfil experimental de manecillas más anchas (futura línea de investigación)

Las geometrías verificadas en Redmi Watch 5 Lite (perfil `3652`, firmware `5.2.154`) **no se modifican**:

- **Estándar:** horario `20 × 502`, minutero `20 × 502`, segundero `44 × 502`, tapa `20 × 20`.
- **Ancho:** horario `64 × 502`, minutero `80 × 502`, segundero `44 × 502`, tapa `56 × 56`.

Una futura geometría extra-ancha (para manecillas muy curvas, en media luna o arcos grandes que superen `64 / 80 / 44 px` de ancho) queda planteada como línea de investigación y **no** se habilitará hasta contar con:

1. Compilación real con EasyFace 4.51 y verificación `VALIDATION_OK` del BIN generado.
2. Control de memoria y tamaño de ranura (`≤ 0xC7000` bytes) con los recursos indexados sin compresión.
3. Comprobación de giro completo (00:00, 03:15, 06:30, 09:45) sin recortes en los bordes de `410 × 502`.
4. Prueba física en el dispositivo del propietario sin reinicios ni fallos de renderizado (`DEVICE_TESTED`).

## 21 de diciembre de 2026 · Interfaz de edición visual

La rama `feature/editor-visual` adapta el HTML de referencia aportado por el propietario a los componentes React de Esfera Studio. Conserva el servidor local, el espacio de trabajo y la compilación Python. Los SVG de los cuatro fondos proceden del artefacto y se sirven localmente. Inter y JetBrains Mono se incluyen mediante Fontsource. Las licencias se copian al empaquetar Windows. La [guía del editor](../editor/README.md#interfaz-visual) muestra el resultado, los controles y sus límites.

Los proyectos JSON de versión 1 admiten campos opcionales de bloqueo, brillo, tinte y volteo. Los identificadores de las capas adicionales conservan el tipo de decoración original. La carga mantiene las plantillas anteriores y recupera el orden de las decoraciones. En analógico el servidor comprueba identificadores, dimensiones y orden antes de componer el fondo. En digital el editor rasteriza las decoraciones antes de llamar al perfil existente. Las manecillas, los pivotes y las fuentes de datos nativas conservan su función.

### Comprobaciones de integración

1. Ejecutar `npm --prefix editor run build` y `python -m pytest -q -rs`. Pasaron 73 pruebas. Windows omitió la prueba de rutas de Wine.
2. Iniciar `python -m watchfaces.editor --port 8792 --projects-dir out/studio-visual-qa/projects --builds-dir out/studio-visual-qa/builds`. Probar en Chrome un proyecto anterior, Reactor y Núcleo. Se comprobaron el bloqueo, el arrastre, el recorte, las guías, el desplazamiento, la edición de texto, las variantes, la duplicación, el orden, deshacer y rehacer, el guardado, la reapertura y las descargas. Se revisaron ventanas de 1440, 1280, 980 y 390 px de ancho.
3. Exportar desde Chrome con el compilador local. Reactor, Galaxia con texto y Núcleo con texto alcanzaron `VALIDATION_OK`. La autoprueba de la portable en WebView2 completó FPRJ, BIN y el guardado al cerrar. No se instalaron estas esferas en el reloj.

## 21 de diciembre de 2026 · Integración en `main`

Se integraron las mejoras de guardado del editor (`interface_future_editor`, `d867c37`), el perfil Núcleo (`experimental/digital-watchfaces`, `60436a0`) y las ediciones de Windows (`experimental/desktop-pywebview`, `433049b`). La última rama contiene las dos anteriores. Una sola fusión conserva el historial de las tres.

La compilación con `npm --prefix editor run build` terminó correctamente. Con `python -m pytest -q -rs` pasaron 71 pruebas y se omitió la prueba de rutas de Wine en Windows. Núcleo sigue pendiente de prueba física en el reloj.

## 21 de diciembre de 2026 · Aplicación de escritorio

La instalación completa marca los seis componentes y el acceso directo por defecto. Las dos herramientas opcionales de BIN se verifican y se descargan si faltan. La edición portable y la instalada permiten completar la instalación desde Ajustes de escritorio.

La rama `experimental/desktop-pywebview` parte de `60436a0` e incluye Núcleo. La [guía de Windows](editor-desktop.md) explica el empaquetado local con PyInstaller e Inno Setup, las rutas instaladas y portables, la copia inicial de proyectos y el enlace a las herramientas de compilación. El frontend comparte el mismo código con el navegador. El cierre de la ventana espera el autoguardado y permite cancelar ante un conflicto.

## 21 de diciembre de 2026 · Esferas digitales

La rama `experimental/digital-watchfaces` parte de `d867c37`. El botón **Digital** crea una pestaña Núcleo con tres capas. La hora se puede arrastrar y editar en tres estilos. Las horas, los minutos y el separador admiten colores independientes. Se mantienen el flujo analógico y los archivos JSON anteriores.

El perfil digital ya pasó la validación de escritorio con y sin indicadores. Falta la prueba en el reloj. La [guía de Núcleo](editor-digital.md) incluye las vistas previas, los comandos, las fuentes nativas, los resultados y los límites de esta rama.

## Inventario y auditoría inicial

La rama de trabajo parte de `dc983f6`. La primera versión del editor ya tenía tres rutas de salida: JSON editable, ZIP de capas PNG o de FPRJ, y BIN validado. El ZIP de FPRJ contiene recursos y vistas previas; el JSON es el archivo que se reabre en Esfera Studio. La línea base pasó el build de frontend y registró 48 pruebas aprobadas y una omitida.

| Área | Estado al iniciar | Ampliación o trabajo pendiente |
| --- | --- | --- |
| Composición | Capas con IDs fijos, posición, ancho, alto, recorte reversible, rotación y visibilidad. | Modelo compartido mediante `Layer` y `Transform`, con opacidad. Objetos libres, grupos y orden personalizable aún requieren diseño. |
| Dial | Arábiga completa o parcial, ángulo por hora, imágenes por posición, marcas mayores y menores, recorridos circulares, ovalados y cuadrados suaves. | Añadidos estilos globales e individuales, números romanos, conjuntos de imágenes e índices editables. Los desplazamientos por elemento permiten salirse del recorrido global. |
| Tipografía | TTF, OTF, WOFF y WOFF2 incorporados en el proyecto; texto estático y rasterización. | Tipografía por hora y controles de dibujo nuevos. Falta biblioteca independiente de los proyectos y previsualización en catálogo. |
| Manecillas | Tres sprites nativos, PNG propio, escalado por eje, posición, rotación inicial y cruz en el eje común. | Opacidad de edición y PNG, y descripción del eje en Transformar. El validador nativo exige píxeles opacos en el pivote y en la tapa, por lo que FPRJ y BIN requieren 100 % de opacidad de capa en estos recursos. Los pivotes de exportación siguen sujetos a las geometrías verificadas. |
| Panel y edición | Selección individual, visibilidad, arrastre, recorte, estiramiento, deshacer, rehacer y autoguardado local. | Falta bloqueo, selección múltiple, capas libres, alineación automática, agrupación y duplicación. |
| Indicadores | Fecha, día, pasos y kcal con estilo y muestras de escritorio. | Falta personalización independiente del posicionamiento y de los iconos. Batería y nuevas fuentes de datos necesitan evidencia del perfil. |
| Recursos | Variantes de imágenes por capa, fuentes importadas y archivos JSON portables. | IDs estables y referenciación validada; faltan búsqueda, catálogo reutilizable y deduplicación de contenido. |
| Previsualización | Cuatro estados de referencia, control de hora, reproducción, pausa, zoom, límites de montaje y simulación de datos. | Falta hora del sistema, comparación, reproducción acelerada, cuadrícula y ajuste a guías. |
| Dispositivo | Un perfil analógico nativo para el Redmi Watch 5 Lite con dos geometrías validadas en el pipeline. | Las opciones digitales, híbridas y otros adaptadores requieren ensayos específicos. |

## Decisiones y riesgos

- `projectFile.ts` serializa y lee JSON y aplica los valores predeterminados de las capas existentes. La versión 1 admite propiedades opcionales. Los proyectos anteriores pueden abrirse sin migración destructiva. Las referencias rotas o ambiguas se notifican al abrir.
- `editor_workspace.py` concentra el índice y la escritura de documentos. `editor.py` conserva el servidor y las rutas de importación y exportación. Esfera Studio sigue siendo local, sin dependencias nuevas.
- `PropertyFields.tsx` comparte los controles precisos. `NumberingControls.tsx` y `MarkControls.tsx` editan su parte del modelo. `dial.ts` es la ruta de dibujo común para el lienzo y el PNG enviado al compilador.
- El orden de las capas dinámicas y los campos de pivote afectan a la salida nativa. Reordenar objetos estáticos dentro del fondo puede hacerse del lado del editor. Cada control dinámico futuro debe respetar las geometrías y los recursos que realmente admite el dispositivo.
- La compatibilidad visual se comprueba al abrir un JSON anterior, guardar y reabrir uno nuevo y comparar el lienzo con el ZIP de salida. Al probar BIN se conserva el informe de validación local. Una instalación física corresponde al propietario.

## Secuencia de implementación

1. Consolidar persistencia, referencias de recursos y campos compartidos. Comprobar proyectos anteriores, referencias inválidas y transformaciones guardadas.
2. Ampliar números e índices en el renderizador compartido. Comprobar estilos romanos, importación por nombre, edición por posición, restauración, previsualización y exportación. Evaluar otros pivotes con evidencia antes de habilitarlos.
3. Añadir composición estática de objetos libres, capas y agrupaciones. Comprobar que el orden de previsualización coincida con el PNG del fondo y que las manecillas sigan siendo nativas.
4. Incorporar biblioteca, efectos adicionales y portabilidad editable por ZIP con importación segura. Extender complicaciones solo dentro de los widgets confirmados.
5. Validar ejemplos y geometrías digitales e híbridas para el perfil 3652 antes de incorporar los controles. Separar un adaptador nuevo cuando exista un segundo perfil comprobado.

## Historial local

- Persistencia separada del servidor, verificación de referencias, IDs estables, campos compartidos y opacidad rasterizada.
- Numeración global y por hora, asignación por nombres del 1 al 12, e índices con ajustes e imágenes por posición.
- Perfil digital experimental de una pantalla. El modo híbrido sigue pendiente.
