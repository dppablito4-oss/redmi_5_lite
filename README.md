# Redmi Watch 5 Lite · Esferas personalizadas

[![Bosque Bioluminiscente, Stark V2, Event Horizon, Forja de Guerra, Stranger Abyss y Mecha Prime AMOLED para Redmi Watch 5 Lite](docs/images/watchface-showcase.webp)](bins/README.md)

**[Ver catálogo y descargar esferas](bins/README.md)** · [Compilar una esfera](#compilación-y-validación-para-52154)

Esferas analógicas originales de 410 × 502 px, con agujas movidas por el reloj. Los BIN del catálogo se probaron en un **Redmi Watch 5 Lite con firmware 5.2.154** mediante Gadgetbridge.

**Rama experimental de Esfera Studio** · [Importar un ZIP y mover los indicadores del reloj](docs/paquetes-y-modulos-3652.md) · [Skill para preparar los recursos](skills/watchface-asset-extraction/SKILL.md)

## Colección

- **Bosque Bioluminiscente** *(nueva · Esfera Studio)* combina negro puro AMOLED, hongos luminiscentes cian, agujas orgánicas de rama brillante y 5 módulos nativos (fecha, día, batería, pulso, pasos y calorías activas). Probada físicamente en FW 5.2.154. [BIN y manifiesto](bins/bosque-bioluminiscente/manifiesto.json).
- **Stark V2** *(candidata · Esfera Studio)* combina un núcleo cian sobre chasis carmesí y dorado, números romanos (`III/VI/IX`) y 5 módulos nativos (fecha, día, batería, pulso, pasos y calorías activas). Estado `VALIDATION_OK` en escritorio para FW 5.2.154; prueba física pendiente. [BIN y ficha](bins/candidatos/stark-v2/README.md) · [Manifiesto](bins/candidatos/stark-v2/manifiesto.json).
- **Mecha Prime AMOLED** *(nueva · Esfera Studio)* presenta una estructura mecánica oscura con acentos azul neón y carmesí, 12 marcas luminosas, cardinales metálicos (`12/3/6/9`) y 5 módulos nativos (fecha, día, batería, pulso, pasos y calorías activas). Probada físicamente en FW 5.2.154. [BIN y manifiesto](bins/mecha-prime-amoled/manifiesto.json).
- **Event Horizon** *(candidata V2 · Esfera Studio)* combina un disco de acreción sobre negro puro, horizonte planetario, números romanos (`XII/III/VI/IX`), paleta azul hielo con segundero dorado y 5 módulos nativos (fecha, día, batería, pulso, pasos y calorías activas). Estado `VALIDATION_OK` en escritorio para FW 5.2.154; prueba física pendiente. [BIN y ficha](bins/candidatos/event-horizon/README.md) · [Manifiesto](bins/candidatos/event-horizon/manifiesto.json).
- **Abismo Carmesí** combina un bosque oscuro, relámpagos rojos y tres agujas con forma de tentáculo. Su revisión **Stranger Abyss** y la variante **Stranger Abyss Info XL** (con fecha, día, pasos y kcal) también están probadas en 5.2.154 y publicadas en `bins/`. [Diseño y compilación](faces/abismo-carmesi/README.md).
- **Royal Flush** presenta un dial verde de póker con detalles dorados, abanico de picas y agujas de cartas y ficha. [Diseño, compilación y prueba física](faces/royal-flush/README.md).
- **Forja de Guerra** combina hierro forjado con escarcha cian, brasas carmesí, números romanos y tres agujas de armas míticas. [Diseño, compilación y prueba física](faces/forja-de-guerra/README.md).
- **Analog Smoke Native** usa un dial negro y agujas marfil, turquesa y coral. Es la base de geometría y formato del proyecto. [Miniarquitectura, herramientas y referencia de formato](docs/native-5.2.154.md).

[Variantes rectangulares con fecha, día, pasos y calorías activas](docs/esferas-rectangulares.md).

## Editor visual: Esfera Studio

La [edición experimental de escritorio para Windows](docs/editor-desktop.md) conserva el editor analógico y digital. Permite generar un instalador por usuario con Inno Setup y una edición portable en ZIP. Las dos usan Python, pywebview y WebView2.

[Esfera Studio](editor/README.md) es el editor visual local (`127.0.0.1`) incluido en el repositorio junto al flujo CLI. Ofrece pestañas con autoguardado local en `out/editor-projects/`, nombres limpios (`Esfera 1`, `Esfera 2`…) con botón directo de renombrado, importación por paquete **ZIP** (PNG + `esfera.json` + hasta 4 fuentes `.ttf`/`.otf`/`.woff`/`.woff2`), hasta **20 indicadores** editables (incluida fecha desagrupable `day`/`month`/`weekday`, estilos independientes por módulo y orden sobre/bajo las agujas), dial y marco unificados al radio real de **110 px** del Redmi Watch 5 Lite, generador de dial, efectos sólidos de contorno y aura, zoom con `Ctrl + rueda`, **Deshacer / Rehacer**, medidor de **Negro puro** (AMOLED), ID automático desde el nombre y exportación a capas PNG, FPRJ (`PROJECT_OK`) o `.bin` compilado localmente (`VALIDATION_OK` vía `build_native`).

```powershell
npm.cmd --prefix editor ci
npm.cmd --prefix editor run build
.\.venv\Scripts\python.exe -m watchfaces.editor
```

Abre **http://127.0.0.1:8765/**. Ver [guía completa de Esfera Studio](editor/README.md) y límites en [AGENTS.md](AGENTS.md).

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

Los siguientes comandos son útiles para reproducir el hito anterior. Sus BIN con agujas comprimidas fallaron en las pruebas físicas; no deben instalarse en el reloj.

Los archivos `out/prueba-v5.2.153/analog-smoke-prueba-V5.2.153.bin` y `out/analog-smoke-prueba-V5.2.153.zip` se conservan en el repositorio únicamente como referencia forense del reinicio documentado en [docs/firmware-5.2.153.md](docs/firmware-5.2.153.md).

```text
watchfaces generate out/analog-smoke
watchfaces check out/analog-smoke/analog-smoke.fprj
watchfaces build out/analog-smoke/analog-smoke.fprj --compiler-dir external/easyface-4.51 --out out/build
watchfaces fix out/build/analog-smoke.face out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit --out out/candidate
watchfaces verify out/candidate/analog-smoke.bin out/analog-smoke/analog-smoke.fprj --toolkit external/xiaomi-watchface-toolkit
```

`build` conserva la salida original `.face`, los recursos de entrada, los hashes y el log. `fix` publica un BIN solo si decodifica los seis recursos, concuerda con los PNG, conserva los descriptores y pasa las comprobaciones del perfil. `fix` y `verify` identifican el resultado heredado como `LEGACY_REFERENCE_OK` y muestran la advertencia de instalación. El directorio del candidato incluye `validation.json` con el estado, el tamaño y el SHA-256.

## Instalación manual

El [catálogo](bins/README.md#instalación-con-gadgetbridge) reúne los pasos de instalación y el SHA-256 de cada BIN.

> **Truco con Gadgetbridge y Mi Fitness:** si Gadgetbridge no detecta el reloj o se queda en «Esperando reconexión», suele ser porque Mi Fitness sigue activa en segundo plano. Fuerza la detención de Mi Fitness (**Ajustes → Aplicaciones → Mi Fitness → Forzar detención**) y vuelve a conectar desde Gadgetbridge.

Para validar un diseño nuevo, registra el modelo y el firmware, y verifica en el reloj la hora, el movimiento de las agujas, el despertar de la pantalla y la sincronización. [Guía técnica](docs/TECHNICAL.md).
