import { describe, it, expect, vi, beforeEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { atencion, centavos, datosBase, linea, pago, sesiones } from "@/pruebas/datos"
import { leerCsv } from "@/lib/csv"

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))
vi.mock("@/lib/rate-limit", () => ({ verificarLimite: vi.fn(async () => ({ permitido: true, restantes: 10 })) }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// El tope de siempre es de 20.000 atenciones: acá, 2, para probar el corte sin sembrar 20.000.
vi.mock("@/lib/exportar", async (original) => ({
  ...(await original<typeof import("@/lib/exportar")>()),
  ATENCIONES_MAXIMAS_POR_EXPORTACION: 2,
}))

const pedido = () => ({ url: "http://localhost/api/contador/cobros?mes=2026-10" }) as unknown as NextRequest

function sembrar(cantidad: number) {
  const ids = Array.from({ length: cantidad }, (_, i) => `a-${i + 1}`)
  base.reiniciar({
    ...datosBase(),
    visit: ids.map((id, i) =>
      atencion(id, { status: "finalizada", totalCents: centavos(1000), paidAt: new Date(`2026-10-0${i + 1}T13:00:00.000Z`) })
    ),
    visitService: ids.map((id) => linea(`l-${id}`, id, { priceCents: centavos(1000) })),
    visitPayment: ids.map((id) => pago(`p-${id}`, id, "efectivo", 1000)),
  })
}

async function pedirCobros() {
  const { GET } = await import("./cobros/route")
  mockGetServerSession.mockResolvedValueOnce(sesiones.dueña)
  return GET(pedido())
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-11T15:00:00.000Z"))
})

describe("GET /api/contador/cobros: tope de filas", () => {
  it("si el mes se pasa del tope, trae las primeras, lo dice en la última fila y en la cabecera: no corta en silencio", async () => {
    sembrar(3)
    const res = await pedirCobros()

    expect(res.status).toBe(200)
    expect(res.headers.get("X-Eli-Truncado")).toBe("1")
    const filas = leerCsv((await res.text()).replace(/^﻿/, ""))
    // Cabecera + 2 atenciones + el aviso.
    expect(filas).toHaveLength(4)
    expect(filas[1][1]).toBe("1")
    expect(filas[2][1]).toBe("2")
    expect(filas[3][0]).toMatch(/^AVISO: el mes tiene más de 2 atenciones/)
  })

  it("justo en el tope no se avisa nada", async () => {
    sembrar(2)
    const res = await pedirCobros()

    expect(res.headers.get("X-Eli-Truncado")).toBeNull()
    const filas = leerCsv((await res.text()).replace(/^﻿/, ""))
    expect(filas).toHaveLength(3)
    expect(filas.some((fila) => String(fila[0]).startsWith("AVISO"))).toBe(false)
  })
})
