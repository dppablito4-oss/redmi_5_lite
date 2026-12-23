---
name: watchface-asset-extraction
description: Extrae fondo, agujas, tapa, marcas, números, iconos de métricas, cápsulas/marcos personalizados, texturas de arcos/barras de progreso y fondo AOD desde una referencia para Redmi Watch 5 Lite. Prepara watchface_assets.zip con PNG, fuentes opcionales y esfera.json enriquecido para Esfera Studio.
---

# Extracción para Esfera Studio · versión 3.0

## Encargo y límites

Trabaja con la imagen original que el usuario señale. Acepta una esfera completa, un recorte identificado o varios fragmentos. Si solo se solicitan instrucciones, devuelve el prompt adecuado. Para extraer una pieza ausente o ambigua, pide la referencia que falta. Usa el render completo para la escala y los recortes para el detalle. Si solo hay recortes, declara qué posición o escala es provisional.

Separa fielmente el arte. Conserva la forma, los materiales, la iluminación, las zonas negras y los reflejos. Reconstruye solo pequeñas oclusiones y el orificio del eje cuando proceda. Un render plano no permite recuperar con exactitud píxeles ocultos. No inventes piezas, cifras de actividad ni una tipografía que el usuario no pidió. Si el usuario solicita diseñar numeración nueva, usa su indicación de estilo.

**Regla clave sobre datos dinámicos:** Los **valores numéricos** (hora digital, pasos, calorías, pulso, batería, día/mes/año) y el **día de la semana** se generan con fuente/texto para actualizarse en tiempo real en el reloj. **Todo lo demás puede ser imagen PNG**: fondo, agujas, tapa del eje, marcas, números horarios, **iconos de métricas**, **marcos/cápsulas personalizadas**, **texturas/degradados para arcos y barras de progreso** y **fondo AOD**.

## Las cinco capas registradas

Crea cada pieza por separado desde la referencia original. Usa el mismo sistema de coordenadas para las cinco. El lienzo final mide **410 × 502 px** en vertical y el eje virtual está en **(205, 251)**. Si el generador entrega otra resolución, lleva el rectángulo completo al destino con una sola escala uniforme y remuestreo de calidad. Para un lienzo centrado, usa el mínimo de 410/ancho y 502/alto. Rellena los márgenes del fondo con negro opaco y los demás con transparencia. No centres las manecillas por la caja de sus píxeles. Otro dispositivo necesita su propio perfil.

| Archivo canónico | Instrucción para la extracción |
|---|---|
| `background.png` | Entrega únicamente la ilustración de fondo, completamente opaca (410 × 502, alfa 255). Elimina agujas, tapa, escalas, números, textos de interfaz, cifras de muestra, iconos sueltos y marcos extraíbles. Conserva los anillos y estructuras que pertenezcan al arte. Reconstruye localmente las zonas cubiertas. |
| `hour_hand.png` | Aísla la aguja de las horas. Conserva el ancho, la punta, la curvatura y el contrapeso. Gírala como pieza rígida hasta las 12. |
| `minute_hand.png` | Aísla el minutero completo. Conserva su longitud relativa al horario y el material de su raíz. Orienta a las 12. |
| `second_hand.png` | Aísla el segundero. Conserva las líneas finas y el contrapeso, incluido el brillo propio. Orienta a las 12. |
| `pivot_cap.png` | Aísla solo la tapa que cubre la unión. Centra su pivote funcional aunque la silueta sea irregular. |

Para las tres agujas, la coordenada de giro es invisible. Cierra el orificio de montaje con el material original, sin añadir tornillos, aros, bases ni tapas. Conserva las perforaciones decorativas ajenas al eje. El exterior de cada pieza aislada debe tener alfa real. No borres el negro del arte ni añadas un patrón de transparencia.

El importador elimina únicamente márgenes transparentes simétricos de agujas y tapa para conservar el eje. Las anchuras nativas son 20/20/44 px en estándar y 64/80/44 px en ancho, siempre a 502 px de alto. La tapa admite 20 × 20 o 56 × 56. Si la silueta excede estos tamaños o un píxel con alfa mayor de 16 alcanza un radio de 205 px en una aguja, informa del riesgo. Conserva la pieza para editar, sin reducirla o recortarla a escondidas.

## Marcas, números y fuentes (opcionales)

