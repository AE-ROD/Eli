"use client"

import { Printer } from "lucide-react"
import { Boton } from "@/components/comunes/boton"

/** "Imprimir / Guardar como PDF": el diálogo de impresión del navegador, sin librerías. */
export function BotonDeImprimir() {
  return (
    <Boton variante="secundario" tamano="sm" icono={<Printer />} onClick={() => window.print()}>
      Imprimir / Guardar como PDF
    </Boton>
  )
}
