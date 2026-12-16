import { describe, it, expect } from "vitest"
import { claveDelCorreo, cobroEnLosCorreos, correoQueTocaHoy, correosYaEnviados, type NegocioEnPrueba } from "./correos-de-prueba"
import { DIAS_DE_GRACIA_INICIAL } from "./acceso"

const SIETE_DIAS = 7 * 24 * 60 * 60 * 1000

/**
 * Un negocio creado el martes 20/10/2026 a las 12:00 de Santiago (UTC-3 con
 * horario de verano): su prueba termina el martes 27 a las 12:00.
 */
const creado = new Date("2026-10-20T15:00:00Z")
const negocio: NegocioEnPrueba = {
  createdAt: creado,
  pruebaTerminaEl: new Date(creado.getTime() + SIETE_DIAS),
  timezone: "America/Santiago",
}

/** Las 10:00 de Santiago de ese día de octubre: la hora del cron. */
const alas10 = (dia: number) => new Date(`2026-10-${String(dia).padStart(2, "0")}T13:00:00Z`)

const nada = new Set<string>()
const conBienvenida = new Set(["bienvenida"])

describe("correoQueTocaHoy: el ciclo de una prueba de 7 días", () => {
  it("el día en que se crea no toca nada (la bienvenida la manda el registro)", () => {
    expect(correoQueTocaHoy(negocio, nada, new Date("2026-10-20T20:00:00Z"))).toBeNull()
  })

  it("días 1 y 2: nada, si la bienvenida ya salió", () => {
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(21))).toBeNull()
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(22))).toBeNull()
  })

  it("día 3: el consejo", () => {
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(23))).toEqual({
      tipo: "consejo",
      ultimoDia: "2026-10-27",
      diasRestantes: 4,
    })
  })

  it("faltando 3 días para el último: quedan-3-dias, aunque el consejo no haya salido", () => {
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(24))).toEqual({
      tipo: "quedan-3-dias",
      ultimoDia: "2026-10-27",
      diasRestantes: 3,
    })
  })

  it("el último día: termina-hoy, antes y después de la hora exacta del fin", () => {
    const todos = new Set(["bienvenida", "consejo", "quedan-3-dias"])
    expect(correoQueTocaHoy(negocio, todos, alas10(27))?.tipo).toBe("termina-hoy")
    // 17:00 de Santiago: la prueba ya venció a las 12:00, pero sigue siendo el día.
    expect(correoQueTocaHoy(negocio, todos, new Date("2026-10-27T20:00:00Z"))).toEqual({
      tipo: "termina-hoy",
      ultimoDia: "2026-10-27",
      diasRestantes: 0,
    })
  })

  it("después del último día no toca nada, ni lo pendiente", () => {
    expect(correoQueTocaHoy(negocio, nada, alas10(28))).toBeNull()
    expect(correoQueTocaHoy(negocio, nada, alas10(30))).toBeNull()
  })

  it("lo ya enviado no se repite", () => {
    expect(correoQueTocaHoy(negocio, new Set(["bienvenida", "consejo"]), alas10(23))).toBeNull()
    expect(correoQueTocaHoy(negocio, new Set(["bienvenida", "quedan-3-dias"]), alas10(24))).toBeNull()
    expect(correoQueTocaHoy(negocio, new Set(["termina-hoy"]), alas10(27))).toBeNull()
  })
})

describe("correoQueTocaHoy: reintentos dentro de la ventana", () => {
  it("una bienvenida que falló se reintenta desde el día siguiente", () => {
    expect(correoQueTocaHoy(negocio, nada, alas10(21))?.tipo).toBe("bienvenida")
  })

  it("un día, un correo: con la bienvenida y el consejo pendientes, primero la bienvenida", () => {
    expect(correoQueTocaHoy(negocio, nada, alas10(23))?.tipo).toBe("bienvenida")
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(23))?.tipo).toBe("consejo")
  })

  it("con el aviso de fin abierto, la bienvenida y el consejo ya no salen", () => {
    expect(correoQueTocaHoy(negocio, nada, alas10(24))?.tipo).toBe("quedan-3-dias")
    expect(correoQueTocaHoy(negocio, new Set(["quedan-3-dias"]), alas10(25))).toBeNull()
  })

  it("quedan-3-dias que falló se reintenta faltando 2 y 1 días, con la cuenta real", () => {
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(25))).toMatchObject({ tipo: "quedan-3-dias", diasRestantes: 2 })
    expect(correoQueTocaHoy(negocio, conBienvenida, alas10(26))).toMatchObject({ tipo: "quedan-3-dias", diasRestantes: 1 })
  })
})

