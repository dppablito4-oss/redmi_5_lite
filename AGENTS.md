# AGENTS.md — Redmi Watch 5 Lite Watchfaces

## Objetivo
Generar esferas analógicas originales e instalables en un Redmi Watch 5 Lite mediante código, imágenes y un compilador existente. No construir un CMS, editor gráfico, aplicación Android ni firmware. Leer `docs/TECHNICAL.md` antes de implementar.

## Excepción experimental: Esfera Studio (`editor/`)
- `editor/` y `src/watchfaces/editor.py` son **solo una prueba experimental**, no un producto ni parte del flujo oficial. El flujo oficial sigue siendo código Python → PNG → FPRJ → compilador.
- Se permite solo en la rama `interface_future_editor` y no debe fusionarse en `main` sin aprobación explícita del propietario.
- Límites: servidor solo en `127.0.0.1`, sin servicios externos, sin cuentas ni telemetría. Las dependencias de Node quedan confinadas a `editor/` y `node_modules`/`dist` fuera de Git.
- El editor puede generar `PROJECT_OK` (FPRJ) o compilar hasta `VALIDATION_OK` **solo** llamando al pipeline local real `build_native` (EasyFace 4.51 + toolkit fijado, guardando logs de compilación y `validation.json` en `out/editor-builds/`). Nunca debe simular un BIN si faltan herramientas. La instalación en el reloj y `DEVICE_TESTED` siguen las reglas de abajo sin excepciones.
- Si la prueba se abandona, se borra la rama; ninguna otra parte del repositorio debe depender del editor.

## Reglas de trabajo
- Python 3.12, Pillow, pytest; usar pathlib y comandos reproducibles. Mantener el proyecto pequeño y modular.
- El objetivo exclusivo inicial es Redmi Watch 5 Lite, no Watch 5 ni 5 Active. Lienzo 410 × 502 px. Registrar modelo y firmware del reloj antes de instalación.
- Inspeccionar y fijar commits de los repositorios de referencia. Registrar URL, commit, licencia y versión/hash del compilador. No inventar esquema FPRJ, offsets, comandos del compilador ni compatibilidad.
- Generar recursos PNG independientes: fondo, horario, minutero, segundero y tapa del eje. Usar pivotes y fuentes de hora nativas confirmadas por ejemplos reales; no exportar agujas fijas como producto final.
- Usar `.fprj` como formato inicial, a partir de un ejemplo compatible real. El manifiesto propio, si se necesita, no es formato del fabricante.
- Separar generación de recursos, previsualización, validación, compilación y corrección del BIN. La compilación puede requerir Windows o Wine; nunca simularla ni producir un BIN ficticio cuando falte el ejecutable.
- Nunca incluir tokens Bluetooth, MAC, credenciales, logs privados ni ejecutables de terceros sin permiso de redistribución. Mantener herramientas externas y secretos fuera de Git.
- No modificar firmware, no borrar datos del reloj ni instalar o ejecutar archivos APK.
- La instalación de esferas en el reloj es manual por defecto. El agente puede abrir por ADB el Gadgetbridge que ya está instalado en el teléfono e instalar una esfera en el reloj si el propietario autoriza explícitamente ese BIN y el archivo tiene estado `VALIDATION_OK`. Si Gadgetbridge muestra un aviso de compatibilidad, el propietario debe confirmarlo antes de que el agente continúe. La prueba física y la confirmación de `DEVICE_TESTED` corresponden al propietario.
- No añadir dependencias grandes, interfaz gráfica, backend ni servicios externos (única excepción: la prueba experimental de `editor/` descrita arriba). No publicar arte protegido de terceros sin autorización; usar arte original en las pruebas públicas.

## Primer hito
1. Inventario de entorno y fuentes; documentar disponibilidad real de compilador.
2. Crear una prueba mínima analógica de fondo negro y tres agujas claramente distinguibles.
3. Generar PNG, previsualizaciones 00:00:00, 03:15:30, 06:30:45 y 10:08:35; validar dimensiones, transparencias, pivotes y límites.
4. Generar FPRJ basado en evidencia; compilar y corregir solo si procede. Guardar logs, SHA-256 y tamaño.
5. Si no hay compilador, dejar los recursos y pruebas listos, con instrucciones exactas para continuar localmente; reportar estado BLOQUEADO, nunca éxito de instalación.
6. Tras confirmación física del usuario, incorporar los diseños temáticos (tentáculos y póker). Medir autonomía frente a la esfera habitual.

## Criterios de entrega
`pytest` pasa; comandos documentados; recursos reproducibles; trazabilidad del BIN; ningún secreto en el repositorio. Distinguir PREVIEW_OK, PROJECT_OK, BUILD_OK, VALIDATION_OK y DEVICE_TESTED. Solo el usuario puede confirmar DEVICE_TESTED. No hacer push ni cambios externos sin petición explícita.
