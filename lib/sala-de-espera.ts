/**
 * Sala de espera por profesional (puro: sin base, sin sesión, sin reloj).
 *
 * Una pantalla de sólo lectura para el televisor del local: una columna por
 * profesional que trabaja hoy, con lo que está atendiendo y quién espera con
 * él. La espera se ASIGNA AL LLEGAR; quien llega sin que se elija a nadie
 * queda en "Próximo turno" y pasa con quien se libere primero.
 *
 * Este módulo decide tres cosas, todas con datos que le pasan ya leídos:
 * - quién trabaja hoy (`profesionalesQueTrabajanHoy`);
 * - cuándo queda libre cada uno y quién es el más rápido
 *   (`tiempoLibreEn`, `inicioParaNuevo`, `recomendarProfesional`);
 * - qué se dibuja (`armarSala`): las columnas, las tarjetas y los resúmenes.
 *
 * Lo que sale de acá (`PantallaDeSala`) es lo único que viaja a la pantalla,
 * también a la del enlace público: nombre de pila con la inicial del apellido,
 * servicio, hora de la reserva o número de turno, estado y minutos. Nunca un
 * correo, un teléfono, una nota ni un precio, ni ids de la base: el
 * armado no los recibe, así que no tiene cómo filtrarlos por error.
 *
 * Los tiempos son estimaciones y se dicen como tales ("~15 min"): se redondean
 * hacia arriba a múltiplos de 5 (`minutosRedondeados`), como la fila virtual.
 */

import { franjaValida, horaAMinutos, minutosAHora } from "@/lib/horario-dia"
import { nombreParaPantalla, primerNombre } from "@/lib/fila-virtual"
import { diaDeLaSemana, fechaYMinutosEn, instanteEn, rangoDelDiaEn } from "@/lib/zona-horaria"

// ─── Constantes ──────────────────────────────────────────────────────────────

/** Cada cuánto se actualiza sola la pantalla (el mismo ritmo que la pantalla de la fila). */
export const SALA_CADA_MS = 15_000

/** Cuántas vueltas seguidas sin respuesta hacen falta para apagar el indicador "En vivo" (una sola puede ser un tropiezo de la red). */
export const VUELTAS_SIN_RESPUESTA_PARA_APAGAR = 2

/** Si lo que atienden ya pasó de su hora estimada, se supone que termina en este rato (no "libre ahora": sigue en la silla). */
export const MINUTOS_SI_SE_PASO = 5

/** Tarjetas que entran en una columna de la pantalla; el resto se cuenta ("y 3 más"). */
export const TOPE_DE_TARJETAS_POR_COLUMNA = 8

/** Las reservas que todavía no llegaron aparecen en su columna desde este rato antes de su hora. */
export const MINUTOS_ANTES_QUE_APARECE_UNA_RESERVA = 60

/** Una reserva que no llegó deja de mostrarse como atrasada pasado este rato: lo más probable es que no venga. */
export const MINUTOS_QUE_SE_MUESTRA_UNA_ATRASADA = 120

/** Lo que se lee de la base: nunca más que esto (ningún local tiene tanta gente a la vez). */
export const TOPE_DE_ATENCIONES_EN_SALA = 200
export const TOPE_DE_RESERVAS_EN_SALA = 200
export const TOPE_DE_PROFESIONALES_EN_SALA = 100

/** Las duraciones que se aceptan para una persona: entre 5 minutos y 8 horas. */
const DURACION_MINIMA = 5
const DURACION_MAXIMA = 480

const MS_POR_MINUTO = 60_000

/** Los colores de los círculos de cada columna, en orden (los de la maqueta). El de "Próximo turno" es aparte. */
export const COLORES_DE_COLUMNA = ["turquesa", "azul", "lila", "naranja", "lima"] as const

// ─── Entradas ────────────────────────────────────────────────────────────────

/** Quien atiende. Nada más que lo que se muestra. */
export interface ProfesionalDeSala {
  id: string
  nombre: string
}

