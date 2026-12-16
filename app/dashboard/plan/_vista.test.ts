import { describe, expect, it } from "vitest"
import { fechaLarga, FRASES, montoMensual, textoDeDias, textoDeMeses, vistaDelPlan, type DatosDelPlan } from "./_vista"

const datos = (extra: Partial<DatosDelPlan> = {}): DatosDelPlan => ({
  cobroEncendido: true,
  acceso: { tiene: true, motivo: "prueba", hasta: "2027-01-20T00:00:00.000Z", diasRestantes: 4 },
  suscripcion: null,
  codigo: null,
  pruebaTerminaEl: "2027-01-20T00:00:00.000Z",
  planDelNegocio: "equipo",
  personasSugeridas: 3,
  zona: "America/Santiago",
  ...extra,
})

const acceso = (motivo: DatosDelPlan["acceso"]["motivo"], tiene = true): DatosDelPlan["acceso"] => ({ tiene, motivo, hasta: null, diasRestantes: 3 })

describe("vistaDelPlan", () => {
  it("con el cobro apagado: sin cobro", () => {
    expect(vistaDelPlan(datos({ cobroEncendido: false, acceso: acceso("cobro-apagado") }))).toBe("sin-cobro")
  })

  it("en prueba o en la gracia de los antiguos: en prueba", () => {
    expect(vistaDelPlan(datos())).toBe("en-prueba")
    expect(vistaDelPlan(datos({ acceso: acceso("gracia-inicial") }))).toBe("en-prueba")
  })

  it("con un código vigente: con código", () => {
    expect(vistaDelPlan(datos({ acceso: acceso("codigo"), codigo: { meses: 12 } }))).toBe("con-codigo")
  })

  it("pagando: pagado; con la baja dada: baja dada", () => {
    const suscripcion = { estado: "activa", plan: "equipo" as const, personas: 3, periodoHasta: "2027-02-10T00:00:00.000Z" }
    expect(vistaDelPlan(datos({ acceso: acceso("suscripcion"), suscripcion }))).toBe("pagado")
    expect(vistaDelPlan(datos({ acceso: acceso("suscripcion"), suscripcion: { ...suscripcion, estado: "cancelada" } }))).toBe("baja-dada")
  })

  it("con el pago fallido dentro de la gracia: pago fallido", () => {
    expect(vistaDelPlan(datos({ acceso: acceso("gracia-de-pago") }))).toBe("pago-fallido")
  })

  it("sin acceso: sin acceso", () => {
    expect(vistaDelPlan(datos({ acceso: acceso("sin-acceso", false) }))).toBe("sin-acceso")
  })
})

describe("frases", () => {
  it("la fecha larga, en la hora del negocio", () => {
    expect(fechaLarga("2027-12-16T15:00:00.000Z", "America/Santiago")).toBe("16 de diciembre de 2027")
    // 02:00 UTC del 1 de enero es todavía 31 de diciembre en Santiago (verano, UTC-3).
    expect(fechaLarga("2027-01-01T02:00:00.000Z", "America/Santiago")).toBe("31 de diciembre de 2026")
    expect(fechaLarga("2027-01-01T02:00:00.000Z", "zona/inventada")).toBe("1 de enero de 2027")
    expect(fechaLarga("no es fecha", "America/Santiago")).toBe("")
  })

  it("meses y días en singular y plural", () => {
    expect(textoDeMeses(1)).toBe("1 mes")
    expect(textoDeMeses(12)).toBe("12 meses")
    expect(textoDeDias(1)).toBe("1 día")
    expect(textoDeDias(7)).toBe("7 días")
  })

  it("el monto sale de la calculadora, más IVA", () => {
    expect(montoMensual("independiente", 4)).toBe("$9.990 + IVA al mes")
    expect(montoMensual("equipo", 3)).toBe("$34.990 + IVA al mes")
    expect(montoMensual("equipo", 7)).toBe("$44.970 + IVA al mes")
  })

  it("las frases que pidió el dueño", () => {
    expect(FRASES.bienvenida.titulo).toBe("¡Bienvenido a Eli!")
    expect(FRASES.bienvenida.plan(12)).toBe("Tu plan Equipo por 12 meses")
    expect(FRASES.bienvenida.vale("16 de diciembre de 2027")).toBe("Vale hasta el 16 de diciembre de 2027")
    expect(FRASES.baja.detalle("10 de febrero de 2027")).toBe(
      "Tu plan sigue activo hasta el 10 de febrero de 2027. Después de esa fecha tu negocio queda en modo sólo lectura y no se borra nada."
    )
    expect(FRASES.baja.listo).toBe("Listo, diste de baja tu plan. Puedes volver a activarlo cuando quieras.")
    expect(FRASES.pagoNoDisponible).toBe("El pago todavía no está disponible. Escríbenos y te ayudamos.")
    expect(FRASES.pagoFallido.detalle(3)).toContain("Tienes 3 días para actualizarla")
  })
})
