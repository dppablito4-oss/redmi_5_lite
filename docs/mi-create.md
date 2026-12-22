# Mi Create y Esfera Studio

Esfera Studio abre, modifica y guarda proyectos localmente. [Mi Create](https://github.com/ooflet/Mi-Create), de ooflet y colaboradores, se puede instalar por separado para trabajar con los mismos archivos en su interfaz Qt. El enlace es opcional.

## Probar el editor

1. Abre una esfera y elige **Exportar → Proyecto FPRJ → Editar widgets y AOD**. El intercambio trabaja con una copia. Conserva también el archivo `.esfera.json` para mantener la estructura original del diseño.
2. Selecciona un widget. Puedes cambiar la posición, tamaño, imagen o fuente de datos. Pulsa Intro o sal del campo para aplicar cada valor. La hora y el porcentaje solo controlan la simulación. Las fuentes disponibles dependen del perfil.
3. En FPRJ, elige un color antes de crear un **Arco**, una **Barra**, **Cifras** o una **Lista**. Los dos últimos crean también los PNG. Las imágenes estáticas se añaden desde **Recursos**. Las barras siguen la convención de nombre `LineProgress_` de Mi Create. Mantén el prefijo al renombrarlas.
4. **Crear AOD** copia la pantalla para editar la vista siempre encendida. Simplifícala antes de usarla. **Duplicar tema** genera otra variante en memoria. Cada una tiene su ZIP independiente. Puedes copiar y pegar widgets entre pantallas o usar **Guardar widget** y **Cargar widget** para conservarlos en una biblioteca de archivos ZIP del mismo perfil.
5. Usa **Guardar ZIP** por cada tema que tenga un punto. Los cambios del diálogo de intercambio se mantienen en memoria hasta la descarga. Comprueba que el navegador completó el guardado antes de cerrar. El guardado automático de pestañas de Esfera solo se aplica al convertir a capas.

Para editar un archivo existente, usa **Abrir** con un ZIP o selecciona el FPRJ y sus PNG juntos. **Nuevo → Carpeta Mi Create** conserva la estructura de las carpetas. La carpeta admite `nombre.fprj`, `images/` y, opcionalmente, `AOD/AOD.fprj` con `AOD/images/`. También admite GMF experimental, con `wfDef.json`, `elementsNormal`, `elementsAod`, `images/` e `images_aod/`. En GMF puedes editar propiedades y reorganizar elementos. Los campos complejos se introducen como JSON.

Las carpetas se filtran a descriptores y PNG. Un ZIP de intercambio debe contener solo esos tipos de archivo. Se admiten 512 entradas, 32 MiB tanto cargados como descomprimidos, 1 MiB por descriptor UTF-8 y 5 MiB por PNG estático de hasta 2048 px por lado. El límite conjunto es de 16 megapíxeles. Se rechazan rutas inseguras, enlaces, duplicados y XML con DTD. Los ZIP de ilustraciones de Esfera sin descriptor siguen su flujo habitual.

## Vincular la aplicación de escritorio

Usa Python 3.12 con el entorno de Esfera activado, Git y Node, como se indica en el [README](../README.md). Ejecuta desde la raíz del repositorio en una sesión gráfica. La preparación requiere acceso a GitHub y PyPI y crea un entorno Python independiente. No sobrescribe carpetas existentes.

```bash
npm --prefix editor ci
npm --prefix editor run build
python tools/prepare_mi_create.py
python -m watchfaces.editor --mi-create external/mi-create
```

La preparación selecciona la [revisión fijada](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06), deja fuera de la copia de trabajo `src/compiler` y desactiva por defecto la búsqueda de actualizaciones en esa copia. Los ajustes previos del usuario tienen prioridad. El editor web funciona sin red. Mi Create tiene sus propios ajustes, complementos y dependencias de escritorio Qt.

Al vincular esta carpeta, Esfera lee los identificadores, nombres, tamaños y fuentes de datos disponibles en Mi Create. En la revisión fijada se reconocieron 22 perfiles y 44 entradas para el 3652. Los perfiles adicionales se usan para simular proyectos existentes. También puedes pasar a `--mi-create` la ruta de un ejecutable de confianza que acepte un FPRJ como argumento. En ese caso se usa el catálogo básico de Esfera. La aplicación de escritorio de Esfera acepta la ruta en la variable de entorno `ESFERA_MI_CREATE` al iniciarse.

**Exportar → Proyecto FPRJ → Abrir en Mi Create** crea una copia con el FPRJ y sus imágenes en `out/editor-projects/mi-create/proyecto-…/`, o bajo la carpeta de proyectos configurada. Lanza Mi Create como otro proceso en ese equipo. En Linux sin sesión gráfica, el botón se llama **Guardar para Mi Create** y deja la copia en disco. Las modificaciones se recuperan con **Nuevo → Carpeta Mi Create**. El botón solo envía proyectos generados por Esfera. Para continuar en Mi Create desde el diálogo de intercambio, descarga y descomprime el ZIP y abre el FPRJ principal allí.

## Qué llega al reloj

**Convertir a capas** crea una pestaña del Redmi Watch 5 Lite (3652, 410 × 502). Se reconstruyen las agujas y sus pivotes dentro de las geometrías admitidas, o la hora digital de Esfera. Las imágenes adicionales se incorporan bajo las agujas. Los datos y la tipografía se adaptan a los módulos de Esfera. Revisa el resultado, los indicadores y el orden visual antes de volver a exportar. El ZIP conserva el proyecto intercambiado y sus recursos. Las miniaturas y vistas previas existentes del ZIP pueden representar la versión anterior.

AOD, GMF, otros modelos, arcos, barras y widgets sin equivalencia se quedan en el intercambio. Las vistas previas son aproximadas y no certifican compatibilidad. Los atributos que no entiende la vista pueden conservarse en el archivo. Para obtener un BIN, el editor regenera el proyecto desde capas admitidas y lo somete al flujo local de compilación y validación de siempre. Ningún FPRJ subido se pasa directamente al compilador. Solo el propietario puede confirmar una prueba física.

## Créditos

Consulta [Créditos y licencias](../THIRD_PARTY_NOTICES.md) y el [registro de herramientas](toolchain-lock.md).

## Prueba de integración opcional

En Linux, tras preparar Mi Create y compilar la interfaz, puedes ejecutar la prueba real con Chromium. La prueba inicia Qt sin pantalla con una configuración temporal, comprueba las entradas del catálogo y verifica que Mi Create carga los PNG del FPRJ enviado por el navegador. Requiere un Chromium instalado para Playwright o la variable `CHROMIUM_PATH` con la ruta del ejecutable.

```bash
ESFERA_TEST_MI_CREATE=1 npm --prefix editor run test:e2e -- --grep "pinned Qt"
```