/** Una franja de horario activa: `memberId` en null es la del negocio. `dayOfWeek` 0 = domingo. */
export interface FranjaDeHorario {
  memberId: string | null
  dayOfWeek: number
  startTime: string
  endTime: string
}

/** Un bloqueo de agenda: `memberId` en null cierra a todo el negocio. */
export interface BloqueoDeHorario {
  memberId: string | null
  inicio: Date
  fin: Date
}

/** Una persona que ya llegó y espera o se está atendiendo, con su columna ya decidida. */
export interface PersonaEnSala {
  /** El nombre completo tal como está en la atención: acá se acorta ("Juan P."). */
  nombre: string
  servicio: string | null
  /** Cuánto dura lo que se le hace, si se sabe. */
  duracionMin: number | null
  llegoA: Date
  empezoA: Date | null
  estado: "en-espera" | "en-atencion"
  /** El profesional de su columna; `null` = sin asignar ("Próximo turno"). */
  profesionalId: string | null
  /** La hora de su reserva, si venía con una. */
  reservaA: Date | null
  /** El número de turno de la fila virtual, si se anotó ahí. */
  numero: number | null
}

/** Una reserva de hoy que todavía no llegó. */
export interface ReservaDeSala {
  nombre: string
  servicio: string | null
  duracionMin: number | null
  inicio: Date
  profesionalId: string | null
}

// ─── Quién trabaja hoy ───────────────────────────────────────────────────────

/**
 * De los que atienden, los que trabajan hoy: con horario hoy (el propio; si no
 * tiene ninguno propio, el del negocio) y sin un bloqueo que cubra toda su
 * jornada. Si el negocio no cargó horarios, todos los que atienden (menos los
 * bloqueados todo el día): no se sabe quién viene, y una pantalla vacía no
 * ayuda a nadie.
 *
 * `horario` son sólo franjas activas. Respeta el orden de `profesionales`.
 */
export function profesionalesQueTrabajanHoy<P extends { id: string }>(entrada: {
  profesionales: readonly P[]
  horario: readonly FranjaDeHorario[]
  bloqueos: readonly BloqueoDeHorario[]
  ahora: Date
  zona: string
}): P[] {
  const { profesionales, horario, bloqueos, ahora, zona } = entrada
  const { fecha } = fechaYMinutosEn(ahora, zona)
  const diaDeHoy = diaDeLaSemana(fecha)
  const dia = rangoDelDiaEn(fecha, zona)
  const generales = horario.filter((franja) => franja.memberId === null)

  return profesionales.filter((profesional) => {
    const propias = horario.filter((franja) => franja.memberId === profesional.id)
    // El propio manda; sin horario propio, el del negocio; sin ninguno de los dos, no hay dato: trabaja.
    const aplicable = propias.length > 0 ? propias : generales
    const sinDato = aplicable.length === 0
    const deHoy = aplicable.filter((franja) => franja.dayOfWeek === diaDeHoy && franjaValida(franja))
    if (!sinDato && deHoy.length === 0) return false

    // Su jornada de hoy, para saber si un bloqueo la cubre entera; sin horario, el día completo.
    let desde = dia.desde
    let hasta = dia.hasta
    if (deHoy.length > 0) {
      // Tope 23:59: `instanteEn` no entiende "24:00".
      const aHora = (minutos: number) => minutosAHora(Math.min(23 * 60 + 59, minutos))
      desde = instanteEn(fecha, aHora(Math.min(...deHoy.map((franja) => horaAMinutos(franja.startTime)))), zona)
      hasta = instanteEn(fecha, aHora(Math.max(...deHoy.map((franja) => horaAMinutos(franja.endTime)))), zona)
    }
    const cerrado = bloqueos.some(
      (bloqueo) =>
        (bloqueo.memberId === null || bloqueo.memberId === profesional.id) && bloqueo.inicio <= desde && bloqueo.fin >= hasta
    )
    return !cerrado
  })
}

// ─── Cuándo queda libre ──────────────────────────────────────────────────────

