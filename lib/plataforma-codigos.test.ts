import { afterEach, beforeEach, describe, it, expect, vi } from "vitest"
import {
  ALFABETO_DEL_AZAR,
  dondeDeEstadoDeCodigo,
  esDuracionValida,
  estadoDeCodigo,
  etiquetaParaElCodigo,
  generarCodigo,
  LARGO_DEL_AZAR,
  venceElCanje,
} from "./plataforma-codigos"
import { diaLargo, mensajeParaEnviarElCodigo, textoDelEstadoDeAcceso } from "./plataforma-textos"

describe("etiquetaParaElCodigo", () => {
  it.each([
    ["Barbería López", "BARBERIALOPEZ"],
    ["  salón  de  Ñandú & Cía. ", "SALONDENANDUCIA"],
    ["Ana-María 2", "ANAMARIA2"],
    ["x".repeat(40), "X".repeat(24)],
    ["¡¡¡", "CLIENTE"],
  ])("%s -> %s", (entrada, esperado) => {
    expect(etiquetaParaElCodigo(entrada)).toBe(esperado)
  })
})

describe("generarCodigo", () => {
  it("lleva etiqueta, meses y 8 caracteres sin confusiones", () => {
    for (let i = 0; i < 200; i++) {
      expect(generarCodigo("Salón Uno", 6)).toMatch(/^ELI-SALONUNO-6M-[A-HJKMNP-Z2-9]{8}$/)
    }
  })

  it("el azar no se adivina: al menos 8 caracteres de 31 (unos 40 bits)", () => {
    expect(LARGO_DEL_AZAR).toBeGreaterThanOrEqual(8)
    expect(Math.log2(ALFABETO_DEL_AZAR.length ** LARGO_DEL_AZAR)).toBeGreaterThan(39)
  })

  it("el alfabeto no tiene 0, O, 1, I ni L", () => {
    for (const confuso of "0O1IL") expect(ALFABETO_DEL_AZAR).not.toContain(confuso)
  })

  it("cabe siempre en lo que exige la base (8 a 60 caracteres, en mayúsculas)", () => {
    const largo = generarCodigo("y".repeat(60), 12)
    expect(largo.length).toBeLessThanOrEqual(60)
    expect(largo).toBe(largo.toUpperCase())
    expect(generarCodigo("Al", 1).length).toBeGreaterThanOrEqual(8)
  })
})

describe("duración y estado", () => {
  it("sólo 1, 3, 6 y 12 meses", () => {
    for (const ok of [1, 3, 6, 12]) expect(esDuracionValida(ok)).toBe(true)
    for (const mal of [0, 2, 9, 24, "12", null, undefined]) expect(esDuracionValida(mal)).toBe(false)
  })

  it("disponible, vencido, canjeado, anulado; el instante exacto del vencimiento ya está vencido", () => {
    const ahora = new Date("2026-12-16T15:00:00Z")
    const vence = new Date("2026-12-23T15:00:00Z")
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: null, anuladoEn: null }, ahora)).toBe("disponible")
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: null, anuladoEn: null }, vence)).toBe("vencido")
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: ahora, anuladoEn: null }, ahora)).toBe("canjeado")
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: null, anuladoEn: ahora }, ahora)).toBe("anulado")
  })

  it("el where de cada estado deja a un código sin canjear fuera de 'canjeado'", () => {
    const ahora = new Date("2026-12-16T15:00:00Z")
    expect(dondeDeEstadoDeCodigo("canjeado", ahora)).toEqual({ canjeadoEn: { not: null } })
    expect(dondeDeEstadoDeCodigo("disponible", ahora)).toMatchObject({ canjeadoEn: null, anuladoEn: null })
  })
})

