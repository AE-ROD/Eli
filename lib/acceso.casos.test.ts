import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { canjearCodigo } from "@/lib/codigos-promocionales"

/**
 * Casos de uso del acceso (docs/casos-de-uso-cobro.md, "Códigos y acceso"):
 * del dato en la base a lo que pasa en la puerta de la API. Se arma el camino
 * real —`leerAcceso` sobre la base falsa, la marca `sinAcceso` del token y
 * `proxy.ts`— sin repetir las cuentas de `lib/acceso.test.ts`.
 */

const mockGetToken = vi.fn()
vi.mock("next-auth/jwt", () => ({ getToken: (...args: unknown[]) => mockGetToken(...args) }))

vi.mock("@/lib/rate-limit", () => ({
  obtenerIp: () => "127.0.0.1",
  verificarLimite: async () => ({ permitido: true, restantes: 100 }),
}))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const DIA = 24 * 60 * 60 * 1000
const COBRO = new Date("2027-01-10T00:00:00.000Z")
const mas = (fecha: Date, dias: number) => new Date(fecha.getTime() + dias * DIA)
const NEGOCIO = "n-1"

const pedidoFalso = (pathname: string, method: string): NextRequest =>
  ({
    method,
    url: `http://localhost${pathname}`,
    nextUrl: { pathname },
    headers: new Headers(),
    cookies: { getAll: () => [] },
  }) as unknown as NextRequest

/** Un negocio nuevo (creado después de encender el cobro) con su prueba y, si se pide, suscripción. */
const negocio = (pruebaTerminaEl: Date, extra: Record<string, unknown> = {}) => ({
  id: NEGOCIO, name: "Salón", slug: "salon", userId: "u-1", plan: "equipo", createdAt: mas(COBRO, 1), pruebaTerminaEl, ...extra,
})

