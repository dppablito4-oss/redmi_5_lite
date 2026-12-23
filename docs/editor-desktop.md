# Esfera Studio para Windows

La rama `experimental/desktop-pywebview` parte de `experimental/digital-watchfaces` en `60436a0`. Incluye el editor analógico y [Núcleo](editor-digital.md). Ambas ediciones funcionan con la misma interfaz TypeScript y el mismo motor Python.

## Elegir una edición

| | Instalador por usuario | Portable |
| --- | --- | --- |
| Archivo generado | `out/windows/installer.exe` | `out/windows/Esfera-Studio-Portable.zip` |
| Inicio | Ejecutar el instalador y abrir Esfera Studio desde Inicio | Extraer el ZIP completo y ejecutar `Esfera Studio.exe` |
| Programa | `%LOCALAPPDATA%\Programs\Esfera Studio` por defecto | Carpeta extraída, incluidos `_internal` y `portable.ini` |
| Datos | `%LOCALAPPDATA%\Esfera Studio` | `Datos` junto al ejecutable |
| Actualización | Cerrar el editor y ejecutar el instalador nuevo | Extraer a una carpeta nueva y copiar `Datos` con el editor cerrado |
| Desinstalación | Aplicaciones instaladas de Windows. Los datos se conservan | Respaldar `Datos` antes de retirar la carpeta |

Para trabajar se necesita Windows x64 con [WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) y .NET Framework 4.6.2 o posterior. Python y las dependencias del editor se incluyen. Node.js se usa durante la construcción. Los ejecutables locales carecen de firma Authenticode. El instalador utiliza Inno Setup en español, sin elevación, con acceso directo opcional en el escritorio. Para comprobar una descarga local usa `Get-FileHash` y compara con `out/windows/SHA256SUMS.txt`.

### Dónde quedan los avances

**Ajustes de escritorio → Abrir carpeta de datos** muestra la ubicación real. La carpeta `proyectos` contiene un `.esfera.json` por documento y `workspace.json` con la pestaña activa y las cerradas. `compilaciones` conserva proyectos, registros, informes y BIN. `WebView2` contiene el perfil del motor. `herramientas.json` guarda únicamente la ruta al conjunto de herramientas que se haya vinculado.

La copia instalada y la portable mantienen espacios separados. El servidor de desarrollo conserva `out/editor-projects/`. Las copias iniciales son independientes y los cambios posteriores no se sincronizan. Usa **Guardar copia** para obtener un JSON portátil y **Abrir** para incorporarlo en otra edición. Mantén un respaldo de `proyectos` antes de mover datos. Los recursos pueden incluir imágenes y fuentes personales.

El cierre espera a que termine la escritura del último campo y del índice de pestañas. Si hay una importación o una exportación en curso, termina esa operación antes de cerrar. Si falla la escritura o hay un conflicto, cancela el cierre y guarda una copia. La aplicación mantiene una sola sesión por carpeta de datos.

### Activar la compilación BIN

El instalador abre **Completa (recomendada)** con las seis casillas marcadas, incluso al reinstalar después de una selección personalizada. El editor visual, el motor Python y las plantillas analógicas y digitales pertenecen al paquete base. EasyFace 4.51 y el validador BIN son opcionales. El acceso directo al escritorio también viene marcado y se puede desmarcar.

