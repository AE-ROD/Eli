import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { pedido } from "@/pruebas/datos"
import {
  MENSAJE_CODIGO_NO_VALE,
  MENSAJE_CON_SEDES,
  MENSAJE_YA_TIENE_PLAN_PAGADO,
  MENSAJE_YA_USO_UN_CODIGO,
} from "@/lib/codigos-promocionales"
import { NEGOCIO, OTRO_NEGOCIO, sede, sesionesDeSedes } from "../../configuracion/sedes/_pruebas"

/**
 * Casos de uso del canje de códigos promocionales, contados como los vive la
 * dueña (docs/casos-de-uso-cobro.md, "Códigos y acceso"). Base falsa: ninguna
 * escritura toca una base real.
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const mockVerificarLimite = vi.fn(async (..._args: unknown[]) => ({ permitido: true, restantes: 10 }))
vi.mock("@/lib/rate-limit", async (original) => ({
  ...(await original<typeof import("@/lib/rate-limit")>()),
  verificarLimite: (...args: unknown[]) => mockVerificarLimite(...args),
}))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const URL = "http://localhost/api/cuenta/codigo"
const AHORA = new Date("2026-12-16T15:00:00.000Z")
const DIA = 24 * 60 * 60 * 1000

const sesiones = {
  dueña: sesionesDeSedes.dueña,
  dueñaAjena: sesionesDeSedes.dueñaAjena,
  encargado: sesionesDeSedes.encargado,
  profesional: sesionesDeSedes.profesional,
}

async function canjear(sesion: unknown, cuerpo: unknown) {
  const { POST } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return POST(pedido(URL, cuerpo))
}

const negocios = (extra: Record<string, unknown> = {}, extraAjeno: Record<string, unknown> = {}) => [
  {
    id: NEGOCIO, name: "Salón Uno", slug: "salon-uno", userId: "u-duena", plan: "equipo",
    createdAt: new Date(AHORA.getTime() - 3 * DIA), pruebaTerminaEl: new Date(AHORA.getTime() + 4 * DIA), ...extra,
  },
  {
    id: OTRO_NEGOCIO, name: "Salón Dos", slug: "salon-dos", userId: "u-otro", plan: "equipo",
    createdAt: new Date(AHORA.getTime() - 3 * DIA), pruebaTerminaEl: new Date(AHORA.getTime() + 4 * DIA), ...extraAjeno,
  },
]

const codigo = (texto: string, meses: number, extra: Record<string, unknown> = {}) => ({
  id: `c-${texto}`, codigo: texto, etiqueta: "Barbería López", plan: "equipo", meses,
  venceCanjeEn: new Date(AHORA.getTime() + 5 * DIA), creadoPorEmail: "admin@eli.test", ...extra,
})

const COD12 = "ELI-BARBERIALOPEZ-12M-7K3Q"
const negocioDe = (id = NEGOCIO) => base.buscar("business", { id })[0]
const codigoDe = (texto: string) => base.buscar("codigoPromocional", { codigo: texto })[0]

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  mockVerificarLimite.mockResolvedValue({ permitido: true, restantes: 10 })
  base.reiniciar({
    user: [{ id: "u-duena", name: "Ana", email: "a@x.test" }, { id: "u-otro", name: "Otro", email: "o@x.test" }],
    business: negocios(),
    codigoPromocional: [codigo(COD12, 12)],
  })
})

afterEach(() => vi.useRealTimers())

describe("(i) una dueña en prueba canjea un código de 12 meses", () => {
  it("queda en Equipo con acceso por 12 meses desde hoy y el código queda gastado", async () => {
    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ plan: "equipo", meses: 12, hasta: "2027-12-16T15:00:00.000Z" })
    expect(negocioDe().plan).toBe("equipo")
    expect((negocioDe().pruebaTerminaEl as Date).toISOString()).toBe("2027-12-16T15:00:00.000Z")
    expect(codigoDe(COD12).canjeadoPorId).toBe(NEGOCIO)
    expect(codigoDe(COD12).canjeadoEn).toEqual(AHORA)
  })

  it("lo escrito a mano vale: minúsculas, espacios, barras y guiones bajos", async () => {
    const res = await canjear(sesiones.dueña, { codigo: "  eli/barberialopez_12m-7k 3q " })

    expect(res.status).toBe(200)
    expect(codigoDe(COD12).canjeadoPorId).toBe(NEGOCIO)
  })

  it("los meses salen de la columna, nunca del texto del código", async () => {
    base.reiniciar({ business: negocios(), codigoPromocional: [codigo("ELI-ENGANO-12M-AAAA", 3)] })

    const res = await canjear(sesiones.dueña, { codigo: "ELI-ENGANO-12M-AAAA" })

    expect((await res.json()).meses).toBe(3)
    expect((negocioDe().pruebaTerminaEl as Date).toISOString()).toBe("2027-03-16T15:00:00.000Z")
  })

  it("un 31 que no existe cae en el último día del mes de destino", async () => {
    vi.setSystemTime(new Date("2026-08-31T12:00:00.000Z"))
    base.reiniciar({ business: negocios({ pruebaTerminaEl: new Date("2026-09-01T00:00:00.000Z") }), codigoPromocional: [codigo(COD12, 6, { venceCanjeEn: new Date("2026-09-05T00:00:00.000Z") })] })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect((await res.json()).hasta).toBe("2027-02-28T12:00:00.000Z")
  })

  it("si ya tenía más prueba que lo que da el código, no se le quita", async () => {
    const largo = new Date(AHORA.getTime() + 400 * DIA)
    base.reiniciar({ business: negocios({ pruebaTerminaEl: largo }), codigoPromocional: [codigo(COD12, 1)] })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect((await res.json()).hasta).toBe(largo.toISOString())
    expect(negocioDe().pruebaTerminaEl).toEqual(largo)
  })

  it("un Independiente sin sedes pasa directo a Equipo", async () => {
    base.reiniciar({ business: negocios({ plan: "independiente" }), codigoPromocional: [codigo(COD12, 12)] })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(200)
    expect(negocioDe().plan).toBe("equipo")
  })

  it("el negocio sale de la sesión: un businessId en el cuerpo no cambia nada", async () => {
    const res = await canjear(sesiones.dueña, { codigo: COD12, businessId: OTRO_NEGOCIO })

    expect(res.status).toBe(200)
    expect(codigoDe(COD12).canjeadoPorId).toBe(NEGOCIO)
    expect(negocioDe(OTRO_NEGOCIO).pruebaTerminaEl).toEqual(new Date(AHORA.getTime() + 4 * DIA))
  })

  it("un reintento tras el éxito responde lo mismo y no gasta otro código", async () => {
    base.reiniciar({ business: negocios(), codigoPromocional: [codigo(COD12, 12), codigo("ELI-OTRO-1M-BBBB", 1)] })

    const primero = await (await canjear(sesiones.dueña, { codigo: COD12 })).json()
    const segundo = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(segundo.status).toBe(200)
    expect(await segundo.json()).toEqual(primero)
    expect(codigoDe("ELI-OTRO-1M-BBBB").canjeadoPorId).toBeNull()
  })
})

describe("(ii) un código sirve una sola vez", () => {
  it("el segundo canje, de otro negocio, se rechaza y no cambia nada", async () => {
    await canjear(sesiones.dueña, { codigo: COD12 })
    const antes = base.volcado()

    const res = await canjear(sesiones.dueñaAjena, { codigo: COD12 })

    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(MENSAJE_CODIGO_NO_VALE)
    expect(base.volcado()).toEqual(antes)
  })
})

describe("(iii) vencido, anulado, inexistente o ya usado: el MISMO mensaje", () => {
  it.each([
    ["vencido", { venceCanjeEn: new Date(AHORA.getTime() - 1000) }],
    ["vence justo ahora", { venceCanjeEn: AHORA }],
    ["anulado", { anuladoEn: AHORA, anuladoPorEmail: "admin@eli.test" }],
    ["ya canjeado por otro", { canjeadoPorId: OTRO_NEGOCIO, canjeadoEn: AHORA }],
  ])("%s", async (_caso, extra) => {
    base.reiniciar({ business: negocios(), codigoPromocional: [codigo(COD12, 12, extra)] })
    const antes = base.volcado()

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(MENSAJE_CODIGO_NO_VALE)
    expect(base.volcado()).toEqual(antes)
  })

  it("un código que no existe dice exactamente lo mismo", async () => {
    const res = await canjear(sesiones.dueña, { codigo: "ELI-NADA-12M-ZZZZ" })

    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(MENSAJE_CODIGO_NO_VALE)
  })

  it.each([["vacío", { codigo: "   " }], ["sin código", {}], ["no es texto", { codigo: 123 }]])("%s no toca nada", async (_caso, cuerpo) => {
    const antes = base.volcado()

    const res = await canjear(sesiones.dueña, cuerpo)

    expect(res.status).toBe(400)
    expect(base.volcado()).toEqual(antes)
  })

  it("un texto larguísimo ni se busca", async () => {
    const res = await canjear(sesiones.dueña, { codigo: "A".repeat(500) })

    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(MENSAJE_CODIGO_NO_VALE)
  })
})

describe("(iv) dos canjes del mismo código a la vez: sólo uno gana", () => {
  it("de dos negocios distintos", async () => {
    const [a, b] = await Promise.all([
      canjear(sesiones.dueña, { codigo: COD12 }),
      canjear(sesiones.dueñaAjena, { codigo: COD12 }),
    ])

    expect([a.status, b.status].sort()).toEqual([200, 400])
    const ganador = a.status === 200 ? NEGOCIO : OTRO_NEGOCIO
    expect(codigoDe(COD12).canjeadoPorId).toBe(ganador)
    const perdedor = ganador === NEGOCIO ? OTRO_NEGOCIO : NEGOCIO
    expect(negocioDe(perdedor).pruebaTerminaEl).toEqual(new Date(AHORA.getTime() + 4 * DIA))
  })

  it("el mismo negocio con dos pedidos a la vez gasta un solo código", async () => {
    base.reiniciar({ business: negocios(), codigoPromocional: [codigo(COD12, 12), codigo("ELI-OTRO-1M-BBBB", 1)] })

    const [a, b] = await Promise.all([canjear(sesiones.dueña, { codigo: COD12 }), canjear(sesiones.dueña, { codigo: COD12 })])

    expect([a.status, b.status]).toEqual([200, 200])
    expect(base.buscar("codigoPromocional", { canjeadoPorId: NEGOCIO })).toHaveLength(1)
  })
})

describe("(v) un negocio, un código", () => {
  it("el que ya canjeó otro no puede canjear un segundo", async () => {
    base.reiniciar({
      business: negocios(),
      codigoPromocional: [
        codigo("ELI-VIEJO-1M-AAAA", 1, { canjeadoPorId: NEGOCIO, canjeadoEn: new Date(AHORA.getTime() - 60 * DIA) }),
        codigo(COD12, 12),
      ],
    })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(MENSAJE_YA_USO_UN_CODIGO)
    expect(codigoDe(COD12).canjeadoPorId).toBeNull()
  })
})

describe("(vi) un negocio con suscripción activa no necesita el código", () => {
  it.each(["activa", "pago-fallido"])("con la suscripción %s se rechaza y el código sigue disponible", async (estado) => {
    base.reiniciar({
      business: negocios(),
      suscripcion: [{ id: "s1", businessId: NEGOCIO, estado, proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: new Date(AHORA.getTime() + 20 * DIA) }],
      codigoPromocional: [codigo(COD12, 12)],
    })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(MENSAJE_YA_TIENE_PLAN_PAGADO)
    expect(codigoDe(COD12).canjeadoPorId).toBeNull()
  })

  it("una 'activa' vencida hace más que el margen de la renovación (el cobro nunca llegó) ya no frena el canje", async () => {
    base.reiniciar({
      business: negocios(),
      suscripcion: [{ id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: new Date(AHORA.getTime() - 10 * DIA) }],
      codigoPromocional: [codigo(COD12, 12)],
    })

    expect((await canjear(sesiones.dueña, { codigo: COD12 })).status).toBe(200)
  })

  it("con la suscripción ya cancelada sí puede (ya no se cobra)", async () => {
    base.reiniciar({
      business: negocios(),
      suscripcion: [{ id: "s1", businessId: NEGOCIO, estado: "cancelada", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: new Date(AHORA.getTime() + 2 * DIA) }],
      codigoPromocional: [codigo(COD12, 12)],
    })

    expect((await canjear(sesiones.dueña, { codigo: COD12 })).status).toBe(200)
  })
})

describe("(vii) un Independiente con sedes primero elige la sede en Configuración", () => {
  it("se rechaza con la instrucción y no se gasta el código ni se toca el plan", async () => {
    base.reiniciar({
      business: negocios({ plan: "independiente" }),
      sede: [sede("a", NEGOCIO, "Centro"), sede("b", NEGOCIO, "Providencia")],
      codigoPromocional: [codigo(COD12, 12)],
    })

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(MENSAJE_CON_SEDES)
    expect(codigoDe(COD12).canjeadoPorId).toBeNull()
    expect(negocioDe().plan).toBe("independiente")
  })

  it("las sedes ya desactivadas no estorban", async () => {
    base.reiniciar({
      business: negocios({ plan: "independiente" }),
      sede: [sede("a", NEGOCIO, "Centro", { activo: false })],
      codigoPromocional: [codigo(COD12, 12)],
    })

    expect((await canjear(sesiones.dueña, { codigo: COD12 })).status).toBe(200)
  })

  it("las sedes de OTRO negocio no cuentan", async () => {
    base.reiniciar({
      business: negocios({ plan: "independiente" }),
      sede: [sede("x", OTRO_NEGOCIO, "Centro")],
      codigoPromocional: [codigo(COD12, 12)],
    })

    expect((await canjear(sesiones.dueña, { codigo: COD12 })).status).toBe(200)
  })
})

describe("(viii) sólo la dueña canjea", () => {
  it.each([
    ["el encargado", sesiones.encargado],
    ["una profesional", sesiones.profesional],
    ["nadie con sesión", null],
  ])("%s: 401 y no se toca nada", async (_quien, sesion) => {
    const antes = base.volcado()

    const res = await canjear(sesion, { codigo: COD12 })

    expect(res.status).toBe(401)
    expect(base.volcado()).toEqual(antes)
    expect(mockVerificarLimite).not.toHaveBeenCalled()
  })
})

describe("límite de intentos", () => {
  it("se cuenta por IP y por negocio, y al pasarse no gasta el código", async () => {
    mockVerificarLimite.mockResolvedValue({ permitido: false, restantes: 0 })
    const antes = base.volcado()

    const res = await canjear(sesiones.dueña, { codigo: COD12 })

    expect(res.status).toBe(429)
    expect(mockVerificarLimite).toHaveBeenCalledWith("canjeDeCodigo", `negocio:${NEGOCIO}`)
    expect(mockVerificarLimite).toHaveBeenCalledWith("canjeDeCodigoPorIp", expect.any(String))
    expect(base.volcado()).toEqual(antes)
  })

  it("basta con que uno de los dos balde se pase", async () => {
    mockVerificarLimite.mockImplementation(async (tipo: unknown) => ({ permitido: tipo !== "canjeDeCodigo", restantes: 1 }))

    expect((await canjear(sesiones.dueña, { codigo: COD12 })).status).toBe(429)
    expect(codigoDe(COD12).canjeadoPorId).toBeNull()
  })
})
