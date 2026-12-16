"use client"

import { useEffect, useRef } from "react"
import { PartyPopper } from "lucide-react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Boton } from "@/components/comunes/boton"
import { FRASES, fechaLarga } from "../_vista"

/**
 * Las dos pantallas completas del canje de un código: la de carga (un
 * esqueleto con la forma de la de bienvenida, para que nada salte cuando
 * llega) y la bienvenida. Van encima del panel (`fixed inset-0`), así que el
 * celular y el computador ven lo mismo.
 */

const CAPA = "fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-crema px-6 py-10 text-navy"

/** «Canjeando tu código…»: el esqueleto de la bienvenida. Con «reducir movimiento» el brillo queda quieto (`Esqueleto`). */
export function PantallaDeCargaDelCanje() {
  return (
    <div aria-busy="true" className={CAPA}>
      <p role="status" className="sr-only">
        {FRASES.codigo.cargando}
      </p>
      <div aria-hidden="true" className="flex w-full max-w-md flex-col items-center gap-5 text-center">
        <Esqueleto forma="circulo" className="size-16" />
        <Esqueleto className="h-9 w-4/5" />
        <Esqueleto className="h-6 w-3/5" />
        <Esqueleto className="h-4 w-2/5" />
        <Esqueleto className="mt-4 h-12 w-48 rounded-boton" />
      </div>
    </div>
  )
}

interface PropsDeBienvenida {
  meses: number
  /** ISO. */
  hasta: string
  zona: string
  alIrAlPanel: () => void
}

/** «¡Bienvenido a Eli! Tu plan Equipo por 12 meses», con hasta cuándo vale y el botón al panel. */
export function PantallaDeBienvenida({ meses, hasta, zona, alIrAlPanel }: PropsDeBienvenida) {
  const titulo = useRef<HTMLHeadingElement>(null)

  // El foco va al título: quien usa lector de pantalla oye la bienvenida, y el teclado queda a un Tab del botón.
  useEffect(() => {
    titulo.current?.focus()
  }, [])

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="bienvenida-titulo" className={CAPA}>
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-turquesa-suave squircle">
          <PartyPopper className="size-8" strokeWidth={1.75} />
        </span>
        <h1
          id="bienvenida-titulo"
          ref={titulo}
          tabIndex={-1}
          className="mt-2 font-serif text-[2rem] leading-[1.1] font-medium tracking-[-0.5px] outline-none"
        >
          {FRASES.bienvenida.titulo}
        </h1>
        <p className="text-xl font-medium text-pretty">{FRASES.bienvenida.plan(meses)}</p>
        <p className="text-texto-2">{FRASES.bienvenida.vale(fechaLarga(hasta, zona))}</p>
        <Boton tamano="lg" className="mt-6 w-full sm:w-auto" onClick={alIrAlPanel}>
          {FRASES.bienvenida.boton}
        </Boton>
      </div>
    </div>
  )
}
