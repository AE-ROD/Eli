import { FRASES_DE_CARGA } from "../../_frases-de-carga"
import { FilasCargando, PantallaCargando, TarjetaCargando } from "../../_componentes/esqueleto-de-pantalla"

/** Una liquidación mientras llega: el resumen con el total y el detalle de lo que suma. */
export default function CargandoUnaLiquidacion() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.liquidacion} cuerpo="max-w-3xl space-y-4 px-4 pt-4 pb-12 sm:px-6 escritorio:pt-8" sinAccion>
      <TarjetaCargando lineas={3} />
      <TarjetaCargando lineas={0}>
        <FilasCargando cantidad={4} conCifra />
      </TarjetaCargando>
    </PantallaCargando>
  )
}
