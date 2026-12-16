"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useSession } from "next-auth/react"
import { CircleCheck, Clock, TriangleAlert, type LucideIcon } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { TARJETA_DEL_PANEL, RELLENO_DE_TARJETA } from "@/components/panel/estilos"
import { esperarLaConfirmacion } from "../../_cliente"
import { FRASES } from "../../_vista"
import { regresoDicePagoFallido } from "../_resultado"

type Estado = "consultando" | "confirmado" | "pendiente" | "rechazado"

/** Lo que se ve mientras se confirma: la tarjeta con la forma de la respuesta, para que no salte. */
export function EsqueletoDelResultado() {
  return (
    <div aria-busy="true" className={`${TARJETA_DEL_PANEL} ${RELLENO_DE_TARJETA}`}>
      <p role="status" className="sr-only">
        {FRASES.resultado.confirmando}
      </p>
      <div aria-hidden="true" className="flex flex-col items-center gap-4 py-6 text-center">
        <Esqueleto forma="circulo" className="size-14" />
        <Esqueleto className="h-7 w-3/4 max-w-xs" />
        <Esqueleto className="h-4 w-4/5 max-w-sm" />
        <Esqueleto className="h-12 w-40 rounded-boton" />
      </div>
    </div>
  )
}

const CONTENIDO: Record<Exclude<Estado, "consultando">, { icono: LucideIcon; titulo: string; detalle: string }> = {
  confirmado: { icono: CircleCheck, titulo: FRASES.resultado.ok, detalle: FRASES.resultado.okDetalle },
  pendiente: { icono: Clock, titulo: FRASES.resultado.pendiente, detalle: FRASES.resultado.pendienteDetalle },
  rechazado: { icono: TriangleAlert, titulo: FRASES.resultado.rechazado, detalle: FRASES.resultado.rechazadoDetalle },
}

/**
 * El regreso de la pasarela. Mientras consulta `GET /api/suscripcion` muestra el
 * esqueleto y reintenta cada 2 s hasta 20 s (el aviso de la pasarela puede
 * tardar). Si llega «activa»: éxito. Si no llega a tiempo: «Estamos confirmando
 * tu pago: te avisamos por correo», sin culpar a nadie. Un regreso que dice que
 * el pago falló lo cuenta sin esperar.
 */
export function ResultadoDelPago() {
  const parametros = useSearchParams()
  const router = useRouter()
  const { update } = useSession()
  const fallido = regresoDicePagoFallido(parametros)
  const [estado, setEstado] = useState<Estado>(fallido ? "rechazado" : "consultando")

  useEffect(() => {
    if (fallido) return
    let vigente = true
    void esperarLaConfirmacion({}).then(async ({ confirmada }) => {
      if (!vigente) return
      if (confirmada) {
        // El acceso cambió: se renueva la sesión para que el panel deje de verse en sólo lectura.
        try {
          await update()
        } catch {
          // Se toma en la próxima revisión de la sesión.
        }
      }
      if (vigente) setEstado(confirmada ? "confirmado" : "pendiente")
    })
    return () => {
      vigente = false
    }
    // `update` cambia de identidad en cada render de la sesión: no debe reiniciar la espera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallido])

  if (estado === "consultando") return <EsqueletoDelResultado />

  const { icono: Icono, titulo, detalle } = CONTENIDO[estado]
  return (
    <section className={`${TARJETA_DEL_PANEL} ${RELLENO_DE_TARJETA}`} aria-labelledby="titulo-del-resultado">
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-superficie squircle">
          <Icono className="size-7" strokeWidth={1.75} />
        </span>
        <h2 id="titulo-del-resultado" role="status" className="font-serif text-2xl font-medium tracking-[-0.3px]">
          {titulo}
        </h2>
        <p className="max-w-md text-pretty text-texto-2">{detalle}</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          {estado === "rechazado" && (
            <Boton href="/dashboard/plan" variante="secundario">
              {FRASES.resultado.reintentar}
            </Boton>
          )}
          <Boton
            onClick={() => {
              router.push("/dashboard")
              router.refresh()
            }}
          >
            {FRASES.resultado.irAlPanel}
          </Boton>
        </div>
      </div>
    </section>
  )
}
