# Esfera Studio · paquetes de IA y módulos del 5 Lite

Rama experimental basada en [main 2532293](https://github.com/dppablito4-oss/redmi_5_lite/commit/2532293fe057cae6f0528b14e79ed0318086515b485b1e4ff2a482c2d24e5c08). Perfil 3652, referencia de firmware 5.2.154. Las pruebas de esta rama son de escritorio. No se instaló ninguna esfera.

## Prueba rápida

1. Actualiza el editor con `npm --prefix editor ci` y `npm --prefix editor run build`. Inicia `python -m watchfaces.editor` desde el entorno Python del [proyecto](../README.md). Una versión de Windows empaquetada antes de esta rama requiere recompilación.
2. Usa **Abrir** o suelta un ZIP sobre el lienzo. El proyecto activo permanece abierto. La importación crea otra pestaña después de validar el paquete completo. Si hay errores no se aplica ninguna pieza. Si el lote es parcial, las piezas ausentes quedan ocultas y se informa de ello.
3. Pulsa **D**, elige un indicador, marca su visibilidad y arrastra el recuadro. También puedes modificar X e Y o pulsar **Mostrar solo este**. Las muestras son ficticias. Al exportar, los valores proceden de los campos dinámicos del proyecto. Los rótulos y paneles se integran en el fondo.
4. En **Marcas → Dial** prueba **Borde del 5 Lite**. En **Transformar** ajusta contorno, aura y color sobre una capa. Si el efecto rebasa el recurso nativo, reduce su radio o usa un área mayor compatible.
5. Guarda JSON para seguir editando. El ZIP que genera la IA es un paquete de entrada. Los ZIP de exportación de capas y de FPRJ tienen estructuras diferentes.

## Paquete de entrada

La [skill para IA](../skills/watchface-asset-extraction/SKILL.md) incluye las convenciones y un ejemplo de manifiesto. Se admiten los cinco nombres originales de la versión 1.2, con lienzos de 410 × 502. Las variantes españolas admiten sufijos como `segundero_auto_rojo.png`. Los archivos pueden llegar en cualquier orden.

| Recursos en la raíz | Destino |
|---|---|
| `background.png` o `fondo.png` | Fondo opaco |
| `hour_hand.png`, `minute_hand.png`, `second_hand.png` o `horario.png`, `minutero.png`, `segundero.png` | Tres sprites independientes con eje común (205, 251) |
| `pivot_cap.png` o `eje.png` | Tapa independiente |
| `marca_gruesa.png`, `marca_fina.png` | 12 marcas de hora y 48 de minuto |
| `1_nombre.png` … `12_nombre.png` | Posición de la hora. Las 12 usan el índice 0 |
| `esfera.json` | Opcional. Nombre, margen, modo de números y módulos |

```json
{
  "version": 1,
  "name": "Orbita IA",
  "insetPx": 18,
  "modules": [
    {"id": "battery", "x": 161, "y": 119},
    {"id": "heart", "x": 111, "y": 322},
    {"id": "steps", "x": 211, "y": 322}
  ]
}
```

La ruta local `POST /api/import-pack` recibe `application/octet-stream`. Lee en memoria, limita cantidad de entradas, tamaños y píxeles, valida nombres, destinos, PNG y manifiesto, y devuelve asignaciones y advertencias. No extrae rutas ni ejecuta código. El editor comprueba el presupuesto del proyecto antes de abrir la pestaña. El fondo debe ser opaco y las demás imágenes deben incluir transparencia real. Los avisos de dimensiones o giro requieren revisar la pieza. El compilador sigue exigiendo las geometrías conocidas.

## Qué admite EasyFace

Se usaron [EasyFace 4.51](https://github.com/m0tral/EasyFace/releases/tag/v4.51) y el toolkit del [registro fijado](toolchain-lock.md), comprobando SHA-256. En `DeviceInfo.db` se consultó únicamente `DeviceInfo[@Type="3652"]`, líneas 777–853 del XML. La base está identificada por `b7fe51382d61dd8ba60dc10920a782c3f9327beb301d9d39d4da9af1e56f3779`. Se contrastaron los ejemplos [DOTs y Minimal](https://github.com/m0tral/MiWatchLuaWatchfaces/tree/5af6e14ea92830a394c88dc04f76ceef697a6ded/_NonLuaModels/RedmiWatch5_Lite) y el catálogo del [5 Lite en Mi Create](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/sources.json#L4836-L5101). Los códigos de la tabla conservan ceros iniciales. El XML admite las formas observadas en DOTs, por ejemplo `841` para `0841`.

| ID del paquete | Fuente del perfil | Presentación y alcance |
|---|---|---|
| `date` | 1812, 1012, 2012 | Día, mes y lista semanal desde domingo. Se trasladan juntos. |
| `steps`, `calories` | 0821, 0823 | Hasta cinco cifras cada uno. |
| `battery`, `heart` | 0841, 0822 | Porcentaje y latidos por minuto. Ambos presentes en DOTs. |
| `year` | 0812 | Año de cuatro cifras. |
| `stepGoal`, `calorieGoal` | 1021, 1023 | Porcentaje de cada objetivo. |
| `standing` | 0824 | Valor de actividad de pie. La unidad precisa requiere cotejo con el reloj. |
| `heartZone` | 1022 | Zona 1 a 5. Es distinta del pulso. |
| `sleepScore` | 0828 | Puntuación de sueño. |
| `bluetooth`, `lock`, `sleep` | 2041, 3041, 1841 | Estados 0/1 de conexión, bloqueo y sueño. |
| `stress` | 0826 | Estrés 0–100. El XML declara versión 102 y nuevo tipo de archivo. EasyFace emitió el descriptor 0826 y el BIN pasó los controles de escritorio. La app pide confirmación expresa para exportarlo como ensayo. |
| `distance` | 1821 | Solo vista y PNG hasta confirmar escala, redondeo y decimales de los kilómetros. |
| `temperature` | 2031 | Solo vista y PNG. DOTs emplea doce imágenes en esta lista. Falta contrastar el signo y la lectura sin datos. |

Se verificaron 15 módulos exportables en un único proyecto analógico, incluidos los tres campos agrupados de fecha. El resultado demuestra la generación y la integridad de los recursos y descriptores. La lectura real, el refresco, los estados sin datos, la autonomía y la estabilidad requieren el reloj. La presencia de un sensor no implica que su lectura sea accesible como fuente de esfera.

**Fuentes que se dejaron fuera.** El perfil también enumera hora y sus dígitos, milisegundos, AM/PM, indicadores de validez, el tipo de tiempo `3031` y Fahrenheit `40009031`. El tipo de tiempo requiere un mapa de iconos. Fahrenheit no cabe en la comprobación actual de dos bytes. `5031` presenta nombre y descripción contradictorios. No se halló una fuente de SpO₂ en el catálogo 3652 revisado. No se usaron identificadores de otros modelos.

## Contrato y comprobaciones

- El JSON editable v1 admite `data.modules` con posiciones y visibilidad por ID. Los documentos antiguos mantienen la distribución original. El exportador transmite `dataModules` solo con los módulos visibles. Las fuentes, dimensiones, listas y desplazamientos pertenecen al catálogo Python. La capa de datos comparte una fuente y un estilo para los contadores.
- La esquina superior izquierda del panel se mide en píxeles de pantalla. La fecha ocupa 112 × 65 y los demás 88 × 47. Para los pasos colocados en (128, 319), el número empieza en (137, 342) y el ancla centrada del BIN está en (172, 342). La presencia de datos ya no depende de encontrar el día del mes.
- El dial nuevo intersecta cada rayo de 6° con el rectángulo redondeado desplazado hacia adentro. Con margen 18, los semiejes de la caja son 187 y 233, el radio 92 y los centros de las esquinas quedan a ±95 y ±141 del eje. El modo anterior `square` y los generadores existentes conservan su aspecto.
- Las listas de cifras se comparten. Solo se incluye la lista semanal si está activa la fecha. Se reconstruye el XML canónico y se comprueban tipos, posiciones, anclas, referencias, recuentos, píxeles y tamaño de ranura. El modo digital reutiliza el mismo catálogo. Los proyectos anteriores siguen aceptando `complications: true`.
- Pruebas en Linux con las herramientas de [Wine](toolchain-lock.md#linux-con-wine) ya preparadas y las variables de ese documento. Las pruebas reales requieren los archivos locales. En Windows se usa el ejecutable directamente.

```bash
export WATCHFACES_WINE="$PWD/external/wine-10.0-amd64-wow64/bin/wine"
export WATCHFACES_LAUNCHER="$PWD/external/easyface-4.51/InvokeCompiler.exe"
PYTHONPATH=src python -m pytest -q -rs
npm --prefix editor test
npm --prefix editor run build
```

Se probaron las ocho combinaciones clásicas, posiciones alteradas, ZIP inválidos, compatibilidad con la skill anterior, el contorno de pantalla y compilaciones reales. En Chromium se importaron 19 PNG más manifiesto, se arrastró un contador, se aplicaron efectos al segundero, se guardó, se recargó y se exportaron FPRJ y BIN. Se comprobó el rechazo de un ZIP dañado sin reemplazar el documento activo. No se probó la aplicación empaquetada en Windows ni el dispositivo físico.

## Ampliaciones implementadas sobre 3c25edd

- **Radio unificado a 110 px**: el marco visible (`watch-outline`) y el recorte de vista previa coinciden con `DeviceInfo.db` (`Radius="110"`), `dial.ts` y `modules.ts`.
- **Fecha desagrupable**: además del grupo clásico `date`, se admiten `day` (`1812`), `month` (`1012`) y `weekday` (`2012`) por separado (incluyendo «solo día semanal» sin widgets numéricos). El editor y el backend impiden mezclar `date` con los módulos separados.
- **Estilos independientes por módulo y z-order mixto**: cada indicador puede heredar el estilo global o sobrescribir fuente, tamaño (`12–32 px`), color de valor/etiqueta, recuadro propio, contorno (`0–4 px`), aura (`0–6 px`), color de efecto y orden sobre/bajo las agujas. EasyFace 4.51 emite las listas de glifos en orden y el pipeline deduplica listas idénticas.
- **Tipografías dentro del ZIP**: `import_pack()` acepta hasta 24 entradas (19 PNG + 1 `esfera.json` + hasta 4 fuentes `.ttf`/`.otf`/`.woff`/`.woff2` de hasta 2 MiB, validando magic bytes) y vincula `esfera.json["fonts"]` (`numbers`, `data`) al proyecto.
- **Evidencia binaria de estrés (`0826`) vs batería (`0841`)**: dos compilaciones reales idénticas con EasyFace 4.51 (14 556 B) difieren en **1 único byte** (`0x261: 0x41 -> 0x26`, el ID de fuente en la sección 7), con cabecera y versión v0 idénticas. Se mantiene la confirmación expresa porque la lectura física en el reloj sigue pendiente (`DEVICE_TESTED`).
- **Pendiente exclusivamente de hardware/investigación externa**: lecturas reales en el reloj físico de estrés (`0826`), temperatura (`2031`, signo/ausencia en lista de 12 imágenes), distancia (`1821`, escala decimal), indicadores de validez `1–6`, iconos del clima (`3031`), AM/PM (`0813`), °F (`40009031`), `5031` y SpO₂.

## Paquetes v3.0: iconos, cápsulas, progreso nativo y AOD

La [skill de extracción v3.0](../skills/watchface-asset-extraction/SKILL.md) y la [skill de diseño de renders v1.3](../skills/watchface-render-design/SKILL.md) amplían el paquete `watchface_assets.zip` (retrocompatible con v1.2/v2.0):

- **Nuevos recursos PNG admitidos** (límites elevados a 80 archivos, 8 millones de píxeles, `esfera.json` hasta 32 KiB):
  - `icono_<alias>[_sufijo].png` / `icon_<alias>[_sufijo].png` → icono RGBA transparente por métrica (`icon-<id>` en `data.libraries`).
  - `marco_<alias>.png` / `panel_<alias>.png` / `capsula_<alias>.png` / `frame_<alias>.png` → cápsula/marco RGBA por métrica (`panel-<id>`).
  - `marco_modulo.png` / `panel_default.png` / `marco_general.png` → cápsula compartida para todos los módulos (`panel-default`).
  - `progreso_<id>.png` / `progress_<id>.png` → textura o degradado aplicado al arco/barra `Shape="42"` con ese `id`.
  - `fondo_aod.png` / `background_aod.png` → fondo opaco 410 × 502 para la pantalla AOD (junto con `"aod": true` opcional).
- **Manifiesto `esfera.json` (`version: 1`) enriquecido:**
  - `dataStyle`: estilo global (`valueColor`, `labelColor`, `panelFill`, `panelBorder`, `effectColor`, `showPanels`, `bevel`, `aboveHands`, `strokePx`, `halo`).
  - `modules[].style`: además de las propiedades anteriores y `fontSize`, admite `label` (0–16 caracteres), `iconPosition` (`top`, `top-left`, `left`, `right`), `iconSize` (`10–44`), `iconDx`/`iconDy`/`panelDx`/`panelDy` (`-40..40`) y `panelScale` (`0.5–2.0`).
  - Para `id: "date"`, `style.dateFormat` permite `day-month`, `month-day`, `day-month-year`, `month-name-day` y `day-month-name`. `style.dateWeekday: true` añade el día semanal debajo. `monthName` activa el mes abreviado como indicador independiente. Sus gráficos se generan en español a partir de la fuente `1012`.
  - `progress`: hasta 8 arcos o barras nativos (`Shape="42"`) con alias amigables de fuente (`battery`, `steps`, `calories`, `heart`, `stepGoal`, `calorieGoal`, `sleepScore`, `stress`) o código de 4 dígitos.
  - `aod`: booleano para activar la segunda pantalla AOD incluso sin fondo AOD separado.
