import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** La caja mientras llega: lo de hoy y el historial de cierres, en el ancho de `caja/page.tsx`. */
export default function CargandoLaCaja() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.caja} cuerpo="max-w-4xl space-y-4 px-4 pt-4 pb-12 sm:px-6 sm:pt-6 escritorio:pt-8" sinAccion>
      <TarjetaCargando lineas={3} />
      <TarjetaCargando lineas={4} />
    </PantallaCargando>
  )
}
