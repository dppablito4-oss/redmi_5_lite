# Guía técnica: creación de esferas para Redmi Watch 5 Lite

Consulta inicial del 18 de diciembre de 2026. El hito de escritorio inicial cubría el perfil 3652 y el firmware 5.2.154. Después de dos fallos físicos de la variante con agujas comprimidas, [Analog Smoke Native pasó la prueba física observada en 5.2.154](native-5.2.154.md). Consulta el [registro de herramientas](toolchain-lock.md) para ver las versiones y la compilación reproducible.

## 1. Alcance y datos del dispositivo

El [perfil digital experimental de Esfera Studio](editor-digital.md) usa una pantalla activa, dos listas de cifras nativas y un separador estático. El informe de la variante analógica no acredita una prueba física de Núcleo.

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

## 3. Entorno

Se verificó la generación de recursos y la compilación con Python 3.12 en Linux x86-64. La instalación de dependencias está fijada en [README.md](../README.md). La ruta de Wine usa un lanzador .NET x64 y las versiones registradas en [toolchain-lock.md](toolchain-lock.md). El mismo CLI contempla el compilador de Windows.

## 4. Arquitectura del repositorio

```text
AGENTS.md
README.md
docs/TECHNICAL.md
docs/toolchain-lock.md
src/watchfaces/             # assets, preview, project, build, validate
faces/analog-smoke/         # primer proyecto funcional
faces/upside-down/          # posterior: arte original de tentáculos
faces/royal-flush/          # posterior: póker
tests/                     # pruebas unitarias
external/                   # ignorado por Git
out/                        # salidas locales y archivos de prueba entregados
pyproject.toml
.gitignore
```

El primer diseño usa `src/watchfaces/`, `faces/analog-smoke/` y `tests/`. Los diseños de tentáculos y póker quedan para después de la prueba física. Git registra el BIN de prueba y su ZIP en `out/`. Los compiladores, las dependencias externas, los logs y las demás salidas de compilación se mantienen en rutas ignoradas por Git.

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

Mi Create implementa `.fprj` y, experimentalmente, `wfDef.json` [3]. Preferir FPRJ al inicio. El FPRJ del hito usa el proyecto XML de perfil 3652 del toolkit como referencia de la estructura externa y el descriptor analógico de Mi Create y de DeviceInfo.db para las agujas. El [registro de herramientas](toolchain-lock.md) muestra la trazabilidad de sus campos y cómo se verificaron en la salida del compilador.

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

Se ejecutó el generador de ejemplos con un directorio de salida separado. Sus proyectos para el 3652 usan dígitos. El corrector directo rechaza las tres referencias analógicas del hito original por el recuento de recursos. La variante probada en el reloj usa `watchfaces native`, que conserva la paleta sin compresión de las agujas. El [README](../README.md#compilación-y-validación-para-52154) distingue ambos flujos.

### Esfera Studio local

La [edición de Windows](editor-desktop.md) crea el mismo servidor en un puerto de loopback asignado por el sistema y lo cierra al terminar pywebview. El lanzador, la configuración local y los scripts de empaquetado se mantienen en `desktop/`, fuera del núcleo Python.

El navegador genera sprites PNG a partir del documento editable. Las capas de numeración, índices y texto se rasterizan en el fondo del FPRJ. Las tres manecillas siguen siendo recursos independientes y dinámicos en el perfil 3652. Los efectos de dibujo se aplican antes de la compilación. El servidor de loopback guarda los documentos JSON y prepara los ZIP de PNG o FPRJ. La opción BIN usa el mismo pipeline `build_native` del CLI.

El formato interno del editor conserva `version: 1` y admite ajustes opcionales sobre los valores globales del dial. Los ID de las imágenes importadas son estables al reabrir el proyecto. El [registro de evolución del editor](editor-evolution.md) documenta el inventario, las decisiones y la secuencia de ampliación.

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

El reloj ejecutaba 5.2.153 durante la primera prueba y se actualizó a 5.2.154 antes de probar las variantes HM y Native. La [auditoría de 5.2.153](firmware-5.2.153.md) conserva el análisis inicial y las notas de actualización.
