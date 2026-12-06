# Códigos de destino del SII

El destino es la clasificación de uso que el Servicio de Impuestos Internos
asigna a cada rol de avalúo, con una letra. El SIG la muestra con su nombre
oficial y el código entre paréntesis (`Sitio Eriazo (W)`), como aparece en un
certificado de avalúo. La tabla está transcrita en `DESTINO_SII_NAMES`
(`src/lib/hexbins.ts`) con los 20 códigos, no solo los presentes hoy en la base.

| Código | Destino | Código | Destino |
|---|---|---|---|
| **A** | Agrícola | **M** | Minería |
| **B** | Agroindustrial | **O** | Oficina |
| **C** | Comercio | **P** | Adm. Pública / Casa Patronal (agrícola) |
| **D** | Deporte y Recreación | **Q** | Culto |
| **E** | Educación y Cultura | **S** | Salud |
| **F** | Forestal | **T** | Transporte y Telecomunicaciones |
| **G** | Hotel, Motel | **V** | Otros no considerados |
| **H** | **Habitacional** | **W** | Sitio Eriazo |
| **I** | Industria | **Y** | Gallineros, chancheras y otros |
| **L** | Bodega y Almacenaje | **Z** | Estacionamiento |

## Por qué el mapa de calor filtra por un solo destino

El precio por m² cambia en órdenes de magnitud según el destino: la mediana
habitacional (H) es unas 260 veces la agrícola (A). Mezclarlos dibuja la
proporción de destinos de cada zona, no su valor. Por eso el mapa de calor
siempre usa un destino a la vez (ver `docs/design-notes.md`).

Fuente de la tabla: especificación pública de códigos del SII.
