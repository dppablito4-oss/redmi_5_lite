# Créditos de la integración con Mi Create

**Mi Create** es obra de **ooflet y colaboradores**. Su editor se publica bajo la [GNU General Public License, versión 3](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/LICENSE). La revisión utilizada es [d7aa9e682d43a2454363dbaaba809125901f7b06](https://github.com/ooflet/Mi-Create/tree/d7aa9e682d43a2454363dbaaba809125901f7b06).

| Procedencia | Uso en la integración |
| --- | --- |
| [devices.json](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/devices.json) y [sources.json](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/data/sources.json) | Nombres, tamaños y fuentes de datos empaquetados con el módulo integrado. |
| [utils/project.py](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/utils/project.py) | Subconjunto GPLv3 adaptado el 22 de diciembre de 2026 para ejecutar el parser FPRJ, asignar identificadores GMF y leer los catálogos sin Qt. |
| [widgets/canvas.py](https://github.com/ooflet/Mi-Create/blob/d7aa9e682d43a2454363dbaaba809125901f7b06/src/widgets/canvas.py) | Referencia para comprobar pivotes y la convención de barras y arcos. |
| [fflate 0.8.4](https://github.com/101arrowz/fflate) | Compresión ZIP en el navegador. Se incluye el [aviso MIT completo](editor/public/assets/creditos.txt) en la compilación web. |

El módulo integrado se genera desde Git durante el build. El paquete de Windows incluye en `Licencias/` la GPLv3, los avisos y el código fuente del subconjunto utilizado. `xmltodict` se usa bajo licencia MIT. El compilador de terceros tiene términos separados.

## Si se distribuye una versión modificada

La GPL permite usar, estudiar y modificar el programa en privado. Para entregar a terceros una obra derivada que incorpore módulos GPL, el crédito por sí solo es insuficiente. Hay que conservar avisos, adjuntar la licencia, indicar cambios y fechas, licenciar la obra combinada conforme a la GPL y, al distribuir binarios, facilitar el código fuente correspondiente a sus destinatarios de una forma permitida por la licencia. Esto incluye los scripts necesarios para compilar e instalar. No exige publicar en GitHub cada cambio privado.

Un repositorio público permite consultar su contenido. Para conceder permisos generales de copia, modificación y redistribución, los titulares deben elegir y aplicar una licencia. Antes de publicar el ejecutable integrado, confirma los permisos sobre las contribuciones y los recursos incluidos, licencia la obra combinada y ofrece el código fuente correspondiente a esa versión exacta, incluido el código de Esfera y sus scripts de construcción. El texto de la GPLv3 del módulo identifica la licencia de Mi Create. [GPLv3, secciones 4 a 6](https://www.gnu.org/licenses/gpl-3.0.html#section4).
