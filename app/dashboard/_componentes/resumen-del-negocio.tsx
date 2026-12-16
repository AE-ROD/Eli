"use client"

import { useId, type ReactNode } from "react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { FONDO_FUERTE } from "@/components/comunes/colores-de-modulo"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL, TITULO_DE_TARJETA } from "@/components/panel/estilos"
import { formatearMonto } from "@/lib/dinero"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { puedeVerIngresos, type EstadisticasDelPanel } from "../_datos"
import { frasesDelInicio } from "../_frases"

interface PropsDeResumenDelNegocio {
  /** Nulo mientras cargan. */
  estadisticas: EstadisticasDelPanel | null
}

/** Las cifras del día y del mes en una lista corta, una por renglón, con el pastel del módulo de cada una. */
export function ResumenDelNegocio({ estadisticas }: PropsDeResumenDelNegocio) {
  const idDelTitulo = useId()
  const conIngresos = puedeVerIngresos(estadisticas)
  // "Pacientes" en una clínica dental, "Horas agendadas hoy" en un salón.
  const frases = frasesDelInicio(vocabularioDe(useRubroDelPanel()).palabras)

  // Mientras llegan, un bloque gris con la altura de la cifra (text-sm).
  const cargando: ReactNode = (
    <>
      <span className="sr-only">Cargando</span>
      <Esqueleto className="h-3.5 w-10" />
    </>
  )

  const renglones: { etiqueta: string; valor: ReactNode; color: string }[] = [
    {
      etiqueta: frases.estadisticas.citasHoy,
      valor: estadisticas ? estadisticas.citasHoy : cargando,
      color: FONDO_FUERTE.azul,
    },
    {
      etiqueta: frases.resumenDelNegocio.totalDeClientes,
      valor: estadisticas ? estadisticas.totalClientes : cargando,
      color: FONDO_FUERTE.lila,
    },
    // Sin cifras aún se muestra el gris; con las cifras cargadas, el renglón
    // se omite del todo si el endpoint no mandó ingresos.
    ...(!estadisticas || conIngresos
      ? [
          {
            etiqueta: "Ingresos este mes",
            valor: estadisticas ? formatearMonto(estadisticas.ingresosMes ?? 0) : cargando,
            color: FONDO_FUERTE.lima,
          },
        ]
      : []),
    {
      etiqueta: frases.resumenDelNegocio.clientesNuevosEsteMes,
      valor: estadisticas ? estadisticas.clientesNuevosMes : cargando,
      color: FONDO_FUERTE.lila,
    },
  ]

  return (
    <section aria-labelledby={idDelTitulo} aria-busy={!estadisticas || undefined} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <h2 id={idDelTitulo} className={TITULO_DE_TARJETA}>
        {conIngresos ? frases.resumenDelNegocio.titulo : "Tu resumen"}
      </h2>
      <dl className="mt-4 divide-y divide-borde">
        {renglones.map((renglon) => (
          <div key={renglon.etiqueta} className="flex items-center justify-between gap-4 py-3 last:pb-0">
            <dt className="flex min-w-0 items-center gap-3 text-sm">
              <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", renglon.color)} />
              {renglon.etiqueta}
            </dt>
            <dd className="shrink-0 text-sm font-semibold tabular-nums">{renglon.valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
