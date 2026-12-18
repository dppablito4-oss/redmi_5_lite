# Analog Smoke

El flujo `watchfaces native` genera la variante probada con firmware 5.2.154 desde `src/watchfaces/`. El PNG de fondo y la tapa del eje son estáticos. EasyFace recibe un widget analógico con tres imágenes separadas alrededor de (205, 251). Consulta los [comandos de compilación](../../README.md#compilación-y-validación-para-52154) y la [miniarquitectura](../../docs/native-5.2.154.md#miniarquitectura).

| Recurso | Tamaño | Pivote local |
|---|---:|---:|
| Fondo | 410 × 502 | — |
| Horario | 20 × 502 | (10, 251) |
| Minutero | 20 × 502 | (10, 251) |
| Segundero | 44 × 502 | (22, 251) |
| Tapa del eje | 20 × 20 | — |
| Miniatura | 244 × 298 | — |

Las agujas apuntan hacia las doce en los PNG. El relleno transparente respeta las dimensiones de la esfera de referencia. Los bloques de las agujas conservan la paleta sin compresión. Las vistas de prueba usan 00:00:00, 03:15:30, 06:30:45 y 10:08:35.
