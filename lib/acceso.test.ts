import { describe, expect, it } from "vitest"
import {
  accesoDelNegocio,
  cobroActivoDesde,
  DIAS_DE_GRACIA_DE_PAGO,
  DIAS_DE_GRACIA_INICIAL,
  DIAS_DE_MARGEN_DE_RENOVACION,
  suscripcionAlDia,
  type EntradaDeAcceso,
} from "@/lib/acceso"

const DIA = 24 * 60 * 60 * 1000
const COBRO = new Date("2027-01-10T00:00:00.000Z")
const mas = (fecha: Date, dias: number) => new Date(fecha.getTime() + dias * DIA)

/** Un negocio nuevo (creado después de encender el cobro), con la prueba ya terminada, sin nada más. */
const base = (extra: Partial<EntradaDeAcceso> = {}): EntradaDeAcceso => ({
  pruebaTerminaEl: mas(COBRO, 10),
  suscripcion: null,
  creadoEl: mas(COBRO, 3),
  ahora: mas(COBRO, 20),
  cobroDesde: COBRO,
  ...extra,
})

describe("cobroActivoDesde", () => {
  it.each([undefined, "", "   ", "no es una fecha", "2027-13-45"])("%j es cobro apagado", (valor) => {
    expect(cobroActivoDesde(valor)).toBeNull()
  })

  it("una fecha ISO la enciende", () => {
    expect(cobroActivoDesde("2027-01-10T00:00:00.000Z")?.toISOString()).toBe("2027-01-10T00:00:00.000Z")
    expect(cobroActivoDesde(" 2027-01-10 ")?.getTime()).toBe(COBRO.getTime())
  })
})

describe("accesoDelNegocio: cobro apagado", () => {
  it("todos tienen acceso, con la prueba vencida y sin suscripción", () => {
    const acceso = accesoDelNegocio(base({ cobroDesde: null, pruebaTerminaEl: mas(COBRO, -400), ahora: mas(COBRO, 900) }))
    expect(acceso).toEqual({ tiene: true, motivo: "cobro-apagado", hasta: null, diasRestantes: null })
  })

  it("también con una suscripción cancelada y vencida", () => {
    const acceso = accesoDelNegocio(
      base({ cobroDesde: null, suscripcion: { estado: "cancelada", periodoHasta: mas(COBRO, -100) } })
    )
    expect(acceso.tiene).toBe(true)
  })
})

describe("accesoDelNegocio: prueba y código", () => {
  it("dentro de la prueba: acceso por 'prueba'", () => {
    const acceso = accesoDelNegocio(base({ ahora: mas(COBRO, 5) }))
    expect(acceso.tiene).toBe(true)
    expect(acceso.motivo).toBe("prueba")
    expect(acceso.hasta?.getTime()).toBe(mas(COBRO, 10).getTime())
    expect(acceso.diasRestantes).toBe(5)
  })

  it("con un código canjeado, el motivo es 'codigo'", () => {
    const acceso = accesoDelNegocio(base({ ahora: mas(COBRO, 5), codigoCanjeado: true }))
    expect(acceso).toMatchObject({ tiene: true, motivo: "codigo" })
  })

  it("justo en el instante en que vence la prueba ya no hay acceso", () => {
    const fin = mas(COBRO, 10)
    expect(accesoDelNegocio(base({ ahora: new Date(fin.getTime() - 1) })).tiene).toBe(true)
    const justo = accesoDelNegocio(base({ ahora: fin }))
    expect(justo).toMatchObject({ tiene: false, motivo: "sin-acceso", diasRestantes: 0 })
    expect(justo.hasta?.getTime()).toBe(fin.getTime())
  })

  it("los días restantes se redondean hacia arriba", () => {
    expect(accesoDelNegocio(base({ ahora: new Date(mas(COBRO, 10).getTime() - 1) })).diasRestantes).toBe(1)
    expect(accesoDelNegocio(base({ ahora: new Date(mas(COBRO, 8).getTime() - 1) })).diasRestantes).toBe(3)
  })

  it("sin nada más, pasado el fin no hay acceso y dice cuándo terminó", () => {
    const acceso = accesoDelNegocio(base())
    expect(acceso).toEqual({ tiene: false, motivo: "sin-acceso", hasta: mas(COBRO, 10), diasRestantes: 0, vencio: "prueba" })
  })

  it("sin acceso dice qué venció al último: la prueba, el código, el plan pagado o la gracia del pago fallido", () => {
    const tarde = mas(COBRO, 200)
    expect(accesoDelNegocio(base({ ahora: tarde })).vencio).toBe("prueba")
    expect(accesoDelNegocio(base({ ahora: tarde, codigoCanjeado: true })).vencio).toBe("codigo")
    expect(accesoDelNegocio(base({ ahora: tarde, suscripcion: { estado: "cancelada", periodoHasta: mas(COBRO, 90) } })).vencio).toBe("suscripcion")
    expect(accesoDelNegocio(base({ ahora: tarde, suscripcion: { estado: "pago-fallido", periodoHasta: mas(COBRO, 90) } })).vencio).toBe("gracia-de-pago")
    expect(accesoDelNegocio(base({ ahora: mas(COBRO, 5) })).vencio).toBeUndefined()
  })
})

