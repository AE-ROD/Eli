import { Esqueleto } from "@/components/comunes/esqueleto"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando } from "../_componentes/esqueleto-de-pantalla"

/** Configuración mientras llega: los grupos plegados (título, resumen y flecha), que es como abre la página. */
export default function CargandoLaConfiguracion() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.configuracion} cuerpo="max-w-3xl px-4 pt-6 pb-10 sm:px-6" sinAccion>
      <div className="space-y-4">
        {[0, 1, 2, 3, 4].map((grupo) => (
          <div key={grupo} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "flex items-center gap-3")}>
            <Esqueleto forma="circulo" className="size-10" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Esqueleto className="h-4 w-1/3" />
              <Esqueleto className="w-3/4" />
            </div>
            <Esqueleto className="h-4 w-4" />
          </div>
        ))}
      </div>
    </PantallaCargando>
  )
}
