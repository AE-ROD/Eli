import { describe, it, expect } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { ESTADOS_DE_ACCESO, dondeDeEstado, estadoDelNegocio, type DatosParaElEstado } from "./plataforma-estados"
import { DIAS_DE_GRACIA_INICIAL, accesoDelNegocio } from "./acceso"

const AHORA = new Date("2026-12-16T15:00:00.000Z")
const DIA = 24 * 60 * 60 * 1000
const en = (dias: number) => new Date(AHORA.getTime() + dias * DIA)
/** Un negocio creado hace dos meses. */
const CREADO = en(-60)

const sinCodigos: DatosParaElEstado["codigosCanjeados"] = []

describe("estadoDelNegocio", () => {
  it("una suscripción activa vigente manda sobre todo lo demás", () => {
    const estado = estadoDelNegocio(
      { createdAt: CREADO, pruebaTerminaEl: en(3), suscripcion: { estado: "activa", periodoHasta: en(10) }, codigosCanjeados: [{ meses: 3, canjeadoEn: en(-1) }] },
      AHORA
    )
    expect(estado).toEqual({ tipo: "activa", hasta: en(10).toISOString(), meses: null })
  })

  it("una activa que ya venció, pasado el margen de la renovación, no cuenta: queda lo que siga (aquí, sin acceso)", () => {
    const estado = estadoDelNegocio(
      { createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "activa", periodoHasta: en(-4) }, codigosCanjeados: sinCodigos },
      AHORA
    )
    expect(estado.tipo).toBe("sin-acceso")
  })

  it("una activa recién pasada su fecha sigue activa mientras llega el cobro (el margen de lib/acceso)", () => {
    const estado = estadoDelNegocio(
      { createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "activa", periodoHasta: en(-1) }, codigosCanjeados: sinCodigos },
      AHORA
    )
    expect(estado).toEqual({ tipo: "activa", hasta: en(-1).toISOString(), meses: null })
  })

  it("una activa sin fecha no da acceso, como en lib/acceso", () => {
    expect(
      estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "activa", periodoHasta: null }, codigosCanjeados: sinCodigos }, AHORA).tipo
    ).toBe("sin-acceso")
  })

  it("el pago fallido muestra hasta cuándo dura su gracia, y pasados los 7 días ya no da acceso", () => {
    expect(
      estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "pago-fallido", periodoHasta: en(-2) }, codigosCanjeados: sinCodigos }, AHORA)
    ).toEqual({ tipo: "pago-fallido", hasta: en(5).toISOString(), meses: null })
    expect(
      estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "pago-fallido", periodoHasta: en(-8) }, codigosCanjeados: sinCodigos }, AHORA).tipo
    ).toBe("sin-acceso")
  })

  it("la gracia inicial: un negocio de antes de encender el cobro no aparece 'sin acceso'", () => {
    const cobroDesde = en(-10)
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-50), suscripcion: null, codigosCanjeados: sinCodigos }, AHORA, cobroDesde)).toEqual({
      tipo: "gracia-inicial",
      hasta: new Date(cobroDesde.getTime() + DIAS_DE_GRACIA_INICIAL * DIA).toISOString(),
      meses: null,
    })
    // Sin cobro encendido no hay gracia.
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-50), suscripcion: null, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
    // Creado después de encender el cobro: sin gracia.
    expect(estadoDelNegocio({ createdAt: en(-5), pruebaTerminaEl: en(-1), suscripcion: null, codigosCanjeados: sinCodigos }, AHORA, cobroDesde).tipo).toBe("sin-acceso")
  })

  it("pago fallido y cancelada vigente, en ese orden de importancia", () => {
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "pago-fallido", periodoHasta: en(-1) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("pago-fallido")
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "cancelada", periodoHasta: en(4) }, codigosCanjeados: sinCodigos }, AHORA)).toEqual({
      tipo: "cancelada",
      hasta: en(4).toISOString(),
      meses: null,
    })
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-5), suscripcion: { estado: "cancelada", periodoHasta: en(-4) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })

  it("la prueba vigente es 'prueba'; con un código canjeado, 'codigo' con sus meses", () => {
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(2), suscripcion: null, codigosCanjeados: sinCodigos }, AHORA)).toEqual({ tipo: "prueba", hasta: en(2).toISOString(), meses: null })
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(300), suscripcion: null, codigosCanjeados: [{ meses: 12, canjeadoEn: en(-1) }] }, AHORA)).toEqual({
      tipo: "codigo",
      hasta: en(300).toISOString(),
      meses: 12,
    })
  })

  it("la prueba que termina justo ahora ya no vale", () => {
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: AHORA, suscripcion: null, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })

  it("un estado de suscripción que no conoce no da nada (falla cerrado)", () => {
    expect(estadoDelNegocio({ createdAt: CREADO, pruebaTerminaEl: en(-1), suscripcion: { estado: "rara", periodoHasta: en(9) }, codigosCanjeados: sinCodigos }, AHORA).tipo).toBe("sin-acceso")
  })
})

