import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { FilasCargando, PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** Liquidaciones mientras llega: el equipo con lo que lleva cada uno, los movimientos y el período. */
export default function CargandoLasLiquidaciones() {
  return (
    <PantallaCargando
      etiqueta={FRASES_DE_CARGA.liquidaciones}
      cuerpo="max-w-4xl space-y-4 px-4 pt-4 pb-12 sm:px-6 escritorio:space-y-6 escritorio:pt-8"
      sinAccion
    >
      <TarjetaCargando lineas={0}>
        <FilasCargando cantidad={3} conCirculo conCifra />
      </TarjetaCargando>
      <TarjetaCargando lineas={0}>
        <FilasCargando cantidad={3} conCifra />
      </TarjetaCargando>
      <TarjetaCargando lineas={2} />
    </PantallaCargando>
  )
}