describe("accesoDelNegocio: suscripción", () => {
  const activa = (periodoHasta: Date | null) => ({ estado: "activa", periodoHasta })

  it("activa con período vigente: acceso por 'suscripcion', hasta el período más el margen de la renovación", () => {
    const acceso = accesoDelNegocio(base({ suscripcion: activa(mas(COBRO, 40)) }))
    expect(acceso).toMatchObject({ tiene: true, motivo: "suscripcion" })
    expect(acceso.hasta?.getTime()).toBe(mas(COBRO, 40 + DIAS_DE_MARGEN_DE_RENOVACION).getTime())
    expect(acceso.diasRestantes).toBe(20 + DIAS_DE_MARGEN_DE_RENOVACION)
  })

  it("activa con periodoHasta recién vencido (el cobro de la renovación aún no avisa): sigue con acceso", () => {
    const fin = mas(COBRO, 40)
    // Mercado Pago intenta el cobro en `periodoHasta` y avisa después: un segundo (o un día) más tarde, la que paga sigue entrando.
    expect(accesoDelNegocio(base({ suscripcion: activa(fin), ahora: new Date(fin.getTime() + 1000) })).tiene).toBe(true)
    expect(accesoDelNegocio(base({ suscripcion: activa(fin), ahora: mas(fin, 1) }))).toMatchObject({ tiene: true, motivo: "suscripcion" })
  })

  it("activa: en el instante en que acaba el margen sin aviso del cobro, sin acceso", () => {
    const fin = mas(COBRO, 40)
    const limite = mas(fin, DIAS_DE_MARGEN_DE_RENOVACION)
    expect(accesoDelNegocio(base({ suscripcion: activa(fin), ahora: new Date(limite.getTime() - 1) })).tiene).toBe(true)
    expect(accesoDelNegocio(base({ suscripcion: activa(fin), ahora: limite })).tiene).toBe(false)
  })

  it("suscripcionAlDia: activa o pago fallido dentro de su plazo; una activa vencida sin cobro ya no (puede volver a pagar)", () => {
    const fin = mas(COBRO, 40)
    expect(suscripcionAlDia(activa(fin), mas(COBRO, 20))).toBe(true)
    expect(suscripcionAlDia(activa(fin), mas(fin, 1))).toBe(true)
    expect(suscripcionAlDia(activa(fin), mas(fin, DIAS_DE_MARGEN_DE_RENOVACION))).toBe(false)
    expect(suscripcionAlDia(activa(null), mas(COBRO, 20))).toBe(false)
    expect(suscripcionAlDia({ estado: "pago-fallido", periodoHasta: fin }, mas(fin, 6))).toBe(true)
    expect(suscripcionAlDia({ estado: "pago-fallido", periodoHasta: fin }, mas(fin, 7))).toBe(false)
    // Una cancelada ya no cobra: no está "al día" aunque su período siga.
    expect(suscripcionAlDia({ estado: "cancelada", periodoHasta: fin }, mas(COBRO, 20))).toBe(false)
    expect(suscripcionAlDia(null, mas(COBRO, 20))).toBe(false)
  })

  it("activa sin fecha de período: no da acceso (falla cerrado)", () => {
    expect(accesoDelNegocio(base({ suscripcion: activa(null) })).tiene).toBe(false)
  })

  it("un estado desconocido no da acceso", () => {
    expect(accesoDelNegocio(base({ suscripcion: { estado: "rara", periodoHasta: mas(COBRO, 40) } })).tiene).toBe(false)
  })

  it("cancelada: sigue hasta el fin de lo pagado, no más", () => {
    const fin = mas(COBRO, 30)
    const cancelada = { estado: "cancelada", periodoHasta: fin }
    expect(accesoDelNegocio(base({ suscripcion: cancelada, ahora: mas(COBRO, 29) })).motivo).toBe("suscripcion")
    expect(accesoDelNegocio(base({ suscripcion: cancelada, ahora: fin })).tiene).toBe(false)
  })

  it(`pago fallido: ${DIAS_DE_GRACIA_DE_PAGO} días de gracia después del fin del período`, () => {
    const fin = mas(COBRO, 30)
    const fallido = { estado: "pago-fallido", periodoHasta: fin }
    const dentro = accesoDelNegocio(base({ suscripcion: fallido, ahora: mas(fin, 3) }))
    expect(dentro).toMatchObject({ tiene: true, motivo: "gracia-de-pago", diasRestantes: 4 })
    expect(dentro.hasta?.getTime()).toBe(mas(fin, DIAS_DE_GRACIA_DE_PAGO).getTime())
  })

  it("pago fallido: en el instante en que acaba la gracia, sin acceso", () => {
    const fin = mas(COBRO, 30)
    const fallido = { estado: "pago-fallido", periodoHasta: fin }
    const limite = mas(fin, DIAS_DE_GRACIA_DE_PAGO)
    expect(accesoDelNegocio(base({ suscripcion: fallido, ahora: new Date(limite.getTime() - 1) })).tiene).toBe(true)
    expect(accesoDelNegocio(base({ suscripcion: fallido, ahora: limite })).tiene).toBe(false)
    expect(accesoDelNegocio(base({ suscripcion: fallido, ahora: mas(limite, 5) })).tiene).toBe(false)
  })
})

