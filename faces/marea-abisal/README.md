# Marea Abisal

Esfera original inspirada en una mirilla de batiscafo. El fondo tiene corrientes, sedimentos y tres rayas marinas. Alrededor del cristal se dibujan un aro de latón, tornillos y marcas de minutos.

El horario es dorado, el minutero tiene un inserto turquesa y el segundero de cobre lleva una boya luminosa. El núcleo fijo muestra una rosa de los vientos. Las agujas mantienen el eje (205, 251) en los lienzos RGBA de 64, 80 y 44 px de ancho del perfil nativo ampliado. Fecha, día, pasos y kcal son campos del reloj que se dibujan encima de las agujas. Los números de las vistas previas son de ejemplo.

[BIN, vista previa y validación](../../bins/candidatos/marea-abisal/README.md)

## Reproducir

Usa Python 3.12, Pillow y las [herramientas fijadas para 5.2.154](../../README.md#compilación-y-validación-para-52154). El generador lee Georgia y Arial Bold de Windows.

```powershell
$assets = 'out/marea-abisal-png'
$output = 'out/marea-abisal'
python faces/marea-abisal/generate_art.py --out $assets --serif C:/Windows/Fonts/georgia.ttf --sans C:/Windows/Fonts/arialbd.ttf
watchfaces native --compiler-dir external/easyface-4.51 --toolkit external/xiaomi-watchface-toolkit --id 745600215 --title 'Marea Abisal' --images $assets --complications --data-above-hands --wide-hands --thumbnail-colors 64 --out $output
watchfaces check "$output/project/analog-smoke.fprj"
watchfaces verify "$output/analog-smoke-native.bin" "$output/project/analog-smoke.fprj" --toolkit external/xiaomi-watchface-toolkit
```
