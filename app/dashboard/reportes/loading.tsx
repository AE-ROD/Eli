import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** Reportes mientras llega: los filtros del período y las tarjetas de cifras con la tabla (como `ReporteCargando`). */
export default function CargandoLosReportes() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.reportes} cuerpo="space-y-4 px-4 pt-4 pb-10 sm:space-y-6 sm:px-6 escritorio:pt-6">
      <div className="flex flex-wrap gap-3">
        <Esqueleto className="h-11 w-40 rounded-campo" />
        <Esqueleto className="h-11 w-40 rounded-campo" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((cifra) => (
          <TarjetaCargando key={cifra} sinTitulo lineas={0}>
            <Esqueleto className="w-1/3" />
            <Esqueleto className="h-7 w-1/2" />
          </TarjetaCargando>
        ))}
      </div>
      <TarjetaCargando lineas={5} />
    </PantallaCargando>
  )
}
