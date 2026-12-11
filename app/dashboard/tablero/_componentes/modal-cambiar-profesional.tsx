"use client"

import { useEffect, useId, useState, type FormEvent } from "react"
import { Aviso } from "@/components/panel/aviso"
import { MarcoDeModal } from "@/components/panel/marco-de-modal"
import { nombreParaPantalla } from "@/lib/fila-virtual"
import type { OpcionesDeEspera } from "@/lib/sala-de-espera"
import type { Resultado } from "@/lib/peticiones"
import { leerOpcionesDeEspera } from "../_datos"
import { BotonesDelPie } from "./botones-del-pie"
import { ESPERA_SIN_ELEGIR, SelectorDeEspera } from "./selector-de-espera"

interface PropsDeModalCambiarProfesional {
  cliente: string
  /** Con quién espera ahora; `null` si está sin asignar. */
  actualId: string | null
  aviso: string
  guardando: boolean
  /** `null` = dejarla sin elegir ("Próximo turno"). */
  onGuardar: (esperaConId: string | null) => void
  onCerrar: () => void
}

/**
 * "Cambiar de profesional": mueve a quien espera a otra columna de la sala de
 * espera, o la deja sin elegir ("Próximo turno"). Sólo dueña y encargado, y
 * mientras la atención sigue en espera.
 */
export function ModalCambiarProfesional({ cliente, actualId, aviso, guardando, onGuardar, onCerrar }: PropsDeModalCambiarProfesional) {
  const idDelFormulario = `${useId()}-formulario`
  const [opciones, setOpciones] = useState<Resultado<OpcionesDeEspera> | null>(null)
  const [valor, setValor] = useState(actualId ?? ESPERA_SIN_ELEGIR)

  useEffect(() => {
    let vigente = true
    void leerOpcionesDeEspera().then((resultado) => {
      if (vigente) setOpciones(resultado)
    })
    return () => {
      vigente = false
    }
  }, [])

  const sinCambios = valor === (actualId ?? ESPERA_SIN_ELEGIR)

  const guardar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (sinCambios) return onCerrar()
    onGuardar(valor === ESPERA_SIN_ELEGIR ? null : valor)
  }

  return (
    <MarcoDeModal
      antetitulo="Sala de espera"
      titulo="Cambiar de profesional"
      descripcion={`${nombreParaPantalla(cliente) || "La persona"} espera con otra persona o queda sin elegir.`}
      ancho="md"
      bloqueado={guardando}
      alCerrar={onCerrar}
      pie={
        <BotonesDelPie
          formulario={idDelFormulario}
          onCancelar={onCerrar}
          guardando={guardando}
          deshabilitado={opciones === null || !opciones.ok}
          mientrasGuarda="Cambiando de profesional"
        >
          Cambiar
        </BotonesDelPie>
      }
    >
      <form id={idDelFormulario} onSubmit={guardar} noValidate className="space-y-4">
        <SelectorDeEspera opciones={opciones} valor={valor} alCambiar={setValor} deshabilitado={guardando} modo="cambio" actualId={actualId} />
        {aviso && (
          <Aviso tono="error" rol="alert">
            {aviso}
          </Aviso>
        )}
      </form>
    </MarcoDeModal>
  )
}
