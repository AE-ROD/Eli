"use client"

import { useId } from "react"
import { Users } from "lucide-react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Boton } from "@/components/comunes/boton"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { EncabezadoDeTarjeta } from "@/components/panel/encabezado-de-tarjeta"
import { EstadoVacio } from "@/components/panel/estado-vacio"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import type { EstadisticasDelPanel } from "../_datos"
import { frasesDelInicio } from "../_frases"

interface PropsDeResumenDeClientes {
  /** Nulo mientras cargan. */
  estadisticas: EstadisticasDelPanel | null
}

/** Cuántos clientes tiene el negocio y cuántos se sumaron este mes. En una clínica dental, "pacientes". */
export function ResumenDeClientes({ estadisticas }: PropsDeResumenDeClientes) {
  const idDelTitulo = useId()
  const frases = frasesDelInicio(vocabularioDe(useRubroDelPanel()).palabras).resumenDeClientes

  return (
    <section aria-labelledby={idDelTitulo} className={cn(TARJETA_DEL_PANEL, "flex flex-col", RELLENO_DE_TARJETA)}>
      <EncabezadoDeTarjeta
        id={idDelTitulo}
        titulo={frases.titulo}
        subtitulo={
          estadisticas ? (
            `${estadisticas.totalClientes} en total`
          ) : (
            <span className="block py-[3px]">
              <span className="sr-only">Cargando</span>
              <Esqueleto className="h-3.5 w-24" />
            </span>
          )
        }
        icono={{ figura: Users, color: "lila" }}
        accion={
          <Boton href="/dashboard/clientes" variante="enlace" tamano="sm">
            {frases.verTodos}
          </Boton>
        }
      />

      <div className="mt-5">
        {estadisticas && estadisticas.totalClientes === 0 ? (
          <EstadoVacio>{frases.sinClientes}</EstadoVacio>
        ) : (
          <div className="rounded-[20px] bg-lila-suave px-4 py-3.5 squircle">
            <p className="font-medium tabular-nums">
              {estadisticas ? (
                frases.total(estadisticas.totalClientes)
              ) : (
                <>
                  <span className="sr-only">Cargando</span>
                  <Esqueleto className="h-4 w-1/2" />
                </>
              )}
            </p>
            {/* Sobre el lila, el gris secundario no llega a 4,5:1: el texto chico va en navy al 75%. */}
            <p className="mt-0.5 text-[13px] text-navy/75">
              {estadisticas && estadisticas.clientesNuevosMes > 0
                ? `${estadisticas.clientesNuevosMes} desde el 1 de este mes`
                : "Se suman al reservar"}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
