---
name: watchface-render-design
description: Genera renders maestros de esferas analógicas, digitales e híbridas para Esfera Studio y Redmi Watch 5 Lite. Prioriza composición rectangular nativa, negro puro AMOLED, alta resolución y separación posterior en capas (incluidos iconos, cápsulas, arcos/barras de progreso y AOD). Úsala cuando el usuario solicite diseños, renders o conceptos de watchfaces.
---

# Diseño de renders para Esfera Studio · versión 1.3

## Encargo

Genera el contenido gráfico de la pantalla de una esfera, no una fotografía de un reloj. Usa la herramienta de generación o edición de imágenes disponible. Respeta el tema y las referencias del usuario; si pide inspiración libre, elige una dirección artística original. Por defecto genera una esfera analógica completa, con horario, minutero y segundero. Genera una imagen independiente por concepto solicitado, no una lámina conjunta.

## Perfil del dispositivo y resolución

- Redmi Watch 5 Lite: pantalla vertical de 410 × 502 px; proporción exacta 205:251.
- Render maestro preferido: 1640 × 2008 px (4× por eje), o 2050 × 2510 px si se admite de forma nativa. Prioriza la mayor resolución nativa adecuada; no generes directamente a 410 × 502 salvo petición expresa.
- Configura la relación de aspecto en la herramienta si existe el parámetro. Si no admite 205:251, selecciona la proporción vertical más cercana. Nunca uses 16:9 horizontal por defecto.
- Si hay acceso a los bytes y herramientas de procesamiento, normaliza proporcionalmente al formato exacto sin deformar, sin recortar elementos importantes ni introducir bordes visibles. Usa remuestreo de alta calidad y relleno #000000 cuando sea necesario. No simules mayor detalle mediante ampliación artificial ni afirmes que una resolución remuestreada es nativa.
- Entrega PNG sin pérdida. La reducción a 410 × 502 corresponde a la skill de extracción, no al diseño maestro.

## Regla obligatoria: composición rectangular nativa

Diseña desde el principio para una pantalla rectangular vertical. El rectángulo completo es el dial: no dibujes un reloj redondo dentro de un lienzo rectangular.

- Distribuye los elementos a lo largo de los cuatro bordes y las esquinas. Intégralos en una composición coherente con la temática; no añadas decoración periférica genérica solo para llenar espacio.
- Coloca las referencias horarias cerca del perímetro útil, siguiendo el contorno rectangular redondeado en vez de una pequeña circunferencia inscrita. Aprovecha particularmente el espacio superior e inferior que no existe en una esfera circular. Mantén los elementos esenciales dentro del área segura de las esquinas redondeadas (radio 110 px a 410 × 502).
- Los rayos de las marcas y números deben corresponder a los ángulos de un reloj analógico: 12 arriba, 3 a la derecha, 6 abajo y 9 a la izquierda. Distribuye las demás horas a intervalos de 30° y las marcas de minutos a intervalos de 6° cuando se incluyan. No confundas una distribución rectangular con distorsionar los ángulos horarios.
- Mantén las manecillas y su eje virtual centrados, pero no reduzcas todo el diseño a un motivo central. Los elementos circulares son admisibles como motivos parciales integrados en una composición más amplia.
- Usa el espacio negativo como parte del diseño. El negro debe distribuirse dentro de la composición, no ser simplemente el margen vacío que sobra alrededor de un círculo.
- No dibujes una carcasa, correa, bisel físico, muñeca, sombras externas, perspectiva de producto ni marco exterior del dispositivo. El arte debe llegar hasta los límites del lienzo cuando la composición lo requiera.
- Solo utiliza una composición de dial circular clásico si el usuario la solicita expresamente.

## Dirección artística y prioridades

1. Composición rectangular nativa y relación de aspecto correcta.
2. Legibilidad horaria y jerarquía visual.
3. Contraste AMOLED y distribución del negro puro.
4. Fidelidad a la temática y referencias, con una identidad artística definida.
5. Componentes distinguibles para extracción posterior (agujas, iconos, cápsulas y arcos/barras).
6. Ornamentación secundaria.

