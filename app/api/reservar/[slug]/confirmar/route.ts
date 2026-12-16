import { NextRequest, NextResponse, after } from "next/server"
import { MENSAJE_DATOS_INVALIDOS, MENSAJE_DEMASIADAS_SOLICITUDES, MENSAJE_ERROR_INTERNO, MENSAJE_PEDIDO_ILEGIBLE } from "@/app/api/reservar/_mensajes"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { horaDeLaBase } from "@/lib/bloqueos-de-dinero"
import { z } from "zod"
import { enviarConfirmacionCliente, enviarAvisoProfesional } from "@/lib/email"
import { SELECCION_DEL_LUGAR_DEL_NEGOCIO, lugarParaElCorreo } from "@/lib/lugar-de-la-cita"
import { dentroDelPlazo, plazoValido } from "@/lib/gestion-de-cita"
import { reservaSchema } from "@/lib/validaciones"
import {
  asignarCandidatoLibre,
  candidatosDeLaReserva,
  candidatosQueOfrecen,
  type Candidato,
} from "@/lib/agenda-publica"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"
import { contabilizarReferido } from "@/lib/referidos"
import { registrarError } from "@/lib/registro-de-errores"
import { urlBase } from "@/lib/url-base"
import { whatsappActivo } from "@/lib/whatsapp"
import { confirmarReservaPorWhatsapp } from "@/lib/whatsapp-envios"
// El mismo detector que el enlace de gestión: P2034, y P2010 con 40001 cuando
// lo que choca es una consulta cruda (el candado del sillón, por ejemplo).
import { esConflictoDeSerializacion } from "../cita/[token]/_comun"
import { correosDelAviso } from "@/lib/avisos-al-negocio"
import { generarToken } from "@/lib/tokens"
import { leerHoraValle, preciosConHoraValle } from "@/lib/hora-valle"
import { clienteNoEliminado } from "@/lib/clientes-eliminados"
import { datosDeConsentimientoPromocional } from "@/lib/envios-a-clientes"
import { marcarReservo } from "@/lib/lista-de-espera"
import { MENSAJE_SEDE_YA_NO_DISPONIBLE, esRechazoPorSedeInactiva } from "@/lib/rechazo-de-sede-inactiva"
import { DIAS_EN_QUE_CUENTAN_LAS_FALTAS } from "@/lib/por-confirmar"
import {
  filasDeServicios,
  leerServiciosDeLaReserva,
  resumenDeLaReserva,
  type ResumenDeLaReserva,
  type ServicioDeLaReserva,
} from "@/lib/servicios-de-la-reserva"
import { existeLaHora, instanteEn, rangoDelDiaEn, zonaDelNegocio } from "@/lib/zona-horaria"
import { CuerpoDemasiadoGrande, leerJsonConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { recibiraRecordatorio } from "@/lib/recordatorios"
import {
  MAX_RESERVAS_FUTURAS_POR_CONTACTO,
  MAX_RESERVAS_PUBLICAS_POR_DIA,
  MENSAJE_FECHA_MUY_LEJANA,
  MENSAJE_HORA_PASADA,
  MENSAJE_URGENCIA_SOLO_HOY,
  ORIGEN_RESERVA_PUBLICA,
  WHERE_RESERVA_PUBLICA,
  compartenContacto,
  duracionDeLaReserva,
  esElMismoCliente,
  esHoyEn,
  formasDelTelefono,
  esReservaDeUrgencia,
  fechaNoReservable,
  mensajeDeTopePorContacto,
  mensajeDeTopePorNegocio,
  mensajeFueraDeLaAtencion,
  mensajeProfesionalNoDisponible,
  mensajeServicioNoDisponible,
  normalizarEmail,
  normalizarTelefono,
  notaDeCorreoPorConfirmar,
  notaDePosibleDuplicado,
  notaDeContactoPorConfirmar,
  tienenElMismoNombre,
  tienenElMismoTelefono,
  yaPasoLaHora,
} from "@/lib/reserva-publica"
import { esRubroDental } from "@/lib/rubros"
import {
  MENSAJE_SEDE_NO_VALIDA,
  leerSedeDelCuerpo,
  leerSedesDeLaReserva,
  lugarDeLaSede,
  resolverSedeDeLaReserva,
} from "@/lib/sede-de-la-reserva"

const MS_POR_DIA = 24 * 60 * 60 * 1000

/** Cuántas veces se intenta la transacción de la reserva ante un conflicto de serialización. */
const INTENTOS_ANTE_CONFLICTO = 3

const HORARIO_TOMADO = "El horario ya no está disponible"

type Resultado =
  | { tipo: "creada"; cita: { id: string; memberId: string | null; confirmacionPorFaltas: boolean; customerId: string | null } }
  | { tipo: "rechazada"; error: string; status: number }

interface Reserva {
  negocioId: string
  /** `Business.type`, de la base: pone las palabras de los rechazos de los topes. */
  rubro: string | null
  /** Los servicios, en orden, leídos del catálogo del negocio (#89a). */
  servicios: ServicioDeLaReserva[]
  /** Nombre, duración y precio de la reserva entera, calculados en el servidor. */
  resumen: ResumenDeLaReserva
  datos: z.infer<typeof reservaSchema>
  startTime: Date
  endTime: Date
  ahora: Date
  /** Quienes pueden tomarla: atienden, hacen el servicio y su horario cubre la hora. */
  candidatos: Candidato[]
  /** El día de la reserva en el reloj del negocio: para repartir por citas del día. */
  dia: { desde: Date; hasta: Date }
  /** sha256 del token del enlace para cancelar o reagendar: a la base va sólo esto. */
  manageTokenHash: string
  /** `Business.porConfirmarTrasFaltas`: con cuántas faltas entra por confirmar (#84). Null: apagado. */
  porConfirmarTrasFaltas: number | null
  /**
   * Clínica dental: si es la primera vez del paciente (`Appointment.primeraVez`).
   * `null` en cualquier otro rubro: la cita no lo escribe y queda el default.
   */
  primeraVez: boolean | null
  /**
   * La sede donde queda la cita (plan Independiente), ya revalidada contra las
   * sedes activas del negocio. `null` en un negocio sin sedes: la cita va sin
   * sede, como siempre.
   */
  sedeId: string | null
}

async function reservarEnTransaccion(reserva: Reserva): Promise<Resultado> {
  for (let intento = 1; ; intento++) {
    try {
      return await prisma.$transaction((tx) => reservar(tx, reserva), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      })
    } catch (error) {
      if (!esConflictoDeSerializacion(error)) throw error
      if (intento >= INTENTOS_ANTE_CONFLICTO) return { tipo: "rechazada", error: HORARIO_TOMADO, status: 409 }
    }
  }
}