- **Marcas**. Aísla una sola marca gruesa y una fina. Nómbralas `marca_gruesa.png` y `marca_fina.png` (o `major.png` / `minor.png`). Orienta su extremo exterior hacia arriba. Cada PNG lleva un pequeño margen transparente. El editor coloca 12 gruesas y 48 finas mediante rayos de 6° y el borde redondeado del modelo. Si solo proporcionas un tipo, se mostrará ese grupo.
- **Números ilustrados**. Un PNG por hora con el dibujo vertical, margen transparente y escala consistente. Usa `1_nombre.png` hasta `12_nombre.png`, también para romanos. Por ejemplo, el dibujo XII corresponde a `12_oro.png`. No uses `0.png`, `XII.png` ni una lámina conjunta. Una imagen por hora tiene preferencia sobre su texto.
- **Números de texto y tipografías**. Si no se necesitan dibujos, elige `arabic`, `roman` (IV) o `clock-roman` (IIII) en el manifiesto. También puedes incluir hasta 4 fuentes TTF, OTF, WOFF o WOFF2 (máx. 2 MiB cada una) en la raíz del ZIP y vincularlas desde `esfera.json` con `"fonts": {"numbers": "Display.ttf", "data": "mono.woff2"}`.
- Los cinco nombres ingleses de la versión 1.2 siguen funcionando. También se aceptan `fondo`, `horario`, `minutero`, `segundero` y `eje`. El sufijo opcional empieza por guion bajo y usa letras ASCII, cifras, guion o guion bajo entre segmentos (ej.: `segundero_auto_rojo.png`). Usa un solo archivo por destino; no dupliques una pieza con el nombre inglés y el español.

## Iconos personalizados por métrica

Aísla cada icono visible en la referencia como un **PNG RGBA con fondo transparente**, centrado, sin la cifra ni el marco, con un pequeño margen transparente (tamaño sugerido 64 × 64 a 128 × 128 px; el editor lo escala a `iconSize`, entre 10 y 44 px).

Patrón de nombre: **`icono_<alias>[_sufijo].png`** o **`icon_<alias>[_sufijo].png`**. Ejemplos: `icono_pulso_neon.png` (corazón con brillo), `icono_bateria_rayo.png` (rayo o pila), `icono_calorias_llama.png` (llama de fuego), `icono_pasos_huellas.png` (huellas).

| ID canónico en `esfera.json` | Aliases aceptados en nombre de archivo | Uso típico / icono |
|---|---|---|
| `date` | `date`, `fecha` | Calendario / fecha agrupada (`DD/MM` + día) |
| `day` | `day`, `dia` | Día del mes |
| `month` | `month`, `mes` | Mes |
| `weekday` | `weekday`, `semana`, `dia_semana` | Día semanal |
| `year` | `year`, `anio` | Año (4 cifras) |
| `steps` | `steps`, `pasos` | Huellas / zapatilla |
| `calories` | `calories`, `calorias`, `kcal` | Llama / fuego |
| `battery` | `battery`, `bateria`, `bat` | Rayo / batería |
| `heart` | `heart`, `pulso`, `lpm`, `bpm`, `corazon` | Corazón / onda ECG |
| `stress` | `stress`, `estres` | Medidor (experimental, pide confirmación al compilar BIN) |
| `stepGoal` | `stepgoal`, `meta_pasos`, `objetivo_pasos` | Bandera / meta de pasos (%) |
| `calorieGoal` | `caloriegoal`, `meta_calorias`, `objetivo_calorias` | Llama con objetivo (%) |
| `standing` | `standing`, `pie`, `de_pie` | Persona de pie |
| `heartZone` | `heartzone`, `zona`, `zona_cardiaca` | Zona cardíaca (1–5) |
| `sleepScore` | `sleepscore`, `sueno`, `puntuacion_sueno` | Luna / estrellas |
| `bluetooth` | `bluetooth`, `bt` | Símbolo Bluetooth (0/1) |
| `lock` | `lock`, `bloqueo` | Candado (0/1) |
| `sleep` | `sleep`, `dormir` | Luna / Zzz (0/1) |
| `distance` | `distance`, `distancia`, `km` | Ruta / pin *(solo vista previa y PNG)* |
| `temperature` | `temperature`, `temperatura`, `temp` | Termómetro / clima *(solo vista previa y PNG)* |

No dupliques el mismo módulo usando dos aliases (p. ej. `icon_heart.png` y `icono_pulso.png` en el mismo ZIP fallan por destino duplicado).

## Marcos y cápsulas personalizadas

Cuando la referencia encierra los datos en **cápsulas, contornos neón, biseles metálicos, escudos o placas** (por ejemplo, una cápsula hexagonal roja para la fecha, un aro metálico para batería o una doble cápsula para pasos/calorías), tienes dos opciones fieles al diseño:

1. **Cápsula extraída como PNG (recomendado cuando quieres mover o editar el módulo):**
   - Aísla el marco/cápsula **sin la cifra, sin la etiqueta y sin el icono** en un PNG RGBA con fondo transparente.
   - Usa **`marco_<alias>[_sufijo].png`**, **`panel_<alias>[_sufijo].png`**, **`capsula_<alias>[_sufijo].png`** o **`frame_<alias>[_sufijo].png`** para un módulo concreto (ej.: `marco_fecha_neon.png`, `capsula_pasos_roja.png`).
   - Usa **`marco_modulo.png`** / **`panel_default.png`** / **`marco_general.png`** si todas las métricas comparten el mismo diseño de cápsula. Un marco específico por módulo tiene prioridad sobre el marco general.
   - El editor centra automáticamente la cápsula detrás del módulo y permite ajustar `panelScale` (`0.5–2.0`), `panelDx` y `panelDy` (`-40..40`).
2. **Cápsula integrada en `background.png`:**
   - Si el contorno forma parte inseparable del arte (p. ej. fusionado con la silueta del dragón o el bisel principal), déjalo limpio y vacío dentro de `background.png` y pon `"showPanels": false` en `dataStyle` o en `modules[].style`.

## Arcos y barras de progreso nativos (`Shape="42"`)

El Redmi Watch 5 Lite (`3652`) compila de forma nativa **arcos circulares** y **barras lineales** de progreso (hasta 8 en total) mediante `esfera.json["progress"]`.

Fuentes verificadas (puedes usar el código de 4 dígitos o el alias legible):

| Código | Aliases en `esfera.json` | Rango por defecto | Notas |
|---|---|---|---|
| `0841` | `battery`, `bateria`, `bat` | `0–100` | Porcentaje de batería |
| `1021` | `stepGoal`, `meta_pasos`, `objetivo_pasos` | `0–100` | % objetivo de pasos |
| `1023` | `calorieGoal`, `meta_calorias`, `objetivo_calorias` | `0–100` | % objetivo de calorías |
| `0821` | `steps`, `pasos` | `0–10000` | Pasos |
| `0823` | `calories`, `calorias`, `kcal` | `0–500` | Calorías activas |
| `0822` | `heart`, `pulso`, `lpm`, `bpm`, `corazon` | `40–200` | Pulso (lpm) |
| `0828` | `sleepScore`, `sueno`, `puntuacion_sueno` | `0–100` | Puntuación de sueño |
| `0826` | `stress`, `estres` | `0–100` | *Experimental* (pide confirmación al compilar BIN) |

**Texturas / degradados opcionales:** si el arco o la barra en la referencia tiene un degradado neón (cian→azul, rojo→naranja, dorado metálico), genera un PNG rectangular del tamaño aproximado `width × height` con ese relleno y nómbralo **`progreso_<id>.png`** o **`progress_<id>.png`**, donde `<id>` coincide exactamente con el campo `id` de `esfera.json["progress"]`. Puede ser opaco o con alfa (EasyFace aplica la máscara de arco/barra sobre la textura). La pista de fondo se dibuja automáticamente desde `trackColor` y `showTrack` (`Background_ImageName=""`).

## Pantalla Always-On Display (AOD) opcional

Si la referencia o el encargo incluye una versión **AOD** (bajo consumo, mucho negro puro, sin segundero):

- Añade **`fondo_aod.png`** o **`background_aod.png`** (410 × 502 px, **completamente opaco**, alfa 255) y/o `"aod": true` en `esfera.json`.
- El editor crea automáticamente la segunda pantalla **AOD** (ocultando segundero, datos y progreso) lista para editar y compilar un BIN de 2 pantallas.

## Manifiesto `esfera.json` enriquecido (`version: 1`)

Añade `esfera.json` UTF-8 en la raíz del ZIP. Solo `version: 1` es obligatorio; omite los campos que no necesites.

