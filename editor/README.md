# Esfera Studio

[Arcos, barras, AOD e importación FPRJ 3652 (inspirado en Mi Create)](../docs/mi-create.md) · [Créditos y licencias](../THIRD_PARTY_NOTICES.md)

Para crear o usar el **instalador y el portable para Windows**, consulta la [guía de escritorio](../docs/editor-desktop.md). Las rutas `out/editor-projects/` y `out/editor-builds/` descritas aquí corresponden al servidor de desarrollo.

> [!NOTE]
> **Editor visual local.** Esfera Studio forma parte del repositorio junto al flujo CLI en Python. Opera solo en `127.0.0.1`, guarda pestañas en `out/editor-projects/` y usa el pipeline local real `build_native` (EasyFace 4.51 + toolkit fijado) para generar `PROJECT_OK` (FPRJ) o `VALIDATION_OK` (`.bin`, logs y `validation.json` en `out/editor-builds/`). La instalación en el reloj y `DEVICE_TESTED` siguen bajo control del propietario; ver [AGENTS.md](../AGENTS.md).

Editor visual local para el Redmi Watch 5 Lite. El lienzo permite diseñar capas analógicas, añadir indicadores nativos de fecha y actividad, preparar un FPRJ o compilar un `.bin` validado con el mismo pipeline Python del repositorio.

## Arranque en Windows