/** Lo que se sabe de un profesional para estimar sus tiempos. */
export interface EstadoDeProfesional {
  id: string
  /** Lo que está atendiendo ahora; `null` si está libre. */
  atendiendo: { empezoA: Date; duracionMin: number | null } | null
  /** Los que ya llegaron y esperan con él, en orden de llegada. */
  cola: { duracionMin: number | null }[]
  /** Sus reservas que todavía no llegaron y empiezan más adelante. Las atrasadas no cuentan: tal vez no vengan. */
  reservas: { inicio: Date; duracionMin: number }[]
}

/** Cuánto dura una persona: lo que se sabe, acotado; si no, el promedio del negocio. */
function duracionDe(minutos: number | null | undefined, promedio: number): number {
  if (typeof minutos !== "number" || !Number.isFinite(minutos) || minutos <= 0) return promedio
  return Math.min(DURACION_MAXIMA, Math.max(DURACION_MINIMA, minutos))
}

/** Cuándo (ms) termina lo que atiende ahora; ahora mismo si está libre. */
function ocupadoHastaMs(estado: EstadoDeProfesional, ahoraMs: number, promedio: number): number {
  if (!estado.atendiendo) return ahoraMs
  const fin = estado.atendiendo.empezoA.getTime() + duracionDe(estado.atendiendo.duracionMin, promedio) * MS_POR_MINUTO
  return fin > ahoraMs ? fin : ahoraMs + MINUTOS_SI_SE_PASO * MS_POR_MINUTO
}

/**
 * Pone en fila a quienes esperan y, al final, a una persona nueva de
 * `nueva` (si se pide; sin duración conocida, el promedio), respetando las reservas que todavía
 * no llegaron: quien no cabe antes de una reserva pasa después de ella (la
 * reserva tiene hora, la fila no). Devuelve cuándo (ms) empieza cada uno de la
 * cola, cuándo empezaría la nueva y cuándo termina todo.
 */
function simular(estado: EstadoDeProfesional, ahoraMs: number, promedio: number, nueva?: { duracionMin: number | null }) {
  const fijas = [...estado.reservas]
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
    .map((reserva) => ({ inicio: reserva.inicio.getTime(), duracion: duracionDe(reserva.duracionMin, promedio) * MS_POR_MINUTO }))
  let indice = 0
  let t = ocupadoHastaMs(estado, ahoraMs, promedio)

  const colocar = (duracionMs: number) => {
    for (let fija = fijas[indice]; fija; fija = fijas[indice]) {
      // La reserva ya empezó mientras tanto, o la persona no cabe antes de ella: pasa la reserva primero.
      if (fija.inicio <= t || t + duracionMs > fija.inicio) {
        t = Math.max(t, fija.inicio) + fija.duracion
        indice++
        continue
      }
      break
    }
    const inicio = t
    t += duracionMs
    return inicio
  }

  const iniciosDeLaCola = estado.cola.map((persona) => colocar(duracionDe(persona.duracionMin, promedio) * MS_POR_MINUTO))
  const inicioDeLaNueva = nueva ? colocar(duracionDe(nueva.duracionMin, promedio) * MS_POR_MINUTO) : null
  return { iniciosDeLaCola, inicioDeLaNueva, termina: t }
}

/**
 * Cuándo queda libre el profesional de todo lo que ya tiene: lo que atiende
 * (o ahora, si está libre), más quienes esperan con él, con las reservas que
 * vienen en el medio.
 */
export function tiempoLibreEn(estado: EstadoDeProfesional, ahora: Date, promedio: number): Date {
  return new Date(simular(estado, ahora.getTime(), promedio).termina)
}

/** Cuándo empezaría a atenderse alguien que llega ahora y espera con este profesional. */
export function inicioParaNuevo(estado: EstadoDeProfesional, ahora: Date, promedio: number, duracionNueva: number | null): Date {
  return new Date(simular(estado, ahora.getTime(), promedio, { duracionMin: duracionNueva }).inicioDeLaNueva ?? ahora.getTime())
}

