# Analog Smoke Native en Redmi Watch 5 Lite

La primera meta del proyecto es una esfera analógica original de 410 × 502 px para Redmi Watch 5 Lite con hora, minuto y segundo gobernados por el reloj. Analog Smoke Native sirve de base para Abismo Carmesí y para futuros diseños. [BIN probado](../bins/analog-smoke-native/analog-smoke-native.bin) · [Manifiesto de compilación y prueba](../bins/analog-smoke-native/manifiesto.json)

## Qué cambió entre las pruebas

| Variante | Firmware del reloj | Resultado observado |
| --- | --- | --- |
| Analog Smoke, tres agujas comprimidas | 5.2.153 | Gadgetbridge completó la transferencia. El reloj vibró y se reinició al activar la esfera. |
| Analog Smoke HM, dos agujas comprimidas | 5.2.154 | Gadgetbridge completó la transferencia. La activación volvió a reiniciar el reloj. |
| Analog Smoke Native, tres agujas indexadas sin compresión | 5.2.154 | La esfera apareció, el segundero avanzó y la pantalla volvió a despertar sin reiniciar. |

Las dos primeras pruebas separaron la aceptación de la transferencia del comportamiento al renderizar. La corrección pasó a depender de una esfera de referencia del mismo modelo y firmware. La causa interna exacta de los reinicios sigue sin demostrarse.

## Referencia del fabricante

