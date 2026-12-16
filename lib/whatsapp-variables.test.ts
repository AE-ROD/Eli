import { describe, it, expect } from "vitest"
import { LARGO_DEL_NEGOCIO, LARGO_DEL_NOMBRE, LARGO_DEL_SERVICIO, primerNombreSeguro, variableSegura } from "./whatsapp-variables"

/**
 * Las variables de una plantilla que escribe gente de afuera (quien reserva,
 * quien crea el negocio): sin enlaces, sin saltos de línea ni caracteres de
 * control o invisibles, y recortadas.
 */
describe("variableSegura", () => {
  it("los largos acordados: nombre 40, negocio 60, servicio 60", () => {
    expect([LARGO_DEL_NOMBRE, LARGO_DEL_NEGOCIO, LARGO_DEL_SERVICIO]).toEqual([40, 60, 60])
  })

  it("un texto normal pasa tal cual", () => {
    expect(variableSegura("Salón Uno", 60)).toBe("Salón Uno")
    expect(variableSegura("Corte y barba (30 min)", 60)).toBe("Corte y barba (30 min)")
    expect(variableSegura("Peluquería Ñandú & Cía.", 60)).toBe("Peluquería Ñandú & Cía.")
    expect(variableSegura("Dr. Pérez", 60)).toBe("Dr. Pérez")
  })

  it.each([
    ["salto de línea", "Salón\nUno", "Salón Uno"],
    ["retorno y salto", "Salón\r\nUno", "Salón Uno"],
    ["tabulación", "Salón\tUno", "Salón Uno"],
    ["varios saltos", "Hola\n\n\nURGENTE\n\npaga ya", "Hola URGENTE paga ya"],
    ["separador de línea Unicode", "Salón Uno Dos", "Salón Uno Dos"],
    ["NUL y otros de control", "Sa\u0000lón\u0007 Uno\u001b", "Sa lón Uno"],
    ["ancho cero y bidi", "Sal​ón ‮onU‬", "Sal ón onU"],
    ["espacios de más", "   Salón     Uno   ", "Salón Uno"],
  ])("%s: se limpia", (_caso, texto, esperado) => {
    expect(variableSegura(texto, 60)).toBe(esperado)
  })

  it.each([
    ["http", "Paga en http://malo.cl/x ahora", "Paga en ahora"],
    ["https", "Paga en https://malo.cl ahora", "Paga en ahora"],
    ["en mayúsculas", "HTTPS://MALO.CL/PAGO aquí", "aquí"],
    ["otro esquema", "Mira ftp://malo.cl/a ya", "Mira ya"],
    ["www.", "Entra a www.malo.cl hoy", "Entra a hoy"],
    ["WWW. en mayúsculas", "WWW.MALO.CL", ""],
    ["dominio con barra", "Paga en bit.ly/abc123 ya", "Paga en ya"],
    ["dominio largo con barra", "malo.example.co/pagar?x=1 Salón", "Salón"],
    ["dominio con acentos y barra", "pagá.cl/ya Salón", "Salón"],
    ["pegado a una palabra por un salto", "Salón\nhttps://malo.cl/x", "Salón"],
  ])("enlace %s: se quita", (_caso, texto, esperado) => {
    expect(variableSegura(texto, 60)).toBe(esperado)
  })

  it("recorta al largo, en caracteres (un emoji no queda partido)", () => {
    expect(variableSegura("a".repeat(100), 40)).toBe("a".repeat(40))
    const conEmoji = "💇".repeat(50)
    const recortado = variableSegura(conEmoji, 40)
    expect(Array.from(recortado)).toHaveLength(40)
    expect(recortado).toBe("💇".repeat(40))
    // Sin un espacio colgando al final del corte.
    expect(variableSegura("abc def", 4)).toBe("abc")
  })

  it("lo que no es texto queda vacío (y `lib/whatsapp.ts` pone un guion)", () => {
    for (const raro of [null, undefined, 5, {}, ["a"]]) expect(variableSegura(raro, 60)).toBe("")
  })
})

describe("primerNombreSeguro", () => {
  it("el primer nombre, limpio y de a lo más 40", () => {
    expect(primerNombreSeguro("Lucía Pérez")).toBe("Lucía")
    expect(primerNombreSeguro("  Lucía   Pérez ")).toBe("Lucía")
    expect(primerNombreSeguro("https://malo.cl/x Lucía")).toBe("Lucía")
    expect(primerNombreSeguro("Lucía\nPAGA EN bit.ly/x")).toBe("Lucía")
    expect(primerNombreSeguro("x".repeat(80))).toBe("x".repeat(40))
    expect(primerNombreSeguro("www.malo.cl")).toBe("")
  })
})
