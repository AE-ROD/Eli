import { prisma } from "@/lib/prisma"
import { pruebaTerminada, type DatosDeListaDeInicio } from "@/lib/lista-de-inicio"
import { WHERE_HORARIO_VIGENTE } from "@/lib/sedes"

/**
 * (servidor) Los cuatro pasos de "Deja tu negocio listo", hechos o no, y si la
 * prueba ya terminó. Lo leen `GET /api/dashboard/lista-de-inicio` y la página
 * del Inicio, que la dibuja desde el servidor para que no aparezca después y
 * empuje todo hacia abajo.
 *
 * Todo se lee del `businessId` que recibe, que SIEMPRE sale de la sesión
 * (`actorDeSesion`), y sólo vuelve un sí o un no por paso: ni un id, ni una
 * fecha, ni una cuenta. Quién la ve lo decide `veLaListaDeInicio` antes de
 * llamarla. `null`: el negocio no existe.
 */
export async function leerListaDeInicioDelNegocio(businessId: string, ahora: Date = new Date()): Promise<DatosDeListaDeInicio | null> {
  const [negocio, horario, servicio, reservaPublica] = await Promise.all([
    prisma.business.findUnique({
      where: { id: businessId },
      select: { pruebaTerminaEl: true, enlaceCompartidoAt: true },
    }),
    // Con sedes cuenta el horario de una sede activa; el de una desactivada queda guardado pero no es "tener horario".
    prisma.workSchedule.findFirst({ where: { businessId, active: true, ...WHERE_HORARIO_VIGENTE }, select: { id: true } }),
    prisma.service.findFirst({ where: { businessId, active: true }, select: { id: true } }),
    prisma.appointment.findFirst({ where: { businessId, source: "reserva-publica" }, select: { id: true } }),
  ])

  if (!negocio) return null

  return {
    pasos: {
      horario: horario !== null,
      servicios: servicio !== null,
      enlace: negocio.enlaceCompartidoAt !== null,
      primeraReserva: reservaPublica !== null,
    },
    pruebaTerminada: pruebaTerminada(negocio.pruebaTerminaEl, ahora),
  }
}
