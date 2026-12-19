# Abismo Carmesí

Esfera de tentáculos para Redmi Watch 5 Lite, perfil 3652 y firmware probado 5.2.154. Usa el ID `745600206` y se muestra como **Abismo Carmesi** en Gadgetbridge. [BIN de instalación](../../bins/abismo-carmesi/abismo-carmesi-v5.2.154.bin) · [Manifiesto de prueba](../../bins/abismo-carmesi/manifiesto.json).

![Abismo Carmesí a las 10:08:35](../../bins/abismo-carmesi/vista-previa.png)

## Stranger Abyss · revisión de Abismo Carmesí

Una esfera original para fans del terror sobrenatural ochentero de *Stranger Things*. Conserva el bosque, la tormenta y los tentáculos de `fondo-maestro.png`. Los doce números se centran por su contorno en dos óvalos cercanos. El 12, 3, 6 y 9 tienen mayor tamaño y contraste.

El horario es un tentáculo ancho de color vino con ventosas. El minutero tiene una cresta malva acanalada. El segundero es un filamento carmesí con la punta bifurcada. Sus tres PNG conservan los pivotes nativos y el largo de las agujas deja libre el anillo de números durante el giro.

Gadgetbridge la identifica como **Stranger Abyss**, con el ID `745600209`. El BIN verificado mide 249 948 bytes y tiene SHA-256 `9d170e42c5b22ed3b36d12a64843696a9656cb4b0678a7182d16f7f4edf8d5eb`. **Estado:** `DEVICE_TESTED` (prueba física confirmada por el propietario en firmware 5.2.154). [BIN de instalación](../../bins/stranger-abyss/stranger-abyss-v5.2.154.bin) · [Manifiesto de prueba](../../bins/stranger-abyss/manifiesto.json).

![Stranger Abyss a las 10:08:35](../../bins/stranger-abyss/vista-previa.png)

```powershell
$output = 'out/stranger-abyss-v5.2.154'
$assets = 'out/stranger-abyss-v5.2.154-png'
python faces/abismo-carmesi/generate_art.py faces/abismo-carmesi/fondo-maestro.png --stranger-abyss --font C:/Windows/Fonts/georgiab.ttf --out $assets
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --id 745600209 --title 'Stranger Abyss' --images $assets --thumbnail-colors 72 --out $output
watchfaces check "$output/project/analog-smoke.fprj"
Move-Item -LiteralPath "$output/analog-smoke-native.bin" -Destination "$output/stranger-abyss-v5.2.154.bin"
watchfaces verify "$output/stranger-abyss-v5.2.154.bin" "$output/project/analog-smoke.fprj" --toolkit external/xiaomi-watchface-toolkit
```

## Diseño

