"use client"

import { useId } from "react"
import { cn } from "@/lib/utils"
import { fraseDeAsignacion, type OpcionDeProfesional, type OpcionesDeEspera } from "@/lib/sala-de-espera"
import type { Resultado } from "@/lib/peticiones"

/** Lo que vale la opción "Próximo turno más rápido": el servidor elige. Las demás valen el id del profesional. */
export const ESPERA_AL_MAS_RAPIDO = "mas-rapido"
/** Sólo al cambiar de profesional: dejar a la persona sin elegir ("Próximo turno"). */
export const ESPERA_SIN_ELEGIR = "sin-elegir"

const COLOR_DE_CIRCULO: Record<OpcionDeProfesional["color"], string> = {
  turquesa: "bg-turquesa",
  azul: "bg-azul",
  lila: "bg-lila",
  naranja: "bg-naranja",
  lima: "bg-lima",
}

/** El radio no se ve, así que el anillo del foco lo dibuja la opción entera. */
const ANILLO_DE_LA_OPCION =
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--anillo) has-focus-visible:shadow-[0_0_0_6px_var(--halo)]"

const OPCION =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-[20px] bg-tarjeta px-3.5 py-2.5 shadow-[inset_0_0_0_2px_var(--color-texto-2)] squircle " +
  "transition-[box-shadow,background-color] duration-150 ease-suave has-checked:shadow-[inset_0_0_0_3px_var(--color-navy)] " +
  ANILLO_DE_LA_OPCION

/** Lo que dice el aviso de arriba según lo elegido: "Se asignará a Carla, libre en ~5 min". */
export function fraseDeLoElegido(opciones: OpcionesDeEspera, valor: string, modo: "llegada" | "cambio", actualId: string | null = null): string {
  if (valor === ESPERA_SIN_ELEGIR) return "Queda en «Próximo turno»: pasa con quien se libere primero."
  if (valor === ESPERA_AL_MAS_RAPIDO) {
    return opciones.recomendado ? opciones.recomendado.frase : "Hoy no atiende nadie: queda en «Próximo turno» hasta que lo asignes."
  }
  const elegida = opciones.profesionales.find((opcion) => opcion.id === valor)
  if (!elegida) return ""
  if (modo === "cambio") return elegida.id === actualId ? `Ya espera con ${elegida.nombre}.` : `Pasa a ${elegida.nombre}.`
  return fraseDeAsignacion(elegida.nombre, elegida.minutos, elegida.enCola)
}

interface PropsDeSelectorDeEspera {
  /** Lo que trajo el servidor; `null` mientras carga o si falló (`error`). */
  opciones: Resultado<OpcionesDeEspera> | null
  valor: string
  alCambiar: (valor: string) => void
  deshabilitado: boolean
  /** "llegada": la primera opción es "Próximo turno más rápido". "cambio": es "Dejarla sin elegir". */
  modo: "llegada" | "cambio"
  /** Sólo en "cambio": con quién espera ahora (`null` si está sin asignar), para no decir "Pasa a" quien ya la tiene. */
  actualId?: string | null
}

/**
 * "¿Con quién espera?": la persona que llega queda esperando con un
 * profesional. Por defecto, "Próximo turno más rápido (recomendado)": con
 * quien se libere primero, contando sus reservas que vienen. O se elige a una
 * persona de la lista, con su cola. Lo que se muestra es una estimación: el
 * servidor vuelve a decidir al guardar.
 */
export function SelectorDeEspera({ opciones, valor, alCambiar, deshabilitado, modo, actualId = null }: PropsDeSelectorDeEspera) {
  const idBase = useId()
  const nombre = `${idBase}-espera`

  if (opciones === null) {
    return <p className="text-sm text-texto-2">Mirando quién está libre…</p>
  }
  if (!opciones.ok) {
    return (
      <p role="alert" className="text-sm font-medium text-error">
        {opciones.error}. Puedes seguir: el sistema la deja con quien se libere primero.
      </p>
    )
  }

  const { datos } = opciones
  const frase = fraseDeLoElegido(datos, valor, modo, actualId)

  return (
    <fieldset className="space-y-2" disabled={deshabilitado}>
      <legend className="mb-2 text-[17px] font-bold">¿Con quién espera?</legend>

      <p role="status" aria-live="polite" className="mb-3 flex items-center gap-2.5 rounded-[18px] bg-turquesa-suave px-4 py-3 text-base font-semibold text-[#0b3f3a] squircle">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[#14a08f]" />
        {frase}
      </p>

      <label className={cn(OPCION, "has-checked:bg-turquesa-suave")}>
        <input
          type="radio"
          name={nombre}
          value={modo === "llegada" ? ESPERA_AL_MAS_RAPIDO : ESPERA_SIN_ELEGIR}
          checked={valor === (modo === "llegada" ? ESPERA_AL_MAS_RAPIDO : ESPERA_SIN_ELEGIR)}
          onChange={(evento) => alCambiar(evento.target.value)}
          className="size-5 shrink-0 accent-navy"
        />
        <span className="min-w-0">
          <span className="block text-base font-bold">
            {modo === "llegada" ? "Próximo turno más rápido" : "Dejarla sin elegir (Próximo turno)"}
            {modo === "llegada" && (
              <span className="ml-2 inline-block rounded-full bg-navy px-2 py-0.5 align-middle text-xs font-bold text-white">Recomendado</span>
            )}
          </span>
          <span className="block text-sm text-texto-2">
            {modo === "llegada"
              ? "Con quien se libere primero, contando las reservas que vienen"
              : "Pasa con quien se libere primero, hasta que alguien la asigne"}
          </span>
        </span>
      </label>

      {datos.profesionales.length > 0 && (
        <p className="pt-2 text-[13px] font-semibold tracking-[0.06em] text-texto-2 uppercase">O elegir a una persona</p>
      )}
      {datos.profesionales.map((opcion) => (
        <label key={opcion.id} className={OPCION}>
          <input
            type="radio"
            name={nombre}
            value={opcion.id}
            checked={valor === opcion.id}
            onChange={(evento) => alCambiar(evento.target.value)}
            className="size-5 shrink-0 accent-navy"
          />
          <span
            aria-hidden="true"
            className={cn("grid size-9 shrink-0 place-items-center rounded-full font-serif text-lg font-medium", COLOR_DE_CIRCULO[opcion.color])}
          >
            {opcion.nombre.charAt(0).toLocaleUpperCase("es-CL")}
          </span>
          <span className="min-w-0">
            <span className="block text-base font-bold break-words">
              {opcion.nombre}
              {opcion.libreAhora && <span className="font-bold text-[#0b5d55]"> · libre</span>}
            </span>
            <span className="block text-sm text-texto-2">{opcion.detalle}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