/** Los minutos hasta un instante, hacia arriba a múltiplos de 5; 0 si ya es ahora. */
export function minutosRedondeados(instante: Date, ahora: Date): number {
  const minutos = (instante.getTime() - ahora.getTime()) / MS_POR_MINUTO
  if (!(minutos > 0)) return 0
  return Math.ceil(minutos / 5) * 5
}

export interface Recomendacion {
  id: string
  /** En cuántos minutos (~) empezaría a atenderse. 0 = ahora. */
  minutos: number
  /** Cuánta gente espera hoy con ese profesional. */
  enCola: number
}

/**
 * El profesional con quien alguien que llega ahora se atiende antes. Cuenta
 * lo que atiende cada uno, su cola y sus reservas que vienen: quien está libre
 * pero tiene una reserva en 10 minutos no es el más rápido si la persona no
 * cabe antes. Ante un empate, el que tiene menos gente esperando y, si sigue
 * el empate, el primero de la lista (el orden es estable: la pantalla no
 * cambia de elegido de una vuelta a otra sin motivo). `null` si no hay nadie.
 */
export function recomendarProfesional(
  estados: readonly EstadoDeProfesional[],
  ahora: Date,
  promedio: number,
  duracionNueva: number | null = null
): Recomendacion | null {
  let mejor: { estado: EstadoDeProfesional; inicio: number } | null = null
  for (const estado of estados) {
    const inicio = inicioParaNuevo(estado, ahora, promedio, duracionNueva).getTime()
    if (!mejor || inicio < mejor.inicio || (inicio === mejor.inicio && estado.cola.length < mejor.estado.cola.length)) {
      mejor = { estado, inicio }
    }
  }
  if (!mejor) return null
  return {
    id: mejor.estado.id,
    minutos: minutosRedondeados(new Date(mejor.inicio), ahora),
    enCola: mejor.estado.cola.length,
  }
}

// ─── Frases ──────────────────────────────────────────────────────────────────

/** "~5 min": la forma en que se dicen los tiempos en la pantalla y en el selector. */
export function aproximado(minutos: number): string {
  return `~${minutos} min`
}

/** "Se asignará a Carla, libre en ~5 min" (la del selector de llegada). */
export function fraseDeAsignacion(nombre: string, minutos: number, enCola: number): string {
  if (minutos <= 0) return `Se asignará a ${nombre}, libre ahora`
  if (enCola === 0) return `Se asignará a ${nombre}, libre en ${aproximado(minutos)}`
  return `Se asignará a ${nombre}, con ${enCola} esperando antes (${aproximado(minutos)})`
}

/** Lo que dice la lista del selector bajo el nombre: "3 esperando · ~40 min", "0 esperando · libre en ~5 min". */
export function detalleDeProfesional(opcion: { enCola: number; minutos: number; libreAhora: boolean; proximaReserva: string | null }): string {
  if (opcion.libreAhora && opcion.proximaReserva) {
    return opcion.minutos > 0
      ? `Próxima reserva ${opcion.proximaReserva} · ${aproximado(opcion.minutos)}`
      : `Próxima reserva ${opcion.proximaReserva}`
  }
  if (opcion.libreAhora) return "Libre ahora"
  const esperando = `${opcion.enCola} esperando`
  if (opcion.enCola === 0) return `${esperando} · libre en ${aproximado(opcion.minutos)}`
  return `${esperando} · ${aproximado(opcion.minutos)}`
}

// ─── Lo que se dibuja ────────────────────────────────────────────────────────

export type TipoDeTarjeta = "reserva" | "sin-reserva" | "atrasada"

