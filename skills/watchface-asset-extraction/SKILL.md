---
name: watchface-asset-extraction
description: Extrae fondo, agujas, tapa, marcas y números de una referencia para Redmi Watch 5 Lite. Prepara watchface_assets.zip con PNG y módulos editables de Esfera Studio. Úsala con renders completos, fragmentos y peticiones de paquetes de recursos.
---

# Extracción para Esfera Studio · versión 2.0

## Encargo y límites

Trabaja con la imagen original que el usuario señale. Acepta una esfera completa, un recorte identificado o varios fragmentos. Si solo se solicitan instrucciones, devuelve el prompt adecuado. Para extraer una pieza ausente o ambigua, pide la referencia que falta. Usa el render completo para la escala y los recortes para el detalle. Si solo hay recortes, declara qué posición o escala es provisional.

Separa fielmente el arte. Conserva la forma, los materiales, la iluminación, las zonas negras y los reflejos. Reconstruye solo pequeñas oclusiones y el orificio del eje cuando proceda. Un render plano no permite recuperar con exactitud píxeles ocultos. No inventes piezas, cifras de actividad ni una tipografía que el usuario no pidió. Si el usuario solicita diseñar numeración nueva, usa su indicación de estilo.

## Las cinco capas registradas

Crea cada pieza por separado desde la referencia original. Usa el mismo sistema de coordenadas para las cinco. El lienzo final mide **410 × 502 px** en vertical y el eje virtual está en **(205, 251)**. Si el generador entrega otra resolución, lleva el rectángulo completo al destino con una sola escala uniforme y remuestreo de calidad. Para un lienzo centrado, usa el mínimo de 410/ancho y 502/alto. Rellena los márgenes del fondo con negro opaco y los demás con transparencia. No centres las manecillas por la caja de sus píxeles. Otro dispositivo necesita su propio perfil.

| Archivo canónico | Instrucción para la extracción |
|---|---|
| `background.png` | Entrega únicamente la ilustración de fondo, completamente opaca. Elimina agujas, tapa, escalas, números, textos de interfaz, iconos, valores y marcos de indicadores. Conserva los anillos y estructuras que pertenezcan al arte. Reconstruye localmente las zonas cubiertas. |
| `hour_hand.png` | Aísla la aguja de las horas. Conserva el ancho, la punta, la curvatura y el contrapeso. Gírala como pieza rígida hasta las 12. |
| `minute_hand.png` | Aísla el minutero completo. Conserva su longitud relativa al horario y el material de su raíz. Orienta a las 12. |
| `second_hand.png` | Aísla el segundero. Conserva las líneas finas y el contrapeso, incluido el brillo propio. Orienta a las 12. |
| `pivot_cap.png` | Aísla solo la tapa que cubre la unión. Centra su pivote funcional aunque la silueta sea irregular. |

Para las tres agujas, la coordenada de giro es invisible. Cierra el orificio de montaje con el material original, sin añadir tornillos, aros, bases ni tapas. Conserva las perforaciones decorativas ajenas al eje. El exterior de cada pieza aislada debe tener alfa real. No borres el negro del arte ni añadas un patrón de transparencia.

El importador elimina únicamente márgenes transparentes simétricos de agujas y tapa para conservar el eje. Las anchuras nativas son 20/20/44 px en estándar y 64/80/44 px en ancho, siempre a 502 px de alto. La tapa admite 20 × 20 o 56 × 56. Si la silueta excede estos tamaños o un píxel con alfa mayor de 16 alcanza un radio de 205 px en una aguja, informa del riesgo. Conserva la pieza para editar, sin reducirla o recortarla a escondidas.

## Recursos opcionales

- **Marcas**. Aísla una sola marca gruesa y una fina. Nómbralas `marca_gruesa.png` y `marca_fina.png`. Orienta su extremo exterior hacia arriba. Cada PNG lleva un pequeño margen transparente. El editor coloca 12 gruesas y 48 finas mediante rayos de 6° y el borde redondeado del modelo. Si solo proporcionas un tipo, se mostrará ese grupo.
- **Números ilustrados**. Un PNG por hora con el dibujo vertical, margen transparente y escala consistente. Usa `1_nombre.png` hasta `12_nombre.png`, también para romanos. Por ejemplo, el dibujo XII corresponde a `12_oro.png`. No uses `0.png`, `XII.png` ni una lámina conjunta. Una imagen por hora tiene preferencia sobre su texto.
- **Números de texto**. Si no se necesitan dibujos, elige `arabic`, `roman` (IV) o `clock-roman` (IIII) en el manifiesto. También puedes incluir hasta 4 fuentes TTF, OTF, WOFF o WOFF2 (máx. 2 MiB cada una) en la raíz del ZIP y vincularlas desde `esfera.json` con `"fonts": {"numbers": "Display.ttf", "data": "mono.woff2"}`.
- Los cinco nombres ingleses de la versión 1.2 siguen funcionando. También se aceptan `fondo`, `horario`, `minutero`, `segundero` y `eje`. El sufijo opcional empieza por guion bajo y usa letras ASCII, cifras, guion o guion bajo entre segmentos. Ejemplo válido, `segundero_auto_rojo.png`. Usa un solo archivo por destino. No dupliques una pieza con el nombre inglés y el español.

