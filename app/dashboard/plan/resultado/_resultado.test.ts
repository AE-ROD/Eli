import { describe, expect, it } from "vitest"
import { regresoDicePagoFallido } from "./_resultado"

const con = (texto: string) => new URLSearchParams(texto)

describe("regresoDicePagoFallido", () => {
  it.each(["status=rejected", "collection_status=failure", "estado=Cancelado", "resultado=fallido"])("%s: fallido", (texto) => {
    expect(regresoDicePagoFallido(con(texto))).toBe(true)
  })

  it.each(["", "status=approved", "status=pending", "algo=rejected"])("%j: no se asume nada, se pregunta al servidor", (texto) => {
    expect(regresoDicePagoFallido(con(texto))).toBe(false)
  })
})
