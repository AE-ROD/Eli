import { beforeEach, describe, expect, it, vi } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"
import { hashDeToken } from "@/lib/tokens"

/**
 * `/sala/[slug]/[token]`, la sala de espera para el televisor: el token se
 * compara por su hash y el slug tiene que ser el del negocio de ese token. Si
 * algo no coincide, el mismo 404 que el endpoint, que no dice cuál falló.
 */

const { notFound } = vi.hoisted(() => ({
  // Como el de Next: corta la página ahí.
  notFound: vi.fn(() => {
    throw new Error("notFound")
  }),
}))
vi.mock("next/navigation", () => ({ notFound }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// Sólo importa qué se decide, no cómo se dibuja.
vi.mock("@/app/sala/_componentes/pantalla-de-sala", () => ({ PantallaDeSalaDeEspera: () => null }))

const TOKEN = "A".repeat(43)
const TOKEN_AJENO = "B".repeat(43)

function escenario(negocio: Record<string, unknown> = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    business: datos.business.map((b) =>
      b.id === NEGOCIO
        ? { ...b, salaTokenHash: hashDeToken(TOKEN), ...negocio }
        : b.id === OTRO_NEGOCIO
          ? { ...b, salaTokenHash: hashDeToken(TOKEN_AJENO) }
          : b
    ),
  })
}

async function abrir(slug: string, token: string) {
  const { default: Pagina } = await import("./page")
  try {
    const arbol = (await Pagina({ params: Promise.resolve({ slug, token }) })) as { props: { fuente: string } }
    return arbol.props.fuente
  } catch (error) {
    return (error as Error).message
  }
}

beforeEach(() => {
  notFound.mockClear()
})

describe("/sala/[slug]/[token]", () => {
  it("con el token y el slug correctos se ve, y la pantalla pide sus datos al enlace público", async () => {
    escenario()
    expect(await abrir("salon-uno", TOKEN)).toBe(`/api/sala/publica/salon-uno/${TOKEN}`)
  })

  it("un token inventado, de otro negocio o con el slug de otro: 404", async () => {
    escenario()
    expect(await abrir("salon-uno", "C".repeat(43))).toBe("notFound")
    expect(await abrir("salon-uno", TOKEN_AJENO)).toBe("notFound")
    expect(await abrir("salon-dos", TOKEN)).toBe("notFound")
    expect(await abrir("no-existe", TOKEN)).toBe("notFound")
    expect(await abrir("salon-uno", "corto")).toBe("notFound")
  })

  it("con el enlace apagado: 404", async () => {
    escenario({ salaTokenHash: null })
    expect(await abrir("salon-uno", TOKEN)).toBe("notFound")
  })

  it("una clínica dental: 404, aunque el enlace exista de antes", async () => {
    escenario({ type: "odontologia" })
    expect(await abrir("salon-uno", TOKEN)).toBe("notFound")
  })
})
