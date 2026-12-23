# Arcos, barras, AOD e importación FPRJ 3652 en Esfera Studio

Esfera Studio integra de forma **nativa** (exclusivamente para **Redmi Watch 5 Lite / DeviceType 3652 / 410 × 502**) los widgets de progreso (`Shape="42"`), la pantalla siempre encendida (**AOD**, `AOD/AOD.fprj`) y la importación directa de paquetes/carpetas `.fprj` compatibles.

No es necesario empaquetar ni instalar un motor separado de Mi Create ni incluir `xmltodict`. El instalador único de Windows (`out/windows/installer.exe`) y la versión portable incluyen todo.

## Qué se añade de forma nativa

- **Arcos y barras de progreso (`Progreso`, `Shape="42"`):**
  - Disponibles en la barra de herramientas (**Datos → Arcos y barras de progreso**) y en el panel de **Capas**.
  - Fuentes 3652 admitidas: Batería (`0841`), Objetivo de pasos (`1021`), Objetivo de calorías (`1023`), Pasos (`0821`), Calorías activas (`0823`), Pulso (`0822`), Puntuación de sueño (`0828`) y Estrés experimental (`0826`, requiere confirmación).
  - La pista de fondo se rasteriza en `background.png` y el color activo se genera como PNG independiente (`progress-<id>.png`), evitando registros vacíos en EasyFace 4.51.
  - Previsualización con deslizador **Muestra %** y arrastre directo en el lienzo.
- **Pantalla AOD (`Activa | AOD`):**
  - Botón **+ AOD** en el panel de **Capas** para crear una segunda pantalla a partir de la activa (en analógico se omite el segundero y los contadores pesados; en digital solo se incluyen fondo y hora).
  - Compila un `.bin` de 2 pantallas (`screen_count == 2`) con EasyFace 4.51 y valida píxel a píxel las imágenes de ambas pantallas.
- **Importación directa `.fprj` 3652:**
  - **Abrir** acepta `.zip` con `.fprj` + PNGs, o **Nuevo → Carpeta FPRJ (3652)** para carpetas completas (incluida `AOD/AOD.fprj`).
  - Convierte directamente a una pestaña nativa de Esfera Studio con fondo, imágenes adicionales, agujas/digital, indicadores, arcos/barras y AOD.

## Estado de validación

- Los `.bin` generados con arcos, barras y AOD pasan `VALIDATION_OK` en escritorio (verificando descriptores de sección 0, 2, 3 y 7, `screen_count`, `rid`, offsets y píxeles decodificados).
- La confirmación física **`DEVICE_TESTED`** corresponde al propietario en su Redmi Watch 5 Lite (FW 5.2.154).
