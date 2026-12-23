# Herramientas de Mi Create en Esfera Studio

Esfera Studio integra de forma **nativa** (exclusivamente para **Redmi Watch 5 Lite / DeviceType 3652 / 410 × 502**) los widgets de progreso (`Shape="42"`), la pantalla siempre encendida (**AOD**, `AOD/AOD.fprj`) y la importación directa de paquetes/carpetas `.fprj` compatibles.

No es necesario empaquetar ni instalar un motor separado de Mi Create ni incluir `xmltodict`. El instalador único de Windows (`out/windows/installer.exe`) y la versión portable incluyen todo.

## Qué se añade de forma nativa

- **Arcos y barras de progreso (`Progreso`, `Shape="42"`):**
  - Disponibles en la barra de herramientas (**Datos → Arcos y barras de progreso**) y en el panel de **Capas**.
  - Fuentes 3652 admitidas: Batería (`0841`), Objetivo de pasos (`1021`), Objetivo de calorías (`1023`), Pasos (`0821`), Calorías activas (`0823`), Pulso (`0822`), Puntuación de sueño (`0828`) y Estrés experimental (`0826`, requiere confirmación).
  - La pista de fondo se rasteriza en `background.png` y el color activo se genera como PNG independiente (`progress-<id>.png`), evitando registros vacíos en EasyFace 4.51.
  - Previsualización con deslizador **Muestra %** y arrastre directo en el lienzo.
- **Pantalla AOD (`Activa | AOD`):**
  - Botón **+ AOD** en **Capas**. En el perfil analógico se exportan el fondo, la hora, el minuto y la tapa central. En el perfil digital se exportan el fondo, la hora y los indicadores de calendario que actives en esa pantalla.
  - Compila un `.bin` de 2 pantallas (`screen_count == 2`) con EasyFace 4.51 y valida píxel a píxel las imágenes de ambas pantallas.
- **Importación directa `.fprj` 3652:**
  - **Abrir** acepta `.zip` con `.fprj` + PNGs, o **Nuevo → Carpeta FPRJ (3652)** para carpetas completas (incluida `AOD/AOD.fprj`).
  - Convierte directamente a una pestaña nativa de Esfera Studio con fondo, imágenes adicionales, agujas/digital, indicadores, arcos/barras y AOD.
  - Conserva los juegos de cifras, días y meses compatibles y la textura activa de los indicadores de progreso.

## Cifras, fecha y reutilización

- En **Datos → indicador → Cifras del indicador** se ajustan de 1 a 6 cifras, la alineación, la separación de 0 a 12 px, el giro de −180° a 180° y los ceros iniciales. El giro se realiza sobre el borde superior izquierdo, central o derecho según la alineación. **Opacidad del valor** controla la transparencia de las imágenes que componen el valor.
- **Fecha y día** ofrece DD/MM, MM/DD, DD/MM/AAAA, MES DD y DD MES. También puedes colocar por separado el día, el mes numérico, el mes abreviado, el año y el día semanal. Para personalizar el calendario, carga de `0.png` a `6.png` (domingo a sábado) o de `1.png` a `12.png` (enero a diciembre).
- **Guardar widget** descarga un archivo `.esfera-widget.json` con el indicador, arco o barra y sus recursos. **Cargar widget** lo aplica a la pantalla actual. Para un indicador del mismo tipo actualiza el existente. **Duplicar widget** añade otra barra o arco conservando su textura. **Nuevo → Duplicar esfera** copia el proyecto completo con sus pantallas.
- En un proyecto digital con AOD, abre un indicador de calendario y pulsa **Copiar a AOD**. Puedes editar la copia de forma independiente y usar **Copiar a Activa** para volver a aplicarla a la pantalla principal.

## Cobertura pendiente del perfil 3652

| Función de referencia | Estado |
| --- | --- |
| Unidad que sigue a las cifras | La fila admite una unidad fija. EasyFace 4.51 emitió una referencia vacía al compilar `_ref[DataDay]` para el 3652. |
| Contenedores y temas dependientes del dispositivo | Las capas y pestañas editables cubren la organización del diseño. Queda pendiente exportar contenedores vinculados y variantes de tema en el mismo BIN. |
| Animaciones, accesos táctiles y disparadores | Pendientes de un flujo validado para 3652. La documentación de Mi Create limita la visibilidad condicional numérica a otros modelos. |
| Distancia y temperatura | Disponibles en vista previa. Queda por confirmar la escala de distancia y el signo de temperatura. |
| Otros perfiles, GMF y publicación | Quedan fuera del flujo local de Esfera Studio para el 3652. |

Referencias de comportamiento y formato. [Digital Numbers en Mi Create](https://ooflet.github.io/docs/widgets/number/) · [Introducción a Mi Create](https://ooflet.github.io/docs/quickstart/intro/) · [Ejemplo 3652 fijado en el toolkit](https://github.com/small2cats/xiaomi-watchface-toolkit/blob/305ef1dee1a98cd84f2471b4b378aff318636d15/examples/generate_showcase_faces.py#L240-L284).

## Estado de validación

- Los `.bin` generados con arcos, barras y AOD pasan `VALIDATION_OK` en escritorio (verificando descriptores de sección 0, 2, 3 y 7, `screen_count`, `rid`, offsets y píxeles decodificados).
- La prueba con EasyFace 4.51 verifica la alineación y la posición compilada, el número de cifras, la separación, los ceros iniciales, el ángulo y el calendario de la segunda pantalla. Chrome cubre la persistencia de los ajustes, el archivo de widget, los PNG del calendario y la exportación FPRJ.
- El 22 de diciembre de 2026 se compiló en Chrome local una copia de Reactor Cian con batería de tres cifras, alineación derecha, 2 px de separación, giro de 8° y opacidad del 80 %. El BIN `746241806` conservó el mes abreviado y los tres arcos, obtuvo `VALIDATION_OK` y quedó en 238 156 B. SHA-256 `28000f1175adc7d61ee811848817ee4d8485ff6383c90fdeb9d7b8054f52e846`.
- La confirmación física **`DEVICE_TESTED`** corresponde al propietario en su Redmi Watch 5 Lite (FW 5.2.154).
