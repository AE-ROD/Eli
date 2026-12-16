import { describe, it, expect } from "vitest"
import {
  ALFABETO_DEL_AZAR,
  dondeDeEstadoDeCodigo,
  esDuracionValida,
  estadoDeCodigo,
  etiquetaParaElCodigo,
  generarCodigo,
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
  it("lleva etiqueta, meses y 4 caracteres sin confusiones", () => {
    for (let i = 0; i < 200; i++) {
      expect(generarCodigo("Salón Uno", 6)).toMatch(/^ELI-SALONUNO-6M-[A-HJKMNP-Z2-9]{4}$/)
    }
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
  it("el mensaje para mandar el código dice duración, código, fecha y dónde canjearlo", () => {
    const texto = mensajeParaEnviarElCodigo("ELI-ANA-12M-ABCD", 12, new Date("2026-12-23T15:00:00Z"))
    expect(texto).toBe(
      "Hola, este es tu código para activar 12 meses de Eli: ELI-ANA-12M-ABCD. Vale hasta el 23 de diciembre. " +
        "Se usa una sola vez: entra a eliagenda.com, ve a Configuración › Plan y toca «¿Tienes algún código?»"
    )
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
})