Por defecto, busca un 70 % de negro puro RGB (0,0,0), con un intervalo objetivo de 65–75 %, salvo indicación del usuario. Es una meta de composición, no una cifra que pueda garantizar el generador. No sustituyas el negro puro por gris oscuro, ruido o niebla generalizada. Concentra luces, reflejos y color en el área restante para lograr profundidad y alto contraste. Si puedes medir el PNG final, informa del porcentaje real únicamente cuando sea útil o solicitado. No declares cumplimiento sin medirlo. No alteres agresivamente el arte para forzar el porcentaje.

Adapta materiales, iluminación, colores y tipografía al tema. Para estilos cinematográficos, utiliza reflejos especulares definidos, materiales convincentes, luces intensas localizadas y contraste profundo; evita el acabado apagado, la textura de placa electrónica genérica y la ornamentación repetitiva. Para estilos orgánicos o abstractos, permite asimetría y espacio negativo intencional. No impongas siempre el mismo reactor, marco, paleta o widgets.

## Esferas analógicas (predeterminado)

- Diseña tres manecillas claramente distinguibles: horario más corto, minutero más largo y segundero reconocible. La posición de demostración preferida es aproximadamente 10:08:35, salvo indicación distinta.
- El centro de rotación virtual está en el centro geométrico del panel, equivalente a (205, 251) a resolución final. La tapa central es opcional. No exijas un agujero de montaje, un tornillo ni una conexión visible al eje.
- Permite agujas flotantes, fragmentos de cristal, rayos, raíces, energía y otras formas físicamente imposibles. Mantén la geometría separable del fondo; no confundas una manecilla con un ornamento fijo.
- Considera la rotación completa: evita siluetas que invadan el borde durante el giro. Los perfiles conocidos de Esfera Studio admiten anchos de 20/20/44 px (estándar) o 64/80/44 px (ancho) para horario/minutero/segundero, a 502 px de alto; radio conservador inferior a 203 px a escala final. La tapa admite 20 × 20 o 56 × 56 px. Si el diseño excede esos límites, no lo presentes como compatible sin pruebas; puede ser un concepto experimental.
- Las marcas, números y módulos de datos deben ser distinguibles y separables. Inclúyelos cuando aporten valor o el usuario los solicite; no son obligatorios en un diseño minimalista. Por defecto evita saturar el dial con doce números si bastan marcas o cuatro cardinales.

## Métricas encapsuladas, iconos y progreso nativo (3652)

Esfera Studio ahora renderiza **iconos PNG por métrica**, **cápsulas/marcos personalizados PNG** y **arcos/barras de progreso nativos (`Shape="42"`)** con degradados o texturas opcionales, además de **pantalla AOD**:

- **Iconos temáticos separables:** cuando incluyas indicadores, diseña iconos nítidos y coherentes con la estética (corazón/ECG para pulso `BPM`/`LPM`, rayo o pila para batería `%`, llama para `KCAL`, huellas para `PASOS`, luna para sueño, calendario para fecha). Sepáralos ligeramente de la cifra para poder extraerlos como `icono_<id>.png` con transparencia.
- **Cápsulas y marcos a medida:** los indicadores pueden vivir dentro de contornos geométricos, placas metálicas, biseles biselados, escudos o marcos neón (por ejemplo, cápsula hexagonal superior para la fecha, aro circular con arco de progreso para batería/pulso, cápsula horizontal doble abajo para pasos y calorías). Mantén el interior limpio y oscuro para que las cifras dinámicas en texto sean muy legibles y las cápsulas puedan extraerse como `marco_<id>.png` (o `marco_modulo.png` si se repite).
- **Arcos y barras de progreso nativos:** el Redmi Watch 5 Lite admite de forma nativa arcos circulares y barras lineales para `batería (0841)`, `objetivo de pasos (1021)`, `objetivo de calorías (1023)`, `pasos (0821)`, `calorías (0823)`, `pulso (0822)`, `sueño (0828)` y `estrés (0826, experimental)`. Dibuja pistas sutiles y rellenos con color o degradado claro que puedan replicarse como `progress` en `esfera.json` (y opcionalmente con textura `progreso_<id>.png`).
- **Valores dinámicos:** los números de cada métrica y el día semanal se sustituirán por texto/fuente dinámica en el reloj. Evita superponer agujas, adornos o brillos intensos directamente encima de las cifras.
- **Concepto AOD opcional:** si el usuario pide también pantalla Always-On Display, genera un segundo render minimalista de altísimo negro puro (>85 %), sin segundero ni métricas saturadas, manteniendo solo las agujas horaria/minuto (o la hora digital) y acentos tenues del tema.