describe("textos", () => {
  // Las fechas sin año son las de "este año" en Chile: el reloj queda fijo en el 16/12/2026.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-16T15:00:00Z"))
  })
  afterEach(() => vi.useRealTimers())

  it("el mensaje para mandar el código dice duración, código, fecha y dónde canjearlo", () => {
    const texto = mensajeParaEnviarElCodigo("ELI-ANA-12M-ABCD", 12, new Date("2026-12-23T15:00:00Z"))
    expect(texto).toBe(
      "Hola, este es tu código para activar 12 meses de Eli: ELI-ANA-12M-ABCD. Vale hasta el 23 de diciembre. " +
        "Se usa una sola vez: entra a tu cuenta en eliagenda.com (o créala), abre eliagenda.com/dashboard/plan («Activar mi plan») y toca «¿Tienes algún código?»"
    )
    // No manda a un lugar que no existe: en Configuración › Plan no hay canje de códigos.
    expect(texto).not.toContain("Configuración › Plan")
    expect(mensajeParaEnviarElCodigo("X", 1, new Date("2026-12-23T15:00:00Z"))).toContain("activar 1 mes de Eli")
  })

  it("las fechas se leen en la hora de Chile, no en la UTC", () => {
    // 02:00 UTC del 24 sigue siendo el 23 de diciembre en Santiago (UTC-3 en verano).
    expect(diaLargo(new Date("2026-12-24T02:00:00Z"))).toBe("23 de diciembre")
  })

  it("el estado de acceso se escribe con su fecha", () => {
    const hasta = "2026-12-23T15:00:00.000Z"
    expect(textoDelEstadoDeAcceso({ tipo: "prueba", hasta, meses: null })).toBe("En prueba hasta el 23 de diciembre")
    expect(textoDelEstadoDeAcceso({ tipo: "codigo", hasta, meses: 3 })).toBe("Con código hasta el 23 de diciembre (3 meses)")
    expect(textoDelEstadoDeAcceso({ tipo: "activa", hasta, meses: null })).toBe("Suscripción activa (renueva el 23 de diciembre)")
    expect(textoDelEstadoDeAcceso({ tipo: "cancelada", hasta, meses: null })).toBe("Cancelada hasta el 23 de diciembre")
    expect(textoDelEstadoDeAcceso({ tipo: "pago-fallido", hasta: null, meses: null })).toBe("Pago fallido")
    expect(textoDelEstadoDeAcceso({ tipo: "sin-acceso", hasta: null, meses: null })).toBe("Sin acceso")
  })

  it("una fecha de otro año lleva el año: un código de 12 meses o una renovación en enero no parecen de este año", () => {
    const ahora = new Date("2026-12-16T15:00:00Z")
    // El caso del panel: canjeado hoy, 12 meses, vence en diciembre de 2027.
    expect(textoDelEstadoDeAcceso({ tipo: "codigo", hasta: "2027-12-16T15:00:00.000Z", meses: 12 }, ahora)).toBe(
      "Con código hasta el 16 de diciembre de 2027 (12 meses)"
    )
    expect(textoDelEstadoDeAcceso({ tipo: "activa", hasta: "2027-01-16T15:00:00.000Z", meses: null }, ahora)).toBe(
      "Suscripción activa (renueva el 16 de enero de 2027)"
    )
    expect(textoDelEstadoDeAcceso({ tipo: "cancelada", hasta: "2025-11-30T15:00:00.000Z", meses: null }, ahora)).toBe(
      "Cancelada hasta el 30 de noviembre de 2025"
    )
    // Del mismo año, sin año, como siempre.
    expect(textoDelEstadoDeAcceso({ tipo: "prueba", hasta: "2026-12-30T15:00:00.000Z", meses: null }, ahora)).toBe(
      "En prueba hasta el 30 de diciembre"
    )
    // Un código creado el 28/12 vale hasta el 4 de enero: el mensaje lo dice con el año.
    expect(mensajeParaEnviarElCodigo("X", 1, new Date("2027-01-05T02:59:59.999Z"), new Date("2026-12-28T15:00:00Z"))).toContain(
      "Vale hasta el 4 de enero de 2027."
    )
  })

  it("el año que cuenta es el de Chile, no el de UTC", () => {
    // 31/12 a las 22:00 de Chile ya es 1/1 en UTC: sigue siendo "este año" y la fecha no lleva año.
    const nocheVieja = new Date("2027-01-01T01:00:00Z")
    expect(diaLargo(nocheVieja, new Date("2026-12-16T15:00:00Z"))).toBe("31 de diciembre")
    // Y visto el 1/1 de Chile, ese 31/12 ya es del año anterior.
    expect(diaLargo(nocheVieja, new Date("2027-01-01T12:00:00Z"))).toBe("31 de diciembre de 2026")
  })
})

describe("venceElCanje: 'Vale hasta el 23' vale todo el 23", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-16T15:00:00Z"))
  })
  afterEach(() => vi.useRealTimers())

  it("creado el 16/12 a mediodía de Chile, vence al final del 23/12 de Chile, y el mensaje dice 23", () => {
    const vence = venceElCanje(new Date("2026-12-16T15:00:00Z"), 7)
    expect(vence).toEqual(new Date("2026-12-24T02:59:59.999Z"))
    expect(diaLargo(vence)).toBe("23 de diciembre")
    expect(mensajeParaEnviarElCodigo("ELI-ANA-12M-ABCDEFGH", 12, vence)).toContain("Vale hasta el 23 de diciembre")
    // A las 22:00 de Chile del 23 todavía se puede canjear (antes vencía a las 12:00).
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: null, anuladoEn: null }, new Date("2026-12-24T01:00:00Z"))).toBe("disponible")
    expect(estadoDeCodigo({ venceCanjeEn: vence, canjeadoEn: null, anuladoEn: null }, new Date("2026-12-24T03:00:00Z"))).toBe("vencido")
  })

  it("creado tarde en la noche de Chile (ya otro día en UTC), cuenta desde el día de Chile", () => {
    // 16/12 a las 23:30 de Chile = 17/12 02:30 UTC: vale hasta el final del 23/12 de Chile.
    expect(venceElCanje(new Date("2026-12-17T02:30:00Z"), 7)).toEqual(new Date("2026-12-24T02:59:59.999Z"))
  })

  it("en invierno (UTC-4) también cierra a la medianoche de Chile", () => {
    expect(venceElCanje(new Date("2026-06-10T16:00:00Z"), 7)).toEqual(new Date("2026-06-18T03:59:59.999Z"))
  })
})
