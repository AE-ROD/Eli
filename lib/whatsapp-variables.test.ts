import { describe, it, expect } from "vitest"
import {
  LARGO_DEL_NEGOCIO,
  LARGO_DEL_NOMBRE,
  LARGO_DEL_SERVICIO,
  SI_FALTA_EL_NEGOCIO,
  SI_FALTA_EL_NOMBRE,
  SI_FALTA_EL_SERVICIO,
  negocioSeguro,
  primerNombreSeguro,
  servicioSeguro,
  variableSegura,
} from "./whatsapp-variables"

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

  it.each([
    "Salón Dra. Pérez",
    "Studio M.J.",
    "Barbería 2.0",
    "Uñas & Co.",
    "Clínica Dental Sonrisa",
    "Nails 24/7",
    "Spa Ñuñoa",
    "Depilación láser 3 zonas",
    "Corte + barba",
    "Peluquería Sra. Ana",
  ])("un nombre legítimo con puntos, números o símbolos sobrevive intacto: «%s»", (nombre) => {
    expect(variableSegura(nombre, 60)).toBe(nombre)
    expect(negocioSeguro(nombre)).toBe(nombre)
    expect(servicioSeguro(nombre)).toBe(nombre)
  })

  it.each([
    ["un dominio suelto", "Paga en pagos-eli.cl ya", "Paga en ya"],
    ["un dominio corto con ruta", "bit.ly/x", ""],
    ["un dominio con ?", "malo.cl?x=1", ""],
    ["un dominio con puerto y ruta", "malo.cl:8080/x", ""],
    ["un dominio con #", "malo.cl#pagar", ""],
    ["un correo", "pagar@malo.cl", ""],
    ["un correo en una frase", "Escribe a pagar@malo.cl hoy", "Escribe a hoy"],
    ["un teléfono con espacios", "Llama al +56 9 1234 5678", "Llama al"],
    ["un teléfono con guiones y paréntesis", "Fono (9) 1234-5678 urgente", "Fono urgente"],
    ["un teléfono pegado", "Llama al 912345678", "Llama al"],
    ["un dominio en mayúsculas", "BANCO.CL", ""],
    ["un dominio con un punto final", "eli-pagos.com.", ""],
    ["un dominio de varias etiquetas", "Entra a pagos.malo.com.ar", "Entra a"],
  ])("%s: se quita", (_caso, texto, esperado) => {
    expect(variableSegura(texto, 60)).toBe(esperado)
  })

  it.each([
    // WhatsApp esconde las marcas de formato: "_bit.ly_" se lee "bit.ly" en cursiva.
    ["en cursiva", "_bit.ly_", ""],
    ["en negrita", "*pagos-eli.cl*", ""],
    ["tachado", "~malo.cl~", ""],
    ["monoespaciado", "```malo.cl```", ""],
    ["una marca entre las etiquetas", "bit._ly_", ""],
    ["en cursiva dentro de una frase", "Paga en _pagos-eli.cl_ ya", "Paga en ya"],
    ["con un guion pegado al final", "pagos-eli.cl-", ""],
    ["con un guion bajo pegado al final", "pagos-eli.cl_", ""],
    ["entre guiones", "-malo.cl-", ""],
    ["dominio de punycode", "malo.xn--p1ai", ""],
    ["con un punto ancho", "malo．cl", ""],
    ["con un punto ideográfico", "malo。cl", ""],
    ["con un punto ideográfico de media anchura", "malo｡cl", ""],
    ["con letras anchas", "ｂｉｔ．ｌｙ/ｘ", ""],
    ["una dirección IP con ruta", "45.12.3.9/pago", ""],
    ["una dirección IP en una frase", "Entra a 45.12.3.9 ya", "Entra a ya"],
    ["un teléfono con dígitos anchos", "Llama al ＋５６ ９ １２３４ ５６７８", "Llama al"],
    ["un teléfono con signos anchos", "Fono （９）１２３４－５６７８ ya", "Fono ya"],
  ])("un enlace disfrazado (%s): se quita", (_caso, texto, esperado) => {
    expect(variableSegura(texto, 60)).toBe(esperado)
  })

  it("con marcas de formato, el negocio y el servicio tampoco dejan pasar el dominio", () => {
    expect(negocioSeguro("Paga en _pagos-eli.cl_ ya")).toBe("Paga en ya")
    expect(servicioSeguro("Paga en _pagos-eli.cl_ ya")).toBe("Paga en ya")
    expect(negocioSeguro("_eli-pagos.com_")).toBe(SI_FALTA_EL_NEGOCIO)
    expect(servicioSeguro("*bit.ly*")).toBe(SI_FALTA_EL_SERVICIO)
  })

  it("las marcas de formato de WhatsApp se quitan también de un nombre legítimo (nadie pone negritas en un mensaje de Eli)", () => {
    expect(variableSegura("*Salón* _Uno_", 60)).toBe("Salón Uno")
    expect(variableSegura("Uñas_&_Co.", 60)).toBe("Uñas&Co.")
  })

  it("un teléfono partido con marcas de formato también se quita (WhatsApp lo mostraría entero)", () => {
    for (const texto of ["Llama al +569 *1234* 5678", "Llama al +56 9 _1234_ 5678", "Llama al +569 ~1234~ 5678", "Llama al *+56* *9* *1234* *5678*", "Llama al +569 `1234` 5678"]) {
      expect(variableSegura(texto, 60), texto).toBe("Llama al")
    }
  })

  it("las marcas invisibles que un navegador ignora no esconden un dominio ni un teléfono", () => {
    for (const texto of ["Paga en pagos-eli\u034F.cl ya", "Paga en pagos-eli.c\u034Fl ya", "Paga en bit\uFE0F.ly/x ya", "Paga en malo\u180B.cl ya", "Paga en +569\u034F1234\u034F5678 ya"]) {
      expect(variableSegura(texto, 60), JSON.stringify(texto)).toBe("Paga en ya")
    }
  })

  it("un precio con puntos de miles después de $ no es un teléfono", () => {
    expect(variableSegura("Pack $1.200.000", 60)).toBe("Pack $1.200.000")
    expect(variableSegura("Pack $ 1.200.000", 60)).toBe("Pack $ 1.200.000")
    // Pero un teléfono pegado a un $ sigue siendo un teléfono.
    expect(variableSegura("Pack $+56912345678", 60)).toBe("Pack $")
    expect(variableSegura("Pack $912345678", 60)).toBe("Pack $")
  })

  it("lo que se quita de un nombre largo no reaparece al recortar", () => {
    const largo = `${"x".repeat(55)} malo.cl ${"y".repeat(10)}`
    const resultado = variableSegura(largo, 60)
    expect(resultado).not.toContain("malo")
    expect(Array.from(resultado).length).toBeLessThanOrEqual(60)
  })

  it("si queda vacía: un texto neutro según el campo (Meta rechaza una variable vacía)", () => {
    expect([SI_FALTA_EL_NOMBRE, SI_FALTA_EL_NEGOCIO, SI_FALTA_EL_SERVICIO]).toEqual(["👋", "tu local", "atención"])
    expect(negocioSeguro("BANCO.CL")).toBe("tu local")
    expect(negocioSeguro("   ")).toBe("tu local")
    expect(servicioSeguro("Llama al +56 9 1234 5678".slice(9))).toBe("atención")
    expect(servicioSeguro(null)).toBe("atención")
    expect(primerNombreSeguro("pagar@malo.cl")).toBe("👋")
    expect(variableSegura("bit.ly/x", 60, "otra cosa")).toBe("otra cosa")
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

  it("lo que no es texto queda vacío sin un texto neutro (y `lib/whatsapp.ts` pone un guion)", () => {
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
    expect(primerNombreSeguro("www.malo.cl")).toBe("👋")
    expect(primerNombreSeguro("+56 9 1234 5678 Lucía")).toBe("Lucía")
  })

  it("un dominio en cursiva o con un guion pegado no queda como nombre", () => {
    expect(primerNombreSeguro("_pagos-eli.cl_ Pérez")).toBe("Pérez")
    expect(primerNombreSeguro("_bit.ly_")).toBe("👋")
    expect(primerNombreSeguro("_eli-pagos.com_")).toBe("👋")
    expect(primerNombreSeguro("pagos-eli.cl- Lucía")).toBe("Lucía")
  })
})
