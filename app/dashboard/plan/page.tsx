import { redirect } from "next/navigation"
import { Aviso } from "@/components/panel/aviso"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { diasHasta, finDeLaSuscripcion, suscripcionVigente, type SuscripcionParaAcceso } from "@/lib/acceso"
import { leerAcceso } from "@/lib/acceso-servidor"
import { queVencio } from "@/lib/franja-de-acceso"
import { EN_EL_EQUIPO } from "@/lib/equipo-activo"
import { actorDeSesion, puedeGestionarSuscripcion } from "@/lib/permisos"
import { planConocido } from "@/lib/planes"
import { prisma } from "@/lib/prisma"
import { sesionDelServidor } from "@/lib/sesion-del-servidor"
import { zonaDelNegocio } from "@/lib/zona-horaria"
import { PantallaDelPlan } from "./_componentes/pantalla-del-plan"
import { FRASES, type DatosDelPlan } from "./_vista"

/**
 * «Activar mi plan» (`/dashboard/plan`): sólo la dueña. Todo se lee de la BASE
 * con el negocio de la sesión (`lib/acceso-servidor.ts`), nunca de lo que diga
 * el navegador. Los demás roles ven una línea que les dice a quién avisarle.
 * Mientras llega, `loading.tsx` muestra el esqueleto.
 */
/** Días que quedan de la gracia de un pago fallido (0 si ya pasó). */
function diasDeGraciaDe(suscripcion: SuscripcionParaAcceso, ahora: Date): number {
  const fin = finDeLaSuscripcion(suscripcion)
  return fin ? diasHasta(fin, ahora) : 0
}

export default async function PaginaDelPlan() {
  const session = await sesionDelServidor()
  const actor = actorDeSesion(session)
  if (!actor) redirect("/iniciar-sesion")

  const cabecera = <BarraSuperior titulo={FRASES.titulo} subtitulo={FRASES.subtitulo} mostrarBusqueda={false} />

  if (!puedeGestionarSuscripcion(actor)) {
    return (
      <div className="min-h-dvh">
        {cabecera}
        <div className="max-w-3xl px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8">
          <Aviso tono="info">{FRASES.soloLaDueña}</Aviso>
        </div>
      </div>
    )
  }

  const ahora = new Date()
  const [acceso, negocio, profesionales] = await Promise.all([
    leerAcceso(actor.businessId, ahora),
    prisma.business.findUnique({ where: { id: actor.businessId }, select: { plan: true, timezone: true } }),
    // Para proponer cuántas personas atienden: los profesionales del equipo (más la dueña, que se suma abajo).
    prisma.businessMember.count({ where: { businessId: actor.businessId, role: "worker", ...EN_EL_EQUIPO } }),
  ])
  if (!acceso || !negocio) redirect("/dashboard")

  const planDelNegocio = planConocido(negocio.plan) ?? "equipo"
  const suscripcion = acceso.suscripcion
  const datos: DatosDelPlan = {
    cobroEncendido: acceso.cobroDesde !== null,
    acceso: {
      tiene: acceso.tiene,
      motivo: acceso.motivo,
      hasta: acceso.hasta?.toISOString() ?? null,
      diasRestantes: acceso.diasRestantes,
      ...(acceso.tiene ? {} : { vencio: queVencio(acceso.vencio) }),
    },
    suscripcion: suscripcion
      ? {
          estado: suscripcion.estado,
          plan: planConocido(suscripcion.plan) ?? planDelNegocio,
          personas: suscripcion.personas,
          periodoHasta: suscripcion.periodoHasta?.toISOString() ?? null,
          vigente: suscripcionVigente(suscripcion, ahora),
          diasDeGracia: suscripcion.estado === "pago-fallido" ? diasDeGraciaDe(suscripcion, ahora) : null,
        }
      : null,
    codigo: acceso.codigo
      ? { meses: acceso.codigo.meses, vigente: acceso.pruebaTerminaEl.getTime() > ahora.getTime() }
      : null,
    pruebaTerminaEl: acceso.pruebaTerminaEl.toISOString(),
    planDelNegocio,
    personasSugeridas: planDelNegocio === "independiente" ? 1 : profesionales + 1,
    zona: zonaDelNegocio(negocio.timezone),
  }

  return (
    <div className="min-h-dvh">
      {cabecera}
      <div className="max-w-3xl px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8">
        <PantallaDelPlan datos={datos} />
      </div>
    </div>
  )
}
