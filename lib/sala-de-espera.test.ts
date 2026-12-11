import { describe, expect, it } from "vitest"
import {
  TOPE_DE_TARJETAS_POR_COLUMNA,
  armarSala,
  detalleDeProfesional,
  fraseDeAsignacion,
  inicioParaNuevo,
  minutosRedondeados,
  nombresDeColumna,
  profesionalesQueTrabajanHoy,
  recomendarProfesional,
  tiempoLibreEn,
  type BloqueoDeHorario,
  type EstadoDeProfesional,
  type FranjaDeHorario,
  type PersonaEnSala,
  type ReservaDeSala,
} from "./sala-de-espera"

/** Martes 20 de octubre de 2026, 11:42 en Santiago (UTC-3). */
const AHORA = new Date("2026-10-20T14:42:00.000Z")
const ZONA = "America/Santiago"
const MARTES = 2
const PROMEDIO = 20

/** El instante `minutos` después (o antes, si es negativo) de AHORA. */
const en = (minutos: number) => new Date(AHORA.getTime() + minutos * 60_000)

const libre = (id: string, extra: Partial<EstadoDeProfesional> = {}): EstadoDeProfesional => ({
  id,
  atendiendo: null,
  cola: [],
  reservas: [],
  ...extra,
})

/** Atiende a alguien que empezó hace `hace` minutos y dura `dura`. */
const atendiendo = (hace: number, dura: number | null) => ({ empezoA: en(-hace), duracionMin: dura })

describe("profesionalesQueTrabajanHoy", () => {
  const equipo = [
    { id: "carla", nombre: "Carla" },
    { id: "pedro", nombre: "Pedro" },
    { id: "vale", nombre: "Valentina" },
  ]
  const franja = (memberId: string | null, dayOfWeek: number, startTime = "09:00", endTime = "19:00"): FranjaDeHorario => ({
    memberId,
    dayOfWeek,
    startTime,
    endTime,
  })
  const quienes = (horario: FranjaDeHorario[], bloqueos: BloqueoDeHorario[] = []) =>
    profesionalesQueTrabajanHoy({ profesionales: equipo, horario, bloqueos, ahora: AHORA, zona: ZONA }).map((p) => p.id)

  it("si el negocio no cargó horarios, trabajan todos los que atienden", () => {
    expect(quienes([])).toEqual(["carla", "pedro", "vale"])
  })

  it("con el horario del negocio de hoy, todos; si hoy el negocio no abre, nadie", () => {
    expect(quienes([franja(null, MARTES)])).toEqual(["carla", "pedro", "vale"])
    expect(quienes([franja(null, 3)])).toEqual([])
  })

  it("el horario propio manda sobre el del negocio: quien sólo tiene otros días no trabaja hoy", () => {
    const horario = [franja(null, MARTES), franja("carla", 3), franja("pedro", MARTES, "10:00", "14:00")]
    expect(quienes(horario)).toEqual(["pedro", "vale"])
  })

  it("un bloqueo que cubre toda la jornada lo saca; uno parcial no", () => {
    const horario = [franja(null, MARTES)]
    const toda = { memberId: "pedro", inicio: new Date("2026-10-20T12:00:00.000Z"), fin: new Date("2026-10-20T23:00:00.000Z") }
    const parcial = { memberId: "carla", inicio: new Date("2026-10-20T14:00:00.000Z"), fin: new Date("2026-10-20T16:00:00.000Z") }
    expect(quienes(horario, [toda, parcial])).toEqual(["carla", "vale"])
  })

  it("un bloqueo de todo el negocio (feriado) saca a todos", () => {
    const feriado = { memberId: null, inicio: new Date("2026-10-20T00:00:00.000Z"), fin: new Date("2026-10-21T10:00:00.000Z") }
    expect(quienes([franja(null, MARTES)], [feriado])).toEqual([])
    expect(quienes([], [feriado])).toEqual([])
  })

  it("sin horario, un bloqueo de todo el día igual lo saca", () => {
    const todoElDia = { memberId: "vale", inicio: new Date("2026-10-20T00:00:00.000Z"), fin: new Date("2026-10-21T10:00:00.000Z") }
    expect(quienes([], [todoElDia])).toEqual(["carla", "pedro"])
  })

  it("una franja mal cargada (fin antes del inicio) no cuenta como horario de hoy", () => {
    expect(quienes([franja("carla", MARTES, "19:00", "09:00"), franja(null, MARTES)])).toEqual(["pedro", "vale"])
  })
})

