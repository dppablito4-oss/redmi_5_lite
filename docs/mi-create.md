# Mi Create y Esfera Studio

Esfera Studio abre, modifica y guarda proyectos localmente. La edición integrada incorpora parte del motor Python de Mi Create, de ooflet y colaboradores, y usa la ventana y los controles de Esfera. [Proyecto original](https://github.com/ooflet/Mi-Create).

## Probar el editor

1. Abre una esfera y elige **Exportar → Proyecto FPRJ → Editar widgets y AOD**. El intercambio trabaja con una copia. Conserva también el archivo `.esfera.json` para mantener la estructura original del diseño.
2. Selecciona un widget. Puedes cambiar la posición, tamaño, imagen o fuente de datos. Pulsa Intro o sal del campo para aplicar cada valor. La hora y el porcentaje solo controlan la simulación. Las fuentes disponibles dependen del perfil.
3. En FPRJ, elige un color antes de crear un **Arco**, una **Barra**, **Cifras** o una **Lista**. Los dos últimos crean también los PNG. Las imágenes estáticas se añaden desde **Recursos**. Las barras siguen la convención de nombre `LineProgress_` de Mi Create. Mantén el prefijo al renombrarlas.
4. **Crear AOD** copia la pantalla para editar la vista siempre encendida. Simplifícala antes de usarla. **Duplicar tema** genera otra variante en memoria. Cada una tiene su ZIP independiente. Puedes copiar y pegar widgets entre pantallas o usar **Guardar widget** y **Cargar widget** para conservarlos en una biblioteca de archivos ZIP del mismo perfil.
5. Usa **Guardar ZIP** por cada tema que tenga un punto. Los cambios del diálogo de intercambio se mantienen en memoria hasta la descarga. Comprueba que el navegador completó el guardado antes de cerrar. El guardado automático de pestañas de Esfera solo se aplica al convertir a capas.

Para editar un archivo existente, usa **Abrir** con un ZIP o selecciona el FPRJ y sus PNG juntos. **Nuevo → Carpeta Mi Create** conserva la estructura de las carpetas. La carpeta admite `nombre.fprj`, `images/` y, opcionalmente, `AOD/AOD.fprj` con `AOD/images/`. También admite GMF experimental, con `wfDef.json`, `elementsNormal`, `elementsAod`, `images/` e `images_aod/`. En GMF puedes editar propiedades y reorganizar elementos. Los campos complejos se introducen como JSON.

Las carpetas se filtran a descriptores y PNG. Un ZIP de intercambio debe contener solo esos tipos de archivo. Se admiten 512 entradas, 32 MiB tanto cargados como descomprimidos, 1 MiB por descriptor UTF-8 y 5 MiB por PNG estático de hasta 2048 px por lado. El límite conjunto es de 16 megapíxeles. Se rechazan rutas inseguras, enlaces, duplicados y XML con DTD. Los ZIP de ilustraciones de Esfera sin descriptor siguen su flujo habitual.

## Empaquetar el motor en Esfera Studio

En Windows x64, completa primero la [preparación de escritorio](editor-desktop.md#desarrollar-y-empaquetar) con Python 3.12, Node, Git e Inno Setup. Con el entorno virtual activo, ejecuta desde la raíz:

```powershell
python -m pip install -r desktop/mi-create-requirements.txt
python -m desktop.build --with-mi-create
```

El build recupera la revisión fijada de Mi Create, prepara su parser FPRJ, la lógica de identificación de widgets GMF y sus datos de dispositivos, y empaqueta el módulo con PyInstaller. Ya instalado, el ejecutable de Esfera usa ese módulo en su proceso Python. El instalador y el ZIP portable se generan en `out/windows/mi-create/` con los avisos, la GPLv3 y una copia del subconjunto fuente de Mi Create. Qt, el lanzador original, sus complementos y el compilador de terceros quedan fuera del paquete integrado.

Dentro de **Editar widgets y AOD**, **Revisar con Mi Create** analiza el descriptor actual. Indica el número de widgets leídos y los tipos desconocidos. Conserva el descriptor y las imágenes. El catálogo incluye 22 perfiles y 44 fuentes para el Redmi Watch 5 Lite. Los otros perfiles sirven para previsualizar. La revisión cubre el descriptor. La compilación y validación del BIN tienen su propio flujo.

Para distribuir la edición integrada, confirma los permisos sobre el código y recursos de Esfera y ofrece el código fuente correspondiente al ejecutable que publiques. El ZIP de licencias preparado por el build cubre el subconjunto de Mi Create. [Condiciones de distribución](../THIRD_PARTY_NOTICES.md).

## Qué llega al reloj

**Convertir a capas** crea una pestaña del Redmi Watch 5 Lite (3652, 410 × 502). Se reconstruyen las agujas y sus pivotes dentro de las geometrías admitidas, o la hora digital de Esfera. Las imágenes adicionales se incorporan bajo las agujas. Los datos y la tipografía se adaptan a los módulos de Esfera. Revisa el resultado, los indicadores y el orden visual antes de volver a exportar. El ZIP conserva el proyecto intercambiado y sus recursos. Las miniaturas y vistas previas existentes del ZIP pueden representar la versión anterior.

AOD, GMF, otros modelos, arcos, barras y widgets sin equivalencia se quedan en el intercambio. Las vistas previas son aproximadas y no certifican compatibilidad. Los atributos que no entiende la vista pueden conservarse en el archivo. Para obtener un BIN, el editor regenera el proyecto desde capas admitidas y lo somete al flujo local de compilación y validación de siempre. Ningún FPRJ subido se pasa directamente al compilador. Solo el propietario puede confirmar una prueba física.

## Créditos

Consulta [Créditos y licencias](../THIRD_PARTY_NOTICES.md) y el [registro de herramientas](toolchain-lock.md).

## Probar desde fuentes en Linux

Con el entorno de Esfera activo, prepara el módulo y ejecuta las pruebas del puente local. Para usar el editor integrado desde fuentes, ejecuta `python -m watchfaces.editor` tras exportar `PYTHONPATH`.

```bash
python -m pip install -r desktop/mi-create-requirements.txt
python -m tools.prepare_mi_create
npm --prefix editor run build
export PYTHONPATH="$PWD/external/mi-create-backend"
ESFERA_TEST_MI_CREATE=1 npm --prefix editor run test:e2e -- --grep "embedded Mi Create"
```