type Caso = { id: string; prueba: Date; creado?: Date; suscripcion?: { estado: string; periodoHasta: Date | null }; codigo?: boolean }

/** El cobro se encendió hace 10 días: los negocios creados antes tienen gracia inicial hasta dentro de 20. */
const COBRO_DESDE = en(-10)

const CASOS: Caso[] = [
  { id: "prueba", prueba: en(2), creado: en(-5) },
  { id: "codigo", prueba: en(100), codigo: true },
  { id: "codigo-vencido", prueba: en(-1), codigo: true, creado: en(-5) },
  { id: "activa", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: en(5) } },
  { id: "activa-sin-fecha", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: null }, creado: en(-9) },
  { id: "activa-en-el-margen", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: en(-1) }, creado: en(-9) },
  { id: "activa-vencida", prueba: en(-9), suscripcion: { estado: "activa", periodoHasta: en(-4) }, creado: en(-9) },
  { id: "activa-y-prueba", prueba: en(4), suscripcion: { estado: "activa", periodoHasta: en(5) }, codigo: true },
  { id: "fallido", prueba: en(-9), suscripcion: { estado: "pago-fallido", periodoHasta: en(-2) } },
  { id: "fallido-vencido", prueba: en(-9), suscripcion: { estado: "pago-fallido", periodoHasta: en(-8) }, creado: en(-9) },
  { id: "fallido-con-prueba", prueba: en(4), suscripcion: { estado: "pago-fallido", periodoHasta: null }, creado: en(-3) },
  { id: "cancelada", prueba: en(-9), suscripcion: { estado: "cancelada", periodoHasta: en(5) } },
  { id: "cancelada-vencida", prueba: en(-9), suscripcion: { estado: "cancelada", periodoHasta: en(-5) }, creado: en(-9) },
  { id: "cancelada-con-prueba", prueba: en(4), suscripcion: { estado: "cancelada", periodoHasta: en(-5) }, creado: en(-3) },
  { id: "nada", prueba: en(-9), creado: en(-9) },
  // Creados antes de encender el cobro (`CREADO`, hace 60 días): con el cobro encendido, gracia inicial.
  { id: "viejo-sin-nada", prueba: en(-53) },
  { id: "viejo-con-codigo-largo", prueba: en(200), codigo: true },
  { id: "viejo-con-prueba-corta", prueba: en(3) },
  { id: "viejo-activa-vencida", prueba: en(-53), suscripcion: { estado: "activa", periodoHasta: en(-5) } },
  { id: "rara", prueba: en(-9), suscripcion: { estado: "rara", periodoHasta: en(9) }, creado: en(-9) },
]

function sembrar(casos: Caso[]) {
  const base = crearBaseFalsa()
  base.reiniciar({
    user: casos.map((c) => ({ id: `u-${c.id}`, name: c.id, email: `${c.id}@x.cl` })),
    business: casos.map((c) => ({
      id: c.id,
      name: c.id,
      slug: c.id,
      userId: `u-${c.id}`,
      pruebaTerminaEl: c.prueba,
      createdAt: c.creado ?? CREADO,
      codigoInvitacion: `i-${c.id}`,
    })),
    suscripcion: casos
      .filter((c) => c.suscripcion)
      .map((c) => ({ id: `s-${c.id}`, businessId: c.id, proveedor: "mercadopago", plan: "equipo", personas: 2, ...c.suscripcion })),
    codigoPromocional: casos
      .filter((c) => c.codigo)
      .map((c) => ({ id: `k-${c.id}`, codigo: `ELI-${c.id.toUpperCase()}-3M-ABCD`, etiqueta: c.id, meses: 3, venceCanjeEn: en(1), creadoPorEmail: "a@x.cl", canjeadoPorId: c.id, canjeadoEn: en(-1) })),
  })
  return base
}

