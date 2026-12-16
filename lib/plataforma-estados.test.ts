import { describe, it, expect } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { ESTADOS_DE_ACCESO, dondeDeEstado, estadoDelNegocio, type DatosParaElEstado } from "./plataforma-estados"

const AHORA = new Date("2026-12-16T15:00:00.000Z")
const DIA = 24 * 60 * 60 * 1000
const en = (dias: number) => new Date(AHORA.getTime() + dias * DIA)

const sinCodigos: DatosParaElEstado["codigosCanjeados"] = []

describe("estadoDelNegocio", () => {
  it("una suscripción activa vigente manda sobre todo lo demás", () => {
    const estado = estadoDelNegocio(
      { pruebaTerminaEl: en(3), suscripcion: { estado: "activa", periodoHasta: en(10) }, codigosCanjeados: [{ meses: 3, canjeadoEn: en(-1) }] },
      AHORA
    )
    expect(estado).toEqual({ tipo: "activa", hasta: en(10).toISOString(), meses: null })
  })

  it("una activa que ya venció no cuenta: queda lo que siga (aquí, sin acceso)", () => {
    const estado = estadoDelNegocio(
      { pruebaTerminaEl: en(-5), suscripcion: { estado: "activa", periodoHasta: en(-1) }, codigosCanjeados: sinCodigos },
      AHORA
    )
    expect(estado.tipo).toBe("sin-acceso")
  })

  it("pago fallido y cancelada vigente, en ese orden de importancia", () => {
    expect(estadoDelNegocio({ pruebaTerminaEl: en(-5), suscripcion: { estado: "pago-fallido", periodoHasta: en(-1) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("pago-fallido")
    expect(estadoDelNegocio({ pruebaTerminaEl: en(-5), suscripcion: { estado: "cancelada", periodoHasta: en(4) }, codigosCanjeados: sinCodigos }, AHORA)).toEqual({
      tipo: "cancelada",
      hasta: en(4).toISOString(),
      meses: null,
    })
    expect(estadoDelNegocio({ pruebaTerminaEl: en(-5), suscripcion: { estado: "cancelada", periodoHasta: en(-4) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })

  it("la prueba vigente es 'prueba'; con un código canjeado, 'codigo' con sus meses", () => {
    expect(estadoDelNegocio({ pruebaTerminaEl: en(2), suscripcion: null, codigosCanjeados: sinCodigos }, AHORA)).toEqual({ tipo: "prueba", hasta: en(2).toISOString(), meses: null })
    expect(estadoDelNegocio({ pruebaTerminaEl: en(300), suscripcion: null, codigosCanjeados: [{ meses: 12, canjeadoEn: en(-1) }] }, AHORA)).toEqual({
      tipo: "codigo",
      hasta: en(300).toISOString(),
      meses: 12,
    })
  })

  it("la prueba que termina justo ahora ya no vale", () => {
    expect(estadoDelNegocio({ pruebaTerminaEl: AHORA, suscripcion: null, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })

  it("un estado de suscripción que no conoce no da nada (falla cerrado)", () => {
    expect(estadoDelNegocio({ pruebaTerminaEl: en(-1), suscripcion: { estado: "rara", periodoHasta: en(9) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })
})

describe("dondeDeEstado: el filtro de la base coincide con el clasificador", () => {
  it("cada negocio cae en exactamente un estado, el mismo que dice estadoDelNegocio", async () => {
    const base = crearBaseFalsa()
    const casos: { id: string; prueba: Date; suscripcion?: { estado: string; periodoHasta: Date | null }; codigo?: boolean }[] = [
      { id: "prueba", prueba: en(2) },
      { id: "codigo", prueba: en(100), codigo: true },
      { id: "codigo-vencido", prueba: en(-1), codigo: true },
      { id: "activa", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: en(5) } },
      { id: "activa-sin-fecha", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: null } },
      { id: "activa-vencida", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: en(-1) } },
      { id: "activa-y-prueba", prueba: en(4), suscripcion: { estado: "activa", periodoHasta: en(5) }, codigo: true },
      { id: "fallido", prueba: en(-9), suscripcion: { estado: "pago-fallido", periodoHasta: en(-2) } },
      { id: "fallido-con-prueba", prueba: en(4), suscripcion: { estado: "pago-fallido", periodoHasta: null } },
      { id: "cancelada", prueba: en(-9), suscripcion: { estado: "cancelada", periodoHasta: en(5) } },
      { id: "cancelada-vencida", prueba: en(-9), suscripcion: { estado: "cancelada", periodoHasta: en(-5) } },
      { id: "cancelada-con-prueba", prueba: en(4), suscripcion: { estado: "cancelada", periodoHasta: en(-5) } },
      { id: "nada", prueba: en(-9) },
    ]
    base.reiniciar({
      user: casos.map((c) => ({ id: `u-${c.id}`, name: c.id, email: `${c.id}@x.cl` })),
      business: casos.map((c) => ({ id: c.id, name: c.id, slug: c.id, userId: `u-${c.id}`, pruebaTerminaEl: c.prueba, codigoInvitacion: `i-${c.id}` })),
      suscripcion: casos
        .filter((c) => c.suscripcion)
        .map((c) => ({ id: `s-${c.id}`, businessId: c.id, proveedor: "mercadopago", plan: "equipo", personas: 2, ...c.suscripcion })),
      codigoPromocional: casos
        .filter((c) => c.codigo)
        .map((c) => ({ id: `k-${c.id}`, codigo: `ELI-${c.id.toUpperCase()}-3M-ABCD`, etiqueta: c.id, meses: 3, venceCanjeEn: en(1), creadoPorEmail: "a@x.cl", canjeadoPorId: c.id, canjeadoEn: en(-1) })),
    })

    const negocios = await base.prisma.business.findMany({
      select: {
        id: true,
        pruebaTerminaEl: true,
        suscripcion: { select: { estado: true, periodoHasta: true } },
        codigosCanjeados: { select: { meses: true, canjeadoEn: true } },
      },
    })
    expect(negocios).toHaveLength(casos.length)

    for (const estado of ESTADOS_DE_ACCESO) {
      const enBase = (await base.prisma.business.findMany({ where: dondeDeEstado(estado, AHORA), select: { id: true } })).map((n) => n.id).sort()
      const enCodigo = negocios.filter((n) => estadoDelNegocio(n as unknown as DatosParaElEstado, AHORA).tipo === estado).map((n) => n.id).sort()
      expect(enBase, estado).toEqual(enCodigo)
    }
    // Y todos caen en alguno: la suma de los seis es el total.
    let suma = 0
    for (const estado of ESTADOS_DE_ACCESO) suma += await base.prisma.business.count({ where: dondeDeEstado(estado, AHORA) })
    expect(suma).toBe(casos.length)
  })
})