/** Lo que se lee y escribe dentro de la transacción. Lo que rechaza no escribe nada. */
async function reservar(
  tx: Prisma.TransactionClient,
  {
    negocioId,
    rubro,
    servicios,
    resumen,
    datos,
    startTime,
    endTime,
    ahora,
    candidatos,
    dia,
    manageTokenHash,
    porConfirmarTrasFaltas,
    primeraVez,
    sedeId,
  }: Reserva
): Promise<Resultado> {
  // A quién va, re-verificado dentro de la transacción con la misma regla con
  // la que `disponibilidad` ofreció la hora (`lib/agenda-publica.ts`): sus
  // citas activas, las sin asignar y los bloqueos suyos y del negocio.
  const asignacion = await asignarCandidatoLibre(tx, {
    businessId: negocioId,
    candidatos,
    tramo: { startTime, endTime },
    dia,
  })
  if (!asignacion.libre) return { tipo: "rechazada", error: HORARIO_TOMADO, status: 409 }

  // Topes anti-abuso (`lib/reserva-publica.ts`): cuántas reservas públicas
  // recibió el negocio en 24 horas (sin las canceladas: cancelar libera
  // el cupo), y cuántas futuras tiene este contacto.
  const reservasDelDia = await tx.appointment.count({
    where: {
      businessId: negocioId,
      ...WHERE_RESERVA_PUBLICA,
      status: { not: "cancelada" },
      createdAt: { gte: new Date(ahora.getTime() - MS_POR_DIA) },
    },
  })
  if (reservasDelDia >= MAX_RESERVAS_PUBLICAS_POR_DIA) {
    return { tipo: "rechazada", error: mensajeDeTopePorNegocio(rubro), status: 429 }
  }

  const contacto = { email: datos.email, telefono: datos.telefono }
  if (normalizarEmail(contacto.email) || normalizarTelefono(contacto.telefono)) {
    // El email y el teléfono guardados pueden estar escritos de cualquier
    // forma: se comparan normalizados acá, sobre las reservas públicas
    // futuras del negocio. Son acotadas: a lo sumo 50 por día y a no más
    // de 90 días de hoy. Sólo se traen el email y el teléfono.
    const futuras = await tx.appointment.findMany({
      where: {
        businessId: negocioId,
        ...WHERE_RESERVA_PUBLICA,
        status: { not: "cancelada" },
        startTime: { gte: ahora },
      },
      select: { customer: { select: { email: true, phone: true } } },
    })
    const delContacto = futuras.filter((cita) => cita.customer && compartenContacto(cita.customer, contacto))
    if (delContacto.length >= MAX_RESERVAS_FUTURAS_POR_CONTACTO) {
      return { tipo: "rechazada", error: mensajeDeTopePorContacto(rubro), status: 429 }
    }
  }

  // Se reutiliza un cliente del negocio sólo si coinciden el email y el
  // nombre completo, normalizados (`esElMismoCliente`); si no, uno nuevo. La
  // cédula sola nunca vincula: con la de otra persona, la reserva quedaba en
  // su historial (M6).
  const email = normalizarEmail(datos.email)
  const conEseEmail = email
    ? await tx.customer.findMany({
        // Un cliente eliminado (anonimizado) nunca se reutiliza.
        where: { AND: [{ businessId: negocioId, email: { equals: email, mode: "insensitive" } }, clienteNoEliminado] },
        select: { id: true, name: true, lastName: true, email: true, phone: true },
        orderBy: { createdAt: "asc" },
      })
    : []
  const porEmail = conEseEmail.find((guardado) => esElMismoCliente(guardado, datos))

  // Sin correo que lo reconozca, el teléfono + el nombre completo: las
  // clientas importadas desde el teléfono casi nunca traen correo, y sin esto
  // cada reserva suya abría una ficha nueva y partía su historial. El
  // teléfono solo no basta (con el de otra persona, la reserva quedaba en su
  // historial, M6): con otro nombre se crea una ficha nueva con un aviso de
  // posible duplicado para que el local lo revise.
  const formas = porEmail ? [] : formasDelTelefono(datos.telefono)
  const conEseTelefono = formas.length
    ? (
        await tx.customer.findMany({
          // Un cliente eliminado (anonimizado) nunca se reutiliza.
          where: { AND: [{ businessId: negocioId, phone: { in: formas } }, clienteNoEliminado] },
          select: { id: true, name: true, lastName: true, email: true, phone: true },
          orderBy: { createdAt: "asc" },
        })
      ).filter((guardado) => tienenElMismoTelefono(guardado.phone, datos.telefono))
    : []
  const porTelefono = conEseTelefono.find((guardado) => tienenElMismoNombre(guardado, datos))
  const reutilizado = porEmail ?? porTelefono
  let cliente: { id: string } | undefined = reutilizado

  // Consentimiento para recordatorios por WhatsApp (PRODUCTO.md §10): se
  // registra cuándo y por dónde. Sin teléfono se ignora: el consentimiento es
  // para un número, y la página sólo muestra la casilla cuando se escribió uno.
  const conConsentimiento = datos.whatsappConsentimiento === true && Boolean(datos.telefono)
  const consentimiento = conConsentimiento
    ? { whatsappConsentAt: ahora, whatsappConsentSource: ORIGEN_RESERVA_PUBLICA }
    : {}

  // "Quiero recibir avisos y novedades por correo" (#75): sólo en un cliente
  // nuevo y con email. Sobre un cliente reutilizado por email + nombre no se
  // escribe, igual que el teléfono: quien conoce esos datos no puede dar ni
  // renovar el consentimiento por otro. Ese cliente lo da en la ficha
  // (`puedeEditarConsentimientoPromocional`) o en una reserva propia nueva.
  const consentimientoPromocional =
    datos.correoPromoConsentimiento === true && email ? datosDeConsentimientoPromocional("reserva-publica", ahora) : {}

  // Un cliente nuevo guarda el teléfono y el consentimiento dados. Uno que ya
  // existía (reutilizado por email + nombre) no recibe ninguno de los dos:
  // quien conoce el email y el nombre de otra persona dejaba su propio número
  // en la ficha y recibía los recordatorios de sus citas, también las que
  // agenda el local. Lo dado queda como nota interna de la cita, para que el
  // local lo confirme a mano en la ficha (`notaDeContactoPorConfirmar`).
  let notaDeContacto: string | null = null
  if (!cliente) {
    notaDeContacto = notaDePosibleDuplicado(
      conEseTelefono.map((guardado) => [guardado.name, guardado.lastName].filter(Boolean).join(" "))
    )
    cliente = await tx.customer.create({
      data: {
        // Nombre completo en `name`, como el resto de la app (panel, anotar
        // sin reserva): Clientes muestra y busca por `name`, y con el
        // apellido aparte "Peñaloza" no encontraba a nadie (N2).
        // `esElMismoCliente` compara `name` + `lastName`, así que da igual
        // para reutilizarlo después.
        name: `${datos.nombre} ${datos.apellido}`.trim(),
        lastName: null,
        cedula: datos.cedula || null,
        email,
        // Ya en E.164 (`telefonoChileno` en `reservaSchema`).
        phone: datos.telefono ?? null,
        // Explícito: la columna no tiene default y quedaba en NULL (ver `clienteNoEliminado`).
        tags: [],
        ...consentimiento,
        ...consentimientoPromocional,
        businessId: negocioId,
      },
      select: { id: true },
    })
  } else if (reutilizado) {
    const notas = [
      // Reconocido por teléfono: el correo dado, si no es el de la ficha, queda por confirmar.
      porTelefono === reutilizado ? notaDeCorreoPorConfirmar(reutilizado.email, datos.email) : null,
      notaDeContactoPorConfirmar(reutilizado.phone, datos.telefono, conConsentimiento),
    ].filter((nota): nota is string => nota !== null)
    notaDeContacto = notas.length ? notas.join(" ") : null
  }

  // Reservas por confirmar (#84): con la regla encendida, si el correo de
  // quien reserva (normalizado) llega a N faltas en este negocio en el
  // último año, la cita nace marcada y el local la confirma o la cancela.
  // Quien reserva ve la misma respuesta que cualquiera: la marca sólo cambia
  // el correo y el panel. Sólo por el correo, nunca por el teléfono: el
  // correo de confirmación ("el local la confirmará") llega a esa misma
  // casilla, así que no le revela nada a un tercero. Con el teléfono de otra
  // persona y un correo propio, ese correo contaba si el teléfono faltó.
  const confirmacionPorFaltas =
    porConfirmarTrasFaltas !== null &&
    (await faltasDelCorreo(tx, { negocioId, email, ahora, umbral: porConfirmarTrasFaltas })) >= porConfirmarTrasFaltas

  // Varios servicios (#89a): `serviceId` es el primero, por compatibilidad;
  // el nombre, la duración (`endTime`) y el precio son los de la reserva
  // entera; y cada servicio queda copiado en `AppointmentService`, en esta
  // misma transacción: si algo falla, no queda una cita sin sus servicios.
  const cita = await tx.appointment.create({
    data: {
      title: resumen.titulo,
      serviceId: servicios[0].id,
      // Lo que cuentan los topes (`WHERE_RESERVA_PUBLICA`).
      source: ORIGEN_RESERVA_PUBLICA,
      startTime,
      endTime,
      status: "pendiente",
      clientComments: datos.comentarios || null,
      notes: notaDeContacto,
      price: resumen.precio,
      customerId: cliente.id,
      memberId: asignacion.memberId,
      manageTokenHash,
      confirmacionPorFaltas,
      // Sólo en una clínica dental. El sillón no se asigna acá: lo asigna la
      // clínica (`PATCH /api/citas/[id]/sillon`).
      ...(primeraVez !== null && { primeraVez }),
      // La sede que el servidor revalidó (nunca el id crudo del navegador).
      ...(sedeId !== null && { sedeId }),
      businessId: negocioId,
    },
    select: { id: true, memberId: true, confirmacionPorFaltas: true, customerId: true },
  })
  await tx.appointmentService.createMany({
    data: filasDeServicios(negocioId, servicios).map((fila) => ({ ...fila, appointmentId: cita.id })),
  })

  // Lista de espera (#74): si estaba esperando ese día con este email, ya
  // reservó. En la misma transacción: si la cita no queda, la inscripción
  // sigue activa.
  await marcarReservo(tx, { businessId: negocioId, email, fecha: datos.fecha, ahora })

  return { tipo: "creada", cita }
}

