# Esferas rectangulares con fecha y actividad

En el catálogo de Mi Fitness del Redmi Watch 5 Lite, **Twinkle** muestra tres números en la parte superior, columnas laterales y la fecha y el día bajo el 12. **Driver** combina agujas analógicas con fecha, día, pasos y calorías. **Rhythm** muestra pasos y calorías en indicadores separados y **Week view** destaca el día de la semana. Los valores de las miniaturas del catálogo son ilustrativos. [Catálogo oficial de Mi Fitness](https://www.mi.com/cl/support/faq/details/KA-901416/)

Las revisiones conservan el arte propio y los pivotes (205, 251). El perímetro de números y marcas sigue la geometría rectangular redondeada de 410 × 502 px. Los valores de actividad se sitúan por debajo del recorrido de las agujas. La fecha y el día de la semana quedan encima del eje. Las vistas de escritorio usan el ejemplo 18/12, viernes, 6421 pasos y 318 kcal.

## Campos nativos

| Campo | Fuente en EasyFace | Widget del FPRJ |
| --- | --- | --- |
| Día del mes | `1812` | `32`, dos cifras |
| Mes | `1012` | `32`, dos cifras |
| Día de la semana | `2012` | `31`, siete imágenes, empezando por domingo |
| Pasos | `821` | `32`, hasta cinco cifras |
| Calorías activas | `823` | `32`, hasta cinco cifras |

Los campos se cotejaron con `DeviceInfo.db` de EasyFace 4.51 y con los ejemplos de perfil 3652 **DOTs** y **Minimal**. Se compiló una prueba con los cinco widgets y el conjunto de agujas. El compilador guarda la posición horizontal de los contadores centrados como el punto medio del widget. El verificador comprueba las fuentes, las posiciones, las referencias a las listas, los píxeles de los glifos y la geometría nativa de las agujas. [Registro de herramientas](toolchain-lock.md) · [Proyectos de ejemplo en la revisión fijada](https://github.com/m0tral/MiWatchLuaWatchfaces/tree/5af6e14ea92830a394c88dc04f76ceef697a6ded/_NonLuaModels/RedmiWatch5_Lite)

## Compilación

Usa [las herramientas fijadas en el README](../README.md#compilación-y-validación-para-52154). Las cuatro variantes tienen IDs distintos de las esferas ya publicadas.

| Salida bajo `out/esferas-info/` | Generador bajo `faces/` | Fuente de Windows | Opciones adicionales | ID | Título |
| --- | --- | --- | --- | --- | --- |
| `stranger-abyss` | `abismo-carmesi` | `georgiab.ttf` | `--stranger-abyss` | `745600210` | Stranger Abyss Info |
| `forja-de-guerra` | `forja-de-guerra` | `constanb.ttf` | | `745600211` | Forja de Guerra Info |
| `royal-flush` | `royal-flush` | `constanb.ttf` | | `745600212` | Royal Flush Info |
| `abismo-carmesi` | `abismo-carmesi` | `georgia.ttf` | | `745600213` | Abismo Carmesi Info |

Ejemplo para Stranger Abyss desde la raíz del repositorio.

```powershell
$assets = 'out/esferas-info/stranger-abyss-png'
$output = 'out/esferas-info/stranger-abyss'
python faces/abismo-carmesi/generate_art.py faces/abismo-carmesi/fondo-maestro.png --stranger-abyss --rectangular --font C:/Windows/Fonts/georgiab.ttf --out $assets
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --complications --id 745600210 --title 'Stranger Abyss Info' --images $assets --thumbnail-colors 64 --out $output
watchfaces check "$output/project/analog-smoke.fprj"
Move-Item -LiteralPath "$output/analog-smoke-native.bin" -Destination "$output/stranger-abyss-info-v5.2.154.bin"
watchfaces verify "$output/stranger-abyss-info-v5.2.154.bin" "$output/project/analog-smoke.fprj" --toolkit external/xiaomi-watchface-toolkit
```

Cada salida contiene las cuatro vistas, el FPRJ, el registro de EasyFace y `validation.json` con el SHA-256 y el tamaño. La validación de escritorio comprueba la estructura y los recursos. La actualización de los valores en el reloj forma parte de la prueba física del propietario.

## Revisión de agujas largas

Stranger Abyss Info, Forja de Guerra Info y Royal Flush Info tienen una revisión con un horario nominal de 116 px, un minutero de 171 px y un segundero de 180 px, medidos desde el eje hasta la punta. El minutero mide el 95 % del segundero. La punta del segundero se acerca a las marcas laterales. En la parte superior e inferior queda más margen por la forma rectangular de la pantalla y el radio constante de giro.

Los valores de fecha, día y actividad se dibujan sobre las agujas en esta revisión para que se puedan leer cuando una aguja pasa por el recuadro. Los tres BIN corregidos usan el mismo ID que su edición Info y llevan el sufijo `-info-v2-v5.2.154.bin` para distinguirlos en Descargas.

Para reproducir esta revisión, usa los mismos nombres, IDs, fuentes y fondos de la tabla. Añade `--long-hands` al generador, `--data-above-hands` a `watchfaces native` y sustituye `out/esferas-info/` por `out/esferas-info-v2/` en las rutas de salida. Al renombrar y verificar el BIN generado, usa el sufijo de la revisión.

**Stranger Abyss Info XL** conserva el ID `745600210` y el orden de capas de Info v2. Usa una variante nativa con lienzos de agujas de 64, 80 y 44 px de ancho y un núcleo de 56 px. Gadgetbridge completó la instalación y el propietario confirmó que el segundero avanzaba y la pantalla despertaba sin reiniciar en firmware 5.2.154. [BIN y manifiesto](../bins/README.md) · [Generación y medidas](../faces/abismo-carmesi/README.md#revisión-de-mayor-volumen).
