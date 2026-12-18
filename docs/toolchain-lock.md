# Herramientas y validación de Analog Smoke

Este registro conserva las versiones y los hashes del primer hito de escritorio. La variante [Analog Smoke Native](native-5.2.154.md) se compiló en Windows con Python 3.12.10, Pillow 13.0.0, pytest 9.2.0 y los mismos insumos fijados de EasyFace 4.51 y Xiaomi Watchface Toolkit. EasyFace 4.21 permitió comprobar por separado los bloques indexados de las agujas. El [manifiesto del BIN publicado](../bins/analog-smoke-native/manifiesto.json) registra la prueba física posterior.

Se leyó completo `AGENTS.md` y el `TECHNICAL.md` del commit base `5b75677`. La guía se encontraba en la raíz y pasó a `docs/TECHNICAL.md`. El entorno usado fue Debian 13 x86-64 con Python 3.12.14, Pillow 13.0.0 y pytest 9.2.0.

## Fuentes fijadas

| Fuente | Revisión | Licencia o disponibilidad | Evidencia |
|---|---|---|---|
| [EasyFace](https://github.com/m0tral/EasyFace) | `b3255e12246181a6287329221f3bed51411d9ba8`, etiqueta v4.51 | El repositorio público ofrece documentación y binarios. El código fuente del compilador y un permiso de redistribución quedaron sin confirmar. | `DeviceInfo.db` de v4.51 declara el perfil 3652, 410 × 502, radio 110 y `AnalogClock Shape="27"`. |
| [Wiki de EasyFace](https://github.com/m0tral/EasyFace/wiki) | `c85a3e75a20de5b261ceeda1f28171419edb16eb` | Licencia de la wiki sin confirmar | `ImageFormatEN.md` documenta los sufijos de formato para imágenes estáticas y miniaturas. |
| [Mi Create](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06) | `d7aa9e682d43a2454363dbaaba809125901f7b06` | GPL-3.0 para el editor. Compiladores empaquetados de terceros. | `src/utils/project.py`, `src/widgets/canvas.py`, `src/data/devices.json`, `src/data/preview_sizes.json`, `src/data/sources.json` y `src/utils/binary.py`. |
| [Xiaomi Watchface Toolkit](https://github.com/small2cats/xiaomi-watchface-toolkit/tree/305ef1dee1a98cd84f2471b4b378aff318636d15) | `305ef1dee1a98cd84f2471b4b378aff318636d15`, v1.0.0 | GPL-3.0 | `examples/generate_showcase_faces.py`, `docs/FORMAT_SPEC.md`, `xiaomi_bin_fixer.py` y `tests/test_codec.py`. Se regeneraron sus FPRJ digitales y el verificador pasó con su BIN publicado ObsidianChrono. |
| [Gadgetbridge](https://github.com/Freeyourgadget/Gadgetbridge/tree/a0948ee1cbc2a870f91d313f8e37df5f524465f7), espejo GitHub | `a0948ee1cbc2a870f91d313f8e37df5f524465f7` | AGPL-3.0 | `RedmiWatch5LiteCoordinator.java` reconoce el nombre del dispositivo. `XiaomiFWHelper.parseAsWatchface` verifica firma, ID numérico y título. `XiaomiWatchfaceService.java` consulta el estado del reloj antes de transferir. El acceso a Codeberg, Xiaomi y el relato de instalación citado en la guía quedó bloqueado por la red del entorno. |

## FPRJ y manecillas

El FPRJ es XML con `FaceProject`, `DeviceType="3652"`, `Id` y un `Screen` con `Title` y `Bitmap`. Los `Widget` se guardan en orden de dibujo. Las rutas de imagen son relativas a `images/`. El ejemplo real del toolkit para 3652 verifica la estructura de pantalla, las imágenes de forma 30 y la miniatura 244 × 298. Sus ejemplos publicados son digitales. Para la parte analógica se usó el descriptor real de `FprjProject.defaultItems["widget_analog"]` y el perfil de `DeviceInfo.db`. El compilador confirmó la combinación en la esfera de este hito.

| Manecilla | Atributo de imagen de forma 27 | Pivote local en XML | Fuente encontrada en los descriptores emitidos |
|---|---|---|---|
| Horario | `HourHand_ImageName` | `HourImage_rotate_xc`, `HourImage_rotate_yc` | `0811` |
| Minutero | `MinuteHand_Image` | `MinuteImage_rotate_xc`, `MinuteImage_rotate_yc` | `1011` |
| Segundero | `SecondHand_Image` | `SecondImage_rotate_xc`, `SecondImage_rotate_yc` | `1811` |

`AnalogWidget.add*Hand` de Mi Create coloca cada imagen con desplazamiento negativo del pivote local y el eje en el centro del rectángulo del widget. En el BIN de EasyFace 4.51 se observaron tres registros de rotación en la tabla 7. Cada registro mide 32 bytes y contiene la fuente en los primeros dos bytes, la referencia al PNG en +8 y el par de pivotes en +20. La tabla 0 referencia esos registros y guarda la posición de capa en +4. Se confirmó el significado de las coordenadas recompilando el FPRJ exploratorio con pivotes de (10,90) a (11,90), (6,126) a (6,128) y (3,148) a (4,148). Cambiaron esos campos locales y las posiciones de las capas se desplazaron en sentido inverso, manteniendo el mismo eje. Estas verificaciones están acotadas al perfil y a la salida probada de v4.51.

## Versiones y hashes

| Archivo observado | SHA-256 |
|---|---|
| `EasyFace_Gen2_CompilerV421.zip` | `3e4e742182bf13af72303ada60f4e6bdde264f2ceb14bc9cb936151425abc4b5` |
| `Compiler.exe` v4.21 | `15c24d5fce066776ec190886eb2b62c033f8601a3f0fd7e703dd568ce3b162fd` |
| `DeviceInfo.db` v4.21 | `be970f930f15254383b7fe7ba48dba8d37a1274647dc07d235ef4d18f5541ed3` |
| `EasyFace_Gen2_CompilerV451.zip` | `70d4ee7a6f3595ac6c9a436b55798e5aa229c50542c89d49689a87a74a534d1e` |
| `Compiler.exe` v4.51 | `b40d179719cfe182488754c7dc96de198ffe7d0fe96da7f59567091b78e4b02d` |
| `DeviceInfo.db` v4.51 | `b7fe51382d61dd8ba60dc10920a782c3f9327beb301d9d39d4da9af1e56f3779` |
| `xiaomi_bin_fixer.py` v1.0.0 | `38f8ffc2f9ea64f2b1decaba0ef99bd0b7b2cdf31f4153ecbd5ec5e86309441c` |
| `wine-10.0-amd64-wow64.tar.xz` | `aeebbbf239e548f0136f1cd72a2e109dd9a572a8f703da3c09fa40d74d5c255f` |
| `wine-mono-9.4.0-x86.tar.xz` | `fd772219aacf46b825fa891a647af4a9ddf8439320101c231918b2037bf13858` |

La etiqueta v4.21 apunta a `d06901a734d502da1ca5eb744fbf7db7d355da41`. Fue la recomendación histórica de [Mi Create #83](https://github.com/ooflet/Mi-Create/discussions/83). Compiló la primera prueba, pero las cabeceras de sus imágenes empiezan por `10 00 00 00`, lo que el corrector de referencia rechaza. La v4.51 generó el contenedor `28 0c 00 00` previsto por el toolkit para los recursos individuales. El compilador de Mi Create incluido en el repositorio tiene un SHA-256 distinto al de ambas versiones y quedó fuera de la compilación.

## Linux con Wine

El proyecto usa el contrato `Compiler.exe -b <fprj> <directorio> <nombre.face> <id>` según la ayuda del compilador, Mi Create y el ejemplo del toolkit. Mono nativo 6.12.0.199 chocó con rutas Windows y con la carga de las dependencias WPF y Magick.NET. El arranque directo de `Compiler.exe` en Wine 10.0 WoW64 abortó con SIGSEGV. El lanzador de este proyecto inicia un proceso .NET x64 y llama al punto de entrada del ensamblado original con sus mismos argumentos. El SHA-256 del compilador permanece intacto.

Para reconstruir en Linux, usa Wine 10.0 x64 WoW64 de [Wine-Builds](https://github.com/Kron4ek/Wine-Builds/releases/tag/10.0) y [Wine Mono 9.4.0](https://github.com/wine-mono/wine-mono/releases/tag/wine-mono-9.4.0), con los hashes de arriba. Extrae ambos tarballs en `external/`, con el directorio `wine-mono-9.4.0` bajo `external/wine-10.0-amd64-wow64/share/wine/mono/`. Compila el lanzador con `mcs` de Mono 6.12.0.199. En Cloud se ejecutó el mismo `mcs.exe` desde los paquetes Debian extraídos en `external/mono/` sin privilegios de administrador.

```bash
mcs -platform:x64 -out:external/easyface-4.51/InvokeCompiler.exe tools/InvokeCompiler.cs
export WINEPREFIX="$PWD/external/wine-prefix"
export WINEDEBUG=-all WINEDLLOVERRIDES=mshtml=d
watchfaces build out/analog-smoke/analog-smoke.fprj \
  --compiler-dir external/easyface-4.51 --out 'out/build con espacios' \
  --wine external/wine-10.0-amd64-wow64/bin/wine \
  --wine-launcher external/easyface-4.51/InvokeCompiler.exe
```

El prefijo usa la unidad `Z:` estándar apuntando a `/`. Se probaron rutas con espacios. EasyFace necesita el subdirectorio `output/` junto al FPRJ para escribir su informe auxiliar aunque reciba otra ruta de salida. El comando prepara una copia del proyecto con ese subdirectorio. Apareció un aviso de Mono sobre `gpath.c`, seguido por el reconocimiento `RedmiWatch5Lite` y el cierre `No Errors`. Se dejaron fuera del directorio del compilador los ejecutables ADB y de interfaz del ZIP. La variante nativa de Windows está preparada y queda sin ejecutar en este entorno Linux.

## Corrección y resultado

El BIN bruto v4.51 contenía una miniatura paletizada que el verificador del firmware de referencia rechaza. El corrector upstream busca `Bitmap` y `BitmapList`, por lo que omite las tres imágenes de forma 27. Se le pasa una lista XML temporal de los cinco PNG, ordenada según los recursos compilados y comprobada contra las dimensiones y referencias. El FPRJ que se compila conserva el widget nativo. El horario y la tapa llevan altura transparente adicional porque el corrector selecciona `4c182000` cuando la imagen supera 128 filas. Esto evita un fallo observado de la reparación del bloque paletizado corto emitido por el compilador.

Se normalizó el ID de catálogo a `745600203` siguiendo el intervalo documentado por el toolkit. Se validaron las referencias y los límites de los bloques, la ranura de 815 104 bytes del firmware de referencia, la miniatura y la igualdad de los seis recursos decodificados tras cuantizar a RGB565 con alfa. Los registros de capas y manecillas se conservaron byte a byte.

| Estado | Resultado |
|---|---|
| PREVIEW_OK | Cuatro PNG de 410 × 502 con hora y composición verificadas. |
| PROJECT_OK | FPRJ de perfil 3652, miniatura de 244 × 298 y tres pivotes locales. |
| BUILD_OK | EasyFace 4.51 devolvió 0 y generó un `.face` de 12 144 bytes. SHA-256 `443893ffa5c820c37e5faf92394a7b37efcaeeb15a001e5940b04cd90c862764`. |
| VALIDATION_OK | `analog-smoke.bin`, 12 808 bytes. SHA-256 `4062827040495b5ef5f02da9d373ef8c0ecc60e49d6112980743fe467846ec7c`. |
| DEVICE_TESTED | Pendiente de que el propietario confirme modelo, firmware, instalación y comportamiento en el reloj físico. |

Los hashes, argumentos, artefactos de entrada y log de la ejecución quedan bajo `out/`. El BIN final solo contiene el diseño original y la salida de compilación necesaria para la esfera.
