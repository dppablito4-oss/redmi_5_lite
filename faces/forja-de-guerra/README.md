# Forja de Guerra

Esfera original inspirada en mitología nórdica y espartana (escarcha y fragua) para Redmi Watch 5 Lite, perfil 3652 y firmware probado 5.2.154. Gadgetbridge la muestra como **Forja de Guerra** con el ID `745600208`. El BIN verificado mide 260 168 bytes y tiene SHA-256 `445d554639e80634f00c89e2b0d630ae200928c251ee4cf7793e1317eba98117`. [BIN de instalación](../../bins/forja-de-guerra/forja-de-guerra-v5.2.154.bin) · [Manifiesto de prueba](../../bins/forja-de-guerra/manifiesto.json).

**Estado:** `DEVICE_TESTED` (prueba física confirmada por el propietario en firmware 5.2.154).

![Forja de Guerra a las 10:08:35](../../bins/forja-de-guerra/vista-previa.png)

## Diseño

- **Fondo (`background.png`, 410 × 502):** hierro forjado oscuro y obsidiana con resplandor glacial cian en el flanco izquierdo y brasas carmesí-ámbar en el derecho, bisel ovalado de bronce, 60 marcas forjadas, emblema original de doble chevrón y números romanos (`XII`, `III`, `VI`, `IX`).
- **Horario (`hour.png`, 20 × 502):** *Hacha de Escarcha* — hoja ancha en plata glacial con núcleo cian y pomo de bronce.
- **Minutero (`minute.png`, 20 × 502):** *Hoja del Caos* — hoja alargada de hierro oscuro con filo carmesí y núcleo incandescente ámbar.
- **Segundero (`second.png`, 44 × 502):** *Lanza Espartana* — astil dorado delgado con punta alada carmesí y contrapeso de penacho.
- **Tapa del eje (`center.png`, 20 × 20):** *Escudo del Guardián* — centro concéntrico de oro antiguo, esmalte carmesí e hierro oscuro.

Las tres agujas conservan la geometría, los pivotes y las fuentes nativas de hora de Analog Smoke Native, empaquetadas con paleta BGRA indexada sin compresión. Este perfil usa una sola pantalla activa (sin AOD personalizado).

## Reproducir el BIN

Ejecuta desde la raíz del repositorio en Windows con Python 3.12, Pillow 13.0.0, EasyFace 4.51 y la revisión fijada de `xiaomi-watchface-toolkit`. La receta usa Constantia Bold (`C:/Windows/Fonts/constanb.ttf`).

```powershell
.\.venv\Scripts\python.exe faces/forja-de-guerra/generate_art.py faces/forja-de-guerra/fondo-maestro.png --font C:/Windows/Fonts/constanb.ttf --out out/forja-de-guerra-png
.\.venv\Scripts\watchfaces.exe native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --images out/forja-de-guerra-png --id 745600208 --title "Forja de Guerra" --thumbnail-colors 72 --out out/forja-de-guerra
.\.venv\Scripts\watchfaces.exe check out/forja-de-guerra/project/analog-smoke.fprj
.\.venv\Scripts\watchfaces.exe verify out/forja-de-guerra/analog-smoke-native.bin out/forja-de-guerra/project/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

Al terminar, la salida incluye el BIN, el proyecto FPRJ, las vistas previas y `validation.json` con su tamaño y SHA-256.

## Instrucción usada para el fondo artístico

```text
Generate an original full-bleed portrait 4:5 raster background plate (around 1120x1400 px) for a miniature analog wearable watch dial (410x502 px final). Mythological Norse-and-Spartan warrior forge aesthetic (original artwork inspired by dual frost-and-fire war mythology, NOT any copyrighted game logo or character). Hammered dark obsidian, basalt, and forged blackened iron texture filling the entire canvas edge-to-edge. Quiet, very dark charcoal-slate central area so future moving watch hands will be razor-legible. Dramatic dual-element glow tucked strictly near the outer edges and corners: glacial pale cyan-blue frost rime, frozen iron cracks, and subtle crystalline ice mist along the upper-left and left flank; incandescent volcanic forge embers, molten crimson-orange cracks, tiny floating sparks, and subtle muted Spartan crimson war-paint streaks along the lower-right and right flank. Subtle antique Norse-inspired carved bronze and dark iron geometric knotwork filigree tucked into the four outermost rounded corner regions. Flat, straight-on orthographic front view, detailed cinematic concept art with controlled dramatic lighting. NO physical watch, NO bezel, NO watch strap, NO outer mockup, NO dial outline, NO text, NO letters, NO numerals, NO runes that spell words, NO Greek Omega symbol, NO logos, NO characters, NO faces, NO weapons, NO tick marks, NO clock hands, NO pointers, NO central medallion.
```