- El fondo ilustra un bosque oscuro entre relámpagos rojos, con tentáculos en los bordes. El centro a media luz deja espacio para leer las agujas. Los doce números serif y las marcas del dial se dibujan sobre el fondo como una sola capa estática de 410 × 502 px.
- Las agujas con forma de tentáculo son tres imágenes independientes. Se distinguen por su longitud, curvatura y brillo. Comparten el eje (205, 251) y conservan las dimensiones y los pivotes de Analog Smoke Native. El reloj mueve cada aguja con su fuente de hora, minuto o segundo.
- EasyFace compila cinco capas y tres rotaciones. El empaquetador conserva los descriptores binarios del perfil probado, usa paleta BGRA sin compresión para las agujas y compresión por franjas para el fondo y la tapa. La miniatura usa `4c182000` a 244 × 298. [Arquitectura de la base nativa](../../docs/native-5.2.154.md#miniarquitectura).

## Prueba en el reloj

El 18 de diciembre de 2026, Gadgetbridge completó la instalación. El propietario confirmó que la esfera se veía bien, que el segundero avanzaba y que la pantalla despertaba sin reiniciar. A los 60 segundos del inicio de la instalación, Gadgetbridge todavía mostraba el reloj conectado y la esfera en su lista. El BIN probado tiene SHA-256 `1c0fa4a3c355cbd94b0e50de8785c30e231e9d18d9366eb71b2581d3e5cfee38`.

## Archivos

- `fondo-maestro.png` es la ilustración original generada con la herramienta integrada de imágenes. `generate_art.py` compone el dial y dibuja las agujas y la tapa por separado.
- La compilación genera el FPRJ, los PNG y el informe de validación en el directorio de salida. Abre el FPRJ en EasyFace conservando la carpeta `images/` a su lado.
- El [catálogo de BIN](../../bins/README.md) publica el archivo de instalación, la vista previa y el manifiesto de cada esfera probada.

## Reproducir el BIN

Usa Python 3.12, EasyFace 4.51 y la revisión fijada del toolkit. Ejecuta los comandos desde la raíz del repositorio. El generador lee Georgia desde la carpeta de fuentes de Windows. [Configuración de las herramientas](../../README.md#compilación-y-validación-para-52154).

```powershell
python faces/abismo-carmesi/generate_art.py faces/abismo-carmesi/fondo-maestro.png --font C:/Windows/Fonts/georgia.ttf --out out/abismo-png
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --id 745600206 --title 'Abismo Carmesi' --images out/abismo-png --out out/abismo-carmesi
watchfaces verify out/abismo-carmesi/analog-smoke-native.bin out/abismo-carmesi/project/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

El [BIN de distribución](../../bins/abismo-carmesi/abismo-carmesi-v5.2.154.bin) contiene el resultado exacto que se instaló en el reloj.

## Stranger Abyss Info v2 con agujas biomecánicas

El horario imita un cuerno segmentado de color vino, el minutero se ramifica como una raíz y el segundero es un relámpago rojo con halo. [El generador de Pillow](generate_biomechanical_hands.py) escribe solo `hour.png`, `minute.png` y `second.png`. Los tres PNG son RGBA, apuntan a las 12 y giran en torno al centro de pantalla (205, 251).

| Recurso | Lienzo | Pivote local |
|---|---:|---:|
| Horario | 20 × 502 px | (10, 251) |
| Minutero | 20 × 502 px | (10, 251) |
| Segundero | 44 × 502 px | (22, 251) |

La variante toma como base Stranger Abyss Info v2 con dial rectangular, agujas largas e ID `745600210`. Conserva el fondo con sus cifras y paneles, la tapa del eje y los glifos dinámicos de fecha, día, pasos y kcal. El FPRJ es idéntico al de la base y los valores siguen dibujándose encima de las agujas. El compilador actualiza la miniatura con las agujas nuevas.

```powershell
$assets = 'out/stranger-abyss-info-biomecanica-png'
$output = 'out/stranger-abyss-info-biomecanica'
python faces/abismo-carmesi/generate_art.py faces/abismo-carmesi/fondo-maestro.png --stranger-abyss --rectangular --long-hands --font C:/Windows/Fonts/georgiab.ttf --out $assets
python faces/abismo-carmesi/generate_biomechanical_hands.py --out $assets
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --id 745600210 --title 'Stranger Abyss Info' --images $assets --thumbnail-colors 64 --complications --data-above-hands --out $output
watchfaces check "$output/project/analog-smoke.fprj"
watchfaces verify "$output/analog-smoke-native.bin" "$output/project/analog-smoke.fprj" --toolkit external/xiaomi-watchface-toolkit
```

La compilación obtuvo estado `VALIDATION_OK` para Redmi Watch 5 Lite, perfil 3652 y firmware 5.2.154. En el barrido de escritorio a intervalos de 1°, el límite superior de superficie de cada panel cubierta por las agujas con alfa de al menos 128 fue del 10,2 % (fecha y día), 8,6 % (pasos) y 8,5 % (kcal). La medición suma la cobertura máxima individual de cada aguja.

**Prueba física en 5.2.154 (`DEVICE_TESTED`).** Tras activar temporalmente Forja de Guerra Info, Gadgetbridge retiró el Stranger Abyss Info anterior e instaló el BIN de agujas biomecánicas. El reloj siguió conectado. El propietario confirmó que el segundero rojo avanzaba y que la pantalla despertaba sin reiniciar. El SHA-256 del BIN probado es `844e4294e29f2647da7ca86ee29bcaa6d5674578d7956c06c645ff960a92f8e7`.

### Revisión de mayor volumen

El [generador de la revisión](generate_wide_biomechanical_hands.py) escribe cuatro PNG RGBA. El horario tiene un cuerno segmentado de 120 px, con 38 px en la sección más gruesa y 7 px a 5 px del extremo afilado. El minutero mide 168 px, afina el tallo de 18 a 5 px y lleva seis brotes de 17 a 24 px hacia los lados. El segundero mide 185 px y combina un trazo de 4 px con un halo de 4 px por lado. Sus quiebres llegan a 12 px a cada lado del eje. El núcleo mide 56 × 56 px y se ubica en (177, 223).

| Aguja | Lienzo | Pivote local |
|---|---:|---:|
| Horario | 64 × 502 px | (32, 251) |
| Minutero | 80 × 502 px | (40, 251) |
| Segundero | 44 × 502 px | (22, 251) |

El eje de pantalla sigue en (205, 251). EasyFace genera los descriptores con los pivotes locales de los lienzos ampliados. La validación comprueba la posición global de cada eje y decodifica las tres agujas indexadas sin compresión para compararlas píxel por píxel con los PNG. Se conservan el fondo, los números y los indicadores, con los valores dinámicos encima de las agujas.

Usa los recursos de Stranger Abyss Info v2 generados con `--stranger-abyss --rectangular --long-hands` como en el ejemplo anterior. Sustituye el paso de las agujas por el nuevo generador y añade `--wide-hands` a la compilación.

```powershell
$output = 'out/stranger-abyss-info-biomecanica-xl'
python faces/abismo-carmesi/generate_wide_biomechanical_hands.py --out $assets
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --id 745600210 --title 'Stranger Abyss Info' --images $assets --thumbnail-colors 64 --complications --data-above-hands --wide-hands --out $output
watchfaces check "$output/project/analog-smoke.fprj"
watchfaces verify "$output/analog-smoke-native.bin" "$output/project/analog-smoke.fprj" --toolkit external/xiaomi-watchface-toolkit
```

La revisión obtuvo `VALIDATION_OK` en escritorio para el perfil 3652. En el barrido de 1° no hubo recortes. El SHA-256 es `77b280491fc181a034047e1ab86aca15eadc606cc0afa25f69a025c90ea8fe2c`.

**Prueba física en 5.2.154 (`DEVICE_TESTED`).** El 18 de diciembre de 2026, Gadgetbridge retiró la revisión anterior del mismo ID e instaló el BIN XL. El reloj siguió conectado. El propietario comprobó el avance del segundero y confirmó que la pantalla despertaba sin reiniciar. [BIN probado](../../bins/stranger-abyss-info-xl/stranger-abyss-info-v2-biomecanica-xl-v5.2.154.bin) · [Manifiesto de prueba](../../bins/stranger-abyss-info-xl/manifiesto.json).

## Instrucción usada para el fondo artístico

```text
Use case: stylized-concept. Generate an original full-bleed portrait 4:5 raster background plate for a tiny wearable watch dial. Dark fantasy forest in heavy black shadows, a gorge with a crimson electrical storm, a scarlet lightning fork prominent in the upper-left and upper-middle, fine sparks, and sculptural ribbed obsidian-and-burgundy tentacles curling along the left and right edges and across the low foreground. A close dark texture with a few controlled glossy red highlights, not a broad landscape. Color palette almost black, plum-black, deep oxblood, with localized vivid crimson and narrow orange-white lightning. Quiet near-black central area so moving hands will remain highly legible, dark number areas around an inset oval. Tiny distant tree silhouettes and atmospheric red mist make depth, detailed cinematic concept art with controlled lighting. Fill the complete canvas, no physical watch, no bezel, no strap, no dial outline, NO text, NO digits, NO tick marks, NO hands, NO pointers, NO central medallion or logo. The whole image is only the environment as a flat front-facing background.
```
