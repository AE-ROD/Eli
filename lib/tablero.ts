import { NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import {
  MAXIMO_DE_LINEAS_POR_ATENCION,
  MAXIMO_DE_PAGOS,
  MAXIMO_DE_PROPINAS,
  PROFESIONAL_DUEÑO,
  deCentavos,
  errorDeCantidadDeLineas,
  errorDeTotal,
  idDeProfesional,
  totalEnCentavos,
  type LineaDeAtencion,
} from "@/lib/atenciones"
import { estadoDeComision } from "@/lib/comisiones"
import { nombreDeMedio } from "@/lib/medios-de-pago"
import {
  puedeVerCita,
  puedeVerTodoElTablero,
  veMontosDelReparto,
  whereDeAtenciones,
  whereDeLineas,
  whereDePagos,
  whereDePropinas,
  type Actor,
} from "@/lib/permisos"
import { vocabularioDe } from "@/lib/vocabulario"

/**
 * Lo que comparten los endpoints del tablero de atenciones y de los reportes:
 * cómo se lee una atención de la base, cómo viaja al navegador y cómo se
 * responde un error. Las reglas en sí están en `lib/atenciones.ts` (qué se
 * puede hacer) y `lib/permisos.ts` (quién puede).
 */

// ─── Errores ─────────────────────────────────────────────────────────────────

/**
 * Un "no" con su código HTTP. Se lanza también desde dentro de una
 * transacción: así la transacción se deshace entera y el endpoint responde el
 * código y el mensaje que corresponden, en vez de un 500.
 */
export class ErrorDeAtencion extends Error {
  readonly status: 400 | 404 | 409
  /**
   * Un código estable para que la interfaz reaccione sin buscar palabras en
   * el mensaje (#117). Va en la respuesta como `codigo`, junto a `error`.
   */
  readonly codigo: string | undefined

  constructor(status: 400 | 404 | 409, mensaje: string, codigo?: string) {
    super(mensaje)
    this.status = status
    this.codigo = codigo
  }
}

/** La respuesta para cualquier error de estos endpoints. `contexto` es para el log. */
export function respuestaDeError(error: unknown, contexto: string): NextResponse {
  if (error instanceof z.ZodError) {
    return NextResponse.json({ error: "Datos inválidos", detalles: error.errors }, { status: 400 })
  }
  if (error instanceof ErrorDeAtencion) {
    return NextResponse.json(
      { error: error.message, ...(error.codigo && { codigo: error.codigo }) },
      { status: error.status }
    )
  }
  registrarError(contexto, error)
  return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })
}

// ─── Rango de fechas ─────────────────────────────────────────────────────────

const instanteSchema = z.string().datetime({ offset: true })

export type Rango = { ok: true; desde: Date; hasta: Date } | { ok: false; error: string }

/**
 * `desde` y `hasta` de la querystring, como instantes ISO. `hasta` es
 * exclusivo: el día se pide como [00:00 de hoy, 00:00 de mañana) en la zona
 * de quien mira, y es el navegador el que la conoce.
 *
 * `maximoMs` acota cuánto se puede pedir de una vez: sin tope, un rango de
 * años trae el histórico entero.
 */
export function leerRango(searchParams: URLSearchParams, maximoMs: number, cuanto: string): Rango {
  const desde = instanteSchema.safeParse(searchParams.get("desde"))
  const hasta = instanteSchema.safeParse(searchParams.get("hasta"))
  if (!desde.success || !hasta.success) {
    return { ok: false, error: "El período pedido no es válido: faltan sus fechas o no tienen zona horaria." }
  }

  const inicio = new Date(desde.data)
  const fin = new Date(hasta.data)
  if (fin <= inicio) return { ok: false, error: "El final del período tiene que ser posterior al inicio." }
  if (fin.getTime() - inicio.getTime() > maximoMs) {
    return { ok: false, error: `El período no puede pasar de ${cuanto}.` }
  }
  return { ok: true, desde: inicio, hasta: fin }
}

export type SoloAtenciones = { ok: true; soloAtenciones: boolean } | { ok: false; error: string }

/**
 * `soloAtenciones` de la querystring del tablero: con `1`, la respuesta deja
 * fuera el catálogo (servicios, productos, profesionales, fila), que casi no
 * cambia y es la mitad de las consultas. Sin el parámetro, la respuesta es la
 * completa de siempre. Cualquier otro valor es un 400, no se adivina.
 */
