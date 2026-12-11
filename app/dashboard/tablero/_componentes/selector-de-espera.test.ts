import { describe, it, expect } from "vitest"
import type { OpcionesDeEspera } from "@/lib/sala-de-espera"
import { ESPERA_AL_MAS_RAPIDO, ESPERA_SIN_ELEGIR, fraseDeLoElegido } from "./selector-de-espera"

const opciones: OpcionesDeEspera = {
  recomendado: null,
  profesionales: [
    { id: "m1", nombre: "Diego", color: "azul", enCola: 1, minutos: 45, libreAhora: false, proximaReserva: null, detalle: "" },
    { id: "m2", nombre: "Elena", color: "lila", enCola: 0, minutos: 0, libreAhora: true, proximaReserva: null, detalle: "" },
  ],
}

describe("fraseDeLoElegido", () => {
  it("al cambiar de profesional, quien ya la tiene no dice «Pasa a»", () => {
    expect(fraseDeLoElegido(opciones, "m1", "cambio", "m1")).toBe("Ya espera con Diego.")
    expect(fraseDeLoElegido(opciones, "m2", "cambio", "m1")).toBe("Pasa a Elena.")
  })

  it("al llegar, dice a quién se asignará", () => {
    expect(fraseDeLoElegido(opciones, "m2", "llegada")).toBe("Se asignará a Elena, libre ahora")
  })

  it("sin profesionales hoy, el más rápido queda en Próximo turno", () => {
    expect(fraseDeLoElegido(opciones, ESPERA_AL_MAS_RAPIDO, "llegada")).toContain("Próximo turno")
    expect(fraseDeLoElegido(opciones, ESPERA_SIN_ELEGIR, "cambio", "m1")).toContain("Próximo turno")
  })
})
