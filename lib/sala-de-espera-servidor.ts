import { timingSafeEqual } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { atiendeCitas, ROLES_QUE_ATIENDEN } from "@/lib/agenda-publica"
import { EN_EL_EQUIPO } from "@/lib/equipo-activo"
import { minutosPorPersona } from "@/lib/fila-virtual"
import { nombreCompletoDeCliente } from "@/lib/nombre-de-cliente"
import { esClinicaDental, gestionaElNegocio, rubroOfreceSalaDeEspera, type Actor } from "@/lib/permisos"
import {
  FORMA_DEL_TOKEN_DE_SALA,
  MINUTOS_QUE_SE_MUESTRA_UNA_ATRASADA,
  TOPE_DE_ATENCIONES_EN_SALA,
  TOPE_DE_PROFESIONALES_EN_SALA,
  TOPE_DE_RESERVAS_EN_SALA,
  armarSala,
  profesionalesQueTrabajanHoy,
  type OpcionesDeEspera,
  type PantallaDeSala,
  type PersonaEnSala,
  type ReservaDeSala,
} from "@/lib/sala-de-espera"
import { ErrorDeAtencion } from "@/lib/tablero"
import { generarToken, hashDeToken } from "@/lib/tokens"
import { fechaYMinutosEn, rangoDelDiaEn, zonaDelNegocio } from "@/lib/zona-horaria"

/**
 * (servidor) La sala de espera por profesional: leer lo que hay en el local
 * para armar la pantalla (`lib/sala-de-espera.ts`), el enlace de sólo lectura
 * del televisor y a quién se asigna una llegada.
 *
 * Aislamiento: toda consulta lleva el `businessId` del negocio. Con sesión es
 * el de la sesión (quien llama ya preguntó `puedeVerSalaDeEspera`); por el
 * enlace, el del negocio al que pertenece el token, y el slug de la dirección
 * tiene que ser el de ese negocio. Un token que no coincide, de otro negocio o
 * de un negocio sin sala (la clínica dental) es "no encontrado", nunca un 403.
 *
 * Qué se lee: nada de contacto, notas ni plata. Las consultas ni siquiera
 * piden el correo, el teléfono, las notas o los precios: lo que no se lee no
 * se puede filtrar.
 */

/**
 * Los estados de una reserva que todavía puede llegar. Los mismos que
 * `ESTADOS_DE_RESERVA` de `lib/llegadas.ts`, que no se importa para no armar
 * un ciclo (`llegadas` usa este módulo); un test los compara.
 */
export const ESTADOS_DE_RESERVA_QUE_LLEGAN = ["pendiente", "confirmada", "en-progreso"]

const EN_ESPERA = "en-espera"
const EN_ATENCION = "en-atencion"

/** Tope de bloqueos y de franjas de horario que se leen. */
const TOPE_DE_BLOQUEOS = 200
const TOPE_DE_FRANJAS = 2000
const TOPE_DE_SERVICIOS = 200
/** Líneas de servicio de una atención que se leen para nombrarla y medirla. */
const TOPE_DE_LINEAS = 5

/** Una duración válida en minutos, o `null`. */
function minutosValidos(valor: number | null | undefined): number | null {
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : null
}

/** "Corte y barba", o "Corte y 1 más" si son varios. */
function nombreDelServicio(nombres: string[], siNoHay: string | null): string | null {
  if (nombres.length === 0) return siNoHay
  if (nombres.length === 1) return nombres[0]
  return `${nombres[0]} y ${nombres.length - 1} más`
}

/**
 * Lo que se muestra de una cita sin ningún servicio del catálogo. Nunca su
 * título: en una cita del panel es texto libre y la dueña puede anotar ahí
 * cualquier cosa ("debe $50.000, llamar al ..."), y esta pantalla puede estar
 * en un televisor a la vista de todos o abierta con el enlace público.
 */
export const SERVICIO_SIN_CATALOGO = "Atención"