Desde la raíz, con Python 3.12 y Node.js 22.12 o posterior:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
npm.cmd --prefix editor ci
npm.cmd --prefix editor run build
.\.venv\Scripts\python.exe -m watchfaces.editor
```

Abre **http://127.0.0.1:8765/**. Si el puerto está ocupado, añade `--port 8766` al último comando.

## Interfaz visual

![Esfera Studio con la plantilla Reactor y sus controles de capa](../docs/images/editor-visual.png)

La primera sesión sin proyectos abiertos empieza con **Reactor**. Si ya tienes documentos, el editor restaura las pestañas y el proyecto activo. Usa **Nuevo → Reactor** para ver la plantilla de referencia en otra pestaña. **Nuevo** también ofrece **En blanco**, **Plantilla Órbita** y **Digital**.

- **Recursos** en el panel izquierdo ofrece cuatro fondos y tres estilos de manecillas. **Administrar variantes** abre las imágenes de la capa seleccionada. Las agujas del estilo Reactor utilizan el perfil ancho y pivotes nativos.
- **Capas** permite bloquear, ocultar y arrastrar las decoraciones para cambiar su orden. **T** añade un texto editable. **Ctrl+D** duplica una decoración y **Supr** elimina una capa adicional. Se admiten hasta 32 capas adicionales dentro del límite de tamaño del proyecto. Las capas base se pueden ocultar. El orden de las piezas nativas permanece fijo.
- **V** selecciona, **C** recorta imágenes, **H** activa la mano y **Espacio** permite desplazar el lienzo temporalmente. **R** alterna reglas y ajuste a bordes y centros. **Alt** evita el ajuste durante el arrastre. El botón de ayuda del pie muestra los demás atajos.
- **D** activa la capa de datos compatible. Fecha, día, pasos y calorías son valores de ejemplo en el editor y proceden del reloj en el BIN. Puedes añadir batería, pulso y otros módulos del perfil 3652. **Hora digital** selecciona el reloj digital o crea una pestaña Núcleo.
- **Transformar** ofrece alineación, escala, rotación, opacidad, contraste, saturación y brillo. El inspector de las agujas y la tapa permite cambiar su tinte. Abre **Precisión exacta** para escribir coordenadas, cambiar la proporción y definir los márgenes de recorte.
- **Vista previa → Descargar PNG** guarda una composición de 410 × 502 px a la hora indicada, sin guías ni carcasa. **Exportar** conserva las opciones de capas PNG, FPRJ y BIN. Las decoraciones adicionales del perfil digital se integran en el fondo al exportar. El archivo JSON conserva sus capas editables.

## En el lienzo

- **Nuevo → Digital** abre [Núcleo](../docs/editor-digital.md) en otra pestaña. Selecciona **Hora digital** para ajustar las cifras, mover la hora y elegir colores. **Datos** controla la fecha y la actividad. Este perfil experimental tiene validación de escritorio y está pendiente de prueba física.

- **Capas** muestra el arte activo de cada recurso. En **Recursos**, añade varios PNG, JPEG o WebP a la capa y alterna con sus miniaturas. Las variantes de capa completa recuerdan su transformación durante la sesión. El editor prepara una copia de hasta 2048 px por lado.
- El recuadro luminoso identifica la capa, el indicador, el número o la marca seleccionada. Desaparece en **Vista previa** y queda fuera de las exportaciones. Los controles **Contorno** y **Resplandor** sí modifican el arte. Están en **Transformar** y **Recursos**, así como en el panel de cada grupo de marcas, índice o número.
- **Mover y seleccionar** muestra la imagen completa en transparencia mientras la capa elegida está activa. Arrástrala para moverla o usa las flechas con el lienzo enfocado. Gira con el tirador superior. **Recortar** permite mover las esquinas o escribir los márgenes en **Transformar**. **Quitar recorte** restaura la imagen completa. **Estirar** cambia el ancho y alto arrastrando las esquinas desde el centro. En **Transformar** puedes escribir medidas exactas o usar **Estirar al área**.
- **Transformar** distingue el tamaño del arte y el del recurso. En las agujas y la tapa puedes definir el área del recurso en píxeles, hasta el tamaño del lienzo. Para alinear una aguja, elige `00:00:00`, usa arte transparente y coloca la base sobre la cruz del pivote.
- **Vista previa** oculta los tiradores. **Marco** alterna la carcasa simulada. **Enfocar lienzo** oculta los paneles para ampliar el espacio de trabajo.
- **Hora de vista previa** permite escribir una hora, saltar a los cinco momentos de referencia o usar la hora actual. La reproducción admite 1×, 10× y 60×.
- **Zoom** va de 25 a 400 %. Pulsa el porcentaje para abrir el deslizador. También puedes usar los botones o **Ctrl** (o Alt) con la rueda del ratón. **Ajustar lienzo** vuelve al zoom automático.
- **Deshacer / Rehacer** (`Ctrl+Z` / `Ctrl+Y`) permite revertir hasta 40 pasos de edición por pestaña.
- **Pestañas y lienzo desde cero:** la barra superior permite trabajar con varias esferas a la vez (estilo pestañas de Excel/PDF), renombrar con doble clic, conservar los proyectos cerrados en **Reabrir…** y crear pestañas nuevas con **Nuevo → En blanco** (fondo negro puro y agujas mínimas), **Plantilla Órbita** o **Reactor**.
- **Autoguardado local:** cada pestaña se guarda automáticamente como `.esfera.json` en `out/editor-projects/` (configurable con `--projects-dir`) para evitar el límite de 5 MB de `localStorage` y recuperar todo al cerrar y volver a abrir el editor. **Abrir** carga un `.esfera.json` en una pestaña nueva y **Guardar copia** descarga una copia de respaldo.
- El pie de página y el diálogo de exportación muestran el porcentaje de **Negro puro** (`#000000`) de la esfera para controlar el consumo AMOLED. Al compilar un `.bin`, la paleta de la miniatura se reduce automáticamente si supera el límite de 65 KB.

## Números, letras y marcas

- En **Números → Dial**, elige arábiga, romana, romana relojera con `IIII` o sin números. Usa **Solo 12, 3, 6 y 9** para un dial parcial o cambia el texto de horas concretas para mezclar sistemas.
- Despliega **Números** y selecciona del 1 al 12 para editar su contenido, imagen, posición y apariencia. **Aplicar apariencia a los 12** copia la tipografía, el color y los efectos del número seleccionado, incluido el contorno y el aura, y conserva el contenido y la posición de cada uno.
- Los botones del inspector abren directamente una cifra importada. Si el dial usa texto, los botones llevan al 12, 3, 6 y 9. Cada cifra tiene X, Y y tamaño propios.
- **Importar imágenes del 1 al 12** asigna nombres como `1.png`, `04.png` o `hora-12.png` a sus posiciones. Puedes cargar un conjunto parcial. La importación respeta el límite normal del editor de 2048 px por lado y conserva la proporción y transparencia. En **Recursos** puedes asignar o cambiar una imagen individual.
- Despliega **Números → Marcas** y selecciona **Marcas de segundos** o **Marcas cada 5 minutos**. Ambos grupos aceptan su propia imagen, tamaño y apariencia. **Ajuste por índice** edita una sola marca dentro del grupo. En **Marcas → Dial**, elige la cantidad total de posiciones y qué grupos se muestran.
- En **Transformar**, **Opacidad de la capa** se aplica a su PNG. En las manecillas, la cruz del pivote marca el eje nativo; X e Y mueven el arte respecto a ese punto. Para FPRJ o BIN, las manecillas y la tapa deben conservar el 100 % de opacidad. Su opacidad de edición sí se conserva en el ZIP de capas PNG.

