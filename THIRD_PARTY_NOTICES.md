# Créditos de la integración con Mi Create

**Mi Create** es obra de **ooflet y colaboradores**. Su editor se publica bajo la [GNU General Public License, versión 3](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/LICENSE). La revisión utilizada es [d7aa9e682d43a2454363dbaaba809125901f7b06](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06).

| Procedencia | Uso en la integración |
| --- | --- |
| [devices.json](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/devices.json) y [sources.json](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/sources.json) | Nombres, tamaños y fuentes de datos leídos de la instalación opcional del usuario. |
| [utils/project.py](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/utils/project.py) | Correspondencia de identificadores leída localmente. Referencia de interoperabilidad FPRJ, GMF y AOD. |
| [widgets/canvas.py](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/widgets/canvas.py) | Referencia para comprobar pivotes y la convención de barras y arcos. Mi Create utiliza su propio lienzo en su proceso Qt. |
| [fflate 0.8.4](https://github.com/101arrowz/fflate) | Compresión ZIP en el navegador. Se incluye el [aviso MIT completo](editor/public/assets/creditos.txt) en la compilación web. |

El adaptador Python y el editor web de intercambio son implementaciones locales. El instalador opcional prepara una copia independiente del proyecto original fuera de Git, con su licencia y sus avisos. El único cambio de configuración del instalador desactiva por defecto la comprobación de actualizaciones. Los módulos Qt y el compilador de terceros quedan fuera de la distribución de Esfera. Los términos del compilador se revisan por separado.

## Si se distribuye una versión modificada

La GPL permite usar, estudiar y modificar el programa en privado. Para entregar a terceros una obra derivada que incorpore módulos GPL, el crédito por sí solo es insuficiente. Hay que conservar avisos, adjuntar la licencia, indicar cambios y fechas, licenciar la obra combinada conforme a la GPL y, al distribuir binarios, facilitar el código fuente correspondiente a sus destinatarios de una forma permitida por la licencia. Esto incluye los scripts necesarios para compilar e instalar. No exige publicar en GitHub cada cambio privado.

El intercambio mediante archivos de proyectos permite que cada programa funcione por separado. El alcance jurídico depende de cómo se combinen y distribuyan, incluso si usan procesos distintos. Antes de empaquetarlos juntos, revisar las [secciones 4 a 6 de la GPLv3](https://www.gnu.org/licenses/gpl-3.0.html#section4), las [preguntas frecuentes de GNU](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation) y los permisos de los recursos y herramientas de terceros. Esta nota no cambia la licencia de Esfera Studio.