/** Lo que se lee de una cita para nombrar su servicio en la pantalla. El título no se lee. */
const SERVICIOS_DE_LA_CITA = {
  service: { select: { name: true } },
  servicios: { select: { serviceName: true }, orderBy: { orden: "asc" }, take: TOPE_DE_LINEAS },
} as const

interface CitaConServicios {
  service: { name: string } | null
  servicios: { serviceName: string }[]
}

/**
 * El servicio de una cita para la pantalla: los nombres de sus servicios del
 * catálogo (las líneas de la cita y, sin ellas, su `serviceId`). Si no tiene
 * ninguno, "Atención" (ver `SERVICIO_SIN_CATALOGO`).
 */
function servicioDeLaCita(cita: CitaConServicios): string {
  const nombres = cita.servicios.map((linea) => linea.serviceName).filter((nombre) => nombre.trim() !== "")
  if (nombres.length === 0 && cita.service?.name.trim()) nombres.push(cita.service.name)
  return nombreDelServicio(nombres, SERVICIO_SIN_CATALOGO) ?? SERVICIO_SIN_CATALOGO
}

export interface SalaLeida {
  pantalla: PantallaDeSala
  opciones: OpcionesDeEspera
}

/**
 * Lo que hay hoy en el local, armado para la pantalla y para el selector de
 * llegada. `null` si el negocio no existe o es de un rubro sin sala (la
 * clínica dental).
 *
 * @param duracionMin cuánto dura lo que se le va a hacer a quien llega, para
 * estimar mejor las opciones del selector; sin ella, el promedio del negocio.
 */
