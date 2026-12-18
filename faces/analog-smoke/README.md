# Analog Smoke

La esfera se genera desde `src/watchfaces/` con `watchfaces generate out/analog-smoke`. El PNG de fondo y la tapa del eje son estáticos. EasyFace recibe un widget analógico con tres imágenes separadas alrededor de (205, 251).

| Recurso | Tamaño | Pivote local |
|---|---:|---:|
| Fondo | 410 × 502 | — |
| Horario | 20 × 130 | (10, 90) |
| Minutero | 12 × 143 | (6, 126) |
| Segundero | 6 × 171 | (3, 148) |
| Tapa del eje | 14 × 132 | — |
| Miniatura | 244 × 298 | — |

Las agujas apuntan hacia las 12 en los PNG. La altura extra del horario y de la tapa es transparente y permite al corrector elegir el códec por franjas para todos los recursos. Las vistas de prueba usan 00:00:00, 03:15:30, 06:30:45 y 10:08:35.