/** Una persona en una fila de espera. Sin ids, sin contacto, sin plata. */
export interface TarjetaDeSala {
  /** "Juan P.". */
  nombre: string
  servicio: string | null
  tipo: TipoDeTarjeta
  /** La hora de la reserva ("11:45"), si la tiene. */
  hora: string | null
  /** El número de la fila virtual, si se anotó ahí. */
  numero: number | null
  /** Si ya llegó al local (una reserva que no llegó todavía aparece igual, como "Aún no llega"). */
  llego: boolean
  /** Cuánto falta para que empiece (~, de 5 en 5). `null` en una atrasada. */
  quedanMin: number | null
  /** Hace cuánto llegó, en minutos. `null` si todavía no llegó. */
  llevaMin: number | null
  /** Cuánto se pasó de la hora de su reserva, en minutos. Sólo en una atrasada. */
  minutosTarde: number | null
  /** Sólo en "Próximo turno": con quién pasaría si nadie lo cambia ("Carla"), y que nadie lo eligió. */
  conQuien: string | null
  sinElegir: boolean
}

export interface AtendiendoEnSala {
  nombre: string
  servicio: string | null
  /** La hora estimada en que termina ("11:50"). */
  terminaA: string
}

export interface ColumnaDeSala {
  /** El nombre de la columna: "Carla" (con la inicial del apellido si dos se llaman igual). */
  nombre: string
  /** El color del círculo: uno de `COLORES_DE_COLUMNA`. */
  color: (typeof COLORES_DE_COLUMNA)[number]
  atendiendo: AtendiendoEnSala | null
  /** Libre ahora y sin nadie esperando. */
  libreAhora: boolean
  /** La hora ("11:55") de su próxima reserva que no llegó. */
  proximaReserva: string | null
  cola: TarjetaDeSala[]
  /** Cuántas tarjetas más hay de las que entran. */
  ocultas: number
}

export interface ResumenDeSala {
  esperando: number
  enAtencion: number
  atrasadas: number
  /** Cuánto esperaría alguien que llega ahora (~). `null` si nadie atiende hoy. */
  esperaMinutos: number | null
}

/** Una opción del selector "¿Con quién espera?": un profesional con su cola. */
export interface OpcionDeProfesional {
  id: string
  nombre: string
  color: (typeof COLORES_DE_COLUMNA)[number]
  enCola: number
  minutos: number
  libreAhora: boolean
  proximaReserva: string | null
  detalle: string
}

export interface OpcionesDeEspera {
  /** A quién se asignaría con "Próximo turno más rápido"; `null` si nadie atiende hoy. */
  recomendado: (OpcionDeProfesional & { frase: string }) | null
  profesionales: OpcionDeProfesional[]
}

export interface SalaCalculada {
  columnas: ColumnaDeSala[]
  proximoTurno: { tarjetas: TarjetaDeSala[]; ocultas: number }
  resumen: ResumenDeSala
  opciones: OpcionesDeEspera
}

export interface EntradaDeSala {
  /** Las columnas, en orden: los que trabajan hoy y los que tienen gente asignada. */
  profesionales: readonly ProfesionalDeSala[]
  personas: readonly PersonaEnSala[]
  reservas: readonly ReservaDeSala[]
  ahora: Date
  zona: string
  /** La duración promedio de una atención en el negocio (`minutosPorPersona`). */
  minutosPorPersona: number
  /** Cuánto dura lo que se le va a hacer a quien llega (para las opciones del selector); sin ella, el promedio. */
  duracionDelQueLlega?: number | null
}

/** El nombre de cada columna: el de pila; con la inicial del apellido si dos coinciden. */
export function nombresDeColumna(profesionales: readonly ProfesionalDeSala[]): string[] {
  const repetidos = new Map<string, number>()
  for (const profesional of profesionales) {
    const pila = primerNombre(profesional.nombre).toLocaleLowerCase("es-CL")
    repetidos.set(pila, (repetidos.get(pila) ?? 0) + 1)
  }
  return profesionales.map((profesional) => {
    const pila = primerNombre(profesional.nombre)
    if ((repetidos.get(pila.toLocaleLowerCase("es-CL")) ?? 0) > 1) return nombreParaPantalla(profesional.nombre) || pila
    return pila || nombreParaPantalla(profesional.nombre) || "Profesional"
  })
}

const colorDeColumna = (indice: number) => COLORES_DE_COLUMNA[indice % COLORES_DE_COLUMNA.length]