describe("correoQueTocaHoy: zona horaria", () => {
  /** Creado el lunes 19/10 a las 23:30 de Santiago, que en UTC ya es el martes 20. */
  const deNoche: NegocioEnPrueba = {
    createdAt: new Date("2026-10-20T02:30:00Z"),
    pruebaTerminaEl: new Date(new Date("2026-10-20T02:30:00Z").getTime() + SIETE_DIAS),
    timezone: "America/Santiago",
  }

  it("los días se cuentan en el calendario del negocio, no en UTC", () => {
    // Jueves 22 a las 10:00 de Santiago: es el día 3 (el negocio nació el 19).
    expect(correoQueTocaHoy(deNoche, conBienvenida, alas10(22))?.tipo).toBe("consejo")
    // El mismo instante para un negocio en UTC (nació el 20): es el día 2.
    expect(correoQueTocaHoy({ ...deNoche, timezone: "UTC" }, conBienvenida, alas10(22))).toBeNull()
  })

  it("el último día también es el del negocio: termina el 26 en Santiago, aunque en UTC sea el 27", () => {
    const todos = new Set(["bienvenida", "consejo", "quedan-3-dias"])
    expect(correoQueTocaHoy(deNoche, todos, alas10(26))?.tipo).toBe("termina-hoy")
    expect(correoQueTocaHoy(deNoche, todos, alas10(27))).toBeNull()
  })

  it("el cambio de día es a la medianoche del negocio", () => {
    // 23:59 del 22 en Santiago: todavía día 2. Un minuto después, día 3.
    expect(correoQueTocaHoy(negocio, conBienvenida, new Date("2026-10-23T02:59:00Z"))).toBeNull()
    expect(correoQueTocaHoy(negocio, conBienvenida, new Date("2026-10-23T03:00:00Z"))?.tipo).toBe("consejo")
  })

  it("cuenta días calendario a través del cambio de horario de Santiago (6/9/2026)", () => {
    // Creado el 5/9 a las 00:30 (UTC-4). El 8/9 a las 00:30 (ya UTC-3) es el
    // día 3, aunque hayan pasado 71 horas y no 72.
    const antesDelCambio: NegocioEnPrueba = {
      createdAt: new Date("2026-09-05T04:30:00Z"),
      pruebaTerminaEl: new Date(new Date("2026-09-05T04:30:00Z").getTime() + SIETE_DIAS),
      timezone: "America/Santiago",
    }
    expect(correoQueTocaHoy(antesDelCambio, conBienvenida, new Date("2026-09-08T03:30:00Z"))?.tipo).toBe("consejo")
    expect(correoQueTocaHoy(antesDelCambio, conBienvenida, new Date("2026-09-08T02:59:00Z"))).toBeNull()
  })

  it("una zona inválida cae en Santiago, no revienta", () => {
    expect(correoQueTocaHoy({ ...negocio, timezone: "no/es-una-zona" }, conBienvenida, alas10(23))?.tipo).toBe("consejo")
    expect(correoQueTocaHoy({ ...negocio, timezone: null }, conBienvenida, alas10(23))?.tipo).toBe("consejo")
  })
})

