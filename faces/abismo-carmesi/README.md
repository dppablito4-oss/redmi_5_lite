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

## Instrucción usada para el fondo artístico

```text
Use case: stylized-concept. Generate an original full-bleed portrait 4:5 raster background plate for a tiny wearable watch dial. Dark fantasy forest in heavy black shadows, a gorge with a crimson electrical storm, a scarlet lightning fork prominent in the upper-left and upper-middle, fine sparks, and sculptural ribbed obsidian-and-burgundy tentacles curling along the left and right edges and across the low foreground. A close dark texture with a few controlled glossy red highlights, not a broad landscape. Color palette almost black, plum-black, deep oxblood, with localized vivid crimson and narrow orange-white lightning. Quiet near-black central area so moving hands will remain highly legible, dark number areas around an inset oval. Tiny distant tree silhouettes and atmospheric red mist make depth, detailed cinematic concept art with controlled lighting. Fill the complete canvas, no physical watch, no bezel, no strap, no dial outline, NO text, NO digits, NO tick marks, NO hands, NO pointers, NO central medallion or logo. The whole image is only the environment as a flat front-facing background.
```
