import { describe, it, expect, vi, beforeEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase, sesiones } from "@/pruebas/datos"
import { sesionesDentales } from "@/pruebas/clinica-con-sillones"
import { hashDeToken } from "@/lib/tokens"
import { FORMA_DEL_TOKEN_DE_SALA } from "@/lib/sala-de-espera"

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({
  getServerSession: (...args: unknown[]) => mockGetServerSession(...args),
}))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/** Se importa al usarla: el módulo lee `prisma`, que se prepara más arriba. */
const negocioDeLaSala = async (slug: string, token: string) => (await import("@/lib/sala-de-espera-servidor")).negocioDeLaSala(slug, token)

const hashDe = (id: string) => base.volcado().business.find((b) => b.id === id)?.salaTokenHash ?? null

beforeEach(() => {
  vi.clearAllMocks()
  base.reiniciar(datosBase())
})

async function llamar(metodo: "GET" | "POST" | "DELETE", sesion: unknown) {
  const rutas = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  const res = await rutas[metodo]()
  return { status: res.status, cuerpo: await res.json(), res }
}

/** El token en claro de un enlace `/sala/[slug]/[token]`. */
const tokenDe = (enlace: string) => enlace.split("/").pop() ?? ""

describe("el enlace de la sala de espera: generar, renovar y apagar (sólo la dueña)", () => {
  it("POST genera el enlace: devuelve el token una sola vez y en la base queda sólo su hash", async () => {
    const { status, cuerpo, res } = await llamar("POST", sesiones.dueña)
    expect(status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    expect(cuerpo.activo).toBe(true)
    expect(cuerpo.enlace).toMatch(/^\/sala\/salon-uno\/[A-Za-z0-9_-]{43}$/)
    const token = tokenDe(cuerpo.enlace)
    expect(token).toMatch(FORMA_DEL_TOKEN_DE_SALA)
    expect(hashDe(NEGOCIO)).toBe(hashDeToken(token))
    // El token en claro no está en ningún lado de la base.
    expect(JSON.stringify(base.volcado())).not.toContain(token)
    expect(await negocioDeLaSala("salon-uno", token)).toEqual({ id: NEGOCIO })
  })

  it("GET dice si está activo y nunca devuelve el enlace ni su hash", async () => {
    expect((await llamar("GET", sesiones.dueña)).cuerpo).toEqual({ activo: false })
    await llamar("POST", sesiones.dueña)
    const { status, cuerpo } = await llamar("GET", sesiones.dueña)
    expect(status).toBe(200)
    expect(cuerpo).toEqual({ activo: true })
  })

  it("renovar deja de servir el enlace anterior en el acto", async () => {
    const primero = tokenDe((await llamar("POST", sesiones.dueña)).cuerpo.enlace)
    const segundo = tokenDe((await llamar("POST", sesiones.dueña)).cuerpo.enlace)
    expect(segundo).not.toBe(primero)
    expect(await negocioDeLaSala("salon-uno", primero)).toBeNull()
    expect(await negocioDeLaSala("salon-uno", segundo)).toEqual({ id: NEGOCIO })
  })

  it("DELETE lo apaga: el token deja de servir", async () => {
    const token = tokenDe((await llamar("POST", sesiones.dueña)).cuerpo.enlace)
    expect(await llamar("DELETE", sesiones.dueña)).toMatchObject({ status: 200, cuerpo: { activo: false } })
    expect(hashDe(NEGOCIO)).toBeNull()
    expect(await negocioDeLaSala("salon-uno", token)).toBeNull()
  })

  it("encargado, profesional, uno sin miembro y sin sesión: 401, y no cambian nada", async () => {
    for (const metodo of ["GET", "POST", "DELETE"] as const) {
      for (const sesion of [sesiones.encargado, sesiones.carla, sesiones.sinMiembro, null]) {
        expect((await llamar(metodo, sesion)).status).toBe(401)
      }
    }
    expect(hashDe(NEGOCIO)).toBeNull()
  })

  it("en una clínica dental no hay sala: 401 también para la dueña", async () => {
    for (const metodo of ["GET", "POST", "DELETE"] as const) {
      expect((await llamar(metodo, sesionesDentales.dueña)).status).toBe(401)
    }
    expect(hashDe(NEGOCIO)).toBeNull()
  })

  it("sólo toca el negocio de la sesión: el dueño del otro negocio no mueve el enlace de éste", async () => {
    const mio = tokenDe((await llamar("POST", sesiones.dueña)).cuerpo.enlace)
    await llamar("POST", sesiones.dueñoAjeno)
    await llamar("DELETE", sesiones.dueñoAjeno)
    expect(hashDe(OTRO_NEGOCIO)).toBeNull()
    expect(await negocioDeLaSala("salon-uno", mio)).toEqual({ id: NEGOCIO })
  })
})
