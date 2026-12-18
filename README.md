# Esferas para Redmi Watch 5 Lite

`analog-smoke` es una esfera de 410 × 502 px con fondo negro, horario marfil, minutero turquesa y segundero coral. El objetivo del proyecto es crear esferas originales para el **Redmi Watch 5 Lite** con agujas gobernadas por el reloj. Cuando la esfera base funcione en el reloj, el diseño servirá para las variantes de tentáculos y póker.

Para el firmware **5.2.154**, descarga el [BIN probado](out/probado-v5.2.154/analog-smoke-native.bin) y consulta su [manifiesto](out/probado-v5.2.154/manifiesto.json). La esfera conserva las tres agujas y utiliza el formato indexado sin compresión observado en la esfera oficial **Burning up**. El propietario confirmó la visualización, el avance del segundero y que la pantalla despertaba sin reiniciar. Consulta el [diseño, la miniarquitectura y el registro de pruebas](docs/native-5.2.154.md).

## Python 3.12

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m pip install --no-deps -e .
python -m pytest
```

En PowerShell, crea el entorno con `py -3.12 -m venv .venv` y actívalo con `& .\.venv\Scripts\Activate.ps1`. Cada generación usa un directorio nuevo. El FPRJ hace referencia a `images/` y las vistas previas se guardan en `previews/`.

## Compilación y validación para 5.2.154

Descarga [EasyFace 4.51](https://github.com/m0tral/EasyFace/releases/tag/v4.51) y extrae `Compiler.exe` y `DeviceInfo.db` en `external/easyface-4.51/`. El comando comprueba el SHA-256 de ambos. Para obtener el corrector fijado:

```bash
git init external/xiaomi-watchface-toolkit
git -C external/xiaomi-watchface-toolkit fetch --depth 1 https://github.com/small2cats/xiaomi-watchface-toolkit.git 305ef1dee1a98cd84f2471b4b378aff318636d15
git -C external/xiaomi-watchface-toolkit checkout --detach FETCH_HEAD
```

Ejecuta estos comandos en Windows, con el runtime de .NET Framework disponible. En Linux usa la variante probada con Wine del [registro de herramientas](docs/toolchain-lock.md).

```sh
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --out out/native-5.2.154
watchfaces check out/native-5.2.154/project/analog-smoke.fprj
watchfaces verify out/native-5.2.154/analog-smoke-native.bin out/native-5.2.154/project/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

El comando `native` genera el FPRJ, los PNG, las vistas previas, la salida original de EasyFace, el BIN y su `validation.json`. El verificador revisa los descriptores de rotación, las coordenadas del eje y los píxeles de los recursos decodificados.

### Flujo de escritorio anterior

Los siguientes comandos son útiles para reproducir el hito anterior. Sus BIN con agujas comprimidas fallaron en las pruebas físicas.

```text
watchfaces generate out/analog-smoke
watchfaces check out/analog-smoke/analog-smoke.fprj
watchfaces build out/analog-smoke/analog-smoke.fprj --compiler-dir external/easyface-4.51 --out out/build
watchfaces fix out/build/analog-smoke.face out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit --out out/candidate
watchfaces verify out/candidate/analog-smoke.bin out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

`build` conserva la salida original `.face`, los recursos de entrada, los hashes y el log. `fix` publica un BIN solo si decodifica los seis recursos, concuerda con los PNG, conserva los descriptores y pasa las comprobaciones del perfil. El directorio del candidato incluye `validation.json` con el tamaño y el SHA-256.

## Instalación manual

Registra el modelo y la versión de firmware del reloj. La validación de escritorio del BIN nativo cubre el perfil de referencia 5.2.154. En Gadgetbridge, usa **File Installer** con el BIN validado y confirma que se identifica como esfera y que el destino es **Redmi Watch 5 Lite**. El propietario verifica en el reloj la hora, el avance de cada aguja, el recorte y la sincronización. El procedimiento y sus fuentes están en la [guía técnica](docs/TECHNICAL.md).
