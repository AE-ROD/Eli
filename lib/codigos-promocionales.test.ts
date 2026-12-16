import { describe, expect, it } from "vitest"
import { normalizarCodigoPromocional } from "@/lib/codigos-promocionales"

describe("normalizarCodigoPromocional", () => {
  it.each([
    ["ELI-BARBERIA-12M-7K3Q", "ELI-BARBERIA-12M-7K3Q"],
    ["eli-barberia-12m-7k3q", "ELI-BARBERIA-12M-7K3Q"],
    ["  ELI-BARBERIA-12M-7K3Q\n", "ELI-BARBERIA-12M-7K3Q"],
    ["eli/barberia/12m/7k3q", "ELI-BARBERIA-12M-7K3Q"],
    ["eli_barberia_12m_7k3q", "ELI-BARBERIA-12M-7K3Q"],
    ["ELI–BARBERIA—12M−7K3Q", "ELI-BARBERIA-12M-7K3Q"],
    ["ELI-BARBERIA-12M-7K 3Q", "ELI-BARBERIA-12M-7K3Q"],
  ])("%j → %j", (entrada, esperado) => {
    expect(normalizarCodigoPromocional(entrada)).toBe(esperado)
  })

  it.each([undefined, null, 12, {}, "", "   ", "A".repeat(81)])("%j no es un código", (entrada) => {
    expect(normalizarCodigoPromocional(entrada)).toBeNull()
  })
})