describe("correoQueTocaHoy: prueba extendida y casos raros", () => {
  /** La misma prueba, corrida 7 días por un referido: termina el martes 3/11. */
  const extendida: NegocioEnPrueba = { ...negocio, pruebaTerminaEl: new Date(negocio.pruebaTerminaEl.getTime() + SIETE_DIAS) }

  it("el aviso de fin se corre con la extensión", () => {
    const yaAconsejado = new Set(["bienvenida", "consejo"])
    expect(correoQueTocaHoy(extendida, yaAconsejado, alas10(24))).toBeNull()
    expect(correoQueTocaHoy(extendida, yaAconsejado, alas10(27))).toBeNull()
    expect(correoQueTocaHoy(extendida, yaAconsejado, alas10(31))).toMatchObject({
      tipo: "quedan-3-dias",
      ultimoDia: "2026-11-03",
      diasRestantes: 3,
    })
    expect(correoQueTocaHoy(extendida, new Set([...yaAconsejado, "quedan-3-dias"]), new Date("2026-11-03T13:00:00Z"))?.tipo).toBe(
      "termina-hoy",
    )
  })

  it("con la extensión, el consejo tiene más días de ventana", () => {
    expect(correoQueTocaHoy(extendida, conBienvenida, alas10(27))?.tipo).toBe("consejo")
  })

  it("si quedan-3-dias salió antes de la extensión, no se repite", () => {
    const yaAvisado = new Set(["bienvenida", "consejo", "quedan-3-dias"])
    expect(correoQueTocaHoy(extendida, yaAvisado, alas10(31))).toBeNull()
  })

  it("un negocio creado después de `ahora` (reloj corrido) no recibe nada", () => {
    expect(correoQueTocaHoy(negocio, nada, alas10(19))).toBeNull()
  })

  it("una prueba que termina antes de lo que mide la ventana del consejo: el aviso de fin manda", () => {
    const corta: NegocioEnPrueba = { ...negocio, pruebaTerminaEl: new Date("2026-10-24T15:00:00Z") }
    expect(correoQueTocaHoy(corta, conBienvenida, alas10(23))).toMatchObject({ tipo: "quedan-3-dias", diasRestantes: 1 })
  })
})

describe("correoQueTocaHoy: un código que corre el fin de la prueba", () => {
  const ZONA = "America/Santiago"
  const creado = new Date("2027-01-10T15:00:00Z")
  const dias = (n: number) => new Date(creado.getTime() + n * 24 * 60 * 60 * 1000)
  /** Un negocio que canjeó un código de 3 meses el día 6: la prueba termina `finEn` días después de crearlo. */
  const conCodigo = (finEn: number, extra: object = {}) => ({
    createdAt: creado,
    pruebaTerminaEl: dias(finEn),
    timezone: ZONA,
    conCodigo: true,
    cobroActivo: true,
    ...extra,
  })

  it("a los 7 días de creado no sale 'termina-hoy' si el código corrió el fin", () => {
    const toca = correoQueTocaHoy(conCodigo(96), new Set(["bienvenida", "consejo"]), dias(7))
    expect(toca).toBeNull()
  })

  it("avisa una vez cuando faltan 7 días del plan gratis", () => {
    const toca = correoQueTocaHoy(conCodigo(96), new Set(["bienvenida", "consejo"]), dias(89))
    expect(toca).toMatchObject({ tipo: "plan-gratis-7-dias", diasRestantes: 7 })
  })

  it("también si el cron se saltó algún día (4 a 7 días antes)", () => {
    for (const antes of [7, 6, 5, 4]) {
      expect(correoQueTocaHoy(conCodigo(96), new Set(["bienvenida", "consejo"]), dias(96 - antes))?.tipo).toBe("plan-gratis-7-dias")
    }
  })

  it("una sola vez: si ya salió, no se repite", () => {
    const enviados = new Set(["bienvenida", "consejo", "plan-gratis-7-dias"])
    expect(correoQueTocaHoy(conCodigo(96), enviados, dias(90))).toBeNull()
  })

  it("los últimos 3 días los cubre 'quedan-3-dias' y el último, 'termina-hoy'", () => {
    const enviados = new Set(["bienvenida", "consejo", "plan-gratis-7-dias"])
    expect(correoQueTocaHoy(conCodigo(96), enviados, dias(93))?.tipo).toBe("quedan-3-dias")
    expect(correoQueTocaHoy(conCodigo(96), enviados, dias(96))?.tipo).toBe("termina-hoy")
  })

  it("sin cobro encendido nada termina: no hay aviso de plan gratis", () => {
    expect(correoQueTocaHoy(conCodigo(96, { cobroActivo: false }), new Set(["bienvenida", "consejo"]), dias(89))).toBeNull()
  })

  it("sin código no hay aviso de plan gratis, aunque falten 7 días", () => {
    expect(correoQueTocaHoy(conCodigo(96, { conCodigo: false }), new Set(["bienvenida", "consejo"]), dias(89))).toBeNull()
  })

  it("el consejo y la bienvenida siguen el calendario de siempre mientras el plan gratis está lejos", () => {
    expect(correoQueTocaHoy(conCodigo(96), new Set(["bienvenida"]), dias(3))?.tipo).toBe("consejo")
  })
})

