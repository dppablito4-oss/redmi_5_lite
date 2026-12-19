# Esfera Studio

Prototipo local para editar una esfera analógica del Redmi Watch 5 Lite. React y TypeScript dibujan y editan las capas en Canvas. Python 3.12 y Pillow preparan los archivos importados y reutilizan la generación de FPRJ, las vistas previas y la validación del repositorio.

## Arranque en Windows

Desde la raíz del repositorio, con Python 3.12 y Node.js 22.12 o posterior:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
npm.cmd --prefix editor ci
npm.cmd --prefix editor run build
.\.venv\Scripts\python.exe -m watchfaces.editor
```

Abre **http://127.0.0.1:8765/**. Si el puerto está ocupado, añade `--port 8766` al último comando. El servidor escucha en la interfaz local.

## Edición y salida

1. Selecciona una capa e importa un PNG, JPEG o WebP. También puedes soltar una imagen en el lienzo o en el área de importación. Pillow corrige la orientación EXIF y reduce la imagen de trabajo a un máximo de 2048 px por lado. El archivo de origen se conserva intacto. El límite de importación es 32 MB y 64 megapíxeles.
2. Arrastra el arte sobre el lienzo o cambia su posición, ancho y alto en **Propiedades**. Usa **Encajar** para conservar la proporción dentro de la capa, **Rellenar** para ocuparla con recorte o **Estirar** para ajustar ambos ejes. El contraste y la saturación se ajustan por capa. El botón del ojo cambia su visibilidad.
3. Para importar una manecilla, usa arte con fondo transparente, orientado a las 12, y alinea su base con la cruz del centro. El archivo de salida tiene el tamaño fijo de su recurso nativo y debe ser opaco en el pivote. La tapa también usa transparencia.
4. En **Vista previa** elige una hora y reproduce el movimiento. El editor arranca con Órbita, una esfera original de muestra.
5. En **Exportar**, elige **Capas PNG** para guardar los siete recursos individualmente, incluidas las capas ocultas. Elige **Proyecto FPRJ** para obtener además el proyecto nativo, sus recursos optimizados y cuatro vistas previas. Si la validación falla, el editor muestra el motivo.

| Capas | Salida por capa | Uso en el FPRJ |
| --- | --- | --- |
| Fondo, números, letras | 410 × 502 px | Las capas visibles se combinan sobre fondo negro. |
| Horario y minutero | 20 × 502 px | Manecillas nativas con pivote (10, 251). |
| Segundero | 44 × 502 px | Manecilla nativa con pivote (22, 251). |
| Tapa del eje | 20 × 20 px | Recurso fijo centrado. |

La exportación FPRJ conserva hasta 256 colores por recurso validado y reserva negro para las cuatro esquinas y el centro del fondo, como exige el validador actual. El prototipo produce `PROJECT_OK` cuando la validación pasa. La compilación a BIN sigue el [flujo nativo del repositorio](../docs/native-5.2.154.md). La sesión de edición permanece en memoria hasta recargar o cerrar la pestaña.

Tras instalar las herramientas fijadas para la compilación, extrae el ZIP y usa su carpeta `images` con el comando existente. Sustituye la ruta, el nombre y el ID por los de tu exportación.

```powershell
.\.venv\Scripts\watchfaces.exe native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --images out/esfera-746000001/images --id 746000001 --title Orbita --out out/orbita-bin
```
