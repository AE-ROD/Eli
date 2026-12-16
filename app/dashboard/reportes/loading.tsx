import { Esqueleto } from "@/components/comunes/esqueleto"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** El ancho de cada botón del período (Hoy, Ayer, Esta semana, Este mes, Personalizado). */
const PERIODOS = ["w-16", "w-16", "w-28", "w-24", "w-32"]

/**
 * Reportes mientras llega, con la misma forma que la página: las vistas y «Para
 * el contador», la tarjeta de los filtros (en el computador, los cuatro
 * desplegables; en el celular, «Más filtros») y debajo las cifras y la tabla
 * (como `ReporteCargando`). Sin la tarjeta de los filtros, las cifras saltaban
 * más de 200 px hacia abajo al llegar la página.
 */
export default function CargandoLosReportes() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.reportes} cuerpo="space-y-4 px-4 pt-4 pb-8 sm:px-6 sm:pt-6 escritorio:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Esqueleto className="h-12 w-72 max-w-full escritorio:w-[21rem]" />
        <Esqueleto className="h-9 w-40 rounded-boton" />
      </div>

      <div className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-4 escritorio:space-y-5")}>
        <div className="flex min-h-5 items-center">
          <Esqueleto className="w-16" />
        </div>
        <div>
          <Esqueleto className="mb-3.5 h-3.5 w-16" />
          <div className="flex gap-2 overflow-hidden max-escritorio:py-1.5 escritorio:flex-wrap">
            {PERIODOS.map((ancho, indice) => (
              <Esqueleto key={indice} className={cn("h-11", ancho)} />
            ))}
          </div>
        </div>
        {/* Con `gap` y no `space-y`, como la página: lo que se oculta no deja margen. */}
        <div className="flex flex-col gap-4">
          <Esqueleto className="h-11 w-full rounded-boton escritorio:hidden" />
          <div className="grid grid-cols-1 gap-4 max-escritorio:hidden sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((filtro) => (
              <div key={filtro}>
                <Esqueleto className="mb-3 h-3.5 w-20" />
                <Esqueleto className="h-11 w-full rounded-campo" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3 escritorio:space-y-4">
        <div className="grid grid-cols-2 gap-3 escritorio:gap-4 xl:grid-cols-3">
          {[0, 1, 2].map((cifra) => (
            <TarjetaCargando key={cifra} sinTitulo lineas={0} className={cn("space-y-4", cifra === 0 && "col-span-2 xl:col-span-1")}>
              <Esqueleto className="w-1/3" />
              <Esqueleto className="h-7 w-1/2" />
            </TarjetaCargando>
          ))}
        </div>
        <TarjetaCargando lineas={4} />
      </div>
    </PantallaCargando>
  )
}
