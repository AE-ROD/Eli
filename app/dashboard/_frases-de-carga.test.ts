import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { FRASES_DE_CARGA } from "./_frases-de-carga"
import { CuerpoDelInicioCargando, PantallaCargando } from "./_componentes/esqueleto-de-pantalla"
import CargandoElPanel from "./loading"
import CargandoLaAgenda from "./agenda/loading"
import CargandoLaAyuda from "./ayuda/loading"
import CargandoLaCaja from "./caja/loading"
import CargandoLosClientes from "./clientes/loading"
import CargandoLaFicha from "./clientes/[id]/loading"
import CargandoLasComisiones from "./comisiones/loading"
import CargandoLaConfiguracion from "./configuracion/loading"
import CargandoElEquipo from "./equipo/loading"
import CargandoLasLiquidaciones from "./liquidaciones/loading"
import CargandoUnaLiquidacion from "./liquidaciones/[id]/loading"
import CargandoMiPlata from "./mi-plata/loading"
import CargandoLosReportes from "./reportes/loading"
import CargandoElInformeDelContador from "./reportes/contador/loading"
import CargandoElTablero from "./tablero/loading"
import CargandoLaReserva from "../reservar/[slug]/loading"
import CargandoElAcceso from "../(acceso)/loading"

/**
 * Cada pantalla del panel tiene un `loading.tsx` con la forma de lo que va a
 * llegar. Lo que se prueba acá es lo que no se ve: que la zona avise que está
 * en carga (`aria-busy`) y que el lector de pantalla oiga qué pantalla es.
 */
const PANTALLAS: [string, () => React.ReactElement, string][] = [
  ["el panel", CargandoElPanel, FRASES_DE_CARGA.panel],
  ["la agenda", CargandoLaAgenda, FRASES_DE_CARGA.agenda],
  ["la ayuda", CargandoLaAyuda, FRASES_DE_CARGA.ayuda],
  ["la caja", CargandoLaCaja, FRASES_DE_CARGA.caja],
  ["los clientes", CargandoLosClientes, FRASES_DE_CARGA.clientes],
  ["la ficha del cliente", CargandoLaFicha, FRASES_DE_CARGA.ficha],
  ["las comisiones", CargandoLasComisiones, FRASES_DE_CARGA.comisiones],
  ["la configuración", CargandoLaConfiguracion, FRASES_DE_CARGA.configuracion],
  ["el equipo", CargandoElEquipo, FRASES_DE_CARGA.equipo],
  ["las liquidaciones", CargandoLasLiquidaciones, FRASES_DE_CARGA.liquidaciones],
  ["una liquidación", CargandoUnaLiquidacion, FRASES_DE_CARGA.liquidacion],
  ["mi plata", CargandoMiPlata, FRASES_DE_CARGA.miPlata],
  ["los reportes", CargandoLosReportes, FRASES_DE_CARGA.reportes],
  ["el informe para el contador", CargandoElInformeDelContador, FRASES_DE_CARGA.contador],
  ["el tablero", CargandoElTablero, FRASES_DE_CARGA.tablero],
]

describe("las frases de carga", () => {
  it("empiezan con «Cargando» y no se repiten (el lector de pantalla distingue una pantalla de otra)", () => {
    const frases = Object.values(FRASES_DE_CARGA)
    for (const frase of frases) expect(frase).toMatch(/^Cargando/)
    expect(new Set(frases).size).toBe(frases.length)
  })
})

describe("el esqueleto de cada pantalla del panel", () => {
  it.each(PANTALLAS)("%s avisa que carga y dice qué pantalla es", (_nombre, Pantalla, frase) => {
    const html = renderToStaticMarkup(createElement(Pantalla))
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('role="status"')
    expect(html).toContain(frase)
  })

  it("lo que se dibuja es decorativo: los bloques no los lee el lector de pantalla", () => {
    const html = renderToStaticMarkup(createElement(CargandoLaAgenda))
    // Cada bloque gris (`Esqueleto`) es un span `aria-hidden`; el texto vive sólo en el `role="status"`.
    expect(html).toContain('aria-hidden="true"')
    expect(html.match(/<p role="status" class="sr-only">/g)).toHaveLength(1)
  })

  it("el marco pone la frase que se le pasa", () => {
    const html = renderToStaticMarkup(PantallaCargando({ etiqueta: "Cargando algo", children: createElement(CuerpoDelInicioCargando) }))
    expect(html).toContain("Cargando algo")
    expect(html).toContain('aria-busy="true"')
  })
})

describe("el esqueleto de las páginas públicas", () => {
  it("la reserva y el acceso avisan que cargan", () => {
    for (const Pantalla of [CargandoLaReserva, CargandoElAcceso]) {
      const html = renderToStaticMarkup(createElement(Pantalla))
      expect(html).toContain('aria-busy="true"')
      expect(html).toContain('role="status"')
      expect(html).toContain("Cargando")
    }
  })
})
