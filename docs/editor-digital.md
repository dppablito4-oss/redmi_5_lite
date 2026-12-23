# Núcleo · Reloj digital experimental

Rama original `experimental/digital-watchfaces`, creada desde `interface_future_editor` en `d867c37`. Destino Redmi Watch 5 Lite, perfil 3652, lienzo de 410 × 502 px y firmware de referencia 5.2.154. Admite pantalla activa y AOD opcional con calendario. **Validación de escritorio completada. La prueba física está pendiente.**

| Deportivo con indicadores | Siete segmentos sin indicadores |
| --- | --- |
| ![Núcleo con hora blanca y dorada, fecha, pasos y calorías](images/nucleo-digital.png) | ![Núcleo con cifras de siete segmentos](images/nucleo-segmentos.png) |

Las imágenes corresponden a la vista previa de las 10:08:35. El reloj muestra horas y minutos. La fecha y la actividad usan muestras fijas en el editor.

## Cómo editar

1. [Arranca Esfera Studio](../editor/README.md#arranque-en-windows) y pulsa **Nuevo → Digital**. Se crea una pestaña independiente con **Fondo**, **Hora digital** y **Datos**. Puedes seguir editando una esfera analógica en otra pestaña.
2. Selecciona **Hora digital** y arrástrala. Con el lienzo enfocado, las flechas mueven 1 px y Mayús + flecha mueve 10 px. El inspector permite introducir X e Y, ancho por cifra y alto. El ancho total es cuatro veces el de una cifra más 24 px del separador. Cada cifra admite 24–64 px de ancho y 40–132 px de alto. El editor limita el conjunto al lienzo. Comprueba que tu posición no tape los indicadores.
3. Elige **Deportivo**, **Recto** o **Siete segmentos**. Ajusta por separado los colores de horas, minutos y separador. Usa el control de hora para comprobar, por ejemplo, 00:00, 10:24 y 23:59.
4. En **Datos**, activa o apaga el conjunto de fecha, día de la semana, pasos y kcal. Puedes elegir fuente, colores, recuadros y bisel. Las posiciones se conservan respecto del perfil de indicadores existente. El fondo admite imágenes alternativas mediante el selector de recursos.
5. **Guardar copia** descarga el JSON editable con el fondo incluido. **Abrir** recupera ese archivo. El autoguardado usa el espacio local de pestañas. El formato sigue en versión 1 y el lector distingue el perfil por la capa `digital`. Reabre proyectos digitales en una versión del editor que incluya este módulo.
6. **Exportar** ofrece PNG, FPRJ y BIN. El ZIP de PNG incluye el fondo, los 20 glifos de hora y minuto y el separador, incluso si ocultas la hora. Si los indicadores están activos, incluye sus glifos y paneles separados. FPRJ y BIN requieren la hora y el fondo visibles. Asigna un ID de nueve dígitos distinto por variante que quieras conservar en el reloj.

## Implementación y evidencia

- `editor/src/digital.ts` prepara el fondo original generado para esta plantilla (`editor/src/assets/nucleo.png`) y dibuja las cifras en lienzos transparentes. La referencia visual se usó para la paleta y la composición. El emblema es una gema. Los datos y la hora se generan aparte. El navegador reutiliza los mismos glifos para la composición y la exportación.
- `src/watchfaces/digital.py` arma y valida el XML y recompone las cuatro vistas previas desde PNG. El [ejemplo digital de Xiaomi Watchface Toolkit para 3652](https://github.com/small2cats/xiaomi-watchface-toolkit/blob/305ef1dee1a98cd84f2471b4b378aff318636d15/examples/generate_showcase_faces.py#L240-L253) documenta los widgets numéricos de forma 32, dos cifras, alineación izquierda, espaciado cero y ceros iniciales. El toolkit se usa bajo GPL-3.0. El [registro de herramientas](toolchain-lock.md) identifica las revisiones, licencias y hashes de EasyFace 4.51 y del toolkit.
- Las horas usan `0811` y los minutos `1011`. Cada lista tiene diez PNG y repite el cero en la posición adicional. El separador es una imagen de forma 30. El perfil usa listas distintas para poder colorear cada parte. No hay agujas ni pivotes. En las cifras de hora, el ancho es el de un glifo. En los indicadores con alineación centrada, EasyFace usa el punto medio del ancho total.
- `src/watchfaces/complications.py` aporta las fuentes nativas de calendario y actividad. Las etiquetas, recuadros y biseles se rasterizan en el fondo. La pantalla activa incluye indicadores como batería y pulso. En AOD puedes añadir día del mes `1812`, mes numérico o abreviado `1012`, día semanal `2012` y año `0812`. [Herramientas del perfil 3652](mi-create.md).
- `src/watchfaces/editor.py` recibe los PNG y llama a `build_native` en `native.py`. EasyFace puede mezclar formatos de imagen al compilar. El flujo digital recodifica los recursos desde sus PNG con el códec `4c182000` del toolkit. Comprueba cada imagen decodificada, el ID, título, posiciones, listas, fuentes y referencias. Compara los descriptores de las secciones 0 y 7 con el resultado original del compilador. El límite del BIN es 815 104 bytes. La miniatura de 244 × 298 comienza con 32 colores y baja la paleta si supera 65 536 bytes.

## Reproducir en Windows

Desde la raíz, con las [dependencias del editor](../editor/README.md) y las herramientas externas fijadas. Guarda el ZIP de **Proyecto FPRJ** como `out/nucleo.zip`. Usa carpetas de destino nuevas para cada ejecución.

```powershell
npm.cmd --prefix editor run build
.\.venv\Scripts\python.exe -m pytest -q -rs
Expand-Archive -LiteralPath out/nucleo.zip -DestinationPath out/nucleo-fprj
$python = ".\.venv\Scripts\python.exe"
$toolkit = "external/xiaomi-watchface-toolkit"
& $python -m watchfaces check out/nucleo-fprj/digital.fprj
& $python -m watchfaces digital out/nucleo-fprj/digital.fprj --compiler-dir external/easyface-4.51 --toolkit $toolkit --out out/nucleo-build
& $python -m watchfaces verify out/nucleo-build/digital.bin out/nucleo-build/project/digital.fprj --toolkit $toolkit
Get-Content out/nucleo-build/validation.json
```

El ZIP contiene `digital.fprj`, `images/` y `previews/`. Para verificar cualquier variante usa la copia de `project/` del build, que contiene la paleta elegida. Los informes y el BIN del editor quedan en `out/editor-builds/digital-<id>-<sufijo>/build/` por defecto. Ahí se conservan `compiled/compiler.log`, `compiled/build.json`, el archivo intermedio `.face`, el proyecto, `digital.bin` y `validation.json`. Los binarios y registros locales quedan fuera de Git. Sin herramientas válidas se pueden preparar PNG y FPRJ. La compilación queda bloqueada.

## Comprobaciones del 21 de diciembre de 2026

El build de TypeScript y Vite terminó correctamente. Pytest registró 60 pruebas aprobadas y una omitida por ser específica de rutas de Wine. En `tests/test_digital.py` se cubren fuentes nativas, ceros iniciales, vistas alteradas, límites de tamaño y posición, glifos ausentes, visibilidad y ausencia de compilador.

En Chrome 159.0.8154.108 se probaron la creación junto a Orbita, el cambio de hora, los tres estilos, el arrastre, las flechas, deshacer y rehacer, el guardado, la recarga, la apertura del JSON, el bisel, el regreso a la pestaña analógica y las descargas PNG, FPRJ y BIN. Las pruebas usaron un directorio de proyectos aislado.

| Variante | ID | Bytes | SHA-256 del BIN |
| --- | --- | ---: | --- |
| Nucleo 1, deportivo con datos | `746048892` | 313 500 | `7fe22922251bd4ee310321e84ac114ff3b7bde659a22939511f76b027f330828` |
| Nucleo Mini, siete segmentos sin datos | `746006138` | 311 396 | `d9bfe5ad02e0fe41daf5b19c08764b3de21faea0b156768f6cccf847e34e8a13` |

Las cuatro vistas de referencia pasaron `PREVIEW_OK`. El FPRJ pasó `PROJECT_OK`, EasyFace produjo el intermedio de compilación (`BUILD_OK`) y ambos BIN alcanzaron `VALIDATION_OK`. Al recompilar el ZIP de Nucleo 1 por CLI se obtuvo el mismo SHA-256 que en Chrome. Los resultados dependen del arte, la versión del navegador y las fuentes disponibles.

Los informes mantienen `device_tested: false`. Antes de una prueba física, confirmar modelo y firmware. Tras una instalación autorizada, el propietario debe comprobar el cambio de minuto y de hora, los ceros iniciales, la fecha, la actividad, el encendido tras reposo y la estabilidad. Solo el propietario puede confirmar `DEVICE_TESTED`.