- **Números** genera las 12 horas, o solo 12, 3, 6 y 9. En **Recursos** puedes importar imágenes para cada número o usar una imagen para toda la capa. Los números generados admiten un ángulo individual.
- **Textos → +** añade un texto independiente al proyecto. Abre cada texto para cambiar el contenido, la fuente o la distribución y usa **Transformar** para colocarlo. Los textos admiten imágenes por letra y quedan editables en `.esfera.json`. El FPRJ y el BIN reciben los textos y las marcas ya dibujados en el fondo. La cantidad de textos depende del límite de tamaño del proyecto, sin un máximo fijo por cantidad.
- **Marcas** genera las divisiones del dial con colores, anchos y largos independientes para la marca de hora y la menor. Puedes elegir imágenes distintas para ambos tipos desde **Recursos**.
- **Distribución** permite usar una forma circular, ovalada, cuadrada suave o adaptada al borde del 5 Lite, con sus radios y un ángulo inicial. El ángulo de cada posición se mide desde las 12 en sentido horario. Los controles X e Y desplazan el conjunto.

## Paquetes de IA y datos editables

- Abre o arrastra un ZIP con los [nombres de la skill](../skills/watchface-asset-extraction/SKILL.md). La aplicación crea otra pestaña. Admite paquetes parciales y un manifiesto opcional para distribuir módulos.
- Pulsa **D** o selecciona **Datos** y usa **Añadir indicador**. Despliega **Datos** para ver los indicadores activos. Cada uno tiene su propio panel para ajustar la posición y el estilo o quitarlo. Puedes volver a añadir un indicador y recuperar sus ajustes. Los datos compatibles siguen siendo dinámicos al exportar.
- Abre un indicador individual para ajustar cantidad de cifras, alineación, separación, giro, opacidad y ceros iniciales. Los meses abreviados y días semanales admiten juegos PNG propios.
- **Guardar widget** y **Cargar widget** reutilizan configuraciones y recursos de indicadores, arcos y barras. En un proyecto digital con AOD puedes copiar los widgets de calendario entre pantallas. [Cobertura y límites del perfil 3652](../docs/mi-create.md).
- En **Fecha y día → Formato de fecha**, elige `DD/MM`, `MM/DD`, `DD/MM/AAAA`, `MES DD` o `DD MES` en una fila. Puedes mostrar debajo el día de la semana y cambiar el separador de los formatos numéricos. El mes abreviado usa etiquetas en español. Las copias `.esfera.json` guardan el formato editable. También puedes añadir **Mes abreviado** como indicador independiente.
- En **Cifras del indicador**, carga diez imágenes llamadas `0.png` a `9.png`. Se aplican como glifos dinámicos de ese indicador. Puedes volver a Tipografía sin perder el juego de imágenes. En la disposición de una fila, la unidad se sitúa junto al ancho reservado para las cifras.
- **Progreso → Texturas sin asignar** muestra las imágenes de progreso que llegaron sin widget. Usa **+ Arco** o **+ Barra** junto a cada textura y ajusta la fuente de datos y la geometría.
- **Borde del 5 Lite** adapta el recorrido de las marcas. En **Transformar** puedes regular contorno, aura y color del efecto.
- Consulta el [catálogo de fuentes, ejemplos y límites](../docs/paquetes-y-modulos-3652.md). Estrés es experimental. Distancia y temperatura se limitan a vista previa y PNG.

## Exportación

El diálogo **Exportar** ofrece tres formatos:

- **BIN para reloj (`.bin`)**: compila con EasyFace 4.51 y valida el resultado mediante `build_native` (`VALIDATION_OK`). Guarda los artefactos de compilación, logs y `validation.json` en `out/editor-builds/`. Si faltan EasyFace 4.51 o el toolkit fijado, la opción aparece deshabilitada y el servidor responde `503`.
- **Proyecto FPRJ (`.zip`)**: incorpora los recursos nativos optimizados y las cuatro vistas previas (`PROJECT_OK`).
- **Capas PNG (`.zip`)**: conserva las ocho capas y sus dimensiones de edición.

El ID numérico de 9 dígitos se actualiza automáticamente a partir del nombre de la esfera (y también puedes editarlo manualmente; al borrarlo vuelve al valor automático). Las marcas, números y letras visibles se rasterizan sobre el fondo. Las manecillas se mantienen independientes y el reloj las mueve.

El servidor acepta las opciones opcionales `--compiler-dir` (por defecto `external/easyface-4.51`), `--toolkit` (por defecto `external/xiaomi-watchface-toolkit`), `--builds-dir` (por defecto `out/editor-builds`) y `--projects-dir` (por defecto `out/editor-projects`).

El diálogo de exportación muestra las medidas de cada perfil (estándar o ancho), tomadas de `src/watchfaces/assets.py`. El FPRJ y el BIN centran el recurso sin redimensionar el arte y rechazan los píxeles visibles que no caben en el perfil elegido. Si necesitas conservar otras dimensiones, usa Capas PNG. La geometría ancha se apoya en la variante ya probada con el perfil 3652 y firmware 5.2.154. Las nuevas esferas requieren su propia validación y prueba en reloj.

Para compilar un FPRJ descargado por separado, extrae el ZIP y pasa la carpeta `images` al [flujo nativo](../docs/native-5.2.154.md) con el ID, título y perfil del proyecto. Usa `--wide-hands` solo para el perfil ancho:

```powershell
.\.venv\Scripts\watchfaces.exe native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --images out/esfera-746000001/images --id 746000001 --title Orbita --wide-hands --out out/orbita-bin
```

Las pestañas, bibliotecas, fuentes utilizadas y ajustes se autoguardan localmente en `out/editor-projects/` (fuera de Git). El pie del editor muestra cuánto ocupa el archivo editable. El límite de **32 MiB** se aplica al archivo completo, incluidas las variantes y las fuentes utilizadas. Desde **Recursos** puedes eliminar una variante importada y deshacer la eliminación.

El archivo local `.workspace.lock` coordina las escrituras de los servidores que comparten la misma carpeta. Se mantiene en disco aunque cierres la aplicación.

Si otra ventana guarda cambios en el mismo proyecto, el editor conserva tus cambios en la pestaña. **Guardar como copia** guarda esos cambios en otra pestaña y, solo si se guardan correctamente, vuelve a cargar el original desde el disco. **Recargar versión guardada** carga los cambios que están en disco y descarta los pendientes de esa pestaña.

Cada exportación BIN tiene su propia carpeta bajo `out/editor-builds/` con el binario, los logs y `validation.json`. Los ZIP y BIN exportados contienen los recursos renderizados.

## Pruebas del editor

Usa Python 3.12 con el entorno virtual activado y Node.js 24. Desde la raíz del repositorio ejecuta los siguientes comandos.

```sh
python -m pip install -r requirements-dev.txt
python -m pip install --no-deps -e .
python -m pytest -q -rs
cd editor
npm ci --ignore-scripts
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Si ya tienes Chromium, puedes definir `CHROMIUM_PATH` con la ruta del ejecutable y omitir la descarga. Playwright inicia el servidor local en un puerto libre para cada prueba y aísla los proyectos en `editor/test-results/`. Comprueba la reapertura, los conflictos entre ventanas y la exportación FPRJ sin compilador.

GitHub Actions ejecuta estas comprobaciones al subir cambios o abrir una solicitud de integración. Las pruebas de compilación BIN se omiten sin las [herramientas locales fijadas](../docs/toolchain-lock.md). En Linux, configura también `WATCHFACES_WINE` y `WATCHFACES_LAUNCHER` con las rutas de Wine y de `InvokeCompiler.exe`.