Se descargó **Burning up** del catálogo de Mi Fitness para el propio Redmi Watch 5 Lite con 5.2.154. Mi Fitness mostró «Aplicado». La copia temporal de la descarga mide 326 496 bytes, lleva el ID `120917343562` y tiene SHA-256 `9d583f50b5ddd8669211d70f373e30e171dd8f395dce417c6686fcc7a0db8e78`. Esta referencia se usó para inspección de formato. Los archivos del proyecto se generan a partir del arte original de Analog Smoke. [Catálogo de esferas del modelo](https://www.mi.com/global/support/faq/details/KA-485423/)

| Recurso | Burning up | Analog Smoke Native |
| --- | --- | --- |
| Horario | Imagen indexada sin compresión `10000000`, 20 × 502, pivote (10, 251) | Mismo formato, tamaño y pivote |
| Minutero | Imagen indexada sin compresión `10000000`, 20 × 502, pivote (10, 251) | Mismo formato, tamaño y pivote |
| Segundero | Imagen indexada sin compresión `10000000`, 44 × 502, pivote (22, 251) | Mismo formato, tamaño y pivote |
| Fondo | Bloque de paleta `43082000`, cuatro franjas de hasta 128 filas | Mismo formato y franjas |
| Miniatura | `4c182000`, 244 × 298 | Mismo formato y dimensiones |

Cada imagen de aguja lleva una paleta BGRA y un índice de un byte por píxel. Los descriptores usan las fuentes nativas de hora `0811`, minuto `1011` y segundo `1811`. EasyFace 4.51 genera los descriptores de posición y rotación. El empaquetador sustituye los recursos de imagen y reubica sus offsets, conservando íntegramente los descriptores compilados.

Las tres imágenes de agujas codificadas por el proyecto son idénticas byte por byte a las que emite EasyFace 4.21 para esos mismos PNG. Se usa EasyFace 4.51 en el flujo de compilación por sus descriptores y el perfil fijado. Solo hizo falta EasyFace 4.21 como referencia independiente de la codificación. Consulta las versiones y hashes en el [registro de herramientas](toolchain-lock.md).

## Decisiones de diseño

- Una sola pantalla activa de 410 × 502 px, con negro opaco en el fondo y las esquinas para integrarse con el contorno redondeado del reloj. El dial lleva 60 marcas, con las divisiones de cinco minutos más largas y claras.
- Horario marfil, minutero turquesa y segundero coral, con largos y anchos distintos para reconocer las tres agujas de un vistazo. El dial y la tapa del eje son capas estáticas. Este hito usa una esfera sin complicaciones ni pantalla AOD personalizada para concentrar la prueba en la hora y las rotaciones.
- Cada aguja es un PNG RGBA independiente y apunta hacia las doce en su posición inicial. Las tres se alinean en el punto (205, 251). El relleno transparente de altura 502 conserva el dibujo y permite usar las dimensiones y pivotes referenciados en el dispositivo. El horario y minutero llevan el pivote (10, 251) y el segundero (22, 251).
- La miniatura de 244 × 298 se obtiene de la vista a las 10:08:35 y se reduce a una paleta de 256 colores para EasyFace. Las otras vistas usan 00:00:00, 03:15:30 y 06:30:45. Las previsualizaciones de escritorio comprueban el sentido de giro, la superposición y el recorte. El reloj calcula sus propios pasos de giro a partir de las fuentes nativas.

## Miniarquitectura

```mermaid
flowchart LR
    A["assets.py · PNG originales"] --> B["preview.py · vistas previas"]
    A --> C["project.py · FPRJ 3652"]
    B --> C
    C --> D["build.py · EasyFace 4.51"]
    D --> E["native.py · recursos y offsets"]
    A --> E
    E --> F["Validación de descriptores y píxeles"]
    F --> G["BIN + SHA-256"]
    G --> H["Gadgetbridge · transferencia y prueba física"]
```

| Etapa | Entrada y salida | Qué conserva o comprueba |
| --- | --- | --- |
| Recursos y composición | [`assets.py`](../src/watchfaces/assets.py) y [`preview.py`](../src/watchfaces/preview.py) generan PNG, miniatura y vistas | Arte original, alfa, dimensiones y eje común. |
| Proyecto | [`project.py`](../src/watchfaces/project.py) escribe `FaceProject` de perfil 3652 con imágenes estáticas de forma 30 y widget analógico de forma 27 | Fuentes y pivotes nativos. [`validate.py`](../src/watchfaces/validate.py) comprueba XML, recursos y vistas contra el diseño. |
| Compilación | [`build.py`](../src/watchfaces/build.py) ejecuta la versión fijada de EasyFace 4.51 y guarda el `.face` original y los hashes de entrada | Descriptores emitidos por el compilador, con las capas en orden y las referencias a cada aguja. |
| Empaquetado | [`native.py`](../src/watchfaces/native.py) codifica las agujas en paleta BGRA sin compresión, el fondo y la tapa en paleta por franjas y la miniatura en `4c182000` | Al cambiar tamaños, reubica los offsets de los recursos y de la miniatura. Los identificadores y descriptores de capa y rotación quedan idénticos a los compilados. |
| Verificación | `watchfaces verify` compara el BIN con el FPRJ y los PNG mediante [`binary.py`](../src/watchfaces/binary.py) y el verificador nativo | ID, dimensiones, pivotes, referencias, píxeles de las capas, miniatura y tamaño dentro de la ranura del perfil. |

Para crear otra esfera sobre este perfil, modifica primero el arte en `assets.py` y conserva las dimensiones, el eje y la estructura del widget. Usa un ID de nueve dígitos distinto para cada diseño o candidato que deba coexistir en el reloj. Comprueba las posiciones con `pytest` y las vistas previas. Guarda el SHA-256 del BIN concreto que pruebes. Los comandos de compilación y verificación están en el [README](../README.md#compilación-y-validación-para-52154).

## Herramientas y fuentes

| Recurso | Uso en el proyecto |
| --- | --- |
| [EasyFace 4.51](https://github.com/m0tral/EasyFace/releases/tag/v4.51) y [wiki de formatos](https://github.com/m0tral/EasyFace/wiki/ImageFormatEN) | Compilación del FPRJ y lectura del perfil 3652 en `DeviceInfo.db`. Se comprueban los hashes de las herramientas al construir. |
| [EasyFace 4.21](https://github.com/m0tral/EasyFace/releases/tag/v4.21) | Comparación independiente de los bloques de paleta sin compresión producidos a partir del mismo dibujo. |
| [Mi Create](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06) y [discusión de formato FPRJ](https://github.com/ooflet/Mi-Create/discussions/83) | Esquema del widget analógico, coordenadas del eje y antecedentes del compilador para el 5 Lite. |
| [Ejemplos Redmi Watch 5 Lite de m0tral](https://github.com/m0tral/MiWatchLuaWatchfaces/tree/5af6e14ea92830a394c88dc04f76ceef697a6ded/_NonLuaModels/RedmiWatch5_Lite) | Los proyectos DOTs y Minimal corroboraron el perfil 3652 y la estructura general del FPRJ. La referencia de agujas provino de Burning up. |
| [Xiaomi Watchface Toolkit v1.0.0](https://github.com/small2cats/xiaomi-watchface-toolkit/tree/305ef1dee1a98cd84f2471b4b378aff318636d15) | Códigos de imagen, tablas, franjas, compresión, filtrado y decodificación que usa el empaquetador. La revisión exacta y su hash están fijados en el [registro de herramientas](toolchain-lock.md). |
| [Mi Fitness](https://www.mi.com/global/support/faq/details/KA-485423/) e [índice de firmware 5.2.154](https://xmfirmwareupdater.com/wearables/redmi-watch-5-lite/n65bgl/5.2.154/) | Catálogo oficial del modelo para la esfera de referencia y contraste del identificador `n65bgl`, versión y notas de firmware. |
| [Gadgetbridge 2026.11.1](https://gadgetbridge.org/internals/features/installer/) y [Android Platform-Tools](https://developer.android.com/tools/releases/platform-tools) | Instalador en el celular y Bluetooth al reloj. ADB 37.0.3 verificó el teléfono, copió el BIN a Descargas y comprobó su SHA-256. |
| [Python 3.12](https://docs.python.org/3.12/), [Pillow 13.0.0](https://pillow.readthedocs.io/en/stable/) y [pytest 9.2.0](https://docs.pytest.org/en/stable/) | Generación, composición y comparación de PNG, validación del empaquetado y pruebas. Las dependencias de desarrollo están fijadas en [`requirements-dev.txt`](../requirements-dev.txt). |

En esta sesión, forzar la detención de Mi Fitness liberó la conexión del reloj para Gadgetbridge. La transferencia de prueba usó Gadgetbridge y el propietario observó la esfera directamente en el reloj. El repositorio publica el arte y el BIN de Analog Smoke Native, junto con los hashes de las referencias y herramientas.

## Validación y prueba física

El comando `watchfaces native` valida la estructura y el contenido del resultado antes de escribir el BIN. La comprobación reproduce la decodificación de las agujas y las dos capas estáticas, compara los píxeles con los PNG originales y verifica los pivotes, referencias de rotación, dimensiones, tamaño de ranura y miniatura. La lectura de la hora y la estabilidad de la esfera se comprueban en el reloj.

**18 de diciembre de 2026.** Gadgetbridge instaló `analog-smoke-native.bin` una sola vez en el Redmi Watch 5 Lite del propietario con firmware 5.2.154. El propietario confirmó que se veía bien, que avanzaba el segundero y que la pantalla despertaba sin reiniciar. Gadgetbridge seguía conectado en una comprobación realizada 123 segundos después de iniciar la instalación. La esfera quedó instalada.

El BIN probado tiene el ID `745600205`, mide 52 328 bytes y tiene SHA-256 `07d72cb4ea3c3e0676a8e03849789f746358554f3edd33aa68bc9069e5a0c6b5`. Dos compilaciones en Windows con los insumos fijados reprodujeron ese mismo hash. La prueba física cubre ese BIN, modelo y firmware. El funcionamiento prolongado y la autonomía quedan pendientes de medición.
