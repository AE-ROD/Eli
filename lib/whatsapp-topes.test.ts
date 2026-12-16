import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

/**
 * Los baldes de WhatsApp en `lib/rate-limit.ts`: cuánto cuentan y que fallan
 * CERRADO si Upstash falla. Upstash se simula, como en `lib/rate-limit.test.ts`.
 */

vi.mock("@upstash/redis", () => ({
  Redis: vi.fn().mockImplementation(() => ({})),
}))

vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static creados: Ratelimit[] = []
    static slidingWindow = vi.fn((tokens: number, ventana: string) => ({ tokens, ventana }))
    limit = vi.fn().mockRejectedValue(new Error("Upstash no responde"))
    constructor(readonly config: { prefix: string; limiter: unknown; timeout?: number }) {
      Ratelimit.creados.push(this)
    }
  }
  return { Ratelimit }
})

interface RatelimitFalso {
  creados: { config: { prefix: string; limiter: { tokens: number; ventana: string } }; limit: ReturnType<typeof vi.fn> }[]
}

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://fake.upstash.io")
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fake-token")
  vi.resetModules()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function baldes() {
  const { Ratelimit } = (await import("@upstash/ratelimit")) as unknown as { Ratelimit: RatelimitFalso }
  Ratelimit.creados.length = 0
  const modulo = await import("./rate-limit")
  const balde = (prefijo: string) => Ratelimit.creados.find((r) => r.config.prefix === prefijo)
  return { modulo, balde }
}

describe("los baldes de WhatsApp", () => {
  it("por número: 3 cada 24 horas, en su propio balde", async () => {
    const { balde } = await baldes()
    expect(balde("eli:whatsapp-telefono")?.config.limiter).toEqual({ tokens: 3, ventana: "24 h" })
  })

  it("de la plataforma: TOPE_DIARIO_DE_WHATSAPP (2000) cada 24 horas", async () => {
    const { balde } = await baldes()
    const { TOPE_DIARIO_DE_WHATSAPP } = await import("./whatsapp-cuotas")
    expect(TOPE_DIARIO_DE_WHATSAPP).toBe(2000)
    expect(balde("eli:whatsapp-global")?.config.limiter).toEqual({ tokens: TOPE_DIARIO_DE_WHATSAPP, ventana: "24 h" })
  })

  it.each(["whatsappPorTelefono", "whatsappGlobal"] as const)("%s falla CERRADO si Upstash tira un error", async (tipo) => {
    const { modulo } = await baldes()
    expect(await modulo.verificarLimite(tipo, "clave")).toEqual({ permitido: false, restantes: 0 })
  })

  it("frenoDeLosTopes: con Upstash caído, frena (y nunca lanza)", async () => {
    await baldes()
    const { frenoDeLosTopes } = await import("./whatsapp-topes")
    await expect(frenoDeLosTopes("+56912345678", "secreto")).resolves.toBe("tope-por-telefono")
  })

  it("frenoDeLosTopes: el número va al limitador como un HMAC, nunca en claro", async () => {
    const { balde } = await baldes()
    const porTelefono = balde("eli:whatsapp-telefono")!
    const global = balde("eli:whatsapp-global")!
    porTelefono.limit.mockResolvedValue({ success: true, remaining: 2 })
    global.limit.mockResolvedValue({ success: true, remaining: 1999 })
    const { frenoDeLosTopes, claveDelTelefono } = await import("./whatsapp-topes")
    expect(await frenoDeLosTopes("+56912345678", "secreto")).toBeNull()
    const clave = porTelefono.limit.mock.calls[0][0]
    expect(clave).toBe(claveDelTelefono("+56912345678", "secreto"))
    expect(clave).toMatch(/^[0-9a-f]{64}$/)
    expect(clave).not.toContain("5691234")
    // Con otro secreto, otra clave: sin el secreto no se puede revertir probando números.
    expect(claveDelTelefono("+56912345678", "otro")).not.toBe(clave)
  })

  it("frenoDeLosTopes: si frena la plataforma, devuelve lo descontado al número", async () => {
    const { balde } = await baldes()
    const porTelefono = balde("eli:whatsapp-telefono")!
    const global = balde("eli:whatsapp-global")!
    porTelefono.limit.mockResolvedValue({ success: true, remaining: 2 })
    global.limit.mockResolvedValue({ success: false, remaining: 0 })
    const { frenoDeLosTopes, claveDelTelefono } = await import("./whatsapp-topes")
    expect(await frenoDeLosTopes("+56912345678", "secreto")).toBe("tope-diario")
    expect(porTelefono.limit).toHaveBeenLastCalledWith(claveDelTelefono("+56912345678", "secreto"), { rate: -1 })
  })
})
