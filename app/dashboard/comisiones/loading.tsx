import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { FilasCargando, PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** Comisiones mientras llega: una tarjeta por miembro del equipo, en el ancho de `comisiones/page.tsx`. */
export default function CargandoLasComisiones() {
  return (
    <PantallaCargando
      etiqueta={FRASES_DE_CARGA.comisiones}
      cuerpo="max-w-5xl space-y-4 px-4 pt-4 pb-12 sm:px-6 escritorio:space-y-6 escritorio:pt-8"
      sinAccion
    >
      <TarjetaCargando lineas={0}>
        <FilasCargando cantidad={3} conCirculo conCifra />
      </TarjetaCargando>
      <TarjetaCargando lineas={3} />
    </PantallaCargando>
  )
}
