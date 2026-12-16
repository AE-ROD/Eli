"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { Boton } from "@/components/comunes/boton"

interface PropsDePaginacion {
  pagina: number
  totalPaginas: number
  total: number
  /** Cómo se llama lo que se cuenta: "negocios", "códigos". */
  cosas: string
  ocupado: boolean
  alCambiar: (pagina: number) => void
}

/** "Página 2 de 5 · 112 negocios" con anterior y siguiente. Con una sola página, sólo el total. */
export function Paginacion({ pagina, totalPaginas, total, cosas, ocupado, alCambiar }: PropsDePaginacion) {
  return (
    <div className="flex flex-col items-stretch gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
      <p role="status" className="text-sm text-texto-2">
        {totalPaginas > 1 ? `Página ${pagina} de ${totalPaginas} · ` : ""}
        {total} {cosas}
      </p>
      {totalPaginas > 1 && (
        <div className="flex gap-2">
          <Boton
            variante="secundario"
            tamano="sm"
            className="min-h-11 flex-1 sm:flex-none"
            disabled={ocupado || pagina <= 1}
            onClick={() => alCambiar(pagina - 1)}
            icono={<ChevronLeft />}
          >
            Anterior
          </Boton>
          <Boton
            variante="secundario"
            tamano="sm"
            className="min-h-11 flex-1 sm:flex-none"
            disabled={ocupado || pagina >= totalPaginas}
            onClick={() => alCambiar(pagina + 1)}
            icono={<ChevronRight />}
          >
            Siguiente
          </Boton>
        </div>
      )}
    </div>
  )
}