export async function leerSala(businessId: string, ahora = new Date(), duracionMin: number | null = null): Promise<SalaLeida | null> {
  const negocio = await prisma.business.findUnique({
    where: { id: businessId },
    select: { name: true, slug: true, type: true, timezone: true, filaVirtualActiva: true },
  })
  if (!negocio || !rubroOfreceSalaDeEspera(negocio.type)) return null

  const zona = zonaDelNegocio(negocio.timezone)
  const { fecha } = fechaYMinutosEn(ahora, zona)
  const dia = rangoDelDiaEn(fecha, zona)
  const desdeDeReservas = new Date(Math.max(dia.desde.getTime(), ahora.getTime() - MINUTOS_QUE_SE_MUESTRA_UNA_ATRASADA * 60_000))

  const [miembros, horario, bloqueos, servicios, atenciones, reservas] = await Promise.all([
    prisma.businessMember.findMany({
      where: { businessId, role: { in: [...ROLES_QUE_ATIENDEN] }, ...EN_EL_EQUIPO },
      select: { id: true, user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
      take: TOPE_DE_PROFESIONALES_EN_SALA,
    }),
    prisma.workSchedule.findMany({
      where: { businessId, active: true },
      select: { memberId: true, dayOfWeek: true, startTime: true, endTime: true },
      take: TOPE_DE_FRANJAS,
    }),
    prisma.timeBlock.findMany({
      where: { businessId, startTime: { lt: dia.hasta }, endTime: { gt: dia.desde } },
      select: { memberId: true, startTime: true, endTime: true },
      take: TOPE_DE_BLOQUEOS,
    }),
    prisma.service.findMany({
      where: { businessId, active: true },
      select: { duration: true },
      take: TOPE_DE_SERVICIOS,
    }),
    prisma.visit.findMany({
      where: { businessId, status: { in: [EN_ESPERA, EN_ATENCION] }, arrivedAt: { gte: dia.desde } },
      select: {
        status: true,
        customerName: true,
        arrivedAt: true,
        startedAt: true,
        filaNumero: true,
        esperaConId: true,
        appointment: { select: { startTime: true, endTime: true, memberId: true, ...SERVICIOS_DE_LA_CITA } },
        services: {
          where: { tipo: "servicio" },
          select: { serviceName: true, memberId: true, service: { select: { duration: true } } },
          orderBy: { id: "asc" },
          take: TOPE_DE_LINEAS,
        },
      },
      orderBy: { arrivedAt: "asc" },
      take: TOPE_DE_ATENCIONES_EN_SALA,
    }),
    prisma.appointment.findMany({
      where: {
        businessId,
        startTime: { gte: desdeDeReservas, lt: dia.hasta },
        status: { in: ESTADOS_DE_RESERVA_QUE_LLEGAN },
        visit: { is: null },
      },
      select: {
        startTime: true,
        endTime: true,
        memberId: true,
        customer: { select: { name: true, lastName: true } },
        ...SERVICIOS_DE_LA_CITA,
      },
      orderBy: { startTime: "asc" },
      take: TOPE_DE_RESERVAS_EN_SALA,
    }),
  ])

  const promedio = minutosPorPersona(servicios.map((servicio) => servicio.duration))
  const atienden = new Set(miembros.map((miembro) => miembro.id))
  const delEquipo = (id: string | null | undefined) => (id && atienden.has(id) ? id : null)

  const personas: PersonaEnSala[] = atenciones.map((atencion) => {
    const lineaConProfesional = atencion.services.find((linea) => delEquipo(linea.memberId))
    const duracionesDeLineas = atencion.services.map((linea) => minutosValidos(linea.service?.duration))
    const conocidas = duracionesDeLineas.filter((minutos): minutos is number => minutos !== null)
    const duracionDeLaCita = atencion.appointment
      ? minutosValidos(Math.round((atencion.appointment.endTime.getTime() - atencion.appointment.startTime.getTime()) / 60_000))
      : null
    // Quien se atiende lo hace con quien lleva su servicio; quien espera, con a quien se lo asignaron.
    const delLinea = delEquipo(lineaConProfesional?.memberId)
    const asignado = delEquipo(atencion.esperaConId)
    const delaCita = delEquipo(atencion.appointment?.memberId)
    const profesionalId =
      atencion.status === EN_ATENCION ? (delLinea ?? asignado ?? delaCita) : (asignado ?? delLinea ?? delaCita)

    return {
      nombre: atencion.customerName,
      servicio: nombreDelServicio(
        atencion.services.map((linea) => linea.serviceName),
        atencion.appointment ? servicioDeLaCita(atencion.appointment) : null
      ),
      duracionMin: conocidas.length > 0 ? conocidas.reduce((suma, minutos) => suma + minutos, 0) : duracionDeLaCita,
      llegoA: atencion.arrivedAt,
      empezoA: atencion.startedAt,
      estado: atencion.status === EN_ATENCION ? "en-atencion" : "en-espera",
      profesionalId,
      reservaA: atencion.appointment?.startTime ?? null,
      numero: atencion.filaNumero,
    }
  })

  const sinLlegar: ReservaDeSala[] = reservas.map((cita) => ({
    nombre: cita.customer ? nombreCompletoDeCliente(cita.customer) : "Sin nombre",
    servicio: servicioDeLaCita(cita),
    duracionMin: minutosValidos(Math.round((cita.endTime.getTime() - cita.startTime.getTime()) / 60_000)),
    inicio: cita.startTime,
    profesionalId: delEquipo(cita.memberId),
  }))

  // Las columnas: quienes trabajan hoy, y también quienes tienen gente asignada aunque hoy no figuren con horario.
  const trabajan = profesionalesQueTrabajanHoy({
    profesionales: miembros.map((miembro) => ({ id: miembro.id, nombre: miembro.user.name })),
    horario,
    bloqueos: bloqueos.map((bloqueo) => ({ memberId: bloqueo.memberId, inicio: bloqueo.startTime, fin: bloqueo.endTime })),
    ahora,
    zona,
  })
  const conGente = new Set(personas.map((persona) => persona.profesionalId).filter((id): id is string => id !== null))
  const columnas = miembros
    .filter((miembro) => trabajan.some((profesional) => profesional.id === miembro.id) || conGente.has(miembro.id))
    .map((miembro) => ({ id: miembro.id, nombre: miembro.user.name }))

  const sala = armarSala({
    profesionales: columnas,
    personas,
    reservas: sinLlegar,
    ahora,
    zona,
    minutosPorPersona: promedio,
    duracionDelQueLlega: minutosValidos(duracionMin),
  })

  return {
    pantalla: {
      negocio: { nombre: negocio.name },
      zona,
      generadaEn: ahora.toISOString(),
      filaSlug: negocio.filaVirtualActiva ? negocio.slug : null,
      resumen: sala.resumen,
      columnas: sala.columnas,
      proximoTurno: sala.proximoTurno,
    },
    opciones: sala.opciones,
  }
}

// ─── Con quién espera ────────────────────────────────────────────────────────

export const MENSAJE_PROFESIONAL_NO_ENCONTRADO = "No encontramos a ese profesional"
export const MENSAJE_PROFESIONAL_NO_ATIENDE = "Esa persona no atiende: elige a un profesional del equipo"

/**
 * El profesional con quien se puede esperar, verificado contra el negocio del
 * actor. Uno que no es del negocio (o no existe, o ya no está en el equipo) da
 * 404, igual que cualquier recurso ajeno; uno del negocio que no atiende
 * (el encargado) da 400.
 */
export async function profesionalParaEsperar(actor: Actor, id: string): Promise<string> {
  const miembro = await prisma.businessMember.findFirst({
    where: { id, businessId: actor.businessId, ...EN_EL_EQUIPO },
    select: { id: true, role: true },
  })
  if (!miembro) throw new ErrorDeAtencion(404, MENSAJE_PROFESIONAL_NO_ENCONTRADO)
  if (!atiendeCitas(miembro.role)) throw new ErrorDeAtencion(400, MENSAJE_PROFESIONAL_NO_ATIENDE)
  return miembro.id
}

/**
 * Con quién queda esperando alguien que llega. El servidor decide: nunca se
 * confía en lo que muestra la pantalla.
 *
 * - Una clínica dental no usa la sala: `null`.
 * - El profesional anota a su nombre: espera con él.
 * - Dueña y encargado: el que eligieron (validado, `profesionalParaEsperar`);
 *   si no eligieron, el profesional de la reserva, si todavía atiende; si
 *   tampoco, el que se libera primero (`recomendarProfesional`). `null` si hoy
 *   no atiende nadie: queda en "Próximo turno".
 */
export async function resolverEspera(
  actor: Actor,
  pedido: { esperaConId?: string | null; profesionalDeLaReserva?: string | null; duracionMin?: number | null },
  ahora = new Date()
): Promise<string | null> {
  if (esClinicaDental(actor)) return null
  if (!gestionaElNegocio(actor)) return actor.memberId

  if (pedido.esperaConId) return profesionalParaEsperar(actor, pedido.esperaConId)

  if (pedido.profesionalDeLaReserva) {
    const suyo = await prisma.businessMember.findFirst({
      where: { id: pedido.profesionalDeLaReserva, businessId: actor.businessId, role: { in: [...ROLES_QUE_ATIENDEN] }, ...EN_EL_EQUIPO },
      select: { id: true },
    })
    if (suyo) return suyo.id
  }

  const sala = await leerSala(actor.businessId, ahora, pedido.duracionMin ?? null)
  return sala?.opciones.recomendado?.id ?? null
}

/**
 * "Cambiar de profesional": con quién espera una atención que sigue en
 * espera. `esperaConId` en null la deja sin asignar ("Próximo turno"). Quien
 * llama ya preguntó `puedeCambiarDeProfesionalEnLaSala`. 404 si la atención no
 * es del negocio, 409 si ya no está en espera.
 */
export async function cambiarEspera(actor: Actor, atencionId: string, esperaConId: string | null): Promise<void> {
  const atencion = await prisma.visit.findFirst({
    where: { id: atencionId, businessId: actor.businessId },
    select: { id: true, status: true },
  })
  if (!atencion) throw new ErrorDeAtencion(404, "Atención no encontrada")

  const profesional = esperaConId === null ? null : await profesionalParaEsperar(actor, esperaConId)

  const { count } = await prisma.visit.updateMany({
    where: { id: atencion.id, businessId: actor.businessId, status: EN_ESPERA },
    data: { esperaConId: profesional },
  })
  if (count === 0) throw new ErrorDeAtencion(409, "Esa persona ya no está esperando: vuelve a cargar la pantalla.")
}

// ─── El enlace del televisor ─────────────────────────────────────────────────

/** El hash que se busca en la base, o `null` si el texto no tiene la forma de un token. Nunca lanza. */
export function hashDelTokenDeSala(token: unknown): string | null {
  return typeof token === "string" && FORMA_DEL_TOKEN_DE_SALA.test(token) ? hashDeToken(token) : null
}

/**
 * El negocio de ese enlace: el que guarda el hash del token, si su slug es el
 * de la dirección y su rubro tiene sala. `null` en cualquier otro caso (token
 * inventado, apagado, de otro negocio, slug que no corresponde, clínica
 * dental): el mismo 404 para todos, que no dice cuál falló.
 *
 * El token se busca por su hash (sólo el hash está en la base) y el hash
 * hallado se vuelve a comparar en tiempo constante con el calculado.
 */
export async function negocioDeLaSala(slug: unknown, token: unknown): Promise<{ id: string } | null> {
  const hash = hashDelTokenDeSala(token)
  if (!hash || typeof slug !== "string" || slug === "") return null
  const negocio = await prisma.business.findUnique({
    where: { salaTokenHash: hash },
    select: { id: true, slug: true, type: true, salaTokenHash: true },
  })
  if (!negocio?.salaTokenHash || negocio.slug !== slug || !rubroOfreceSalaDeEspera(negocio.type)) return null
  const guardado = Buffer.from(negocio.salaTokenHash, "utf8")
  const calculado = Buffer.from(hash, "utf8")
  if (guardado.length !== calculado.length || !timingSafeEqual(guardado, calculado)) return null
  return { id: negocio.id }
}

/** Si el negocio de la sesión tiene el enlace encendido. Nunca devuelve el hash. */
export async function estadoDelEnlaceDeSala(actor: Actor): Promise<{ activo: boolean; slug: string } | null> {
  const negocio = await prisma.business.findUnique({
    where: { id: actor.businessId },
    select: { slug: true, salaTokenHash: true },
  })
  return negocio ? { activo: negocio.salaTokenHash !== null, slug: negocio.slug } : null
}

/**
 * Genera el enlace (o lo renueva: el anterior deja de servir en el acto, porque
 * se guarda un hash nuevo). Devuelve el token en claro UNA vez; en la base
 * queda sólo su hash. Quien llama ya preguntó `puedeConfigurarSalaDeEspera`.
 */
export async function generarEnlaceDeSala(actor: Actor): Promise<{ token: string; slug: string } | null> {
  const { token, tokenHash } = generarToken()
  const { count } = await prisma.business.updateMany({ where: { id: actor.businessId }, data: { salaTokenHash: tokenHash } })
  if (count === 0) return null
  const negocio = await prisma.business.findUnique({ where: { id: actor.businessId }, select: { slug: true } })
  return negocio ? { token, slug: negocio.slug } : null
}

/** Apaga el enlace: el token deja de servir. Quien llama ya preguntó `puedeConfigurarSalaDeEspera`. */
export async function apagarEnlaceDeSala(actor: Actor): Promise<boolean> {
  const { count } = await prisma.business.updateMany({ where: { id: actor.businessId }, data: { salaTokenHash: null } })
  return count > 0
}
