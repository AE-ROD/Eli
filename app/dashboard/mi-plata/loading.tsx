import { Esqueleto } from "@/components/comunes/esqueleto"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { FilasCargando, PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** Mi plata mientras llega: el período con la cifra grande, hoy y la semana lado a lado, y las listas. */
export default function CargandoMiPlata() {
  return (
    <PantallaCargando
      etiqueta={FRASES_DE_CARGA.miPlata}
      cuerpo="max-w-xl space-y-3 px-4 pt-4 pb-12 sm:px-6 escritorio:space-y-4 escritorio:pt-8"
      sinAccion
    >
      <div className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-3")}>
        <Esqueleto className="w-1/3" />
        <Esqueleto className="h-9 w-1/2 rounded-campo" />
        <Esqueleto className="h-3.5 w-3/4" />
      </div>
      <div className="grid grid-cols-2 gap-3 escritorio:gap-4">
        {[0, 1].map((tarjeta) => (
          <div key={tarjeta} className={cn(TARJETA_DEL_PANEL, "space-y-3 p-4 escritorio:p-5")}>
            <Esqueleto className="w-2/3" />
            <Esqueleto className="h-6 w-1/2 rounded-campo" />
          </div>
        ))}
      </div>
      <TarjetaCargando lineas={0}>
        <FilasCargando cantidad={3} conCifra />
      </TarjetaCargando>
    </PantallaCargando>
  )
}
