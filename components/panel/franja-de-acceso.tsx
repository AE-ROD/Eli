"use client"

import { usePathname } from "next/navigation"
import { Boton } from "@/components/comunes/boton"
import { Aviso } from "@/components/panel/aviso"
import type { FranjaDeAcceso as Franja } from "@/lib/franja-de-acceso"

/**
 * La franja de arriba del panel cuando el cobro está encendido y algo del plan
 * necesita atención (`lib/franja-de-acceso.ts`): el pago falló y quedan días de
 * gracia, o el negocio está en modo sólo lectura. Se queda en cada página: no se
 * cierra, porque el panel sigue siendo de lectura hasta que se resuelve.
 *
 * En la pantalla del plan (`/dashboard/plan`) no se pinta: ahí mismo se cuenta
 * lo mismo, con el botón al lado.
 *
 * La dueña ve el botón que lleva a "Activar mi plan"; el resto del equipo, sólo
 * el aviso y a quién avisarle. Misma forma y margen que `AvisoDeVerificarCorreo`.
 */
export function FranjaDeAcceso({ franja, esDueña }: { franja: Franja; esDueña: boolean }) {
  const pathname = usePathname()
  if (!franja || pathname.startsWith("/dashboard/plan")) return null

  const sinAcceso = franja.tipo === "sin-acceso"
  const texto = sinAcceso
    ? esDueña
      ? "Tu prueba terminó. Activa tu plan para seguir agendando; tus datos están a salvo."
      : "La prueba de tu negocio terminó y por ahora sólo se puede mirar. Avísale a la dueña para que active el plan; los datos están a salvo."
    : esDueña
      ? `No pudimos cobrar tu tarjeta. Tienes ${franja.dias} día${franja.dias === 1 ? "" : "s"} para actualizarla.`
      : `No pudimos cobrar la tarjeta del negocio. Avísale a la dueña: quedan ${franja.dias} día${franja.dias === 1 ? "" : "s"} para actualizarla.`

  return (
    <div className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] max-escritorio:pb-3 sm:px-6 escritorio:pt-6">
      <Aviso
        tono="atencion"
        rol="status"
        accion={
          esDueña && (
            <Boton href="/dashboard/plan" variante="secundario" tamano="sm">
              {sinAcceso ? "Activar mi plan" : "Actualizar mi tarjeta"}
            </Boton>
          )
        }
      >
        {texto}
      </Aviso>
    </div>
  )
}
