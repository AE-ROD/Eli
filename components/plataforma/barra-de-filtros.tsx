"use client"

import { useEffect, useId, useState } from "react"
import { Search } from "lucide-react"
import { CAMPO, ETIQUETA } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"

interface PropsDeBarraDeFiltros {
  /** Lo que dice la etiqueta de la búsqueda: "Negocio o correo de la dueña". */
  etiquetaDeBusqueda: string
  busqueda: string
  alBuscar: (texto: string) => void
  estado: string
  alElegirEstado: (estado: string) => void
  /** Las opciones de estado, sin la de "todos": esa la pone la barra. */
  estados: { valor: string; texto: string }[]
}

/** Cuánto se espera después de la última tecla antes de buscar. */
const ESPERA_MS = 350

/** La búsqueda por texto (con espera, para no pedir en cada tecla) y el filtro por estado. */
export function BarraDeFiltros({ etiquetaDeBusqueda, busqueda, alBuscar, estado, alElegirEstado, estados }: PropsDeBarraDeFiltros) {
  const idDeBusqueda = useId()
  const idDeEstado = useId()
  const [texto, setTexto] = useState(busqueda)

  useEffect(() => {
    if (texto.trim() === busqueda.trim()) return
    const espera = setTimeout(() => alBuscar(texto), ESPERA_MS)
    return () => clearTimeout(espera)
  }, [texto, busqueda, alBuscar])

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
      <div>
        <label htmlFor={idDeBusqueda} className={ETIQUETA}>
          {etiquetaDeBusqueda}
        </label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texto-2" />
          <input
            id={idDeBusqueda}
            type="search"
            value={texto}
            maxLength={80}
            autoComplete="off"
            onChange={(evento) => setTexto(evento.target.value)}
            className={cn(CAMPO, "pl-9")}
          />
        </div>
      </div>
      <div>
        <label htmlFor={idDeEstado} className={ETIQUETA}>
          Estado
        </label>
        <select
          id={idDeEstado}
          value={estado}
          onChange={(evento) => alElegirEstado(evento.target.value)}
          className={cn(CAMPO, "cursor-pointer")}
        >
          <option value="">Todos</option>
          {estados.map((opcion) => (
            <option key={opcion.valor} value={opcion.valor}>
              {opcion.texto}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