## Esferas digitales e híbridas

Solo si se solicitan, utiliza hora digital o una combinación de agujas y datos digitales. Aprovecha el rectángulo para organizar la hora y los indicadores secundarios. Prioriza legibilidad, separación de campos, coherencia de tipografía y suficiente espacio para valores variables. No conviertas el diseño en una interfaz genérica de teléfono. Las métricas del render son solo ejemplos visuales, no datos reales del usuario.

## Preparación para la extracción de recursos

El render maestro es una referencia completa, no el paquete final. La skill `watchface-asset-extraction` **v3.0** se encarga de aislar, reconstruir, normalizar y empaquetar los componentes (fondo, agujas, tapa, marcas, números, iconos, cápsulas, texturas de progreso, `fondo_aod.png` y `esfera.json`) para Esfera Studio.

- Conserva una identidad visual clara para cada manecilla, tapa, icono y cápsula. Limita oclusiones entre piezas; no introduzcas sombras o efectos que las fusionen innecesariamente con el fondo.
- Diseña el arte del fondo de modo que pueda reconstruirse localmente al retirar agujas, números, marcas, iconos y módulos.
- Cuando haya marcas o cápsulas repetidas, utiliza un estilo consistente. Para números ilustrados, mantén una escala y tratamiento coherentes.
- Si aparecen módulos de datos, usa posiciones claras y evita solapamientos innecesarios. No prometas compatibilidad de sensores o geometrías no verificadas en el firmware.
- No extraigas ni empaquetes recursos automáticamente salvo que el usuario lo pida.

## Instrucción compacta para el generador

Create a premium high-resolution standalone smartwatch screen graphic, vertical 205:251 aspect ratio, designed natively for a rectangular Redmi Watch 5 Lite display (safe rounded corners). The entire rectangle is the dial. Integrate theme-specific artwork across the edges and corners; arrange hour references near the rounded rectangular perimeter at correct clock angles. Do not place a small circular dial inside a large black rectangle. Keep approximately 70% true pure black, distributed intentionally throughout the design. Frame optional metrics inside crisp, dark, theme-matched capsules/bevels or progress arcs with clean, separable glowing icons (heart, lightning bolt, flame, footsteps) and high-contrast numeric space. Use striking localized highlights, coherent materials, a readable centered analog hand arrangement and distinct extractable components. Follow the user's theme and visual references without unnecessary reinterpretation. No physical watch, case, strap, wrist, product mockup, external bezel, perspective, or extra margins. Output only the screen artwork as a high-quality PNG. Apply digital, hybrid, or minimal AOD layout instead when specifically requested.

## Validación y entrega

Antes de entregar, revisa visualmente que el diseño sea vertical, rectangular nativo, con esquinas integradas, jerarquía legible, contraste, métricas limpiamente separables y fidelidad temática. Rechaza como resultado conforme un mockup, un dial circular aislado no solicitado o un lienzo horizontal. Si hay acceso al archivo, verifica formato, dimensiones y proporción real; no inventes mediciones. Si no se puede corregir un incumplimiento con las herramientas disponibles, decláralo brevemente.

Entrega el render PNG. Añade notas solo si se solicitan o si existe una limitación material de resolución, composición o compatibilidad. No declares que un render ya es instalable o que se ha validado físicamente en el reloj.
