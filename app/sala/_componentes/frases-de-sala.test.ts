import { describe, expect, it } from "vitest"
import {
  chipsDelResumen,
  etiquetaDeTarjeta,
  fraseDeConQuien,
  fraseDeLleva,
  fraseDeQuedan,
  horaEnZona,
  inicialDe,
  tituloDeCola,
} from "./frases-de-sala"

describe("frases de la sala de espera", () => {
  it("la etiqueta dice el tipo con palabras, además del color", () => {
    expect(etiquetaDeTarjeta({ tipo: "reserva", hora: "11:45", numero: null })).toBe("Reserva · 11:45")
    expect(etiquetaDeTarjeta({ tipo: "sin-reserva", hora: null, numero: 12 })).toBe("Sin reserva · N° 12")
    expect(etiquetaDeTarjeta({ tipo: "sin-reserva", hora: null, numero: null })).toBe("Sin reserva")
    expect(etiquetaDeTarjeta({ tipo: "atrasada", hora: "11:20", numero: null })).toBe("Atrasada · 11:20")
  })

  it("«Quedan ~15 min», «Ya le toca» y «22 min tarde»", () => {
    expect(fraseDeQuedan({ tipo: "reserva", quedanMin: 15, minutosTarde: null })).toBe("Quedan ~15 min")
    expect(fraseDeQuedan({ tipo: "sin-reserva", quedanMin: 0, minutosTarde: null })).toBe("Ya le toca")
    expect(fraseDeQuedan({ tipo: "atrasada", quedanMin: null, minutosTarde: 22 })).toBe("22 min tarde")
    expect(fraseDeQuedan({ tipo: "reserva", quedanMin: null, minutosTarde: null })).toBe("")
  })

  it("«lleva N min» sólo si ya llegó", () => {
    expect(fraseDeLleva({ llego: true, llevaMin: 4 })).toBe("lleva 4 min")
    expect(fraseDeLleva({ llego: true, llevaMin: 0 })).toBe("recién llegó")
    expect(fraseDeLleva({ llego: false, llevaMin: null })).toBe("")
  })

  it("con quién pasaría y el título de la cola", () => {
    expect(fraseDeConQuien("Carla")).toBe("Con Carla · el más rápido")
    expect(fraseDeConQuien(null)).toBe("")
    expect(tituloDeCola(0)).toBe("Sin cola")
    expect(tituloDeCola(3)).toBe("En cola · 3")
  })

  it("las cifras del encabezado: las atrasadas y la espera sólo si hay", () => {
    expect(chipsDelResumen({ esperando: 5, enAtencion: 4, atrasadas: 1, esperaMinutos: 25 }).map((c) => c.texto)).toEqual([
      "5 esperando",
      "4 en atención",
      "1 atrasada",
      "~25 min espera estimada",
    ])
    expect(chipsDelResumen({ esperando: 0, enAtencion: 0, atrasadas: 0, esperaMinutos: 0 }).map((c) => c.texto)).toEqual(["0 esperando", "0 en atención"])
    const dos = chipsDelResumen({ esperando: 1, enAtencion: 1, atrasadas: 2, esperaMinutos: null })
    expect(dos[2]).toMatchObject({ texto: "2 atrasadas", alerta: true })
  })

  it("la hora en la zona del negocio, con 24 horas, y una zona inválida no rompe", () => {
    const instante = new Date("2026-10-20T14:42:00.000Z")
    expect(horaEnZona(instante, "America/Santiago")).toBe("11:42")
    expect(horaEnZona(instante, "UTC")).toBe("14:42")
    expect(() => horaEnZona(instante, "Zona/Inventada")).not.toThrow()
  })

  it("la inicial de la columna", () => {
    expect(inicialDe("carla")).toBe("C")
    expect(inicialDe("  ñandú")).toBe("Ñ")
    expect(inicialDe("")).toBe("?")
  })
})