Al instalar se reutiliza el conjunto vinculado si las tres huellas son correctas. Si falta, el instalador obtiene los componentes seleccionados desde los repositorios de [EasyFace 4.51](https://github.com/m0tral/EasyFace/releases/tag/v4.51) y [Xiaomi Watchface Toolkit](https://github.com/small2cats/xiaomi-watchface-toolkit/tree/305ef1dee1a98cd84f2471b4b378aff318636d15). Solo se extraen `Compiler.exe` y `DeviceInfo.db` del ZIP. El validador se descarga como `xiaomi_bin_fixer.py` desde la revisión fijada. El módulo `desktop/components.py` exige HTTPS, limita el tamaño y verifica el SHA-256 del ZIP y de cada archivo antes de guardarlo en `componentes`, dentro de los datos de cada edición.

Para instalar sin red, desmarca ambas herramientas. Si una descarga falla, la aplicación sigue disponible. Para instalaciones silenciosas sin red, usa `/SILENT /COMPONENTS=editor,motor,analog,digital`. Cada descarga aplica un plazo límite total (60 s por archivo) y verifica HTTPS en cada redirección. En la versión instalada y la portable, **Ajustes de escritorio → Instalar herramientas** reintenta las descargas pendientes y habilita BIN al verificar el conjunto. Desmarcar una opción omite su descarga y conserva las herramientas anteriores. El editor no busca actualizaciones al arrancar.

PNG y FPRJ están disponibles desde el inicio. Los paquetes de distribución excluyen EasyFace, el toolkit externo y las rutas privadas del equipo. La [ficha de herramientas](toolchain-lock.md) detalla procedencia, versiones y hashes. No se ha confirmado permiso para redistribuir el ejecutable de EasyFace.

En **Ajustes de escritorio → Vincular herramientas** selecciona el directorio que contiene ambas subcarpetas. Para una copia del repositorio ya preparada es `external`.

```text
external/
  easyface-4.51/
    Compiler.exe
    DeviceInfo.db
  xiaomi-watchface-toolkit/
    xiaomi_bin_fixer.py
```

El selector comprueba las tres huellas antes de cambiar la configuración y conserva el enlace anterior si fallan. Si mueves la ruta o cambias de equipo, vuelve a vincular las herramientas. También puedes usar esta estructura dentro de la carpeta de datos sin crear un enlace previo. **Exportar → BIN** conserva el flujo real `build_native` con EasyFace 4.51. Un BIN validado en escritorio sigue pendiente de prueba en el reloj.

## Desarrollar y empaquetar

Desde la raíz, con Python 3.12 x64, Node.js y [Inno Setup 6](https://jrsoftware.org/isinfo.php) con idioma español. La sesión de referencia utilizó Inno Setup 6.7.3. Define la variable `ISCC` con la ruta completa a `ISCC.exe` si está fuera de las rutas estándar.

```powershell
py -3.12 -m venv .venv
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install -e ".[test]" -r desktop/requirements.txt
npm.cmd --prefix editor ci
& $python -m pytest -q -rs
& $python -m desktop.build
Get-Content out/windows/SHA256SUMS.txt
```

Los arcos, barras de progreso (`Shape="42"`), la pantalla AOD y la importación directa de proyectos FPRJ 3652 están integrados de forma nativa en Esfera Studio (ver [notas de integración](mi-create.md)), sin necesidad de empaquetar un motor aparte.

Para probar desde fuentes, ejecuta `npm.cmd --prefix editor run build` y después `& $python -m desktop.launcher`. Esta modalidad utiliza la misma carpeta de datos que la aplicación instalada. Para una **primera copia opcional** desde el editor del repositorio, cierra las sesiones y ejecuta el siguiente comando antes de crear proyectos en la edición instalada.

```powershell
& $python -m desktop.prepare_local --tools external --projects out/editor-projects
```

Los dos argumentos son independientes. La copia solo admite documentos e índice, deja intacto el origen y se detiene si ya existe el directorio de proyectos de destino. El instalador nunca importa documentos personales ni configura automáticamente herramientas de otro equipo.

### Arquitectura

- `desktop/launcher.py` abre un [pywebview](https://pywebview.flowrl.com/api/) con el motor Edge Chromium. Inicia el servidor existente en `127.0.0.1` con un puerto asignado por Windows, mantiene la comprobación de Host y Origin y apaga el servidor al terminar. La ventana limita la navegación al editor local y sus descargas. El puente JavaScript permite consultar el estado, abrir el directorio de datos, seleccionar una carpeta local o solicitar las dos herramientas fijadas.
- `editor/src/DesktopSettings.tsx` se activa cuando existe el puente nativo. El navegador conserva sus controles habituales. El guardado sigue usando la cola, las revisiones y la escritura atómica de la aplicación web.
- `desktop/build.py` reconstruye el frontend, genera un icono a partir de la geometría del favicon, congela el programa con [PyInstaller](https://pyinstaller.org/en/stable/runtime-information.html) en modo de carpeta y añade las licencias. El montaje usa un directorio temporal nuevo y rechaza ejecutables ajenos, configuraciones personales, bases de datos, registros y BIN. `desktop/setup.iss` instala el contenido común. Solo el ZIP recibe el marcador `portable.ini`.
- Las dependencias de escritorio están fijadas en `desktop/requirements.txt`. El núcleo de las esferas conserva su independencia de pywebview, PyInstaller y Node.js.

### Pruebas reproducibles

```powershell
$exe = "C:\ruta\a\Esfera Studio.exe"
$prueba = Start-Process -FilePath $exe -ArgumentList "--autoprueba" -WindowStyle Hidden -PassThru -Wait
$prueba.ExitCode
```

El modo de autoprueba crea un subdirectorio `prueba-*` independiente en la carpeta de datos y deja `resultado.json` al finalizar correctamente. El código de salida esperado es 0. Abre WebView2, comprueba el puente y Orbita, crea Núcleo, solicita un FPRJ y, si las herramientas están verificadas, compila un BIN. Cambia una coordenada con el campo enfocado y cierra inmediatamente para comprobar la persistencia. La prueba intercepta el clic de descarga para evitar diálogos de guardado y comprueba las respuestas del servidor. En caso de error, consulta `inicio.log` y `prueba.log`. Los subdirectorios de prueba son independientes de tus proyectos.

En un ensayo de actualización, instala en una carpeta vacía, ejecuta la autoprueba, reinstala, desinstala y compara las huellas de los archivos de `proyectos` antes y después. Comprueba la portable por separado con una extracción limpia y otra con las herramientas vinculadas. La ejecución en otro ordenador y la prueba física del reloj son verificaciones independientes.

## Registro del 21 de diciembre de 2026

Se usaron Windows x64, Python 3.12.10, pywebview 6.2.1, WebView2 159, PyInstaller 6.22.3 e Inno Setup 6.7.3. El build de TypeScript y Vite terminó correctamente. Pytest pasó 67 pruebas y omitió la específica de rutas de Wine. El empaquetador avisó sobre dos tablas opcionales de pycparser. Ambos ejecutables cargaron el motor .NET y WebView2 en este equipo.

| Prueba | Resultado |
| --- | --- |
| Instalación, reinstalación y desinstalación silenciosas en una ruta de prueba | Código 0. Se conservaron los 11 proyectos y el índice de pestañas con hashes idénticos. |
| Portable recién extraído, sin herramientas | Inicio, edición, FPRJ y guardado al cerrar correctos. |
| Instalada y portable con las herramientas verificadas | Ambas exportaron el FPRJ y compilaron Núcleo con `VALIDATION_OK`. El BIN de prueba fue idéntico en las dos ediciones, 313 464 bytes, SHA-256 `b1505abdac9aa3e9b8f2196e107632ea301cfc965513a27503ac265c0c085db5`. |
| Chrome 159 con el servidor de desarrollo | Se verificaron la ausencia de ajustes nativos, el cierre con un campo enfocado, la restauración y las descargas JSON y FPRJ. |

La primera autoprueba podía detenerse al ocultar la ventana WebView2. La versión final mantiene activa una ventana transparente durante el ensayo. El cierre confirma el campo enfocado antes de guardar para evitar una segunda escritura pendiente. La autoprueba comprueba el valor de la coordenada en disco tras finalizar el proceso.

### Actualización de componentes

Se probó primero una instalación personalizada sin herramientas y después una reinstalación sin parámetros de selección. El registro de Inno Setup confirmó `editor,motor,analog,digital,easyface,validador` y `desktopicon`. Se descargaron y verificaron los tres archivos en una carpeta de datos aislada. La edición instalada y la portable compiladas con esta actualización alcanzaron `VALIDATION_OK`. En una sesión independiente de WebView2 se pulsó **Instalar herramientas** y se comprobó que la exportación BIN funcionaba sin reiniciar el editor. Pytest registró 71 pruebas aprobadas y una omitida para Wine.

### Interfaz visual

La [interfaz visual](../editor/README.md#interfaz-visual) está disponible en ambas ediciones. La autoprueba de la portable recién extraída exportó FPRJ y BIN con `VALIDATION_OK` en WebView2. Se comprobó el guardado antes del cierre. El nuevo instalador se generó con los mismos recursos.

Las huellas corresponden a esta compilación local de la versión 0.1.0. Cada nueva ejecución del empaquetador genera su propio `SHA256SUMS.txt`.

| Archivo | Bytes | SHA-256 |
| --- | ---: | --- |
| `installer.exe` | 18 801 514 | `8c90c4578077c3754ad729b4d56ca8eb6aa5ac490d4e0854d809e891812bf9e7` |
| `Esfera-Studio-Portable.zip` | 22 300 273 | `d84c152f2eb07612b3651e298e1058cf30cce7637b36d90585826332d0a1f889` |
