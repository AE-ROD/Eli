import { Esqueleto } from "@/components/comunes/esqueleto"
import { TARJETA_DEL_PANEL, RELLENO_DE_TARJETA } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"

/**
 * Lo que se ve mientras llega «Activar mi plan»: la barra del celular, el título
 * y las tarjetas del plan con el mismo tamaño que van a tener, para que nada
 * salte cuando llegue la pantalla. El brillo queda quieto con «reducir movimiento».
 */
export default function CargandoElPlan() {
  return (
    <div aria-busy="true" className="min-h-dvh">
      <p role="status" className="sr-only">
        Cargando tu plan…
      </p>

      <div aria-hidden="true" className="border-b border-borde bg-tarjeta pt-[env(safe-area-inset-top)] escritorio:hidden">
        <div className="flex h-14 items-center gap-2 px-2">
          <div className="size-11 rounded-boton bg-superficie" />
          <Esqueleto className="h-5 w-32" />
        </div>
      </div>

      <div aria-hidden="true" className="hidden px-4 pt-5 sm:px-6 escritorio:block escritorio:pt-8">
        <div className="space-y-3">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="h-9 w-64" />
          <Esqueleto className="h-4 w-80 max-w-full" />
        </div>
      </div>

      <div aria-hidden="true" className="max-w-3xl space-y-5 px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8">
        <div className="h-14 rounded-campo bg-superficie squircle" />
        <div className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-5")}>
          <Esqueleto className="h-6 w-24" />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="h-[72px] rounded-campo bg-superficie squircle" />
            <div className="h-[72px] rounded-campo bg-superficie squircle" />
          </div>
          <div className="h-24 rounded-campo bg-superficie squircle" />
          <Esqueleto className="h-14 w-48 rounded-boton-lg" />
        </div>
        <Esqueleto className="h-4 w-40" />
      </div>
    </div>
  )
}
