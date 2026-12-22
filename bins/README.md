# Esferas instalables para Redmi Watch 5 Lite

Estos BIN se instalaron y probaron en un **Redmi Watch 5 Lite con firmware 5.2.154**. Cada manifiesto registra el SHA-256 exacto del BIN, las herramientas de compilación y lo observado en el reloj.

| Vista previa | Esfera | Descargas y documentación |
| --- | --- | --- |
| ![Bosque Bioluminiscente](bosque-bioluminiscente/vista-previa.png) | **Bosque Bioluminiscente** · Arte AMOLED con hongos bioluminiscentes, agujas de rama luminosa y 5 módulos nativos (fecha, día, batería, pulso, pasos y kcal). En Gadgetbridge aparece como `Bosque bioluminiscente`. | [BIN](bosque-bioluminiscente/bosque-bioluminiscente-v5.2.154.bin) · [Prueba y SHA-256](bosque-bioluminiscente/manifiesto.json) |
| ![Stark V2](stark-v2/vista-previa.png) | **Stark V2** · Núcleo cian sobre chasis carmesí y dorado, números romanos (`III/VI/IX`) y 5 módulos nativos (fecha, día, batería, pulso, pasos y kcal). En Gadgetbridge aparece como `Stark Industries v2`. | [BIN](stark-v2/stark-v2-v5.2.154.bin) · [Prueba y SHA-256](stark-v2/manifiesto.json) |
| ![Event Horizon V2](event-horizon/vista-previa.png) | **Event Horizon V2** · Disco de acreción sobre negro puro, horizonte planetario, números romanos, paleta azul hielo/dorado y 5 módulos nativos (fecha, día, batería, pulso, pasos y kcal). En Gadgetbridge aparece como `Event Horizon V2`. | [BIN](event-horizon/event-horizon-v5.2.154.bin) · [Prueba y SHA-256](event-horizon/manifiesto.json) |
| ![Mecha Prime AMOLED](mecha-prime-amoled/vista-previa.png) | **Mecha Prime AMOLED** · Chasis mecánico azul/carmesí sobre negro puro, 12 marcas luminosas, cardinales metálicos y 5 módulos nativos (fecha, día, batería, pulso, pasos y kcal). En Gadgetbridge aparece como `Mecha Prime AMOLED`. | [BIN](mecha-prime-amoled/mecha-prime-amoled-v5.2.154.bin) · [Prueba y SHA-256](mecha-prime-amoled/manifiesto.json) |
| ![Abismo Carmesí](abismo-carmesi/vista-previa.png) | **Abismo Carmesí** · Tentáculos, relámpagos rojos y números serif. En Gadgetbridge aparece como `Abismo Carmesi`. | [BIN](abismo-carmesi/abismo-carmesi-v5.2.154.bin) · [Prueba y SHA-256](abismo-carmesi/manifiesto.json) · [Diseño y código](../faces/abismo-carmesi/README.md) |
| ![Stranger Abyss](stranger-abyss/vista-previa.png) | **Stranger Abyss** · Revisión de Abismo Carmesí con números en doble óvalo y agujas de tentáculo renovadas. En Gadgetbridge aparece como `Stranger Abyss`. | [BIN](stranger-abyss/stranger-abyss-v5.2.154.bin) · [Prueba y SHA-256](stranger-abyss/manifiesto.json) · [Diseño y código](../faces/abismo-carmesi/README.md#stranger-abyss--revisión-de-abismo-carmesí) |
| ![Stranger Abyss Info XL](stranger-abyss-info-xl/vista-previa.png) | **Stranger Abyss Info XL** · Cuerno y raíz biomecánicos, segundero de relámpago y núcleo de 56 px. Muestra fecha, día, pasos y kcal. En Gadgetbridge aparece como `Stranger Abyss Info`. | [BIN](stranger-abyss-info-xl/stranger-abyss-info-v2-biomecanica-xl-v5.2.154.bin) · [Prueba y SHA-256](stranger-abyss-info-xl/manifiesto.json) · [Diseño y código](../faces/abismo-carmesi/README.md#revisión-de-mayor-volumen) |
| ![Royal Flush](royal-flush/vista-previa.png) | **Royal Flush** · Fieltro verde de póker, detalles dorados, abanico de picas y agujas de cartas y ficha. En Gadgetbridge aparece como `Royal Flush`. | [BIN](royal-flush/royal-flush-v5.2.154.bin) · [Prueba y SHA-256](royal-flush/manifiesto.json) · [Diseño y código](../faces/royal-flush/README.md) |
| ![Forja de Guerra](forja-de-guerra/vista-previa.png) | **Forja de Guerra** · Hierro forjado con escarcha cian, brasas carmesí, números romanos y agujas de armas míticas. En Gadgetbridge aparece como `Forja de Guerra`. | [BIN](forja-de-guerra/forja-de-guerra-v5.2.154.bin) · [Prueba y SHA-256](forja-de-guerra/manifiesto.json) · [Diseño y código](../faces/forja-de-guerra/README.md) |
| ![Analog Smoke Native](analog-smoke-native/vista-previa.png) | **Analog Smoke Native** · Dial negro con agujas marfil, turquesa y coral. | [BIN](analog-smoke-native/analog-smoke-native.bin) · [Prueba y SHA-256](analog-smoke-native/manifiesto.json) · [Diseño y arquitectura](../docs/native-5.2.154.md) |

## Esferas pendientes de prueba en el reloj

- [Marea Abisal](candidatos/marea-abisal/README.md) · Batiscafo de latón, agujas luminiscentes e indicadores de fecha y actividad. Validación de escritorio para 5.2.154.

## Instalación con Gadgetbridge

1. Comprueba en el reloj que tienes un **Redmi Watch 5 Lite** con firmware **5.2.154**.
2. Abre el enlace **BIN** de la esfera y usa **Download raw file** en GitHub para guardarlo en **Descargas** del teléfono.
3. Abre Gadgetbridge y confirma que el reloj figura como **Conectado** (si no conecta, mira el truco de abajo).
4. Desde **Descargas**, abre el BIN con **Instalador de FW/App** de Gadgetbridge. Comprueba el nombre de la esfera y el dispositivo antes de pulsar **Instalar**.
5. Al terminar, mira la hora, el movimiento del segundero y el comportamiento al apagar y despertar la pantalla.

> **Truco si Gadgetbridge no conecta:** Gadgetbridge no detecta si **Mi Fitness** sigue activa en segundo plano reteniendo el reloj. Si se queda en «Esperando reconexión» o no reconoce el reloj, ve a **Ajustes → Aplicaciones → Mi Fitness → Forzar detención** y luego vuelve a conectar desde Gadgetbridge.

Si estás usando ADB desde una PC, también puedes copiar el archivo a Descargas y comparar su hash con el manifiesto. Este ejemplo usa Abismo Carmesí.

```sh
adb devices -l
adb push abismo-carmesi-v5.2.154.bin /sdcard/Download/
adb shell sha256sum /sdcard/Download/abismo-carmesi-v5.2.154.bin
```

[Guía de instalación de Gadgetbridge](https://gadgetbridge.org/internals/features/installer/) · [Documentación de ADB](https://developer.android.com/tools/adb) · [Compilar una esfera desde el código](../README.md#compilación-y-validación-para-52154).
