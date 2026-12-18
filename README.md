# Esferas para Redmi Watch 5 Lite

`analog-smoke` es una esfera de prueba de 410 × 502 px con fondo negro, horario marfil, minutero turquesa y segundero coral. EasyFace compila las tres agujas como elementos que usan la hora del reloj. El candidato se ha validado con las herramientas del perfil **3652, firmware 5.2.154**. La instalación y el movimiento en un reloj físico están pendientes.

## Python 3.12

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m pip install --no-deps -e .
python -m pytest
watchfaces generate out/analog-smoke
watchfaces check out/analog-smoke/analog-smoke.fprj
```

En PowerShell, crea el entorno con `py -3.12 -m venv .venv` y actívalo con `& .\.venv\Scripts\Activate.ps1`. Cada generación usa un directorio nuevo. El FPRJ hace referencia a `images/` y las vistas previas se guardan en `previews/`.

## Compilación y validación

Descarga [EasyFace 4.51](https://github.com/m0tral/EasyFace/releases/tag/v4.51) y extrae `Compiler.exe` y `DeviceInfo.db` en `external/easyface-4.51/`. El comando comprueba el SHA-256 de ambos. Para obtener el corrector fijado:

```bash
git init external/xiaomi-watchface-toolkit
git -C external/xiaomi-watchface-toolkit fetch --depth 1 https://github.com/small2cats/xiaomi-watchface-toolkit.git 305ef1dee1a98cd84f2471b4b378aff318636d15
git -C external/xiaomi-watchface-toolkit checkout --detach FETCH_HEAD
```

Ejecuta estos comandos en Windows, con el runtime de .NET Framework disponible. En Linux usa la variante probada con Wine del [registro de herramientas](docs/toolchain-lock.md).

```text
watchfaces build out/analog-smoke/analog-smoke.fprj --compiler-dir external/easyface-4.51 --out out/build
watchfaces fix out/build/analog-smoke.face out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit --out out/candidate
watchfaces verify out/candidate/analog-smoke.bin out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

`build` conserva la salida original `.face`, los recursos de entrada, los hashes y el log. `fix` publica un BIN solo si decodifica los seis recursos, concuerda con los PNG, conserva los descriptores y pasa las comprobaciones del perfil. El directorio del candidato incluye `validation.json` con el tamaño y el SHA-256.

## Instalación manual

Registra el modelo y la versión de firmware del reloj. La validación del candidato cubre el perfil de referencia 5.2.154. Si el firmware es distinto, su compatibilidad queda por verificar. En Gadgetbridge, usa **File Installer** con el BIN validado y confirma que se identifica como esfera y que el destino es **Redmi Watch 5 Lite**. El propietario realiza la transferencia y verifica en el reloj la hora, el avance de cada aguja, el recorte y la sincronización. El procedimiento y sus fuentes están en la [guía técnica](docs/TECHNICAL.md).

El reloj físico del propietario tiene HyperOS V5.2.153. La compatibilidad queda pendiente de la prueba en ese reloj. Descarga el [BIN de Analog Smoke](out/prueba-v5.2.153/analog-smoke-prueba-V5.2.153.bin) o el [paquete de prueba con la auditoría y el SHA-256](out/analog-smoke-prueba-V5.2.153.zip). Consulta la [comparación de firmware y la ficha del candidato](docs/firmware-5.2.153.md).