describe("correoQueTocaHoy: quien ya paga no recibe avisos de fin", () => {
  it("con yaPaga no salen quedan-3-dias ni termina-hoy, pero sí la bienvenida y el consejo", () => {
    const pagando: NegocioEnPrueba = { ...negocio, yaPaga: true }
    expect(correoQueTocaHoy(pagando, new Set(["bienvenida", "consejo"]), alas10(24))).toBeNull()
    expect(correoQueTocaHoy(pagando, new Set(["bienvenida", "consejo"]), alas10(27))).toBeNull()
    expect(correoQueTocaHoy(pagando, conBienvenida, alas10(23))?.tipo).toBe("consejo")
  })

  it("con yaPaga y un código no sale el aviso de plan gratis", () => {
    const creadoAntes = new Date("2027-01-10T15:00:00Z")
    const conCodigoPagando: NegocioEnPrueba = {
      createdAt: creadoAntes,
      pruebaTerminaEl: new Date(creadoAntes.getTime() + 96 * 24 * 60 * 60 * 1000),
      timezone: "America/Santiago",
      conCodigo: true,
      cobroActivo: true,
      yaPaga: true,
    }
    expect(correoQueTocaHoy(conCodigoPagando, new Set(["bienvenida", "consejo"]), new Date(creadoAntes.getTime() + 89 * 24 * 60 * 60 * 1000))).toBeNull()
  })
})

describe("claveDelCorreo y correosYaEnviados: los avisos de fin de un código van una vez por período", () => {
  const UN_DIA = 24 * 60 * 60 * 1000
  const creadoCod = new Date("2027-01-10T15:00:00Z")
  const dia = (n: number) => new Date(creadoCod.getTime() + n * UN_DIA)
  /** Canjeó un código de 3 meses el día 8, después de que salieron los avisos de los 7 días. */
  const conCodigo: NegocioEnPrueba = { createdAt: creadoCod, pruebaTerminaEl: dia(98), timezone: "America/Santiago", conCodigo: true, cobroActivo: true }
  const filasDeLaPrueba = [
    { tipo: "bienvenida", enviadoAt: dia(0) },
    { tipo: "consejo", enviadoAt: dia(3) },
    { tipo: "plan-gratis-7-dias", enviadoAt: dia(91) },
    { tipo: "quedan-3-dias", enviadoAt: dia(4) },
    { tipo: "termina-hoy", enviadoAt: dia(7) },
  ]

  it("la clave lleva el día sólo para quedan-3-dias y termina-hoy de quien canjeó un código", () => {
    expect(claveDelCorreo("termina-hoy", "2027-04-18", true)).toBe("termina-hoy:2027-04-18")
    expect(claveDelCorreo("quedan-3-dias", "2027-04-18", true)).toBe("quedan-3-dias:2027-04-18")
    expect(claveDelCorreo("plan-gratis-7-dias", "2027-04-18", true)).toBe("plan-gratis-7-dias")
    expect(claveDelCorreo("termina-hoy", "2027-04-18", false)).toBe("termina-hoy")
  })

  it("aunque los avisos de los 7 días ya salieron, el fin del código se avisa", () => {
    const enviados = correosYaEnviados(conCodigo, filasDeLaPrueba)
    expect(correoQueTocaHoy(conCodigo, enviados, dia(95))?.tipo).toBe("quedan-3-dias")
    expect(correoQueTocaHoy(conCodigo, enviados, dia(98))?.tipo).toBe("termina-hoy")
  })

  it("una vez enviado con su día, no se repite", () => {
    const enviados = correosYaEnviados(conCodigo, [...filasDeLaPrueba, { tipo: "quedan-3-dias:2027-04-18", enviadoAt: dia(95) }])
    expect(correoQueTocaHoy(conCodigo, enviados, dia(96))).toBeNull()
  })

  it("una fila vieja sin día que salió en los últimos días del código cuenta para este período", () => {
    const filas = [{ tipo: "bienvenida", enviadoAt: dia(0) }, { tipo: "consejo", enviadoAt: dia(3) }, { tipo: "plan-gratis-7-dias", enviadoAt: dia(91) }, { tipo: "quedan-3-dias", enviadoAt: dia(95) }]
    expect(correoQueTocaHoy(conCodigo, correosYaEnviados(conCodigo, filas), dia(96))).toBeNull()
  })

  it("sin código, la regla de siempre: una vez por tipo", () => {
    const sinCodigo = { ...conCodigo, conCodigo: false }
    expect(correoQueTocaHoy(sinCodigo, correosYaEnviados(sinCodigo, filasDeLaPrueba), dia(95))).toBeNull()
  })
})

