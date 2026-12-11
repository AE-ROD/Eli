"use client"

import { useEffect, useId, useState, type FormEvent } from "react"
import { Aviso } from "@/components/panel/aviso"
import { MarcoDeModal } from "@/components/panel/marco-de-modal"
import { nombreParaPantalla } from "@/lib/fila-virtual"
import type { OpcionesDeEspera } from "@/lib/sala-de-espera"
import type { Resultado } from "@/lib/peticiones"
import { leerOpcionesDeEspera } from "../_datos"
import { BotonesDelPie } from "./botones-del-pie"
import { ESPERA_AL_MAS_RAPIDO, SelectorDeEspera } from "./selector-de-espera"

interface PropsDeModalDeLlegada {
  /** El cliente que llegó, tal como está en la reserva. */
  cliente: string
  /** Lo que se le va a hacer y a qué hora era su reserva, para que se sepa quién es. */
  servicio: string
  hora: string
  /** Cuánto dura lo que se le va a hacer (minutos), para afinar quién queda libre antes. */
  duracionMin: number
  aviso: string
  guardando: boolean
  /** `null` = "Próximo turno más rápido": el servidor elige. */
  onConfirmar: (esperaConId: string | null) => void
  onCerrar: () => void
}

/**
 * "Llegó" una reserva SIN profesional (sala de espera): pregunta con quién
 * espera. Por defecto, "Próximo turno más rápido (recomendado)", con la frase
 * en vivo de a quién se asignaría; o se elige a una persona de la lista, con
 * su cola. Es sólo la sugerencia: el servidor vuelve a calcularlo y valida al
 * guardar. Si no se pueden leer las opciones, igual se puede confirmar.
 */
export function ModalDeLlegada({ cliente, servicio, hora, duracionMin, aviso, guardando, onConfirmar, onCerrar }: PropsDeModalDeLlegada) {
  const idDelFormulario = `${useId()}-formulario`
  const [opciones, setOpciones] = useState<Resultado<OpcionesDeEspera> | null>(null)
  const [valor, setValor] = useState(ESPERA_AL_MAS_RAPIDO)

  useEffect(() => {
    let vigente = true
    void leerOpcionesDeEspera(duracionMin).then((resultado) => {
      if (vigente) setOpciones(resultado)
    })
    return () => {
      vigente = false
    }
  }, [duracionMin])

  const confirmar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    onConfirmar(valor === ESPERA_AL_MAS_RAPIDO ? null : valor)
  }

  return (
    <MarcoDeModal
      antetitulo="Llegada"
      titulo={`${nombreParaPantalla(cliente) || "La persona"} llegó`}
      descripcion={[servicio, hora ? `Reserva ${hora}` : ""].filter(Boolean).join(" · ")}
      ancho="md"
      bloqueado={guardando}
      alCerrar={onCerrar}
      pie={
        <BotonesDelPie formulario={idDelFormulario} onCancelar={onCerrar} guardando={guardando} mientrasGuarda="Marcando la llegada">
          Confirmar llegada
        </BotonesDelPie>
      }
    >
      <form id={idDelFormulario} onSubmit={confirmar} noValidate className="space-y-4">
        <SelectorDeEspera opciones={opciones} valor={valor} alCambiar={setValor} deshabilitado={guardando} modo="llegada" />
        {aviso && (
          <Aviso tono="error" rol="alert">
            {aviso}
          </Aviso>
        )}
      </form>
    </MarcoDeModal>
  )
}
