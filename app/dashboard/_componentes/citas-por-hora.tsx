"use client"

import { useId } from "react"
import { Clock } from "lucide-react"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { EncabezadoDeTarjeta } from "@/components/panel/encabezado-de-tarjeta"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { EstadoVacio } from "@/components/panel/estado-vacio"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { formatearHora } from "@/lib/fechas"
import { nombreCompletoDeCliente } from "@/lib/nombre-de-cliente"
import type { CitaDelDia } from "@/lib/horario-dia"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { frasesDelInicio } from "../_frases"

interface PropsDeCitasPorHora {
  /** Nulo mientras cargan las cifras del panel. */
  citas: CitaDelDia[] | null
  /** La zona del negocio (la manda `/api/dashboard/stats`): las horas se leen en ella. */
  zona?: string
}

/** Las citas de hoy en fila por hora de inicio: quién viene y a qué. */
export function CitasPorHora({ citas, zona }: PropsDeCitasPorHora) {
  const idDelTitulo = useId()
  // "Sin paciente" en una clínica dental; "Hoy, hora por hora" en un salón.
  const { palabras } = vocabularioDe(useRubroDelPanel())
  const frases = frasesDelInicio(palabras).citasPorHora

  return (
    <section aria-labelledby={idDelTitulo} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <EncabezadoDeTarjeta id={idDelTitulo} titulo={frases.titulo} icono={{ figura: Clock, color: "azul" }} />

      <div className="mt-5">
        {citas && citas.length > 0 ? (
          <ul className="space-y-2">
            {citas.map((cita) => (
              <li key={cita.id} className="flex items-center gap-3">
                <span className="w-12 shrink-0 text-xs text-texto-2 tabular-nums">{formatearHora(cita.startTime, zona)}</span>
                {/* `min-w-0`: sin él, un nombre largo ensanchaba la fila más allá de la pantalla en vez de cortarse. */}
                <span className="flex h-8 min-w-0 flex-1 items-center rounded-[12px] bg-azul-suave px-3 squircle">
                  <span className="truncate text-xs font-medium text-navy">
                    {cita.customer ? nombreCompletoDeCliente(cita.customer) : `Sin ${palabras.cliente.singular}`} — {cita.title}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : citas ? (
          <EstadoVacio>{frases.sinCitas}</EstadoVacio>
        ) : (
          <ul aria-busy="true" className="space-y-2">
            <li className="sr-only">Cargando</li>
            {[0, 1, 2].map((fila) => (
              <li key={fila} aria-hidden="true" className="flex items-center gap-3">
                <Esqueleto className="h-3 w-12" />
                <Esqueleto className="h-8 flex-1 rounded-[12px]" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