/**
 * Cuántas citas "no vino" tiene ese correo en este negocio en los últimos
 * `DIAS_EN_QUE_CUENTAN_LAS_FALTAS` días, contando hasta `umbral`: sólo hace
 * falta saber si llega. Sólo las de este negocio y de clientes no eliminados
 * cuyo email es el mismo, sin mayúsculas (`emailSchema` ya guarda el email
 * sin espacios en las puntas). El filtro va en la consulta y con `take`:
 * dentro de la transacción `Serializable` no se traen todas las faltas del
 * año. Sin correo no hay a quién contarle faltas.
 */
async function faltasDelCorreo(
  tx: Prisma.TransactionClient,
  { negocioId, email, ahora, umbral }: { negocioId: string; email: string | null; ahora: Date; umbral: number }
): Promise<number> {
  if (!email) return 0
  const faltas = await tx.appointment.findMany({
    where: {
      businessId: negocioId,
      status: "no-asistio",
      startTime: { gte: new Date(ahora.getTime() - DIAS_EN_QUE_CUENTAN_LAS_FALTAS * MS_POR_DIA) },
      customer: {
        AND: [{ businessId: negocioId, email: { equals: email, mode: "insensitive" } }, clienteNoEliminado],
      },
    },
    select: { id: true },
    take: umbral,
  })
  return faltas.length
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { permitido } = await verificarLimite("reserva", obtenerIp(request))
  if (!permitido) {
    return NextResponse.json({ error: MENSAJE_DEMASIADAS_SOLICITUDES }, { status: 429 })
  }

  const { slug } = await params

  const negocio = await prisma.business.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      timezone: true,
      type: true,
      cancelacionHorasAntes: true,
      porConfirmarTrasFaltas: true,
      invitadoPorId: true,
      referidoContabilizadoAt: true,
      user: { select: { email: true } },
      // Lo público de su página, para el correo al cliente: la dirección
      // ("Dónde" y "Cómo llegar" si la hora no tiene sede) y el WhatsApp.
      whatsapp: true,
      ...SELECCION_DEL_LUGAR_DEL_NEGOCIO,
    },
  })
  if (!negocio) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })

  try {
    const cuerpo = await leerJsonConTope(request)
    const datos = reservaSchema.parse(cuerpo)

    // La sede (plan Independiente): se revalida contra las sedes ACTIVAS de este
    // negocio, nunca se usa el id del navegador tal cual. Con dos o más hay que
    // elegir una; con una sola se estampa esa; sin sedes, la cita va sin sede
    // como siempre y el id que llegue se ignora.
    const eleccionDeSede = resolverSedeDeLaReserva(
      await leerSedesDeLaReserva(prisma, negocio.id),
      leerSedeDelCuerpo(cuerpo)
    )
    if (eleccionDeSede.tipo === "no-valida") {
      return NextResponse.json({ error: MENSAJE_SEDE_NO_VALIDA }, { status: 400 })
    }
    const sede = eleccionDeSede.sede
    const lugar = sede ? lugarDeLaSede(sede) : null

    // Todos del negocio y activos, o el mismo 404 sin decir cuál falló. La
    // duración y el precio salen de acá, nunca de lo que mande el cliente.
    const servicios = await leerServiciosDeLaReserva(prisma, negocio.id, datos.servicioIds)
    if (!servicios) return NextResponse.json({ error: mensajeServicioNoDisponible(negocio.type) }, { status: 404 })
    // Clínica dental (`lib/reserva-publica.ts`): la primera vez suma 15
    // minutos a la duración, con la misma cuenta con que `disponibilidad`
    // ofreció la hora. En otro rubro `primeraVez` se ignora y no se guarda.
    const clinicaDental = esRubroDental(negocio.type)
    const primeraVez = clinicaDental ? datos.primeraVez === true : null
    const resumenDeLosServicios = resumenDeLaReserva(servicios)
    const resumen = {
      ...resumenDeLosServicios,
      duracion: duracionDeLaReserva(resumenDeLosServicios.duracion, { clinicaDental, primeraVez: primeraVez === true }),
    }

    // La fecha y la hora son las del reloj del negocio (`Business.timezone`):
    // la cita se guarda en el instante UTC que les corresponde ahí, no en el
    // de la zona del servidor.
    const zona = zonaDelNegocio(negocio.timezone)

    // Un día que no existe ("2026-02-30") o fuera de los años aceptados, una
    // hora fuera de 00:00–23:59, o una que el reloj del negocio se salta por
    // el horario de verano, no es un horario de atención de nadie. Es la
    // misma regla con la que `disponibilidad` descarta horas.
    if (!existeLaHora(datos.fecha, datos.hora, zona)) {
      return NextResponse.json({ error: mensajeFueraDeLaAtencion(negocio.type) }, { status: 409 })
    }

    // Ni horas que ya pasaron ni fechas a más de `DIAS_MAXIMOS_DE_ANTICIPACION`
    // días, en el reloj del negocio: la misma regla con la que `disponibilidad`
    // ofrece las horas (`lib/reserva-publica.ts`). La hora es la de la base,
    // no la de esta instancia, como en el enlace para gestionar la cita
    // (#152, #154): con ella se decide también el plazo, el recordatorio, las
    // faltas y los consentimientos. Una sola lectura por pedido. Esta
    // reserva no toma candados (la ordena la transacción `Serializable`), así
    // que no hay un "después del candado" que esperar.
    const ahora = await horaDeLaBase(prisma)
    if (yaPasoLaHora(datos.fecha, datos.hora, ahora, zona)) {
      return NextResponse.json({ error: MENSAJE_HORA_PASADA }, { status: 409 })
    }
    if (fechaNoReservable(datos.fecha, ahora, zona) === "muy-lejana") {
      return NextResponse.json({ error: MENSAJE_FECHA_MUY_LEJANA }, { status: 409 })
    }
    // Urgencia dental: sólo para hoy, en el reloj de la clínica. Es la regla
    // con que `disponibilidad` ofrece las horas; acá se rechaza también un
    // pedido armado a mano para otro día.
    if (esReservaDeUrgencia(clinicaDental, servicios) && !esHoyEn(datos.fecha, ahora, zona)) {
      return NextResponse.json({ error: MENSAJE_URGENCIA_SOLO_HOY }, { status: 400 })
    }

    const startTime = instanteEn(datos.fecha, datos.hora, zona)
    const endTime = new Date(startTime.getTime() + resumen.duracion * 60000)

    // Hora valle (#89c): si el negocio la encendió y la hora de inicio cae en
    // una franja, cada servicio no excluido va rebajado (`lib/hora-valle.ts`).
    // Se calcula acá, en el servidor; lo que mande el navegador no se usa.
    // A la cita y a sus filas van los precios YA rebajados.
    const precios = preciosConHoraValle(servicios, startTime, zona, await leerHoraValle(prisma, negocio.id))
    const serviciosConPrecio = servicios.map((servicio, i) => ({ ...servicio, price: precios.precios[i] }))
    const resumenConPrecio = { ...resumen, precio: precios.total }

    // Quién puede tomarla (`lib/agenda-publica.ts`), con la misma regla que
    // `disponibilidad`: profesionales que atienden y hacen todos los servicios (sólo
    // el elegido, si eligió), y de ellos los que tienen la hora entera dentro
    // de su horario, en una hora de la grilla que ofrece (`candidatosQueOfrecen`,
    // #46: no las 09:17). Un negocio sin profesionales es un solo carril con
    // el horario del negocio, como siempre.
    const reserva = await candidatosDeLaReserva(prisma, {
      businessId: negocio.id,
      serviceIds: servicios.map((servicio) => servicio.id),
      profesionalId: datos.profesionalId || null,
      fecha: datos.fecha,
      // Con varias sedes, el horario de la elegida; si no, el vigente de siempre.
      sedeId: eleccionDeSede.sedeDelHorario,
    })
    if (reserva.tipo === "profesional-no-disponible") {
      return NextResponse.json({ error: mensajeProfesionalNoDisponible(negocio.type) }, { status: 404 })
    }
    const candidatos = candidatosQueOfrecen(reserva.candidatos, datos.hora, resumen.duracion)
    if (candidatos.length === 0) {
      return NextResponse.json({ error: mensajeFueraDeLaAtencion(negocio.type) }, { status: 409 })
    }

    // El chequeo de choque, los topes y la creación del cliente y la cita van
    // en una sola transacción `Serializable` (A4): sueltos, dos confirmaciones
    // al mismo tiempo veían las dos el horario libre y creaban las dos su
    // cita. Postgres aborta con P2034 a la que no puede ordenar; se reintenta
    // y, si sigue chocando, el horario se da por tomado.
    const enlace = generarToken()
    const resultado = await reservarEnTransaccion({
      negocioId: negocio.id,
      rubro: negocio.type,
      servicios: serviciosConPrecio,
      resumen: resumenConPrecio,
      datos,
      startTime,
      endTime,
      ahora,
      candidatos,
      dia: rangoDelDiaEn(datos.fecha, zona),
      manageTokenHash: enlace.tokenHash,
      porConfirmarTrasFaltas: negocio.porConfirmarTrasFaltas,
      primeraVez,
      sedeId: sede?.id ?? null,
    })
    if (resultado.tipo === "rechazada") {
      return NextResponse.json({ error: resultado.error }, { status: resultado.status })
    }
    const cita = resultado.cita
    // Si al reservar ya quedó dentro del plazo, el enlace no la dejará
    // cancelar ni cambiar: ni la pantalla ni el correo lo ofrecen (QA#8).
    const sePuedeCambiar = dentroDelPlazo(startTime, negocio.cancelacionHorasAntes, ahora)
    // Si el recordatorio va a llegar (N4): sólo con correo, y si el cron
    // alcanza a mandarlo, con la hora del servidor y no la del navegador
    // (reservando tarde para mañana, no).
    const conRecordatorio = normalizarEmail(datos.email) !== null && recibiraRecordatorio(startTime, ahora, zona)

    // Referidos (`docs/PRODUCTO.md`, sección 4): la primera reserva pública de
    // un negocio invitado le suma días a la prueba de quien lo invitó. Va
    // después de la reserva y aparte: si falla, la cita ya está creada y el
    // cliente no se entera; la próxima reserva lo vuelve a intentar.
    // `contabilizarReferido` es idempotente ante dos reservas simultáneas.
    if (negocio.invitadoPorId && !negocio.referidoContabilizadoAt) {
      await contabilizarReferido(negocio.id, ahora).catch((error) => {
        registrarError("contabilizando el referido", error)
      })
    }

    // Sólo lo que se muestra del profesional: su id y su nombre.
    const profesional = cita.memberId
      ? (reserva.profesionales.find((candidato) => candidato.id === cita.memberId) ?? null)
      : null

    // El enlace para cancelar o reagendar sin cuenta (`lib/gestion-de-cita.ts`).
    // Lleva el token en claro: va en el correo del cliente y en la respuesta a
    // quien acaba de reservar (que sin correo no tendría otra forma de verlo).
    const rutaDeGestion = `/reservar/${encodeURIComponent(negocio.slug)}/cita/${enlace.token}`
    // En producción sin NEXTAUTH_URL, `urlBase` lanza. La cita ya está creada:
    // eso no puede volverse un 500. Se registra y la confirmación sale sin el
    // botón de gestión (la pantalla igual muestra el enlace, que es relativo).
    let baseUrl: string | null = null
    try {
      baseUrl = urlBase()
    } catch (error) {
      registrarError("armando el enlace de gestión de la reserva", error)
    }

    // Dónde es, para el correo al cliente: la sede o, sin sede, la dirección
    // del negocio (`lugarParaElCorreo`). El aviso al equipo sigue con la sede sola.
    const lugarDelCorreo = lugarParaElCorreo(sede, negocio)

    // Enviar emails en paralelo (sin bloquear la respuesta si fallan)
    const emailsPromises: Promise<unknown>[] = []

    if (datos.email) {
      emailsPromises.push(
        enviarConfirmacionCliente({
          // El rubro del negocio, de la base: pone las palabras del correo.
          rubro: negocio.type,
          emailCliente: datos.email,
          nombreCliente: `${datos.nombre} ${datos.apellido}`,
          nombreNegocio: negocio.name,
          servicio: resumen.titulo,
          fecha: datos.fecha,
          hora: datos.hora,
          duracion: resumen.duracion,
          profesional: profesional?.nombre ?? null,
          enlaceDeGestion: baseUrl ? `${baseUrl}${rutaDeGestion}` : null,
          plazoHoras: plazoValido(negocio.cancelacionHorasAntes),
          sePuedeCambiar,
          // El correo sí lo dice: el local la confirmará (#84).
          porConfirmar: cita.confirmacionPorFaltas,
          // El precio guardado, con la rebaja de hora valle y el normal al lado si la tuvo (#138).
          precio: precios.total,
          precioNormal: precios.hayRebaja ? precios.totalNormal : null,
          precioIncompleto: resumen.precioIncompleto,
          // Dónde es: la sede de la cita o, sin sede, la dirección del negocio.
          ...(lugarDelCorreo && { lugar: lugarDelCorreo }),
          whatsapp: negocio.whatsapp,
        }).catch(() => null)
      )
    }

    // El aviso de nueva reserva va al dueño y, si la cita quedó a nombre de un
    // profesional (elegido o asignado por "cualquiera"), también a él, con el
    // correo de su usuario (#114). Una sola vez si es la misma casilla.
    const avisados = await correosDelAviso(negocio.id, negocio.user.email, [cita.memberId])
    for (const emailProfesional of avisados) {
      emailsPromises.push(
        enviarAvisoProfesional({
          rubro: negocio.type,
          emailProfesional,
          nombreNegocio: negocio.name,
          nombreCliente: `${datos.nombre} ${datos.apellido}`,
          servicio: resumen.titulo,
          fecha: datos.fecha,
          hora: datos.hora,
          comentarios: datos.comentarios,
          profesional: profesional?.nombre ?? null,
          porConfirmar: cita.confirmacionPorFaltas,
          ...(lugar && { lugar }),
        }).catch(() => null)
      )
    }

    await Promise.all(emailsPromises)

    // WhatsApp (`lib/whatsapp-envios.ts`): la confirmación de la reserva, DESPUÉS
    // de guardarla y sin hacer esperar la respuesta (`after`). Sólo si el
    // servidor tiene WhatsApp prendido y la reserva quedó confirmada (una "por
    // confirmar" todavía no está agendada). Sin consentimiento, teléfono o
    // cuota no sale; nunca lanza y nunca cambia lo que se le responde a la
    // clienta. El correo de arriba sale igual.
    if (whatsappActivo() && !cita.confirmacionPorFaltas) {
      try {
        after(() =>
          confirmarReservaPorWhatsapp({
            citaId: cita.id,
            businessId: negocio.id,
            customerId: cita.customerId,
            negocio: { name: negocio.name, slug: negocio.slug, timezone: negocio.timezone },
            servicio: resumen.titulo,
            fecha: datos.fecha,
            hora: datos.hora,
            // El instante de esa fecha y hora: si la cita se reagenda antes de que salga, no sale con la hora vieja.
            inicio: startTime,
            token: enlace.token,
            ahora,
          })
        )
      } catch (error) {
        registrarError("programando la confirmación por WhatsApp", error)
      }
    }

    // La respuesta es la misma con o sin la marca de por confirmar (#84): no
    // le dice a quien escribió el correo o el teléfono si ese contacto faltó.
    return NextResponse.json(
      {
        citaId: cita.id,
        enlaceDeGestion: rutaDeGestion,
        sePuedeCambiar,
        recibiraRecordatorio: conRecordatorio,
        profesional: profesional ? { id: profesional.id, nombre: profesional.nombre } : null,
        // La sede que quedó guardada (nombre y dirección), para decirla en la confirmación.
        ...(lugar && { sede: lugar }),
        mensaje: "Reserva confirmada",
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof CuerpoDemasiadoGrande) return respuestaDeCuerpoDemasiadoGrande()
    if (error instanceof z.ZodError) {
      // Público: el primer mensaje, legible, y no los issues crudos de zod.
      return NextResponse.json({ error: error.errors[0]?.message ?? MENSAJE_DATOS_INVALIDOS }, { status: 400 })
    }
    // Un cuerpo que no es JSON: es un pedido mal hecho, no un error del servidor.
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: MENSAJE_PEDIDO_ILEGIBLE }, { status: 400 })
    }
    // Algo que la reserva ligaba (servicio, profesional) se borró entretanto.
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2025" || error.code === "P2003")) {
      return NextResponse.json({ error: "Algo cambió mientras reservabas. Vuelve a elegir la hora." }, { status: 409 })
    }
    // La sede se desactivó mientras se reservaba: el trigger de la base la
    // rechazó (segunda barrera, bajo el candado del negocio) y la transacción
    // se deshizo entera: no se guardó ni la cita ni el cliente.
    if (esRechazoPorSedeInactiva(error)) {
      return NextResponse.json({ error: MENSAJE_SEDE_YA_NO_DISPONIBLE }, { status: 409 })
    }
    // Sin volcar el error: uno de Prisma trae en `meta` los datos de quien reserva.
    registrarError("confirmando una reserva", error)
    return NextResponse.json({ error: MENSAJE_ERROR_INTERNO }, { status: 500 })
  }
}
