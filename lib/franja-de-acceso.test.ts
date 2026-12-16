import { describe, expect, it } from "vitest"
import { franjaDeAcceso, tituloSinAcceso } from "@/lib/franja-de-acceso"

describe("franjaDeAcceso", () => {
  it("sin dato (cobro apagado) no hay franja", () => {
    expect(franjaDeAcceso(null)).toBeNull()
  })

  it("pago fallido dentro de la gracia: dice cuántos días quedan", () => {
    expect(franjaDeAcceso({ tiene: true, motivo: "gracia-de-pago", diasRestantes: 4 })).toEqual({ tipo: "pago-fallido", dias: 4 })
  })

  it("sin acceso: la franja del modo sólo lectura", () => {
    expect(franjaDeAcceso({ tiene: false, motivo: "sin-acceso", diasRestantes: 0 })).toEqual({ tipo: "sin-acceso", vencio: "prueba" })
  })

  it("sin acceso no le dice «tu prueba terminó» a quien pagó, a quien tuvo un código o a quien no le pudieron cobrar", () => {
    const sin = (vencio: "prueba" | "codigo" | "suscripcion" | "gracia-de-pago" | "gracia-inicial") =>
      franjaDeAcceso({ tiene: false, motivo: "sin-acceso", diasRestantes: 0, vencio })
    expect(sin("codigo")).toEqual({ tipo: "sin-acceso", vencio: "codigo" })
    expect(sin("suscripcion")).toEqual({ tipo: "sin-acceso", vencio: "plan" })
    expect(sin("gracia-de-pago")).toEqual({ tipo: "sin-acceso", vencio: "pago-fallido" })
    expect(sin("gracia-inicial")).toEqual({ tipo: "sin-acceso", vencio: "prueba" })
    expect(tituloSinAcceso("plan")).toBe("Tu plan terminó")
    expect(tituloSinAcceso("codigo")).toBe("Tu plan gratis terminó")
    expect(tituloSinAcceso("pago-fallido")).toBe("No pudimos cobrar tu tarjeta")
    expect(tituloSinAcceso("prueba")).toBe("Tu prueba terminó")
  })

  it("pago fallido aunque la gracia inicial dure más: se mira la suscripción, con sus días de gracia", () => {
    const ahora = new Date("2027-02-03T00:00:00.000Z")
    const franja = franjaDeAcceso(
      { tiene: true, motivo: "gracia-inicial", diasRestantes: 28, suscripcion: { estado: "pago-fallido", periodoHasta: new Date("2027-02-01T00:00:00.000Z") } },
      ahora
    )
    expect(franja).toEqual({ tipo: "pago-fallido", dias: 5 })
  })

  it.each(["prueba", "codigo", "suscripcion", "gracia-inicial", "cobro-apagado"] as const)("con %s no hay franja", (motivo) => {
    expect(franjaDeAcceso({ tiene: true, motivo, diasRestantes: 10 })).toBeNull()
  })
})
