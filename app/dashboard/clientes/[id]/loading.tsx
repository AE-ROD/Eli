import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../../_componentes/esqueleto-de-pantalla"

/** La ficha del cliente mientras llega: su encabezado (foto, nombre, datos), las pestañas y la primera tarjeta. */
export default function CargandoLaFicha() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.ficha} cuerpo="space-y-4 px-4 pt-3 pb-10 sm:px-6 escritorio:space-y-5 escritorio:pt-4" sinAccion>
      <div className="flex items-center gap-4">
        <Esqueleto forma="circulo" className="size-16" />
        <div className="min-w-0 flex-1 space-y-3">
          <Esqueleto className="h-5 w-1/2" />
          <Esqueleto className="w-2/3" />
        </div>
      </div>
      <div className="flex gap-2 overflow-hidden">
        {[0, 1, 2, 3].map((pestana) => (
          <Esqueleto key={pestana} className="h-11 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <TarjetaCargando lineas={4} />
      <TarjetaCargando lineas={3} />
    </PantallaCargando>
  )
}
