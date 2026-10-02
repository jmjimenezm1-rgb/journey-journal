## Objetivo

Mejorar la legibilidad de las banderas y métricas del mapa de países sin perder su posición geográfica correcta.

## Cambios

- Mantener un punto de anclaje exacto sobre cada país.
- Reducir el tamaño visual de la bandera y compactar la etiqueta numérica.
- Detectar solapamientos en pantalla y separar automáticamente las banderas cercanas en direcciones alternas.
- Dibujar una línea fina desde cada bandera desplazada hasta su punto geográfico.
- Recalcular la distribución al mover o ampliar el mapa.
- Mantener la navegación al país al pulsar la bandera, la etiqueta, la línea o el punto.
- Respetar la opción existente para ocultar banderas y las métricas seleccionadas.

## Validación

- Comprobar el mapa con muchos países agrupados, especialmente Europa y Centroamérica.
- Verificar escritorio y móvil, clics, zoom y desplazamiento del mapa.
- Confirmar que no aparecen errores y que el resto de vistas no cambia.

## Detalles técnicos

La colocación se resolverá en coordenadas de pantalla mediante una búsqueda de posiciones libres alrededor de cada anclaje. La ubicación geográfica seguirá siendo la fuente de verdad; solo se desplaza la representación visual y se conecta con una línea.
