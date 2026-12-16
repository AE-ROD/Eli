import { Esqueleto } from "@/components/comunes/esqueleto"
import { TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/** El equipo mientras llega la página: el mismo renglón (foto, nombre, rol) que `ListaCargando` de la lista. */
export default function CargandoElEquipo() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.equipo} cuerpo="space-y-4 px-4 pt-6 pb-10 sm:px-6">
      <div className={cn(TARJETA_DEL_PANEL, "divide-y divide-borde")}>
        {[0, 1, 2].map((fila) => (
          <div key={fila} className="flex items-center gap-4 px-4 py-3 escritorio:px-5 escritorio:py-3.5">
            <Esqueleto forma="circulo" className="size-10" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <Esqueleto className="w-1/3" />
              <Esqueleto className="h-2.5 w-1/2" />
            </span>
            <Esqueleto className="h-6 w-20" />
          </div>
        ))}
      </div>
    </PantallaCargando>
  )
}
