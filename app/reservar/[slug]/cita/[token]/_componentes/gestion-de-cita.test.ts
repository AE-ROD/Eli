import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { frasesDeLaGestion } from "../../../_frases"
import { ConfirmarMiHora, GestionDeCita } from "./gestion-de-cita"

/*
 * La primera pintura del enlace para cancelar o cambiar: lo que lee el lector
 * de pantalla mientras carga la reserva, con la palabra del rubro. Lo demás
 * (los textos de la reserva ya cargada) está probado en `_frases.test.ts`.
 */

const pintar = (rubro?: string | null) =>
  renderToString(createElement(GestionDeCita, { slug: "salon-uno", token: "t".repeat(43), rubro }))

describe("GestionDeCita: la primera pintura", () => {
  it("sin rubro, o con uno desconocido: 'Cargando tu cita...'", () => {
    expect(pintar()).toContain("Cargando tu cita...")
    expect(pintar(null)).toContain("Cargando tu cita...")
    expect(pintar("salud")).toContain("Cargando tu cita...")
  })

  it("un salón o una clínica: 'Cargando tu hora...'", () => {
    expect(pintar("salon")).toContain("Cargando tu hora...")
    expect(pintar("odontologia")).toContain("Cargando tu hora...")
  })
})

describe("ConfirmarMiHora", () => {
  const pintarConfirmar = (confirmada: boolean, rubro: string | null = null) =>
    renderToString(
      createElement(ConfirmarMiHora, {
        confirmada,
        dia: "viernes 11 de diciembre",
        hora: "13:00",
        frases: frasesDeLaGestion(rubro).confirmar,
        trabajando: false,
        onConfirmar: () => {},
      })
    ).replaceAll("<!-- -->", "")

  it("sin confirmar: la pregunta y el botón grande", () => {
    const html = pintarConfirmar(false)
    expect(html).toContain("¿Vas a venir? Confírmalo con un toque.")
    expect(html).toContain("Confirmar mi hora")
    expect(html).not.toContain("¡Listo!")
  })

  it("ya confirmada: '¡Listo!' con el día y la hora, y sin botón", () => {
    const html = pintarConfirmar(true)
    expect(html).toContain("¡Listo! Confirmaste tu cita del viernes 11 de diciembre a las 13:00. Te esperamos.")
    expect(html).not.toContain("<button")
  })

  it("con las palabras del rubro", () => {
    expect(pintarConfirmar(true, "salon")).toContain("Confirmaste tu hora del viernes 11 de diciembre a las 13:00")
  })
})