async function leerNegocios(base: ReturnType<typeof crearBaseFalsa>) {
  return base.prisma.business.findMany({
    select: {
      id: true,
      pruebaTerminaEl: true,
      createdAt: true,
      suscripcion: { select: { estado: true, periodoHasta: true } },
      codigosCanjeados: { select: { meses: true, canjeadoEn: true } },
    },
  }) as unknown as Promise<Array<DatosParaElEstado & { id: string }>>
}

describe("dondeDeEstado: el filtro de la base coincide con el clasificador", () => {
  it.each([
    ["con el cobro apagado", null],
    ["con el cobro encendido (gracia inicial vigente)", COBRO_DESDE],
  ])("%s: cada negocio cae en exactamente un estado, el mismo que dice estadoDelNegocio", async (_caso, cobroDesde) => {
    const base = sembrar(CASOS)
    const negocios = await leerNegocios(base)
    expect(negocios).toHaveLength(CASOS.length)

    for (const estado of ESTADOS_DE_ACCESO) {
      const enBase = (await base.prisma.business.findMany({ where: dondeDeEstado(estado, AHORA, cobroDesde), select: { id: true } }))
        .map((n) => n.id)
        .sort()
      const enCodigo = negocios.filter((n) => estadoDelNegocio(n, AHORA, cobroDesde).tipo === estado).map((n) => n.id).sort()
      expect(enBase, estado).toEqual(enCodigo)
    }
    // Y todos caen en alguno: la suma de los siete es el total.
    let suma = 0
    for (const estado of ESTADOS_DE_ACCESO) suma += await base.prisma.business.count({ where: dondeDeEstado(estado, AHORA, cobroDesde) })
    expect(suma).toBe(CASOS.length)
  })
})

describe("estadoDelNegocio y accesoDelNegocio clasifican igual los mismos negocios", () => {
  /** Lo que da acceso en `lib/acceso` y cómo se llama acá, cuando no hay una suscripción que mande. */
  const NOMBRE_SIN_SUSCRIPCION: Record<string, string> = { prueba: "prueba", codigo: "codigo", "gracia-inicial": "gracia-inicial" }

  it.each([
    ["el cobro encendido hace 10 días (con gracia inicial)", COBRO_DESDE],
    ["el cobro encendido hace 60 días (gracia vencida)", en(-61)],
    ["el cobro por encenderse (fecha futura)", en(5)],
  ])("con %s: sin acceso en un lado es sin-acceso en el otro, y la prueba, el código y la gracia coinciden con su fecha", async (_caso, cobroDesde) => {
    const negocios = await leerNegocios(sembrar(CASOS))

    for (const negocio of negocios) {
      const estado = estadoDelNegocio(negocio, AHORA, cobroDesde)
      const acceso = accesoDelNegocio({
        pruebaTerminaEl: negocio.pruebaTerminaEl,
        suscripcion: negocio.suscripcion,
        creadoEl: negocio.createdAt,
        ahora: AHORA,
        cobroDesde,
        codigoCanjeado: negocio.codigosCanjeados.length > 0,
      })
      expect(estado.tipo !== "sin-acceso", negocio.id).toBe(acceso.tiene)
      if (acceso.tiene && NOMBRE_SIN_SUSCRIPCION[acceso.motivo] && !["activa", "pago-fallido", "cancelada"].includes(estado.tipo)) {
        expect(estado.tipo, negocio.id).toBe(NOMBRE_SIN_SUSCRIPCION[acceso.motivo])
        expect(estado.hasta, negocio.id).toBe(acceso.hasta?.toISOString())
      }
      if (acceso.motivo === "gracia-de-pago") {
        expect(estado, negocio.id).toMatchObject({ tipo: "pago-fallido", hasta: acceso.hasta?.toISOString() })
      }
    }
  })
})