function horaDelDia(instante: Date, zona: string): string {
  return minutosAHora(fechaYMinutosEn(instante, zona).minutos)
}

const minutosEntre = (hasta: Date, desde: Date) => Math.floor((hasta.getTime() - desde.getTime()) / MS_POR_MINUTO)

/** Acorta un texto que lo escribió una persona para que no desborde la tarjeta. */
function acortar(texto: string | null, largo: number): string | null {
  if (!texto) return null
  const limpio = texto.trim().replace(/\s+/g, " ")
  if (!limpio) return null
  return limpio.length > largo ? `${limpio.slice(0, largo - 1).trimEnd()}…` : limpio
}

/**
 * Arma la sala: cada profesional con lo que atiende y su cola, "Próximo turno"
 * con quienes nadie eligió (y con quién pasarían), los resúmenes y las
 * opciones del selector de llegada. Puro: mismos datos, misma pantalla.
 *
 * - **En atención:** quien se está atendiendo con ese profesional.
 * - **En la cola:** quienes ya llegaron y esperan con él, y sus reservas que
 *   todavía no llegaron (desde una hora antes) o que ya van atrasadas, en el
 *   orden en que se espera que empiecen.
 * - **Próximo turno:** quienes llegaron sin elegir a nadie y las reservas sin
 *   profesional. A cada uno que llegó se le muestra con quién pasaría: se
 *   reparten en orden de llegada, cada uno con el más rápido en ese momento,
 *   contando a los anteriores (dos personas no quedan "con Carla ~5 min" a la vez).
 */
