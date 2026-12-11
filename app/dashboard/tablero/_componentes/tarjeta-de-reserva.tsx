"use client"

import { useId, type DragEvent } from "react"
import { CalendarX, Check } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { Insignia } from "@/components/comunes/insignia"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { formatearHora } from "@/lib/fechas"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { avisoNoPuedeIr, confirmoLaClienta, type Reserva } from "../_datos"
import { frasesDelTablero } from "../_frases"
import { CLASES_DE_TARJETA, MomentoDeTarjeta, NombreDeTarjeta } from "./partes-de-tarjeta"

/** Lo que el tablero le pasa a una tarjeta para que se pueda arrastrar (sólo en escritorio). */
export interface PropsDeArrastre {
  draggable: boolean
  onDragStart: (evento: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
}

interface PropsDeTarjetaDeReserva {
  reserva: Reserva
  /**
   * Cómo se nombra la reserva en su botón, para el lector de pantalla: el
   * cliente y la hora y, si otra reserva del tablero se llama igual (la misma
   * clienta, a la misma hora), un ordinal. Lo calcula el tablero, que las ve
   * todas.
   */
  quien: string
  /** La hora ya pasó y todavía no llegó. */
  atrasada: boolean
  /** Hay un pedido en curso para esta reserva: el botón espera. */
  enCurso: boolean
  arrastre: PropsDeArrastre
  onLlego: () => void
  /** Marcar que no vino. Se ofrece sólo cuando está atrasada: antes de su hora, si avisó, se cancela. */
  onNoVino: () => void
}

/**
 * Una reserva de hoy que todavía no llegó: hora, cliente, servicio y profesional,
 * y el botón "Llegó". Atrasada, también "No vino" ("No asistió" en una clínica).
 *
 * La tarjeta se puede enfocar desde el código (`data-reserva`): si "Llegó"
 * falla porque el tablero quedó viejo y la reserva sigue ahí, el foco vuelve a
 * ella después de recargar.
 */
export function TarjetaDeReserva({ reserva, quien, atrasada, enCurso, arrastre, onLlego, onNoVino }: PropsDeTarjetaDeReserva) {
  const idDelNombre = useId()
  // "Sin paciente", "Sin odontólogo asignado" y "No asistió" en una clínica dental.
  const frases = frasesDelTablero(vocabularioDe(useRubroDelPanel()).palabras)

  return (
    <article
      aria-labelledby={idDelNombre}
      data-reserva={reserva.id}
      tabIndex={-1}
      {...arrastre}
      className={cn(CLASES_DE_TARJETA, arrastre.draggable && "cursor-grab active:cursor-grabbing")}
    >
      <div className="flex min-h-[22px] flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <MomentoDeTarjeta iso={reserva.inicio}>{formatearHora(reserva.inicio)}</MomentoDeTarjeta>
        <div className="flex flex-wrap items-center gap-1.5">
          {/* "Confirmar mi hora": la clienta avisó que va. Con texto, no sólo un ícono. */}
          {confirmoLaClienta(reserva) && (
            <span className="inline-flex h-5 items-center gap-1 rounded-full bg-lima-suave px-2 text-[11px] leading-none font-medium whitespace-nowrap text-navy">
              <Check aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
              {frases.confirmo}
            </span>
          )}
          {/* "No puedo ir": naranja oscuro, con ícono y texto (el color solo no se entiende). */}
          {avisoNoPuedeIr(reserva) && (
            <span className="inline-flex h-5 items-center gap-1 rounded-full bg-naranja-suave px-2 text-[11px] leading-none font-semibold whitespace-nowrap text-[#9A4A00]">
              <CalendarX aria-hidden="true" className="size-3 shrink-0" strokeWidth={2.25} />
              {frases.avisoNoPuedeIr}
            </span>
          )}
          {atrasada && <Insignia tono="naranja">Atrasada</Insignia>}
        </div>
      </div>

      <NombreDeTarjeta id={idDelNombre} apagado={!reserva.cliente}>
        {reserva.cliente?.nombre ?? frases.sinCliente}
      </NombreDeTarjeta>

      <p className="text-[13px] leading-snug break-words">
        {reserva.titulo} <span className="text-texto-2">· {reserva.profesional?.nombre ?? frases.sinProfesionalAsignado}</span>
      </p>

      <div className="flex gap-2">
        <Boton
          variante="secundario"
          tamano="sm"
          onClick={onLlego}
          cargando={enCurso}
          aria-label={enCurso ? `Guardando: ${quien}` : `Llegó: ${quien}`}
          className="w-full max-escritorio:h-11 max-escritorio:after:inset-y-0"
        >
          Llegó
        </Boton>
        {atrasada && (
          <Boton
            variante="fantasma"
            tamano="sm"
            onClick={onNoVino}
            disabled={enCurso}
            aria-label={frases.noVino.etiqueta(quien)}
            className="w-full max-escritorio:h-11 max-escritorio:after:inset-y-0"
          >
            {frases.noVino.boton}
          </Boton>
        )}
      </div>
    </article>
  )
}