describe("tiempoLibreEn e inicioParaNuevo", () => {
  it("libre y sin cola: ahora", () => {
    expect(tiempoLibreEn(libre("a"), AHORA, PROMEDIO)).toEqual(AHORA)
    expect(inicioParaNuevo(libre("a"), AHORA, PROMEDIO, 20)).toEqual(AHORA)
  })

  it("atendiendo: el fin de lo que atiende (inicio + duración)", () => {
    expect(tiempoLibreEn(libre("a", { atendiendo: atendiendo(10, 25) }), AHORA, PROMEDIO)).toEqual(en(15))
  })

  it("sin duración conocida usa el promedio del negocio", () => {
    expect(tiempoLibreEn(libre("a", { atendiendo: atendiendo(5, null) }), AHORA, PROMEDIO)).toEqual(en(15))
  })

  it("si ya pasó su hora estimada, no queda libre ahora: se supone que termina en unos minutos", () => {
    expect(tiempoLibreEn(libre("a", { atendiendo: atendiendo(40, 20) }), AHORA, PROMEDIO)).toEqual(en(5))
  })

  it("suma la cola ya asignada, con la duración de cada uno o el promedio", () => {
    const estado = libre("a", { atendiendo: atendiendo(10, 25), cola: [{ duracionMin: 30 }, { duracionMin: null }] })
    expect(tiempoLibreEn(estado, AHORA, PROMEDIO)).toEqual(en(15 + 30 + 20))
    expect(inicioParaNuevo(estado, AHORA, PROMEDIO, 10)).toEqual(en(65))
  })

  it("una reserva que empieza antes de que quede libre pasa primero: la cola se corre", () => {
    // Libre ahora, una persona esperando de 20 min y una reserva en 10 min de 30 min: no cabe, pasa la reserva.
    const estado = libre("a", { cola: [{ duracionMin: 20 }], reservas: [{ inicio: en(10), duracionMin: 30 }] })
    expect(tiempoLibreEn(estado, AHORA, PROMEDIO)).toEqual(en(10 + 30 + 20))
  })

  it("una reserva lejana, donde cabe la persona antes, no corre nada", () => {
    const estado = libre("a", { cola: [{ duracionMin: 20 }], reservas: [{ inicio: en(60), duracionMin: 30 }] })
    expect(tiempoLibreEn(estado, AHORA, PROMEDIO)).toEqual(en(20))
  })

  it("las reservas no se cuentan dos veces ni se pierden si están desordenadas", () => {
    const estado = libre("a", {
      reservas: [
        { inicio: en(50), duracionMin: 20 },
        { inicio: en(10), duracionMin: 20 },
      ],
    })
    // Nueva de 20: no cabe antes de la reserva de 10 → después de ella (en 30); la de 50 ya no estorba.
    expect(inicioParaNuevo(estado, AHORA, PROMEDIO, 20)).toEqual(en(30))
    // Nueva de 40 min: tras la primera reserva (en 30) tampoco cabe antes de la de 50 → después de ella (en 70).
    expect(inicioParaNuevo(estado, AHORA, PROMEDIO, 40)).toEqual(en(70))
  })
})

