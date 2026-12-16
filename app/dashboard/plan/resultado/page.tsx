import { Suspense } from "react"
import { redirect } from "next/navigation"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { actorDeSesion, puedeGestionarSuscripcion } from "@/lib/permisos"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { FRASES } from "../_vista"
import { EsqueletoDelResultado, ResultadoDelPago } from "./_componentes/resultado-del-pago"

/**
 * `/dashboard/plan/resultado`: adonde la pasarela devuelve a la dueña tras
 * pagar. La pantalla pregunta por la suscripción y dice si ya está activa o si
 * todavía se está confirmando (`ResultadoDelPago`). Sólo la dueña.
 */
export default async function PaginaDelResultado() {
  const actor = actorDeSesion(await sesionDelServidor())
  if (!actor) redirect("/iniciar-sesion")
  if (!puedeGestionarSuscripcion(actor)) redirect("/dashboard")

  return (
    <div className="min-h-dvh">
      <BarraSuperior titulo="Tu pago" subtitulo={FRASES.subtitulo} mostrarBusqueda={false} />
      <div className="max-w-3xl px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8">
        {/* `useSearchParams` pide un `Suspense`: mientras llega, el mismo esqueleto. */}
        <Suspense fallback={<EsqueletoDelResultado />}>
          <ResultadoDelPago />
        </Suspense>
      </div>
    </div>
  )
}