```json
{
  "version": 1,
  "name": "Dragon Neon",
  "insetPx": 18,
  "numbers": "none",
  "aod": true,
  "fonts": {
    "numbers": "Display.ttf",
    "data": "Mono.woff2"
  },
  "dataStyle": {
    "valueColor": "#eaf6f2",
    "labelColor": "#ff5566",
    "panelFill": "#0c0e14",
    "panelBorder": "#ff3344",
    "effectColor": "#00d4ff",
    "showPanels": true,
    "strokePx": 1,
    "halo": 2,
    "aboveHands": true
  },
  "modules": [
    {
      "id": "date",
      "x": 149,
      "y": 111,
      "style": {
        "label": "/",
        "panelScale": 1.08,
        "panelDx": 0,
        "panelDy": 0
      }
    },
    {
      "id": "battery",
      "x": 52,
      "y": 122,
      "style": {
        "label": "",
        "valueColor": "#7cf3ff",
        "showPanels": false,
        "iconPosition": "top-left",
        "iconSize": 20,
        "iconDx": 0,
        "iconDy": 0
      }
    },
    {
      "id": "heart",
      "x": 270,
      "y": 122,
      "style": {
        "label": "BPM",
        "valueColor": "#ffccd5",
        "showPanels": false,
        "iconPosition": "top-left",
        "iconSize": 18
      }
    },
    {
      "id": "steps",
      "x": 108,
      "y": 359,
      "style": {
        "label": "PASOS",
        "iconPosition": "left",
        "iconSize": 22
      }
    },
    {
      "id": "calories",
      "x": 214,
      "y": 359,
      "style": {
        "label": "KCAL",
        "iconPosition": "left",
        "iconSize": 22
      }
    }
  ],
  "progress": [
    {
      "id": "bateria",
      "kind": "arc",
      "source": "battery",
      "x": 50,
      "y": 106,
      "width": 92,
      "height": 92,
      "radius": 44,
      "lineWidth": 5,
      "startAngle": -145,
      "endAngle": 145,
      "roundCaps": true,
      "aboveHands": false,
      "color": "#00d4ff",
      "showTrack": true,
      "trackColor": "#14202b"
    }
  ]
}
```

### Reglas del manifiesto
- `name`: texto hasta 60 caracteres. `insetPx`: entero `8–80` (predeterminado `18`). `numbers`: `none`, `arabic`, `roman` o `clock-roman`. `aod`: booleano.
- `dataStyle` y `modules[].style`: colores hex `#rrggbb`; `strokePx`: `0–4`; `halo`: `0–6`; `showPanels`, `bevel`, `aboveHands`: booleanos.
- Solo en `modules[].style`: `fontSize` (`12–32`), `label` (hasta 16 caracteres; `""` oculta la etiqueta), `iconPosition` (`top`, `top-left`, `left`, `right`), `iconSize` (`10–44`), `iconDx`/`iconDy`/`panelDx`/`panelDy` (`-40..40`), `panelScale` (`0.5–2.0`).
- Cada módulo recibe `id`, `x`, `y` (esquina superior izquierda). Reserva `112 × 65 px` para `date` y `88 × 47 px` para los demás. Respeta el contorno con esquinas de radio `110 px`. No mezcles `date` con `day`/`month`/`weekday`.
- `progress`: hasta 8 elementos. Cada uno requiere `id` (`[a-z0-9_-]{1,24}`), `source` (alias o código de 4 dígitos), `x`, `y`, `width`, `height` dentro de `410 × 502`. `kind`: `arc` o `bar`. Opcionales con valores por defecto razonables: `rangeMin`, `rangeMax`, `radius` (`4–250`), `lineWidth` (`1–64`), `startAngle`/`endAngle` (`-360..360`, distintos en arco), `roundCaps`, `aboveHands`, `color`, `showTrack`, `trackColor`.

## Validación y entrega

1. Vuelve a abrir cada PNG. Comprueba formato, dimensiones, orientación, alfa, escala y registro. Los recursos auxiliares (marcas, números, iconos, marcos, texturas de progreso) pueden ir hasta `1024 × 1024`. Evita PNG animados.
2. Genera `watchface_assets.zip` con los archivos directamente en la raíz (ZIP almacenado o Deflate, sin cifrado, directorios, enlaces ni archivos del sistema).
   - **Límites de entrada de Esfera Studio v3.0:** hasta **80 archivos** (PNG + hasta 4 fuentes de 2 MiB + `esfera.json` de hasta 32 KiB), **5 MiB por PNG**, **8 millones de píxeles** en total y **32 MiB** tanto comprimido como descomprimido.
3. Verifica que el ZIP abre, pasa su CRC y no tiene destinos duplicados. Si dispones del repositorio, ejecuta:

```bash
PYTHONPATH=src python -c "from pathlib import Path; from watchfaces.asset_pack import import_pack; p=import_pack(Path('watchface_assets.zip').read_bytes()); print(len(p['assets']), p['warnings'])"
```

4. Entrega el ZIP y enumera únicamente faltantes, decisiones provisionales o avisos importantes (incluido `distance`/`temperature` si solo sirven para vista previa o `stress` si es experimental). No declares compatibilidad física (`DEVICE_TESTED`) basándote en una imagen, la importación o la compilación.