describe("minutosRedondeados", () => {
  it("hacia arriba a múltiplos de 5; 0 si ya es ahora", () => {
    expect(minutosRedondeados(AHORA, AHORA)).toBe(0)
    expect(minutosRedondeados(en(-3), AHORA)).toBe(0)
    expect(minutosRedondeados(en(1), AHORA)).toBe(5)
    expect(minutosRedondeados(en(5), AHORA)).toBe(5)
    expect(minutosRedondeados(en(6), AHORA)).toBe(10)
    expect(minutosRedondeados(en(40), AHORA)).toBe(40)
  })
})

describe("recomendarProfesional", () => {
  it("el que está libre gana al que atiende", () => {
    const resultado = recomendarProfesional([libre("a", { atendiendo: atendiendo(5, 20) }), libre("b")], AHORA, PROMEDIO)
    expect(resultado).toEqual({ id: "b", minutos: 0, enCola: 0 })
  })

  it("el que termina antes gana", () => {
    const resultado = recomendarProfesional(
      [libre("a", { atendiendo: atendiendo(5, 30) }), libre("b", { atendiendo: atendiendo(15, 20) })],
      AHORA,
      PROMEDIO
    )
    expect(resultado).toEqual({ id: "b", minutos: 5, enCola: 0 })
  })

  it("una cola larga pierde ante quien atiende sin cola, aunque esté ocupado", () => {
    const resultado = recomendarProfesional(
      [
        libre("a", { cola: [{ duracionMin: 20 }, { duracionMin: 20 }, { duracionMin: 20 }] }),
        libre("b", { atendiendo: atendiendo(5, 25) }),
      ],
      AHORA,
      PROMEDIO
    )
    expect(resultado).toEqual({ id: "b", minutos: 20, enCola: 0 })
  })

  it("una reserva próxima descarta a un libre: si la persona no cabe antes, no es el más rápido", () => {
    const fernanda = libre("fernanda", { reservas: [{ inicio: en(13), duracionMin: 30 }] })
    const carla = libre("carla", { atendiendo: atendiendo(17, 20) })
    expect(recomendarProfesional([fernanda, carla], AHORA, PROMEDIO, 20)).toEqual({ id: "carla", minutos: 5, enCola: 0 })
  })

  it("si la persona cabe antes de la reserva, el libre sí es el más rápido", () => {
    const fernanda = libre("fernanda", { reservas: [{ inicio: en(40), duracionMin: 30 }] })
    const carla = libre("carla", { atendiendo: atendiendo(17, 20) })
    expect(recomendarProfesional([carla, fernanda], AHORA, PROMEDIO, 20)).toEqual({ id: "fernanda", minutos: 0, enCola: 0 })
  })

  it("nadie atiende hoy: null", () => {
    expect(recomendarProfesional([], AHORA, PROMEDIO)).toBeNull()
  })

  it("el empate es estable: gana el primero de la lista, y no cambia de una vuelta a otra", () => {
    const a = libre("a")
    const b = libre("b")
    expect(recomendarProfesional([a, b], AHORA, PROMEDIO)?.id).toBe("a")
    expect(recomendarProfesional([a, b], AHORA, PROMEDIO)?.id).toBe("a")
    expect(recomendarProfesional([b, a], AHORA, PROMEDIO)?.id).toBe("b")
  })

  it("ante el mismo tiempo, el que tiene menos gente esperando", () => {
    const conCola = libre("con-cola", { cola: [{ duracionMin: 30 }] })
    const ocupado = libre("ocupado", { atendiendo: atendiendo(0, 30) })
    expect(recomendarProfesional([conCola, ocupado], AHORA, PROMEDIO)?.id).toBe("ocupado")
  })

  it("no se confunde por una persona que lleva una duración fuera de rango: se acota", () => {
    const resultado = recomendarProfesional([libre("a", { cola: [{ duracionMin: 100_000 }] })], AHORA, PROMEDIO, 20)
    expect(resultado?.minutos).toBe(480)
  })
})

