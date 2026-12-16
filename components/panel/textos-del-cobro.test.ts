import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it, expect } from "vitest"

/*
 * Lo que el panel dice del cobro no puede prometer algo que Eli no hace. Los
 * componentes son de cliente (no se renderizan en estos tests), así que se lee
 * su texto: el modal de planes no dice que los cambios del equipo se cobran
 * (nada los cobra: la suscripción se paga por las personas elegidas al pagar),
 * y el modal de cambio de plan sólo dice "no cuesta nada" con el cobro apagado.
 */

const fuente = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf-8")

describe("los textos del cobro en el panel", () => {
  it("el modal de planes no promete cobrar los cambios del equipo", () => {
    expect(fuente("components/panel/modal-precios.tsx")).not.toMatch(/se\s+cobran desde el mes siguiente/)
  })

  it("el modal de cambio de plan elige el texto según el cobro, y la sección le pasa si está encendido", () => {
    expect(fuente("app/dashboard/configuracion/_componentes/modal-cambiar-de-plan.tsx")).toContain(
      "cobroActivo ? frases.cobroEncendido : frases.cobro",
    )
    expect(fuente("app/dashboard/configuracion/_componentes/seccion-plan.tsx")).toMatch(/<ModalCambiarDePlan\b[^/]*?cobroActivo=\{cobroActivo\}/)
  })
})
