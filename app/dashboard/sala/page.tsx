import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { PantallaDeSalaDeEspera } from "@/app/sala/_componentes/pantalla-de-sala"
import { actorDeSesion, esClinicaDental, puedeVerSalaDeEspera } from "@/lib/permisos"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"

export const metadata: Metadata = { title: "Sala de espera" }

/**
 * `/dashboard/sala`: la sala de espera por profesional, para el televisor o la
 * tablet del local. Con sesión, para dueña y encargado
 * (`puedeVerSalaDeEspera`); al profesional lo devuelve al panel. En una
 * clínica dental no existe. Los datos los trae el navegador de `/api/sala`,
 * que vuelve a mirar el permiso, y se refrescan solos.
 */
export default async function PaginaSalaDeEspera() {
  const actor = actorDeSesion(await sesionDelServidor())
  if (!actor) redirect("/iniciar-sesion")
  if (esClinicaDental(actor) || !puedeVerSalaDeEspera(actor)) redirect("/dashboard")
  return (
    <PantallaDeSalaDeEspera
      fuente="/api/sala"
      volver={{ href: "/dashboard/tablero", texto: "Volver al Tablero" }}
      mensajeSiNoSirve="Tu sesión se cerró. Vuelve a iniciar sesión para ver la sala de espera."
    />
  )
}