describe("frases del selector", () => {
  it("fraseDeAsignacion: libre ahora, libre en ~N, o con N esperando antes", () => {
    expect(fraseDeAsignacion("Carla", 0, 0)).toBe("Se asignará a Carla, libre ahora")
    expect(fraseDeAsignacion("Carla", 5, 0)).toBe("Se asignará a Carla, libre en ~5 min")
    expect(fraseDeAsignacion("Pedro", 40, 3)).toBe("Se asignará a Pedro, con 3 esperando antes (~40 min)")
  })

  it("detalleDeProfesional: como la maqueta", () => {
    expect(detalleDeProfesional({ enCola: 0, minutos: 5, libreAhora: false, proximaReserva: null })).toBe("0 esperando · libre en ~5 min")
    expect(detalleDeProfesional({ enCola: 3, minutos: 40, libreAhora: false, proximaReserva: null })).toBe("3 esperando · ~40 min")
    expect(detalleDeProfesional({ enCola: 0, minutos: 0, libreAhora: true, proximaReserva: "11:55" })).toBe("Próxima reserva 11:55")
    expect(detalleDeProfesional({ enCola: 0, minutos: 45, libreAhora: true, proximaReserva: "11:55" })).toBe("Próxima reserva 11:55 · ~45 min")
    expect(detalleDeProfesional({ enCola: 0, minutos: 0, libreAhora: true, proximaReserva: null })).toBe("Libre ahora")
  })
})

describe("nombresDeColumna", () => {
  it("el nombre de pila; con la inicial del apellido si dos se llaman igual", () => {
    expect(nombresDeColumna([{ id: "1", nombre: "Carla Muñoz Soto" }, { id: "2", nombre: "Pedro Gómez" }])).toEqual(["Carla", "Pedro"])
    expect(nombresDeColumna([{ id: "1", nombre: "Carla Muñoz" }, { id: "2", nombre: "carla Díaz" }])).toEqual(["Carla M.", "carla D."])
  })
})

