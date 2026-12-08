# Visor de traza

Web app instalable (PWA) para obras viales lineales. Con el GPS del celular muestra la progresiva, el lado y la distancia al eje, las cotas de rasante, de terreno natural y de proyecto (TOP), el corte o relleno, los fondos de cuneta, el PF más cercano y los próximos elementos de obra. También incluye un perfil longitudinal, la sección transversal y un buscador por progresiva, PF o alcantarilla.

- Funciona sin señal: la app y las imágenes satelitales que se descargan quedan guardadas en el teléfono.
- Los datos de la obra **no están en este repositorio**. Se cargan una vez desde un archivo `obra.json` y quedan guardados en el teléfono (IndexedDB).
- `tools/build_obra.py` genera `obra.json` a partir de archivos LandXML de Civil 3D (eje, perfiles, superficies), un CSV de PF en formato PNEZD y la planilla de elementos.

Instalar en iPhone: abrí el link en Safari › Compartir › "Agregar a inicio".

Imágenes satelitales © Esri, Maxar, Earthstar Geographics. Librerías: Leaflet (BSD-2), proj4js (MIT).
