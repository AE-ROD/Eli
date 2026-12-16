"use client"

import { useId, type ReactNode } from "react"
import Link from "next/link"
import { CalendarClock } from "lucide-react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Aviso } from "@/components/panel/aviso"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { EncabezadoDeTarjeta } from "@/components/panel/encabezado-de-tarjeta"
import { EstadoVacio } from "@/components/panel/estado-vacio"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { TarjetaCita } from "@/components/panel/tarjeta-cita"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { LineaDeTiempoDia, citaParaTarjeta } from "./linea-de-tiempo-dia"
import { formatearTiempoLibre, minutosLibresEnFranjas, type CitaDelDia } from "@/lib/horario-dia"
import type { EstadisticasDelPanel } from "../_datos"
import { frasesDelInicio } from "../_frases"

/**
 * Lo mínimo de las cifras del panel que necesita la vista del profesional.
 * `horarioHoy` viene ausente si no tiene horario activo cargado para hoy.
 */
type EstadisticasDelProfesional = Pick<EstadisticasDelPanel, "citasHoy" | "citasHoyLista" | "horarioHoy" | "zona">

interface PropsDeVistaDiaProfesional {
  /** Nulo mientras cargan. */
  estadisticas: EstadisticasDelProfesional | null
}

/** El enlace a configuración dentro de un aviso: subrayado, como un enlace en medio del texto. */
function EnlaceAConfiguracion() {
  return (
    <Link
      href="/dashboard/configuracion"
      className="rounded-sm font-medium text-navy underline decoration-[1.5px] underline-offset-4 anillo-foco"
    >
      Configuración
    </Link>
  )
}

/** Lista simple de citas, reutilizada por los dos estados que no pueden dibujar la línea de tiempo (sin horario / horario inválido). */
function ListaCitasDelDia({ citas, zona }: { citas: CitaDelDia[]; zona?: string }) {
  const idDelTitulo = useId()
  // "Sin paciente" en una clínica dental; "Tus horas de hoy" en un salón.
  const { palabras } = vocabularioDe(useRubroDelPanel())
  const frases = frasesDelInicio(palabras).vistaDelProfesional
  return (
    <section aria-labelledby={idDelTitulo} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <EncabezadoDeTarjeta
        id={idDelTitulo}
        titulo={citas.length > 0 ? frases.tusCitasDeHoy : frases.sinCitas}
        icono={{ figura: CalendarClock, color: "azul" }}
      />
      <div className="mt-5">
        {citas.length > 0 ? (
          <ul className="space-y-2">
            {citas.map((cita) => (
              <li key={cita.id}>
                <TarjetaCita cita={citaParaTarjeta(cita, palabras.cliente.singular, zona)} compacta />
              </li>
            ))}
          </ul>
        ) : (
          <EstadoVacio>{frases.tampocoTienes}</EstadoVacio>
        )}
      </div>
    </section>
  )
}

/** Aviso reutilizado por los dos estados "no se puede calcular" (sin horario / horario inválido). */
function AvisoHorario({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Aviso tono="info" titulo={titulo}>
      {children}
    </Aviso>
  )
}

export function VistaDiaProfesional({ estadisticas }: PropsDeVistaDiaProfesional) {
  const idDelTitulo = useId()
  const frases = frasesDelInicio(vocabularioDe(useRubroDelPanel()).palabras).vistaDelProfesional

  if (!estadisticas) {
    return (
      <div aria-busy="true" className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-4")}>
        <span className="sr-only">Cargando tu día</span>
        <Esqueleto className="h-5 w-1/3" />
        <Esqueleto className="h-14 w-full rounded-campo" />
        <div className="space-y-2">
          {[0, 1, 2].map((cita) => (
            <Esqueleto key={cita} className="h-[3.75rem] w-full rounded-[20px]" />
          ))}
        </div>
      </div>
    )
  }

  // Las horas, en la zona del negocio.
  const { citasHoy, citasHoyLista, horarioHoy, zona } = estadisticas

  // Sin horario activo para hoy: no hay contra qué medir el tiempo libre, así
  // que no se inventa ninguna cifra. Igual se muestran las citas que haya.
  if (!horarioHoy) {
    return (
      <div className="space-y-4">
        <AvisoHorario titulo="No tienes un horario cargado para hoy">
          Sin horario no se puede calcular tu tiempo libre. Se configura en <EnlaceAConfiguracion />.
        </AvisoHorario>
        <ListaCitasDelDia citas={citasHoyLista} zona={zona} />
      </div>
    )
  }

  const minutosLibres = minutosLibresEnFranjas(horarioHoy, citasHoyLista, zona)

  // Una franja con la hora de fin antes (o igual) que la de inicio no se puede
  // medir: "0 minutos libres" sería una cifra inventada, así que el día se
  // lee igual que "no tienes horario cargado" — no se dibuja la línea de
  // tiempo sobre un dato que no se pudo validar.
  if (minutosLibres === null) {
    return (
      <div className="space-y-4">
        <AvisoHorario titulo="Tu horario de hoy no es válido">
          Una franja tiene la hora de fin antes o igual que la de inicio, así que no se puede calcular tu tiempo
          libre. Se corrige en <EnlaceAConfiguracion />.
        </AvisoHorario>
        <ListaCitasDelDia citas={citasHoyLista} zona={zona} />
      </div>
    )
  }

  return (
    <section aria-labelledby={idDelTitulo} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <EncabezadoDeTarjeta
        id={idDelTitulo}
        titulo={citasHoy === 0 ? "Tu día está libre" : frases.resumenDelDia(citasHoy)}
        subtitulo={
          <span className="tabular-nums">
            {minutosLibres > 0 ? `${formatearTiempoLibre(minutosLibres)} sin reservar hoy` : "Tu agenda de hoy está completa"}
          </span>
        }
        icono={{ figura: CalendarClock, color: "azul" }}
      />

      <div className="mt-5">
        <LineaDeTiempoDia franjas={horarioHoy} citas={citasHoyLista} zona={zona} />
      </div>
    </section>
  )
}