export function leerSoloAtenciones(searchParams: URLSearchParams): SoloAtenciones {
  const valor = searchParams.get("soloAtenciones")
  if (valor === null) return { ok: true, soloAtenciones: false }
  if (valor === "1") return { ok: true, soloAtenciones: true }
  return { ok: false, error: "El parámetro soloAtenciones solo admite el valor 1." }
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

/**
 * La atención, si el actor la ve. Pide un `Actor` y no `Actor | null`, como
 * `verificarCita`: el endpoint ya cortó con 401 antes de llegar acá. Si es de
 * otro negocio, o de un colega del profesional, da `null` igual que si no
 * existiera: el endpoint responde 404 y no confirma nada.
 */
export function buscarAtencion(actor: Actor, id: string) {
  return prisma.visit.findFirst({
    where: whereDeAtenciones(actor, { id }),
    // `origen`: si deja de esperar alguien de la fila virtual, se avisa al que sigue (#85).
    select: { id: true, businessId: true, status: true, appointmentId: true, startedAt: true, origen: true },
  })
}

const SELECCION_DE_LINEA = {
  id: true,
  serviceId: true,
  serviceName: true,
  memberId: true,
  byOwner: true,
  professionalName: true,
  priceCents: true,
  tipo: true,
  productId: true,
  commissionPercent: true,
  commissionCents: true,
  commissionAt: true,
  // Abono de prótesis (null en las demás líneas) y su reparto, congelado al cobrar.
  protesisId: true,
  odontologoCents: true,
  clinicaCents: true,
  tecnicoCents: true,
  // Paquetes de sesiones: si la línea usó una sesión, o si es la venta de un paquete.
  usoDePaquete: { select: { id: true } },
  paqueteVendido: { select: { id: true } },
} satisfies Prisma.VisitServiceSelect

/** De una propina (#66), lo que viaja al tablero. */
const SELECCION_DE_PROPINA = {
  id: true,
  memberId: true,
  byOwner: true,
  professionalName: true,
  method: true,
  amountCents: true,
} satisfies Prisma.PropinaDeAtencionSelect

const SELECCION_DE_PAGO = {
  id: true,
  method: true,
  amountCents: true,
} satisfies Prisma.VisitPaymentSelect

/**
 * Las líneas y los pagos de una atención que ve el actor. Pasan por
 * `lib/permisos.ts`: al profesional la base ni siquiera le devuelve las
 * líneas de otros ni un solo pago. Los `take` son los topes de
 * `lib/atenciones.ts`. El de servicios se cuenta sobre la atención entera
 * cada vez que se escriben sus líneas, las escriba quien las escriba
 * (`lineasDeLaAtencion`): ninguna atención, abierta o cobrada, tiene más, así
 * que leer con él las trae todas, y el total que se muestra sale de las
 * mismas líneas que se cobran. Los pagos se escriben sólo al cobrar, y nunca
 * más que `MAXIMO_DE_PAGOS`.
 */
function lineasQueVe(actor: Actor) {
  return {
    where: whereDeLineas(actor),
    select: SELECCION_DE_LINEA,
    orderBy: { id: "asc" },
    take: MAXIMO_DE_LINEAS_POR_ATENCION,
  } satisfies Prisma.Visit$servicesArgs
}

function pagosQueVe(actor: Actor) {
  return {
    where: whereDePagos(actor),
    select: SELECCION_DE_PAGO,
    orderBy: { createdAt: "asc" },
    take: MAXIMO_DE_PAGOS,
  } satisfies Prisma.Visit$paymentsArgs
}

/**
 * Las propinas de la atención que ve el actor (`whereDePropinas`): dueña y
 * encargado, todas; el profesional, las suyas. Al tablero sólo viajan a
 * quien ve los pagos (`formatearAtencion`). El `take` es el tope de
 * `lib/propinas.ts`: nunca se escriben más al cobrar.
 */
function propinasQueVe(actor: Actor) {
  return {
    where: whereDePropinas(actor),
    select: SELECCION_DE_PROPINA,
    orderBy: { createdAt: "asc" },
    take: MAXIMO_DE_PROPINAS,
  } satisfies Prisma.Visit$propinasArgs
}

/** De la reserva de origen, lo que precarga el editor cuando la atención todavía no tiene líneas. */
const SELECCION_DE_RESERVA = {
  businessId: true,
  memberId: true,
  serviceId: true,
  title: true,
  price: true,
  member: { select: { id: true, user: { select: { name: true } } } },
} satisfies Prisma.AppointmentSelect

/**
 * Qué se lee de una atención según quién mira, para el tablero.
 *
 * `totalCents` sólo se le pide a la base para quien puede verlo: al
 * profesional no le viaja, y así tampoco sale de la base. Prisma lo tipa como
 * presente igual (un `select` con `boolean` no se distingue de uno con
 * `true`); lo lee sólo código que ya preguntó `puedeVerTodoElTablero`.
 */
export function seleccionDeAtencion(actor: Actor) {
  return {
    id: true,
    status: true,
    customerId: true,
    customerName: true,
    appointmentId: true,
    notes: true,
    arrivedAt: true,
    startedAt: true,
    readyAt: true,
    paidAt: true,
    voidedAt: true,
    voidReason: true,
    // El número de turno de quien se anotó en la fila virtual (#85); null si no.
    filaNumero: true,
    // Con qué profesional espera (sala de espera); null = sin asignar.
    esperaConId: true,
    totalCents: puedeVerTodoElTablero(actor),
    services: lineasQueVe(actor),
    payments: pagosQueVe(actor),
    propinas: propinasQueVe(actor),
    appointment: { select: SELECCION_DE_RESERVA },
  } satisfies Prisma.VisitSelect
}

/**
 * Lo que leen los reportes, de lo cobrado y de lo anulado: lo mismo que el
 * tablero salvo la reserva de origen, que el historial no muestra y que en un
 * período largo serían miles de lecturas de más.
 */
export function seleccionParaReporte(actor: Actor) {
  return {
    id: true,
    customerId: true,
    customerName: true,
    paidAt: true,
    voidedAt: true,
    voidReason: true,
    voidedByName: true,
    totalCents: puedeVerTodoElTablero(actor),
    services: lineasQueVe(actor),
    payments: pagosQueVe(actor),
  } satisfies Prisma.VisitSelect
}

type AtencionLeida = Prisma.VisitGetPayload<{ select: ReturnType<typeof seleccionDeAtencion> }>
type LineaLeida = AtencionLeida["services"][number]
type PagoLeido = AtencionLeida["payments"][number]
type PropinaLeida = AtencionLeida["propinas"][number]
type ReservaLeida = NonNullable<AtencionLeida["appointment"]>

/**
 * Toma la atención para escribirla, sólo si sigue en `estado`, y le aplica
 * `datos`. Va primero en cada transacción que escribe una atención:
 *
 * - El UPDATE condicionado bloquea la fila hasta que la transacción termina.
 *   Dos cobros a la vez (un doble clic) no pasan los dos, y nadie cambia las
 *   líneas de una atención mientras se la cobra.
 * - Si otro la movió entretanto, no matchea: se responde 409 en vez de pisar
 *   lo que hizo, y lo que se valide después se valida sobre lo último.
 * - Acota por el negocio del actor, no sólo por el id. Hoy cada endpoint
 *   llega acá con un id que ya verificó con `whereDeAtenciones`, pero una
 *   escritura no puede depender de que el llamador se acuerde: si alguna vez
 *   llega un id ajeno, no matchea y no se escribe nada en otro negocio.
 *
 * `condicion` es lo que además tiene que seguir siendo cierto (deshacer una
 * llegada exige que no haya empezado y que siga atada a la misma reserva). Va
 * en un `AND` aparte, para que no pueda pisar el id, el negocio ni el estado.
 */
export async function tomarAtencion(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  estado: string,
  datos: Prisma.VisitUpdateManyMutationInput,
  condicion: Prisma.VisitWhereInput = {}
): Promise<void> {
  const { count } = await tx.visit.updateMany({
    where: { AND: [{ id, businessId: actor.businessId, status: estado }, condicion] },
    data: datos,
  })
  if (count === 0) {
    throw new ErrorDeAtencion(409, "La atención cambió mientras tanto: vuelve a cargar el tablero.")
  }
}

/** La línea como la leen las reglas de `lib/atenciones.ts`, que hablan en unidades. */
function paraReglas(linea: { memberId: string | null; byOwner: boolean; priceCents: number }): LineaDeAtencion {
  return { memberId: linea.memberId, byOwner: linea.byOwner, price: deCentavos(linea.priceCents) }
}

const SELECCION_PARA_REGLAS = { memberId: true, byOwner: true, priceCents: true } satisfies Prisma.VisitServiceSelect

/**
 * Las líneas de una atención para validarla. Va dentro de la transacción y
 * después de `tomarAtencion`, para que nadie las cambie en el medio.
 *
 * - Primero se cuentan todas, las de todos los que la atendieron, y si pasan
 *   de `MAXIMO_DE_LINEAS_POR_ATENCION` es un 400, para cualquier rol: cuántos
 *   servicios hay no es dinero. Así ninguna atención pasa del tope y leerla
 *   con ese `take`, acá y en el tablero, la trae entera. Leer con `take` sin
 *   contar antes habría validado (y al cobrar, congelado) el total de una
 *   parte.
 * - `lineas`, para los requisitos de `requisitoFaltante`, son todas: un
 *   requisito se cumple o no sobre la atención entera.
 * - `totalCentavos` es el de la atención entera: el que se congela al cobrar.
 *   Sólo para quien ve todo el tablero, con el mismo criterio con que
 *   `seleccionDeAtencion` pide `totalCents`; para el profesional es `null`.
 *   Así no le llega por ningún llamador, sin depender de que cada uno lo
 *   corte.
 * - `errorDelTotalQueVe` es el tope del total (`errorDeTotal`) medido sobre
 *   las líneas que ve el actor (`whereDeLineas`): todas para dueño y
 *   encargado, sólo las suyas para el profesional. Sobre la atención entera,
 *   el 400 le diría lo que no ve: probando precios en sus líneas deduciría
 *   cuánto suman las de los demás. No se lanza acá porque no todo movimiento
 *   lo valida (ver `POST /api/atenciones/[id]/estado`).
 */
export async function lineasDeLaAtencion(tx: Prisma.TransactionClient, actor: Actor, visitId: string) {
  const deLaAtencion = { visitId, visit: { is: { businessId: actor.businessId } } }

  // El rubro sale del actor (la sesión): el tope dice "servicios" o "prestaciones".
  const { palabras } = vocabularioDe(actor.rubro)
  const demasiadas = errorDeCantidadDeLineas(await tx.visitService.count({ where: deLaAtencion }), palabras)
  if (demasiadas) throw new ErrorDeAtencion(400, demasiadas)

  const todas = await tx.visitService.findMany({
    where: deLaAtencion,
    select: SELECCION_PARA_REGLAS,
    orderBy: { id: "asc" },
    take: MAXIMO_DE_LINEAS_POR_ATENCION,
  })

  // Dueño y encargado ven todas.
  const veTodo = puedeVerTodoElTablero(actor)
  const vistas = veTodo
    ? todas
    : await tx.visitService.findMany({
        where: whereDeLineas(actor, { visitId }),
        select: SELECCION_PARA_REGLAS,
        orderBy: { id: "asc" },
        take: MAXIMO_DE_LINEAS_POR_ATENCION,
      })

  return {
    lineas: todas.map(paraReglas),
    totalCentavos: veTodo ? totalEnCentavos(todas) : null,
    errorDelTotalQueVe: errorDeTotal(totalEnCentavos(vistas)),
  }
}

/**
 * El nombre de un usuario dentro del negocio del actor: su dueño o uno de sus
 * miembros; si no es ninguno, `null`. Es lo que se copia al cobrar y al anular
 * (`paidByName`, `voidedByName`), igual que `professionalName` en las líneas:
 * si después deja el negocio, el historial sigue diciendo quién fue.
 */
export async function nombreEnElNegocio(
  db: Prisma.TransactionClient,
  actor: Actor,
  usuarioId: string | null
): Promise<string | null> {
  if (!usuarioId) return null
  const [negocio, miembro] = await Promise.all([
    db.business.findFirst({
      where: { id: actor.businessId, userId: usuarioId },
      select: { user: { select: { name: true } } },
    }),
    db.businessMember.findFirst({
      where: { businessId: actor.businessId, userId: usuarioId },
      select: { user: { select: { name: true } } },
    }),
  ])
  return negocio?.user.name ?? miembro?.user.name ?? null
}

/**
 * Lee una atención recién verificada o creada, lista para responder. Acota
 * por negocio y no por `whereDeAtenciones` a propósito: un profesional que
 * acaba de quitar su última línea deja de ver la atención, y la respuesta a lo
 * que él mismo hizo no debe ser un 404. Lo que ve de ella sigue pasando por
 * `seleccionDeAtencion`.
 */
export async function leerAtencion(db: Prisma.TransactionClient, actor: Actor, id: string) {
  const atencion = await db.visit.findFirst({
    where: { id, businessId: actor.businessId },
    select: seleccionDeAtencion(actor),
  })
  if (!atencion) throw new ErrorDeAtencion(404, "Atención no encontrada")
  return formatearAtencion(actor, atencion)
}

// ─── Cómo viaja ──────────────────────────────────────────────────────────────

/**
 * En la base va en centavos; por la API, en unidades con hasta dos decimales.
 * `servicio` es el nombre copiado en los dos tipos de línea: el del servicio
 * o el del producto (#67). Sin comisión: eso lo agrega `formatearAtencion`,
 * que sabe quién mira.
 */
export function formatearLinea(
  linea: Omit<LineaLeida, "commissionPercent" | "commissionCents" | "commissionAt" | "odontologoCents" | "clinicaCents" | "tecnicoCents">
) {
  return {
    id: linea.id,
    tipo: linea.tipo === "producto" ? ("producto" as const) : ("servicio" as const),
    servicioId: linea.serviceId,
    productoId: linea.productId,
    servicio: linea.serviceName,
    // `id` en null: quien la hizo ya no está en el equipo (el nombre quedó copiado).
    profesional: { id: idDeProfesional(linea), nombre: linea.professionalName },
    precio: deCentavos(linea.priceCents),
    // Sólo en un abono de prótesis: las demás líneas viajan como siempre.
    ...(linea.protesisId ? { abono: { protesisId: linea.protesisId } } : {}),
    // Paquetes: la sesión que se pagó con uno, y la línea con que se vendió uno.
    ...(linea.usoDePaquete ? { conPaquete: true as const } : {}),
    ...(linea.paqueteVendido ? { ventaDePaquete: true as const } : {}),
  }
}

/**
 * Un abono de prótesis como lo ve `actor` en el tablero: a qué prótesis
 * abona y, ya cobrado (con el reparto congelado), lo que le toca ver del
 * reparto (`veMontosDelReparto`): la dueña, las tres partes; la odontóloga
 * tratante, sólo la suya; el encargado, nada. En unidades, como el tablero.
 * `null` si la línea no es un abono.
 */
export function abonoDeLinea(
  actor: Actor,
  linea: Pick<LineaLeida, "protesisId" | "memberId" | "odontologoCents" | "clinicaCents" | "tecnicoCents">
) {
  if (!linea.protesisId) return null
  const congelado = linea.odontologoCents !== null && linea.clinicaCents !== null && linea.tecnicoCents !== null
  const visible = congelado ? veMontosDelReparto(actor, { businessId: actor.businessId, memberId: linea.memberId }) : "nada"
  const reparto =
    visible === "todo"
      ? {
          odontologo: deCentavos(linea.odontologoCents ?? 0),
          clinica: deCentavos(linea.clinicaCents ?? 0),
          tecnico: deCentavos(linea.tecnicoCents ?? 0),
        }
      : visible === "suyo"
        ? { odontologo: deCentavos(linea.odontologoCents ?? 0) }
        : null
  return { protesisId: linea.protesisId, reparto }
}

/**
 * La comisión de una línea como la ve `actor` (#65): en qué está
 * (`congelada`, `pendiente` de %, `no-aplica`) y, si está congelada, su % y
 * su monto. El % y el monto sólo para quien ve todo el tablero o para quien
 * hizo la línea: un profesional nunca recibe los de una línea ajena (la base
 * ya no se las devuelve, `whereDeLineas`; esto lo corta igual).
 */
export function comisionDeLinea(
  actor: Actor,
  linea: Pick<LineaLeida, "memberId" | "byOwner" | "commissionPercent" | "commissionCents" | "commissionAt"> &
    Partial<Pick<LineaLeida, "protesisId">>
) {
  // Un abono de prótesis no lleva la comisión de la cascada: su parte sale
  // del reparto de la prótesis (`abonoDeLinea`). Nunca es "Sin %".
  if (linea.protesisId) return { estado: "no-aplica" as const }
  const estado = estadoDeComision(linea)
  const propia = !!actor.memberId && linea.memberId === actor.memberId
  if (estado !== "congelada" || !(puedeVerTodoElTablero(actor) || propia)) return { estado }
  return {
    estado,
    porcentaje: linea.commissionPercent,
    monto: linea.commissionCents === null ? null : deCentavos(linea.commissionCents),
  }
}

export function formatearPago(pago: PagoLeido) {
  return {
    id: pago.id,
    medio: pago.method,
    nombreMedio: nombreDeMedio(pago.method),
    monto: deCentavos(pago.amountCents),
  }
}

/** La propina como viaja: en unidades, con el profesional como en las líneas (`duenio` para la dueña). */
export function formatearPropina(propina: PropinaLeida) {
  return {
    id: propina.id,
    profesional: { id: propina.byOwner ? PROFESIONAL_DUEÑO : propina.memberId, nombre: propina.professionalName },
    medio: propina.method,
    nombreMedio: nombreDeMedio(propina.method),
    monto: deCentavos(propina.amountCents),
  }
}

/**
 * El total que ve dueño o encargado, en unidades: el congelado al cobrar, o
 * mientras está abierta, la suma viva de sus líneas.
 */
export function totalVisible(atencion: { totalCents: number | null; services: readonly { priceCents: number }[] }) {
  return deCentavos(atencion.totalCents ?? totalEnCentavos(atencion.services))
}

/**
 * De qué reserva nació la atención, para que el editor precargue el servicio
 * cuando todavía no hay líneas: la llegada no siempre puede armar la línea
 * sola (una cita sin profesional, o con un servicio escrito que no está en el
 * catálogo). `servicioId` es el de la cita, que puede ya no estar activo.
 *
 * `null` si no nació de una cita, si la cita se borró, o si el actor no ve
 * esa cita: un profesional ve la atención de la cita de un colega cuando
 * tiene una línea en ella, y eso no le muestra la agenda del colega.
 */
function reservaDe(actor: Actor, cita: ReservaLeida | null) {
  if (!cita || !puedeVerCita(actor, cita)) return null
  return {
    servicioId: cita.serviceId,
    titulo: cita.title,
    precio: cita.price,
    profesional: cita.member ? { id: cita.member.id, nombre: cita.member.user.name } : null,
  }
}

/**
 * La atención como la ve cada uno. El profesional no recibe `total` ni
 * `pagos`: la clave no viaja, igual que `ingresosMes` en las estadísticas.
 * Para dueño y encargado, el total de una atención abierta es la suma viva de
 * sus líneas; el de una cobrada, el que quedó congelado al cobrarla.
 */
export function formatearAtencion(actor: Actor, atencion: AtencionLeida) {
  const visible = {
    id: atencion.id,
    estado: atencion.status,
    cliente: { id: atencion.customerId, nombre: atencion.customerName },
    citaId: atencion.appointmentId,
    reserva: reservaDe(actor, atencion.appointment),
    notas: atencion.notes,
    llegoEn: atencion.arrivedAt,
    empezoEn: atencion.startedAt,
    terminoEn: atencion.readyAt,
    cobradaEn: atencion.paidAt,
    anuladaEn: atencion.voidedAt,
    motivoDeAnulacion: atencion.voidReason,
    turno: atencion.filaNumero,
    esperaConId: atencion.esperaConId,
    lineas: atencion.services.map((linea) => {
      const abono = abonoDeLinea(actor, linea)
      return { ...formatearLinea(linea), comision: comisionDeLinea(actor, linea), ...(abono ? { abono } : {}) }
    }),
  }

  if (!puedeVerTodoElTablero(actor)) return visible

  return {
    ...visible,
    total: totalVisible(atencion),
    pagos: atencion.payments.map(formatearPago),
    // Aparte del total (#66): no son ingreso del negocio.
    propinas: atencion.propinas.map(formatearPropina),
  }
}
