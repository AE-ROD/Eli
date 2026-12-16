import { beforeEach, describe, expect, it, vi } from "vitest"

/*
 * La zona del administrador responde el 404 de siempre a quien no lo es, y su
 * título no puede delatarla: sin sesión de administrador, la página no tiene
 * metadatos propios (el 404 se ve igual que el de cualquier ruta).
 */

const { esAdmin, sesion } = vi.hoisted(() => ({ esAdmin: vi.fn(), sesion: vi.fn() }))
vi.mock("@/lib/plataforma", () => ({ esAdminDePlataforma: esAdmin }))
vi.mock("@/lib/sesion-del-servidor", () => ({ sesionDelServidor: sesion }))
vi.mock("@/components/plataforma/navegacion-de-plataforma", () => ({ NavegacionDePlataforma: () => null }))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

beforeEach(() => {
  esAdmin.mockReset()
  sesion.mockReset()
  sesion.mockResolvedValue({ user: { id: "u-1", email: "alguien@x.cl" } })
})

describe("generateMetadata de /plataforma", () => {
  it("a quien no es administrador no le da título ni nada propio de la zona", async () => {
    esAdmin.mockResolvedValue(false)
    const { generateMetadata } = await import("./layout")

    const datos = await generateMetadata()

    expect(datos).toEqual({})
    expect(JSON.stringify(datos)).not.toContain("Administración")
  })

  it("al administrador, el título de la zona y fuera de los buscadores", async () => {
    esAdmin.mockResolvedValue(true)
    const { generateMetadata } = await import("./layout")

    expect(await generateMetadata()).toEqual({ title: "Administración de Eli", robots: { index: false, follow: false } })
  })

  it("el layout sigue respondiendo 404 a quien no es administrador", async () => {
    esAdmin.mockResolvedValue(false)
    const { default: LayoutDePlataforma } = await import("./layout")

    await expect(LayoutDePlataforma({ children: null })).rejects.toThrow("NEXT_NOT_FOUND")
  })
})
