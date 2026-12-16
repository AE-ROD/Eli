import { describe, expect, it } from "vitest"
import { franjaDeAcceso } from "@/lib/franja-de-acceso"

describe("franjaDeAcceso", () => {
  it("sin dato (cobro apagado) no hay franja", () => {
    expect(franjaDeAcceso(null)).toBeNull()
  })

  it("pago fallido dentro de la gracia: dice cuántos días quedan", () => {
    expect(franjaDeAcceso({ tiene: true, motivo: "gracia-de-pago", diasRestantes: 4 })).toEqual({ tipo: "pago-fallido", dias: 4 })
  })

  it("sin acceso: la franja del modo sólo lectura", () => {
    expect(franjaDeAcceso({ tiene: false, motivo: "sin-acceso", diasRestantes: 0 })).toEqual({ tipo: "sin-acceso" })
  })

  it.each(["prueba", "codigo", "suscripcion", "gracia-inicial", "cobro-apagado"] as const)("con %s no hay franja", (motivo) => {
    expect(franjaDeAcceso({ tiene: true, motivo, diasRestantes: 10 })).toBeNull()
  })
})