describe("armarSala", () => {
  const equipo = [
    { id: "carla", nombre: "Carla Muñoz" },
    { id: "pedro", nombre: "Pedro Gómez" },
    { id: "joaquin", nombre: "Joaquín Rojas" },
  ]
  const persona = (extra: Partial<PersonaEnSala>): PersonaEnSala => ({
    nombre: "Juan Pérez Soto",
    servicio: "Corte",
    duracionMin: 20,
    llegoA: en(-5),
    empezoA: null,
    estado: "en-espera",
    profesionalId: null,
    reservaA: null,
    numero: null,
    ...extra,
  })
  const reserva = (extra: Partial<ReservaDeSala>): ReservaDeSala => ({
    nombre: "Lucía Morales",
    servicio: "Manicure",
    duracionMin: 30,
    inicio: en(20),
    profesionalId: "carla",
    ...extra,
  })
  const sala = (personas: PersonaEnSala[], reservas: ReservaDeSala[] = [], profesionales = equipo) =>
    armarSala({ profesionales, personas, reservas, ahora: AHORA, zona: ZONA, minutosPorPersona: PROMEDIO })

  it("cada profesional con lo que atiende y quién espera con él, con nombre e inicial del apellido", () => {
    const resultado = sala([
      persona({ nombre: "Ana Pérez Soto", estado: "en-atencion", empezoA: en(-10), profesionalId: "carla", servicio: "Corte y peinado", duracionMin: 25 }),
      persona({ nombre: "Diego Ríos", profesionalId: "carla", reservaA: en(3), llegoA: en(-4), servicio: "Corte clásico" }),
      persona({ nombre: "Sebastián Lara", profesionalId: "carla", numero: 12, llegoA: en(-2) }),
    ])
    const carla = resultado.columnas[0]
    expect(carla.nombre).toBe("Carla")
    expect(carla.atendiendo).toEqual({ nombre: "Ana P.", servicio: "Corte y peinado", terminaA: "11:57" })
    expect(carla.libreAhora).toBe(false)
    expect(carla.cola.map((t) => [t.nombre, t.tipo, t.hora, t.numero, t.llego])).toEqual([
      ["Diego R.", "reserva", "11:45", null, true],
      ["Sebastián L.", "sin-reserva", null, 12, true],
    ])
    // Termina en 15 min; Diego empieza en 15 (~15), Sebastián 20 min después (~35).
    expect(carla.cola.map((t) => t.quedanMin)).toEqual([15, 35])
    expect(carla.cola[0].llevaMin).toBe(4)
    expect(resultado.columnas[1].libreAhora).toBe(true)
    expect(resultado.resumen).toMatchObject({ esperando: 2, enAtencion: 1, atrasadas: 0 })
  })

  it("una reserva que no llegó aparece en su columna, y si ya pasó su hora, como atrasada con los minutos de tarde", () => {
    const resultado = sala([], [reserva({ nombre: "Francisca Torres", inicio: en(-22), profesionalId: "pedro" }), reserva({ inicio: en(20) })])
    const atrasada = resultado.columnas[1].cola[0]
    expect(atrasada).toMatchObject({ nombre: "Francisca T.", tipo: "atrasada", hora: "11:20", minutosTarde: 22, quedanMin: null, llego: false })
    const futura = resultado.columnas[0].cola[0]
    expect(futura).toMatchObject({ nombre: "Lucía M.", tipo: "reserva", hora: "12:02", llego: false, quedanMin: 20, minutosTarde: null })
    expect(resultado.resumen.atrasadas).toBe(1)
    expect(resultado.columnas[0].proximaReserva).toBe("12:02")
  })

  it("una reserva lejana (más de una hora) o muy vieja (más de dos) no se dibuja, pero la lejana sí cuenta para los tiempos", () => {
    const resultado = sala([], [reserva({ inicio: en(90) }), reserva({ inicio: en(-200), profesionalId: "pedro" })])
    expect(resultado.columnas[0].cola).toEqual([])
    expect(resultado.columnas[1].cola).toEqual([])
    expect(resultado.columnas[0].proximaReserva).toBe("13:12")
  })

  it("las reservas sin profesional y las llegadas sin elegir van a «Próximo turno»", () => {
    const resultado = sala(
      [persona({ nombre: "Rosa Mena", llegoA: en(-3), numero: 14 })],
      [reserva({ profesionalId: null, inicio: en(-10), nombre: "Tere Salas" })]
    )
    expect(resultado.proximoTurno.tarjetas.map((t) => [t.nombre, t.tipo, t.sinElegir])).toEqual([
      ["Tere S.", "atrasada", true],
      ["Rosa M.", "sin-reserva", true],
    ])
    expect(resultado.columnas.every((c) => c.cola.length === 0)).toBe(true)
    expect(resultado.resumen).toMatchObject({ esperando: 1, atrasadas: 1 })
  })

  it("«Próximo turno» dice con quién pasaría cada uno, repartiendo: dos personas no quedan con el mismo ~5 min", () => {
    const resultado = sala(
      [
        persona({ nombre: "Pedro Occ", estado: "en-atencion", empezoA: en(-10), profesionalId: "carla", duracionMin: 15 }),
        persona({ nombre: "Rosa Mena", llegoA: en(-4) }),
        persona({ nombre: "Tomás Bravo", llegoA: en(-2) }),
      ]
    )
    const [rosa, tomas] = resultado.proximoTurno.tarjetas
    // Carla termina en 5 min; Pedro y Joaquín están libres (0). Rosa → Pedro (primero libre), Tomás → Joaquín.
    expect([rosa.conQuien, rosa.quedanMin]).toEqual(["Pedro", 0])
    expect([tomas.conQuien, tomas.quedanMin]).toEqual(["Joaquín", 0])
  })

  it("quien está asignado a alguien que ya no está entre las columnas queda en «Próximo turno»", () => {
    const resultado = sala([persona({ profesionalId: "fantasma" })])
    expect(resultado.proximoTurno.tarjetas).toHaveLength(1)
    expect(resultado.columnas.every((c) => c.cola.length === 0)).toBe(true)
  })

  it("nadie trabajando hoy: sin columnas, todos en «Próximo turno» sin con quién, sin recomendación ni espera estimada", () => {
    const resultado = sala([persona({}), persona({ nombre: "Ema Lillo", llegoA: en(-1) })], [], [])
    expect(resultado.columnas).toEqual([])
    expect(resultado.proximoTurno.tarjetas.map((t) => t.conQuien)).toEqual([null, null])
    expect(resultado.opciones).toEqual({ recomendado: null, profesionales: [] })
    expect(resultado.resumen.esperaMinutos).toBeNull()
    expect(resultado.resumen.esperando).toBe(2)
  })

  it("las opciones del selector: la recomendada, y cada profesional con su cola y su próxima reserva", () => {
    const resultado = sala(
      [
        persona({ estado: "en-atencion", empezoA: en(-17), profesionalId: "carla", duracionMin: 20 }),
        persona({ profesionalId: "pedro", llegoA: en(-3) }),
      ],
      [reserva({ profesionalId: "joaquin", inicio: en(13) })]
    )
    const { recomendado, profesionales } = resultado.opciones
    // Carla libre en 3 → ~5; Pedro: 0 atendiendo + 1 en espera → 20; Joaquín libre pero la reserva en 13 no deja que quepan 20 → después (13+30 = 43 → ~45).
    expect(recomendado).toMatchObject({ id: "carla", nombre: "Carla", minutos: 5, enCola: 0, frase: "Se asignará a Carla, libre en ~5 min" })
    expect(profesionales.map((p) => [p.nombre, p.minutos, p.enCola, p.libreAhora])).toEqual([
      ["Carla", 5, 0, false],
      ["Pedro", 20, 1, false],
      ["Joaquín", 45, 0, true],
    ])
    expect(profesionales[2].detalle).toBe("Próxima reserva 11:55 · ~45 min")
    expect(resultado.resumen.esperaMinutos).toBe(5)
  })

  it("la duración de quien llega afina las opciones", () => {
    const entrada = {
      profesionales: equipo.slice(0, 1),
      personas: [],
      reservas: [reserva({ profesionalId: "carla", inicio: en(25) })],
      ahora: AHORA,
      zona: ZONA,
      minutosPorPersona: PROMEDIO,
    }
    expect(armarSala(entrada).opciones.profesionales[0].minutos).toBe(0)
    expect(armarSala({ ...entrada, duracionDelQueLlega: 40 }).opciones.profesionales[0].minutos).toBe(55)
  })

  it(`una columna dibuja a lo más ${TOPE_DE_TARJETAS_POR_COLUMNA} tarjetas y cuenta el resto`, () => {
    const muchas = Array.from({ length: 12 }, (_, i) => persona({ nombre: `Persona ${i}`, profesionalId: "pedro", llegoA: en(-30 + i) }))
    const resultado = sala(muchas)
    expect(resultado.columnas[1].cola).toHaveLength(TOPE_DE_TARJETAS_POR_COLUMNA)
    expect(resultado.columnas[1].ocultas).toBe(12 - TOPE_DE_TARJETAS_POR_COLUMNA)
    expect(resultado.resumen.esperando).toBe(12)
  })

  it("el resultado no lleva nada más que lo que se muestra: ni correo, ni teléfono, ni notas, ni precios, ni ids", () => {
    const resultado = sala(
      [persona({ nombre: "Juan Pérez Soto", profesionalId: "carla" }), persona({ nombre: "María González Ruiz" })],
      [reserva({ nombre: "Lucía Morales Díaz" })]
    )
    const texto = JSON.stringify(resultado.columnas) + JSON.stringify(resultado.proximoTurno)
    expect(texto).not.toMatch(/Soto|Ruiz|Díaz|@|precio|price|phone|telefono|email|notas|\bid\b/i)
    expect(texto).not.toMatch(/"id"/)
  })
})
