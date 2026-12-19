# Royal Flush

Esfera verde y dorada para Redmi Watch 5 Lite, perfil 3652 y firmware probado 5.2.154. Gadgetbridge la muestra como **Royal Flush** con el ID `745600207`. El propietario confirmó la prueba física en el reloj (sin reinicios ni bloqueos). El BIN verificado mide 226 300 bytes y tiene SHA-256 `a0131fc12a9f0b5bb573563251807d939538ebd75854b1595296e27a96e05475`. [BIN de instalación](../../bins/royal-flush/royal-flush-v5.2.154.bin) · [Manifiesto de prueba](../../bins/royal-flush/manifiesto.json).

![Royal Flush a las 10:08:35](../../bins/royal-flush/vista-previa.png)

El fondo de fieltro verde, los adornos, las fichas y el abanico de picas 10–J–Q–K–A se componen en una capa estática de 410 × 502. La aguja horaria lleva una K, el minutero una A y el segundero una ficha roja en la punta. Las tres agujas usan la geometría, los pivotes y las fuentes de hora de Analog Smoke Native. Sus imágenes se empaquetan con paleta indexada sin compresión.

La miniatura de 244 × 298 usa 72 colores para que su bloque comprimido quepa dentro del límite del selector. El dial principal conserva sus propios colores y su resolución.

## Reproducir el BIN

En este directorio están `fondo-maestro.png` (la ilustración generada con la herramienta de imágenes integrada) y `generate_art.py` (que dibuja las cartas, los índices y las agujas). El soporte para `--thumbnail-colors` ya está integrado en `src/watchfaces/`.

Para reproducir la compilación en Windows, usa Python 3.12, Pillow 13.0.0, EasyFace 4.51 y el toolkit fijado en el README del repositorio. La receta lee Georgia Bold de la carpeta de fuentes de Windows.

```powershell
python faces/royal-flush/generate_art.py faces/royal-flush/fondo-maestro.png --font C:/Windows/Fonts/georgiab.ttf --out out/royal-flush-png
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --images out/royal-flush-png --id 745600207 --title 'Royal Flush' --thumbnail-colors 72 --out out/royal-flush
watchfaces verify out/royal-flush/analog-smoke-native.bin out/royal-flush/project/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

Al terminar, la salida incluye el BIN, el proyecto FPRJ y `validation.json` con su tamaño y SHA-256.

## Instrucción usada para el fondo artístico

```text
Use case: stylized-concept. Create an original, flat, full-bleed 4:5 portrait illustrated BACKGROUND PLATE for a miniature analog poker-themed watch dial. Rich nearly black bottle-green felt with a subtle velvety nap, warm antique brass and polished champagne-gold ornamental detailing in a finely engraved Art Deco casino-table style. A restrained nested gold pinline frames the outer perimeter, with ornate engraving concentrated in the outermost rounded corner regions, designed to survive at 410x502 px. A discreet large tone-on-tone spade crest embossed into the central green felt, very low contrast behind the future clock hands. Include one short pair of small, realistic red-black and gold-green poker chip stacks as decorative accents tucked toward the lower-left and lower-right margins, leaving the lower middle as OPEN felt for a later fan of cards. The center must remain open with a reading-friendly dark midtone; leave space for a later circular scale and numbers. Warm tiny highlights only along the edge and the tops of the chips, mostly dark green and warm gold, visually distinct behind light gold time markers. Straight face-on orthographic rendering, exact edge-to-edge background with no case, no strap, no outer mockup, no type, no numerals, no words, no logos, no dial indices, no clock hands, no central poker chip, and no playing cards (these will be separate constructed assets).
```
