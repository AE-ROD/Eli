import { describe, it, expect } from "vitest"
import { LARGO_MAXIMO_DEL_PIE, PIE, PLANTILLAS } from "./whatsapp-plantillas"

/**
 * El texto de cada plantilla es el que el dueño pega en Meta
 * (`docs/whatsapp-plantillas.md`): Meta aprueba por texto, así que un cambio
 * acá obliga a crearla de nuevo. Este test es el aviso.
 */
describe("plantillas de WhatsApp", () => {
  it("recordatorio_de_hora", () => {
    expect(PLANTILLAS.recordatorio_de_hora.cuerpo).toBe(
      "Hola {{1}}, te escribimos de {{2}} para recordarte tu hora de {{3}}, {{4}} a las {{5}}. ¿Nos confirmas que vienes? Si no puedes, avísanos."
    )
    expect(PLANTILLAS.recordatorio_de_hora.botones.map((boton) => boton.texto)).toEqual(["Confirmo", "No puedo ir"])
    expect(PLANTILLAS.recordatorio_de_hora.categoria).toBe("UTILITY")
  })

  it("confirmacion_de_reserva", () => {
    expect(PLANTILLAS.confirmacion_de_reserva.cuerpo).toBe(
      "Hola {{1}}, tu reserva en {{2}} quedó agendada para {{3}} a las {{4}} ({{5}}). Si necesitas cambiarla, usa el botón de abajo."
    )
    expect(PLANTILLAS.confirmacion_de_reserva.botones).toEqual([
      { tipo: "enlace", texto: "Ver o cambiar mi hora", url: "https://eliagenda.com/{{1}}" },
    ])
  })

  it("el pie dice que viene vía Eli y cómo darse de baja, y cabe en los 60 caracteres de Meta", () => {
    expect(PIE).toBe("Vía Eli. Responde BAJA para no recibir más mensajes.")
    expect(Array.from(PIE).length).toBeLessThanOrEqual(LARGO_MAXIMO_DEL_PIE)
    expect(LARGO_MAXIMO_DEL_PIE).toBe(60)
    for (const plantilla of Object.values(PLANTILLAS)) expect(plantilla.pie).toBe(PIE)
  })

  it.each(Object.values(PLANTILLAS))("$nombre: variables numeradas, con ejemplo, sin empezar ni terminar en una variable", (plantilla) => {
    const usadas = [...plantilla.cuerpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))
    expect(usadas).toEqual(Array.from({ length: plantilla.variables }, (_, i) => i + 1))
    expect(plantilla.ejemplos).toHaveLength(plantilla.variables)
    expect(plantilla.cuerpo).not.toMatch(/^\{\{/)
    expect(plantilla.cuerpo).not.toMatch(/\}\}$/)
    expect(plantilla.cuerpo.length).toBeLessThanOrEqual(1024)
    expect(plantilla.pie).not.toMatch(/\{\{/)
    expect(plantilla.nombre).toMatch(/^[a-z_]+$/)
  })
})