describe("accesoDelNegocio: gracia inicial de los negocios que ya existían", () => {
  const antiguo = (extra: Partial<EntradaDeAcceso> = {}) =>
    base({ creadoEl: mas(COBRO, -200), pruebaTerminaEl: mas(COBRO, -193), ...extra })

  it("la gracia son 30 días desde COBRO_ACTIVO_DESDE", () => {
    expect(DIAS_DE_GRACIA_INICIAL).toBe(30)
    const acceso = accesoDelNegocio(antiguo({ ahora: mas(COBRO, 1) }))
    expect(acceso).toMatchObject({ tiene: true, motivo: "gracia-inicial", diasRestantes: 29 })
    expect(acceso.hasta?.getTime()).toBe(mas(COBRO, 30).getTime())
  })

  it("justo en el instante en que acaba, sin acceso", () => {
    const fin = mas(COBRO, DIAS_DE_GRACIA_INICIAL)
    expect(accesoDelNegocio(antiguo({ ahora: new Date(fin.getTime() - 1) })).tiene).toBe(true)
    expect(accesoDelNegocio(antiguo({ ahora: fin })).tiene).toBe(false)
  })

  it("creado justo al encender el cobro ya no es antiguo: no tiene gracia", () => {
    const acceso = accesoDelNegocio(base({ creadoEl: COBRO, pruebaTerminaEl: mas(COBRO, -1), ahora: mas(COBRO, 2) }))
    expect(acceso.tiene).toBe(false)
  })

  it("un negocio nuevo con la prueba vencida no tiene gracia", () => {
    expect(accesoDelNegocio(base({ ahora: mas(COBRO, 11) })).tiene).toBe(false)
  })

  it("un antiguo con una suscripción más larga conserva la suscripción", () => {
    const acceso = accesoDelNegocio(
      antiguo({ ahora: mas(COBRO, 5), suscripcion: { estado: "activa", periodoHasta: mas(COBRO, 60) } })
    )
    expect(acceso).toMatchObject({ tiene: true, motivo: "suscripcion" })
  })

  it("un antiguo cuya prueba vence después de la gracia sigue por la prueba", () => {
    const acceso = accesoDelNegocio(antiguo({ ahora: mas(COBRO, 20), pruebaTerminaEl: mas(COBRO, 90), codigoCanjeado: true }))
    expect(acceso).toMatchObject({ tiene: true, motivo: "codigo" })
  })
})