## Manifiesto opcional para distribuir datos

Si el usuario pide datos, posiciones o numeración de texto, añade `esfera.json` UTF-8 en la raíz. Usa solo los campos del ejemplo. Omite los que no necesites salvo `version`. Evita incluir valores de muestra en el fondo. Elige únicamente los módulos solicitados o claramente visibles en la referencia.

```json
{
  "version": 1,
  "name": "Orbita IA",
  "insetPx": 18,
  "numbers": "roman",
  "modules": [
    {"id": "battery", "x": 161, "y": 119},
    {"id": "heart", "x": 111, "y": 322},
    {"id": "steps", "x": 211, "y": 322}
  ]
}
```

- `name` admite hasta 60 caracteres. `insetPx` es un entero entre 8 y 80. Predeterminado 18. `numbers` admite también `none`, predeterminado para horas sin PNG.
- Cada módulo recibe únicamente `id`, `x` e `y`. Las coordenadas son enteros desde la esquina superior izquierda del lienzo hasta la esquina superior izquierda del recuadro. Reserva 112 × 65 px para `date` y 88 × 47 px para los demás. Respeta el contorno con esquinas de radio 110 px. Evita solapamientos entre módulos, tapa y números. Usa cada ID una sola vez.
- Calendario y actividad disponibles · `date` (día, mes y día de la semana agrupados) o por separado `day`, `month` y `weekday` (sin mezclar `date` con los separados); además `year`, `steps`, `calories`, `stepGoal`, `calorieGoal`, `standing`.
- Salud y estado · `battery`, `heart`, `heartZone`, `sleepScore`, `bluetooth`, `lock`, `sleep`. Los tres últimos usan 0 y 1. `stress` es experimental y requiere confirmación al exportar. No intentes incluir esa confirmación en el manifiesto.
- `distance` y `temperature` sirven para vista previa y PNG. Si el objetivo es un BIN, explica esta limitación antes de incluirlos. No inventes códigos para otros sensores.
- Sin manifiesto, el editor interpreta los archivos por nombre. Sin módulos declarados, la capa de datos permanece oculta.

## Validación y entrega

1. Vuelve a abrir cada PNG. Comprueba formato, dimensiones, orientación, alfa, escala y registro. Los recursos auxiliares pueden ir recortados con transparencia hasta 1024 × 1024. Evita PNG animados. Comprueba una composición con las agujas en varias horas cuando sea posible.
2. Genera `watchface_assets.zip` con los archivos directamente en la raíz. Usa ZIP almacenado o Deflate, sin cifrado, directorios, enlaces, miniaturas, referencias ni archivos del sistema. Límites de entrada de Esfera Studio: hasta 24 archivos (19 PNG, hasta 4 fuentes de 2 MiB cada una y un manifiesto de hasta 16 KiB), 5 MiB por PNG, cinco millones de píxeles en total y 32 MiB tanto comprimido como descomprimido.
3. Verifica que el ZIP abre, que cada archivo pasa su CRC y que no hay destinos duplicados. Si dispones del repositorio, ejecuta desde su raíz el siguiente control con Python y las dependencias instaladas.

```bash
PYTHONPATH=src python -c "from pathlib import Path; from watchfaces.asset_pack import import_pack; p=import_pack(Path('watchface_assets.zip').read_bytes()); print(len(p['assets']), p['warnings'])"
```

4. Entrega el ZIP y enumera únicamente faltantes, decisiones provisionales o avisos importantes. Los paquetes parciales son válidos. Si solo pidieron una pieza, incluye también su PNG suelto. Si no tienes acceso a los bytes, indica qué pudiste producir y verificar. No declares compatibilidad física basándote en una imagen, la importación o la compilación.
