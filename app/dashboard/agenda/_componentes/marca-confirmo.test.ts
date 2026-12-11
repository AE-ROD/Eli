import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { TarjetaCita, type CitaEnTarjeta } from "@/components/panel/tarjeta-cita"
import { MarcaConfirmo } from "./marca-confirmo"

// La tarjeta lee el rubro de la sesión: acá no hay sesión.
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }))

/*
 * "Confirmó": la marca discreta de la agenda cuando la clienta usó "Confirmar mi
 * hora". Se dice con palabras (para el lector de pantalla), no sólo con el check.
 */

const CITA: CitaEnTarjeta = {
  id: "c1",
  nombreCliente: "María González",
  servicio: "Corte",
  horaInicio: "10:00",
  horaFin: "10:30",
  duracion: 30,
  estado: "pendiente",
}

describe("MarcaConfirmo", () => {
  it("sin texto visible: el check y la palabra sólo para el lector de pantalla", () => {
    const html = renderToString(createElement(MarcaConfirmo, { texto: "Confirmó" }))
    expect(html).toContain("sr-only")
    expect(html).toContain("Confirmó")
    expect(html).toContain('aria-hidden="true"')
  })

  it("con texto: la palabra a la vista", () => {
    const html = renderToString(createElement(MarcaConfirmo, { texto: "Confirmó", conTexto: true }))
    expect(html).not.toContain("sr-only")
    expect(html).toContain("Confirmó")
  })
})

describe("TarjetaCita con la confirmación de la clienta", () => {
  it("la marca sólo si confirmó, en la compacta y en la completa", () => {
    for (const compacta of [true, false]) {
      expect(renderToString(createElement(TarjetaCita, { cita: { ...CITA, confirmoLaClienta: true }, compacta }))).toContain("Confirmó")
      expect(renderToString(createElement(TarjetaCita, { cita: CITA, compacta }))).not.toContain("Confirmó")
    }
  })
})