describe("cobroEnLosCorreos: lo que los avisos de fin pueden prometer", () => {
  const UN_DIA = 24 * 60 * 60 * 1000
  const creadoEl = new Date("2026-10-20T15:00:00Z")
  const base = { createdAt: creadoEl, pruebaTerminaEl: new Date(creadoEl.getTime() + 7 * UN_DIA) }
  const ahora = new Date("2026-10-24T13:00:00Z")

  it("cobro apagado: ni cobro ni gracia", () => {
    expect(cobroEnLosCorreos(base, ahora, null)).toEqual({ yaPaga: false, cobroActivo: false, graciaHasta: null })
  })

  it("COBRO_ACTIVO_DESDE futuro: el negocio ya existía, así que su prueba termina con gracia inicial por delante", () => {
    const desde = new Date("2026-11-01T00:00:00Z")
    expect(cobroEnLosCorreos(base, ahora, desde)).toEqual({
      yaPaga: false,
      cobroActivo: true,
      graciaHasta: new Date(desde.getTime() + DIAS_DE_GRACIA_INICIAL * UN_DIA),
    })
  })

  it("un negocio creado con el cobro ya encendido: sin gracia, el fin de la prueba es el sólo lectura", () => {
    const desde = new Date("2026-10-01T00:00:00Z")
    expect(cobroEnLosCorreos(base, ahora, desde)).toEqual({ yaPaga: false, cobroActivo: true, graciaHasta: null })
  })

  it("si la gracia termina antes que la prueba, no cuenta", () => {
    const desde = new Date("2026-09-01T00:00:00Z")
    const viejo = { createdAt: new Date("2026-08-01T00:00:00Z"), pruebaTerminaEl: base.pruebaTerminaEl }
    expect(cobroEnLosCorreos(viejo, ahora, desde).graciaHasta).toBeNull()
  })

  it("con una suscripción al día, yaPaga; vencida, no", () => {
    const desde = new Date("2026-10-01T00:00:00Z")
    const pagando = { ...base, suscripcion: { estado: "activa", periodoHasta: new Date("2026-11-20T00:00:00Z") } }
    expect(cobroEnLosCorreos(pagando, ahora, desde).yaPaga).toBe(true)
    expect(cobroEnLosCorreos(pagando, ahora, null).yaPaga).toBe(true)
    const vencida = { ...base, suscripcion: { estado: "activa", periodoHasta: new Date("2026-10-01T00:00:00Z") } }
    expect(cobroEnLosCorreos(vencida, ahora, desde).yaPaga).toBe(false)
  })
})
