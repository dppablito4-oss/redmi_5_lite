# Guía técnica: creación de esferas para Redmi Watch 5 Lite

Fecha de consulta: 18 de diciembre de 2026. Estado: diseño inicial; sin compilación ni prueba física realizadas en esta entrega.

## 1. Alcance y datos del dispositivo

Xiaomi documenta una pantalla AMOLED de 1,96 pulgadas, 410 × 502 píxeles, batería de 470 mAh y Bluetooth 5.3 [1]. El toolkit comunitario identifica DeviceType 3652, identificador `lchz.watch.n65bgl` y firmware de referencia 5.2.154 [4]. Estos últimos datos son hallazgos de terceros, no una especificación oficial universal: confirmar el firmware y perfil reales antes de compilar. No usar perfiles de Watch 5 ni Watch 5 Active. No asumir compatibilidad con Wear OS, Lua ni con emuladores de otro modelo.

## 2. Fuentes y dependencias

| ID | Fuente | Uso y limitación |
|---|---|---|
| [1] | [Xiaomi: especificaciones](https://www.mi.com/global/product/redmi-watch-5-lite/specs/) | Datos oficiales del dispositivo. |
| [2] | [EasyFace / m0tral](https://github.com/m0tral/EasyFace) · [releases](https://github.com/m0tral/EasyFace/releases) · [wiki](https://github.com/m0tral/EasyFace/wiki) | Compilador Gen2 y documentación de widgets; lista el 5 Lite. No es un compilador de código abierto confirmado. |
| [3] | [Mi Create / ooflet](https://github.com/ooflet/Mi-Create) · [documentación](https://ooflet.github.io/docs/) · [issue/discusión 83](https://github.com/ooflet/Mi-Create/discussions/83) | Editor Python GPL-3.0, proyectos FPRJ y GMF. El compilador de terceros es cerrado. El autor recomienda v4.21 para corregir un problema de compilación del 5 Lite en abril de 2025. |
| [4] | [Xiaomi Watchface Toolkit / small2cats](https://github.com/small2cats/xiaomi-watchface-toolkit) | Ingeniería inversa, generación procedural y posprocesado BIN para el 5 Lite; revisar código, licencia, especificación y ejemplos antes de confiar en él. |
| [5] | [Gadgetbridge (código)](https://codeberg.org/Freeyourgadget/Gadgetbridge) · [dispositivos Xiaomi](https://gadgetbridge.org/gadgets/wearables/xiaomi/) · [instalador](https://gadgetbridge.org/internals/features/installer/) · [emparejamiento](https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/) | Alternativa abierta Android. El 5 Lite está mayormente soportado y requiere clave de autenticación. |
| [6] | [Experiencia de oresama records, 14-04-2025](https://note.com/oresamarecords/n/n9751058d3cf1?hl=en) | Reporte de instalación local exitosa con Mi Create y Gadgetbridge. No probó agujas analógicas; reportó reinicio con una animación. |
| [7] | [OpenAI: flujos de desarrollo con Codex](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex) | Convención AGENTS.md para instrucciones persistentes. |

EasyFace documenta la publicación de esferas mediante su catálogo y comunidad, pero no confirma una importación local arbitraria en Mi Fitness MOD [2]. Por eso no basar el MVP en modificar la caché de Mi Fitness.

## 3. Entorno propuesto

- Linux/Codex cloud para Python, inspección, imágenes y pruebas; Windows x64 local para el compilador Gen2 cuando sea necesario. Wine es una opción experimental: el toolkit contiene un ejemplo de integración [4], no garantía de funcionamiento en la nube.
- Python 3.12+, Pillow y pytest. Git, utilidades de hash y editor de texto. Mi Create es opcional para obtener una plantilla o verificarla visualmente; no se desarrolla una GUI nueva.
- En un entorno aislado, instalar solo dependencias revisadas. No ejecutar binarios desconocidos con privilegios administrativos en la máquina personal.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install pillow pytest
mkdir -p external
# Clonar para auditar, no incorporar los repos como archivos propios.
git clone https://github.com/ooflet/Mi-Create.git external/mi-create
git clone https://github.com/small2cats/xiaomi-watchface-toolkit.git external/xiaomi-watchface-toolkit
git -C external/mi-create rev-parse HEAD
git -C external/xiaomi-watchface-toolkit rev-parse HEAD
```

En PowerShell usar `py -3.12 -m venv .venv` y `.venv\Scripts\Activate.ps1`. Si el acceso a Internet está deshabilitado, registrar el bloqueo y pedir que el propietario facilite los fuentes o ejecutables desde su origen. No fingir una descarga. Fijar los commits y versiones verificadas en `docs/toolchain-lock.md`; no usar versiones flotantes en builds reproducibles. Empezar contrastando EasyFace 4.21 (recomendación histórica específica) con releases disponibles y revisar regresiones; no afirmar que la última sea necesariamente la mejor.

## 4. Arquitectura mínima de la futura repo

```text
AGENTS.md
README.md
docs/TECHNICAL.md
docs/toolchain-lock.md      # a generar
src/watchfaces/             # assets, preview, project, build, validate
faces/analog-smoke/         # primer proyecto funcional
faces/upside-down/          # posterior: arte original de tentáculos
faces/royal-flush/          # posterior: póker
tests/                     # pruebas unitarias
external/                   # ignorado por Git
out/                        # artefactos locales y logs, ignorado
pyproject.toml
.gitignore
```

Los directorios anteriores son propuesta; el paquete aún no existe. Agregar al .gitignore `.venv/`, `external/`, `out/`, `__pycache__/`, `.env*`, `*.apk`, logs privados y claves. No versionar BIN de terceros salvo licencia y permiso claros.

## 5. Modelo gráfico y capas

Cada elemento dinámico se representa mediante un widget o descriptor vinculado a un recurso. Los elementos estáticos pueden fusionarse en el fondo; no es necesario separar todos los detalles. Conceptualmente:

| Orden inferior a superior | Recurso | Función |
|---|---|---|
| 0 | background.png, 410 × 502 | Fondo negro, marcas y números estáticos |
| 1 | hour.png | Horario; transparencia y pivote |
| 2 | minute.png | Minutero; transparencia y pivote |
| 3 | second.png | Segundero; transparencia y pivote |
| 4 | center.png | Tapa fija del eje, opcional |

Centro propuesto (205,251) en coordenadas del lienzo, origen superior izquierdo. Cada aguja puede ser un PNG recortado, con su pivote local propio. Diseñarla apuntando arriba en posición cero; verificar orientación, convención de giro y semántica real del compilador. Si su origen local es (px,py), posicionar la imagen conceptualmente en (205-px,251-py). Este cálculo no sustituye los campos FPRJ reales.

Ángulos teóricos para la previsualización: horario = 30(h mod 12)+0.5m+s/120; minutero = 6m+0.1s; segundero = 6s. El firmware puede usar pasos discretos diferentes; no exigir movimiento continuo. Probar 00:00:00, 03:15:30, 06:30:45, 10:08:35. Verificar que los extremos no salgan de la pantalla durante un giro completo y que las agujas no roten alrededor de su esquina.

Conservar masters RGBA, generar variantes optimizadas y, si el compilador lo exige, PNG indexados de hasta 256 colores con transparencia. El reporte [6] usó fondo de 410×502 y miniatura de 244×298. Confirmar esta segunda dimensión en el perfil real, no asumirla como universal. No usar JPG para las agujas. En el BIN las imágenes pueden estar convertidas y comprimidas; no son necesariamente PNG crudos.

## 6. Formato de proyecto y BIN

Mi Create implementa `.fprj` y, experimentalmente, `wfDef.json` [3]. Preferir FPRJ al inicio. Antes de escribir un generador, estudiar cómo se serializan los widgets, el orden de dibujo, los identificadores de dispositivo, las fuentes hora/minuto/segundo y los pivotes en código y ejemplos reales. Registrar el archivo y commit exactos que sustentan cada campo. Exportar una plantilla mínima con Mi Create/EasyFace si no existe un ejemplo verificable. No usar JSON inventado como entrada del compilador.

El repositorio [4] describe un contenedor con cabecera, descriptores de pantalla y bloques de recursos individuales o agrupados. Reporta un codec de compresión por franjas de hasta 128 filas y una ventana LZ de 8 KiB, además de empaquetado RGB565 con alfa para determinados recursos y un límite de ranura 0xC7000 (815104 bytes) en el firmware estudiado. Estos hallazgos no son un estándar oficial: no hardcodear offsets universales ni tratar el límite como válido en todos los firmwares. El toolkit debe verificar referencias y decodificación, no solo el tamaño.

El mismo repositorio reporta corrupción de color en ciertas salidas del compilador; por eso probar fondos de paleta simple primero y tratar el corrector como etapa verificable, no parche automático indiscriminado. No modificar firmware ni desactivar controles de seguridad del reloj.

## 7. Pipeline

1. Generar recursos originales con Pillow (o importar arte autorizado). Validar transparencia, dimensiones, tamaño, nombres y pivotes.
2. Renderizar previews PNG a horas conocidas con composición de capas. Esta preview no demuestra compatibilidad del BIN.
3. Serializar FPRJ con el esquema real identificado. Registrar las versiones.
4. Ejecutar el compilador externo con argumentos obtenidos del código de integración o documentación. Guardar comando, código de retorno y log. Si falta el compilador o no es compatible, detenerse en PROJECT_OK.
5. Inspeccionar el BIN y aplicar corrección solo cuando esté indicada por el toolkit. Mantener el original separado.
6. Validar recursos decodificados, referencias, tamaño según perfil, imágenes, SHA-256 y registrar el resultado. Solo entonces entregar candidato para instalación manual.

Comandos de ejemplo publicados por el toolkit [4] (confirmar `--help` y código del commit seleccionado antes de ejecutarlos):

```bash
cd external/xiaomi-watchface-toolkit
python examples/generate_showcase_faces.py --out examples/out
python xiaomi_bin_fixer.py /ruta/face.bin /ruta/face.fprj -o /ruta/face_fixed.bin
# Variante documentada para Wine, si está disponible:
python examples/generate_showcase_faces.py --out examples/out \
  --compiler-dir /ruta/compiler --wine-prefix /ruta/wineprefix
```

No son comandos probados en esta entrega. El primer comando genera proyectos de referencia, no nuestra esfera; revisar si alguno contiene agujas nativas. Si no se identifica un ejemplo analógico real, documentar ese bloqueo y construir la plantilla manualmente con Mi Create.

## 8. Instalación manual (Android)

Gadgetbridge reconoce el modelo y existe un reporte exitoso de transferencia local [5,6]. Procedimiento a validar en el dispositivo del propietario:

1. Sincronizar primero Mi Fitness; anotar firmware, ajustes y esfera oficial de respaldo. No desvincular ni resetear el reloj.
2. Obtener la clave de autenticación de la cuenta/dispositivo propios mediante las instrucciones de emparejamiento de Gadgetbridge. Nunca compartirla con Codex ni subirla a GitHub.
3. Instalar Gadgetbridge desde [F-Droid](https://f-droid.org/packages/nodomain.freeyourgadget.gadgetbridge/). Detener Mi Fitness temporalmente para evitar competencia de conexiones. Emparejar siguiendo las instrucciones oficiales del proyecto.
4. Abrir File Installer y elegir el BIN validado; verificar que el destino es Watch 5 Lite y que se identifica como esfera. Instalar únicamente si las comprobaciones son correctas.
5. Revisar hora real, agujas, colores, despertar pantalla y navegación. Si falla o reinicia, detener pruebas y restaurar una esfera oficial mediante los controles normales si es posible. No insistir con binarios corruptos.
6. Cerrar/detener Gadgetbridge y comprobar sincronización con Mi Fitness. La alternancia de apps puede depender de versión y firmware. No prometer que no habrá pérdida de datos.

## 9. Pruebas y aceptación

- Unitarias: dimensiones; alfa; pivotes; composición; trayectoria de agujas; archivos ausentes; fallo del compilador; rutas con espacios; no sobreescribir original.
- Integración: construir con una versión fijada; preservar logs; comparar recursos decodificados con los de origen teniendo en cuenta cuantización; tamaño; hash. No exigir igualdad binaria si el compilador añade metadatos variables.
- Física (usuario): instalación exitosa, hora correcta, aguja horaria/minutero/segundero avanzan, sin recortes, reinicios ni errores de sincronización. Registrar firmware, versión de APK y resultado, sin datos sensibles.
- Estados: PREVIEW_OK, PROJECT_OK, BUILD_OK, VALIDATION_OK, DEVICE_TESTED. No confundirlos.

## 10. Diseño y autonomía

Primera esfera negra con agujas de alto contraste. Después: diseño de tentáculos oscuros con textura y diseño de cartas de póker. Mantener el eje central común. Relámpagos, sombras y texturas serán estáticos; las agujas usarán el motor nativo. Sin animaciones de pantalla completa ni AOD personalizado en el primer hito. Para el proyecto público, usar recursos originales o autorizados.

Referencia del propietario: 11–12 días sin AOD en uso habitual; 4–5 días con AOD y brillo configurado al 80 %. Comparar al menos 72 h con una esfera oficial bajo los mismos ajustes, y después ciclos completos si es posible. Registrar carga inicial/final, brillo, AOD, actividades, monitorización y uso. No atribuir automáticamente toda diferencia a la esfera ni prometer la misma autonomía.

## 11. Hoja de ruta y bloqueos actuales

Fase 0: auditoría y entorno. Fase 1: plantilla analógica mínima y previsualizaciones. Fase 2: build y validación BIN. Fase 3: instalación física y confirmación del usuario. Fase 4: arte temático y optimización. Fase 5: comparar autonomía y añadir funciones únicamente si están soportadas.

Pendiente: firmware exacto del reloj, esquema y descriptores reales de agujas, disponibilidad/licencia del compilador, compatibilidad del corrector con el firmware instalado y prueba física. No se ha creado una repo remota ni se ha compilado nada en esta entrega. No hace falta el código fuente de Mi Fitness para intentar esta vía.
