import { redirect } from "next/navigation"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { actorDeSesion } from "@/lib/permisos"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { CentroDeAyuda } from "@/components/soporte/centro-de-ayuda"
import { cobroActivoDesde } from "@/lib/acceso"

/**
 * Ayuda del panel: el centro de ayuda con sesión, para todos los roles. El
 * servidor toma de la sesión quién escribe y de qué negocio, así que el
 * formulario no los pide. El rubro del negocio (`actor.rubro`) hace que las
 * preguntas hablen su idioma: "paciente" y "sala de espera" en una clínica
 * dental, "estilista" y "hora" en un salón.
 */
export default async function PaginaAyuda() {
  const session = await sesionDelServidor()
  const actor = actorDeSesion(session)
  if (!actor) redirect("/iniciar-sesion")

  return (
    <div className="min-h-dvh">
      <BarraSuperior
        titulo="Centro de ayuda"
        subtitulo="Busca una respuesta o escríbenos: te respondemos por correo."
        mostrarBusqueda={false}
      />

      <div className="max-w-4xl px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8">
        <CentroDeAyuda
          conSesion
          emailDeSesion={session?.user?.email ?? undefined}
          rubro={actor.rubro}
          cobroActivo={cobroActivoDesde() !== null}
        />
      </div>
    </div>
  )
}