/** Lo que haría `lib/auth.ts` al revalidar, y lo que haría `proxy.ts` con ese token. */
async function intentar(metodo: string, ruta: string, ahora: Date) {
  vi.setSystemTime(ahora)
  const { negocioSinAcceso } = await import("@/lib/acceso-servidor")
  const sinAcceso = await negocioSinAcceso(NEGOCIO, ahora)
  mockGetToken.mockResolvedValue({ id: "u-1", businessId: NEGOCIO, ...(sinAcceso ? { sinAcceso: true } : {}) })
  const { default: proxy } = await import("../proxy")
  return proxy(pedidoFalso(ruta, metodo))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  base.reiniciar({ user: [{ id: "u-1", name: "Ana", email: "a@x.test" }] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe("(ix) con el cobro apagado nadie queda sin acceso, nunca", () => {
  it.each([undefined, "", "mañana", "2027-99-99"])("COBRO_ACTIVO_DESDE=%j: todo se puede escribir aunque la prueba terminara hace años", async (valor) => {
    vi.stubEnv("COBRO_ACTIVO_DESDE", valor as string)
    base.reiniciar({ user: [{ id: "u-1", name: "Ana", email: "a@x.test" }], business: [negocio(mas(COBRO, -900), { createdAt: mas(COBRO, -1000) })] })

    for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = await intentar(metodo, "/api/citas", mas(COBRO, 2000))
      expect(res.status).toBe(200)
    }
    expect(base.prisma.business.findUnique).not.toHaveBeenCalled()
  })
})

describe("(x) con el cobro encendido", () => {
  beforeEach(() => vi.stubEnv("COBRO_ACTIVO_DESDE", COBRO.toISOString()))

  it("prueba vencida sin plan: escribir da 402, leer da 200", async () => {
    base.reiniciar({ user: [{ id: "u-1", name: "Ana", email: "a@x.test" }], business: [negocio(mas(COBRO, 8))] })
    const despues = mas(COBRO, 9)

    const escribir = await intentar("POST", "/api/citas", despues)
    const leer = await intentar("GET", "/api/citas", despues)

    expect(escribir.status).toBe(402)
    expect((await escribir.json()).codigo).toBe("sin-acceso")
    expect(leer.status).toBe(200)
  })

  it("con la prueba vigente se escribe normal", async () => {
    base.reiniciar({ user: [{ id: "u-1", name: "Ana", email: "a@x.test" }], business: [negocio(mas(COBRO, 8))] })

    expect((await intentar("POST", "/api/citas", mas(COBRO, 7))).status).toBe(200)
  })

  it("sin acceso igual puede canjear un código, pagar y escribir a soporte", async () => {
    base.reiniciar({ user: [{ id: "u-1", name: "Ana", email: "a@x.test" }], business: [negocio(mas(COBRO, 8))] })
    const despues = mas(COBRO, 20)

    for (const ruta of ["/api/cuenta/codigo", "/api/suscripcion/iniciar", "/api/soporte"]) {
      expect((await intentar("POST", ruta, despues)).status).toBe(200)
    }
  })

  describe("pago fallido", () => {
    const fin = mas(COBRO, 30)
    const conPagoFallido = () =>
      base.reiniciar({
        user: [{ id: "u-1", name: "Ana", email: "a@x.test" }],
        business: [negocio(mas(COBRO, 8))],
        suscripcion: [{ id: "s", businessId: NEGOCIO, estado: "pago-fallido", proveedor: "mercadopago", plan: "equipo", personas: 3, periodoHasta: fin }],
      })

    it("dentro de los 7 días de gracia tiene acceso", async () => {
      conPagoFallido()
      expect((await intentar("POST", "/api/citas", mas(fin, 6))).status).toBe(200)
    })

    it("pasados los 7 días no", async () => {
      conPagoFallido()
      expect((await intentar("POST", "/api/citas", mas(fin, 7))).status).toBe(402)
      expect((await intentar("GET", "/api/citas", mas(fin, 7))).status).toBe(200)
    })
  })

  describe("negocio que ya existía al encender el cobro", () => {
    const antiguo = () =>
      base.reiniciar({
        user: [{ id: "u-1", name: "Ana", email: "a@x.test" }],
        business: [negocio(mas(COBRO, -150), { createdAt: mas(COBRO, -160) })],
      })

    it("tiene 30 días de gracia desde COBRO_ACTIVO_DESDE aunque su prueba ya terminó", async () => {
      antiguo()
      expect((await intentar("POST", "/api/citas", mas(COBRO, 0))).status).toBe(200)
      expect((await intentar("POST", "/api/citas", mas(COBRO, 29))).status).toBe(200)
    })

    it("pasada la gracia queda en sólo lectura", async () => {
      antiguo()
      expect((await intentar("POST", "/api/citas", mas(COBRO, 30))).status).toBe(402)
    })
  })

  describe("(xi) un código canjeado después del fin de la prueba reabre el acceso", () => {
    it("estaba en sólo lectura, canjea y escribe de nuevo", async () => {
      base.reiniciar({
        user: [{ id: "u-1", name: "Ana", email: "a@x.test" }],
        business: [negocio(mas(COBRO, 8))],
        codigoPromocional: [
          { id: "c", codigo: "ELI-SALON-3M-ABCD", etiqueta: "Salón", plan: "equipo", meses: 3, venceCanjeEn: mas(COBRO, 40), creadoPorEmail: "a@eli.test" },
        ],
      })
      const ahora = mas(COBRO, 20)
      expect((await intentar("POST", "/api/citas", ahora)).status).toBe(402)

      const resultado = await base.prisma.$transaction((tx: never) => canjearCodigo(tx, NEGOCIO, "ELI-SALON-3M-ABCD", ahora))

      expect(resultado).toMatchObject({ ok: true, meses: 3 })
      // Al canjear, la pantalla pide `update()`: el token se rearma desde la base y el 402 desaparece.
      expect((await intentar("POST", "/api/citas", ahora)).status).toBe(200)
      const { leerAcceso } = await import("@/lib/acceso-servidor")
      expect(await leerAcceso(NEGOCIO, ahora)).toMatchObject({ tiene: true, motivo: "codigo" })
    })
  })
})