export function armarSala(entrada: EntradaDeSala): SalaCalculada {
  const { ahora, zona, minutosPorPersona: promedio } = entrada
  const ahoraMs = ahora.getTime()
  const nombres = nombresDeColumna(entrada.profesionales)
  const conocidos = new Set(entrada.profesionales.map((profesional) => profesional.id))

  const personas = [...entrada.personas].sort((a, b) => a.llegoA.getTime() - b.llegoA.getTime())
  // Lo que no es de ninguna columna conocida (alguien que dejó el equipo) queda sin asignar.
  const columnaDe = (persona: { profesionalId: string | null }) =>
    persona.profesionalId !== null && conocidos.has(persona.profesionalId) ? persona.profesionalId : null

  // Las reservas que cuentan para estimar: las que empiezan más adelante, de cada profesional.
  const futuras = entrada.reservas.filter((reserva) => reserva.inicio.getTime() > ahoraMs)

  const estados: EstadoDeProfesional[] = entrada.profesionales.map((profesional) => {
    const suyas = personas.filter((persona) => columnaDe(persona) === profesional.id)
    const atendiendo = suyas.find((persona) => persona.estado === "en-atencion") ?? null
    return {
      id: profesional.id,
      atendiendo: atendiendo ? { empezoA: atendiendo.empezoA ?? atendiendo.llegoA, duracionMin: atendiendo.duracionMin } : null,
      cola: suyas.filter((persona) => persona.estado === "en-espera").map((persona) => ({ duracionMin: persona.duracionMin })),
      reservas: futuras
        .filter((reserva) => reserva.profesionalId === profesional.id)
        .map((reserva) => ({ inicio: reserva.inicio, duracionMin: duracionDe(reserva.duracionMin, promedio) })),
    }
  })

  const tarjetaDeLlegada = (persona: PersonaEnSala, quedanMin: number | null): TarjetaDeSala => ({
    nombre: nombreParaPantalla(persona.nombre),
    servicio: acortar(persona.servicio, 60),
    tipo: persona.reservaA ? "reserva" : "sin-reserva",
    hora: persona.reservaA ? horaDelDia(persona.reservaA, zona) : null,
    numero: persona.numero,
    llego: true,
    quedanMin,
    llevaMin: Math.max(0, minutosEntre(ahora, persona.llegoA)),
    minutosTarde: null,
    conQuien: null,
    sinElegir: false,
  })

  const tarjetaDeReserva = (reserva: ReservaDeSala): TarjetaDeSala => {
    const atrasada = reserva.inicio.getTime() < ahoraMs
    return {
      nombre: nombreParaPantalla(reserva.nombre),
      servicio: acortar(reserva.servicio, 60),
      tipo: atrasada ? "atrasada" : "reserva",
      hora: horaDelDia(reserva.inicio, zona),
      numero: null,
      llego: false,
      quedanMin: atrasada ? null : minutosRedondeados(reserva.inicio, ahora),
      llevaMin: null,
      minutosTarde: atrasada ? minutosEntre(ahora, reserva.inicio) : null,
      conQuien: null,
      sinElegir: false,
    }
  }

  /** Las reservas sin llegar que se muestran: las que vienen en la próxima hora y las atrasadas de las últimas dos. */
  const seMuestra = (reserva: ReservaDeSala) => {
    const faltan = (reserva.inicio.getTime() - ahoraMs) / MS_POR_MINUTO
    return faltan <= MINUTOS_ANTES_QUE_APARECE_UNA_RESERVA && faltan >= -MINUTOS_QUE_SE_MUESTRA_UNA_ATRASADA
  }

  let enAtencion = 0
  let esperando = 0
  let atrasadas = 0

  const columnas: ColumnaDeSala[] = entrada.profesionales.map((profesional, indice) => {
    const estado = estados[indice]
    const suyas = personas.filter((persona) => columnaDe(persona) === profesional.id)
    const enSilla = suyas.find((persona) => persona.estado === "en-atencion") ?? null
    const simulado = simular(estado, ahoraMs, promedio)
    const terminaA = new Date(ocupadoHastaMs(estado, ahoraMs, promedio))

    const esperan = suyas.filter((persona) => persona.estado === "en-espera")
    const delaCola = esperan.map((persona, i) => ({
      orden: simulado.iniciosDeLaCola[i],
      tarjeta: tarjetaDeLlegada(persona, minutosRedondeados(new Date(simulado.iniciosDeLaCola[i]), ahora)),
    }))
    const sinLlegar = entrada.reservas
      .filter((reserva) => reserva.profesionalId === profesional.id && seMuestra(reserva))
      .map((reserva) => ({ orden: reserva.inicio.getTime(), tarjeta: tarjetaDeReserva(reserva) }))
    const todas = [...delaCola, ...sinLlegar].sort((a, b) => a.orden - b.orden).map((item) => item.tarjeta)

    if (enSilla) enAtencion++
    esperando += esperan.length
    atrasadas += sinLlegar.filter((item) => item.tarjeta.tipo === "atrasada").length

    const proxima = [...futuras]
      .filter((reserva) => reserva.profesionalId === profesional.id)
      .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())[0]

    return {
      nombre: nombres[indice],
      color: colorDeColumna(indice),
      atendiendo: enSilla
        ? { nombre: nombreParaPantalla(enSilla.nombre), servicio: acortar(enSilla.servicio, 60), terminaA: horaDelDia(terminaA, zona) }
        : null,
      libreAhora: !enSilla && esperan.length === 0,
      proximaReserva: proxima ? horaDelDia(proxima.inicio, zona) : null,
      cola: todas.slice(0, TOPE_DE_TARJETAS_POR_COLUMNA),
      ocultas: Math.max(0, todas.length - TOPE_DE_TARJETAS_POR_COLUMNA),
    }
  })

  // ─── Próximo turno: sin elegir, con quién pasarían ───────────────────────
  const trabajo = estados.map((estado) => ({ ...estado, cola: [...estado.cola] }))
  const sinElegir = personas.filter((persona) => persona.estado === "en-espera" && columnaDe(persona) === null)
  const delProximo: { orden: number; tarjeta: TarjetaDeSala }[] = sinElegir.map((persona) => {
    const recomendada = recomendarProfesional(trabajo, ahora, promedio, persona.duracionMin)
    let tarjeta = tarjetaDeLlegada(persona, null)
    if (recomendada) {
      const donde = trabajo.findIndex((estado) => estado.id === recomendada.id)
      trabajo[donde].cola.push({ duracionMin: persona.duracionMin })
      tarjeta = { ...tarjeta, quedanMin: recomendada.minutos, conQuien: nombres[donde] }
    }
    return { orden: persona.llegoA.getTime(), tarjeta: { ...tarjeta, sinElegir: true } }
  })
  esperando += sinElegir.length

  const reservasSinProfesional = entrada.reservas
    .filter((reserva) => (reserva.profesionalId === null || !conocidos.has(reserva.profesionalId)) && seMuestra(reserva))
    .map((reserva) => ({ orden: reserva.inicio.getTime(), tarjeta: { ...tarjetaDeReserva(reserva), sinElegir: true } }))
  atrasadas += reservasSinProfesional.filter((item) => item.tarjeta.tipo === "atrasada").length

  const delProximoTodas = [...delProximo, ...reservasSinProfesional].sort((a, b) => a.orden - b.orden).map((item) => item.tarjeta)

  // ─── Opciones del selector de llegada y espera estimada ──────────────────
  const duracionNueva = entrada.duracionDelQueLlega ?? null
  const recomendada = recomendarProfesional(trabajo, ahora, promedio, duracionNueva)
  const profesionales: OpcionDeProfesional[] = trabajo.map((estado, indice) => {
    const inicio = inicioParaNuevo(estado, ahora, promedio, duracionNueva)
    const proxima = [...futuras]
      .filter((reserva) => reserva.profesionalId === estado.id)
      .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())[0]
    const base = {
      id: estado.id,
      nombre: nombres[indice],
      color: colorDeColumna(indice),
      enCola: estado.cola.length,
      minutos: minutosRedondeados(inicio, ahora),
      libreAhora: estado.atendiendo === null && estado.cola.length === 0,
      proximaReserva: proxima ? horaDelDia(proxima.inicio, zona) : null,
    }
    return { ...base, detalle: detalleDeProfesional(base) }
  })
  const elegida = recomendada ? (profesionales.find((opcion) => opcion.id === recomendada.id) ?? null) : null

  return {
    columnas,
    proximoTurno: {
      tarjetas: delProximoTodas.slice(0, TOPE_DE_TARJETAS_POR_COLUMNA),
      ocultas: Math.max(0, delProximoTodas.length - TOPE_DE_TARJETAS_POR_COLUMNA),
    },
    resumen: { esperando, enAtencion, atrasadas, esperaMinutos: recomendada ? recomendada.minutos : null },
    opciones: {
      recomendado: elegida ? { ...elegida, frase: fraseDeAsignacion(elegida.nombre, elegida.minutos, elegida.enCola) } : null,
      profesionales,
    },
  }
}

// ─── Lo que viaja ────────────────────────────────────────────────────────────

/**
 * La respuesta de los dos endpoints de la sala (con sesión y por enlace). Es
 * LO ÚNICO que ve la pantalla: nada de ids, correo, teléfono, notas ni precios.
 */
export interface PantallaDeSala {
  negocio: { nombre: string }
  /** La zona del negocio, para dibujar su reloj. */
  zona: string
  /** El instante en que se armó (ISO). */
  generadaEn: string
  /** El slug de la fila virtual, si está encendida: para el QR "Anótate desde tu celular". */
  filaSlug: string | null
  resumen: ResumenDeSala
  columnas: ColumnaDeSala[]
  proximoTurno: { tarjetas: TarjetaDeSala[]; ocultas: number }
}

/** El token del enlace de la sala: 32 bytes en base64url (`generarToken`). Lo demás no se busca. */
export const FORMA_DEL_TOKEN_DE_SALA = /^[A-Za-z0-9_-]{43}$/

/** El enlace de la sala para el televisor: `/sala/[slug]/[token]`. */
export function enlaceDeLaSala(slug: string, token: string): string {
  return `/sala/${encodeURIComponent(slug)}/${token}`
}
