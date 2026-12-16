"use client"

import { useId, useState, type FormEvent } from "react"
import { Boton } from "@/components/comunes/boton"
import { CampoFormulario } from "@/components/comunes/campo-formulario"
import { FRASES } from "../_vista"

interface PropsDeCanje {
  /** Si el canje está en marcha (el servidor todavía no respondió): el botón no deja repetirlo. */
  trabajando: boolean
  /** El error del servidor, debajo del campo. */
  error: string
  alCanjear: (codigo: string) => void
  alCerrar: () => void
  /** Se vuelve a escribir: el error anterior ya no vale. */
  alEscribir: () => void
}

/** El campo del código con su botón «Canjear». Los errores van bajo el campo y no recargan nada. */
export function CanjeDeCodigo({ trabajando, error, alCanjear, alCerrar, alEscribir }: PropsDeCanje) {
  const idDelFormulario = useId()
  const [codigo, setCodigo] = useState("")
  const [vacio, setVacio] = useState(false)

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    if (trabajando) return
    if (!codigo.trim()) return setVacio(true)
    setVacio(false)
    alCanjear(codigo)
  }

  return (
    <form id={idDelFormulario} onSubmit={enviar} noValidate className="space-y-4" aria-label={FRASES.codigo.encabezado}>
      <CampoFormulario
        etiqueta={FRASES.codigo.campo}
        value={codigo}
        onChange={(evento) => {
          setCodigo(evento.target.value)
          setVacio(false)
          alEscribir()
        }}
        error={vacio ? "Escribe tu código" : error || undefined}
        autoFocus
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        placeholder="ELI-TU-NEGOCIO-12M-ABCD"
        maxLength={80}
        className="uppercase placeholder:normal-case"
      />
      <p className="text-[13px] text-texto-2">{FRASES.codigo.ayuda}</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <Boton type="button" variante="fantasma" onClick={alCerrar} className="w-full sm:w-auto">
          {FRASES.codigo.cerrar}
        </Boton>
        <Boton type="submit" cargando={trabajando} className="w-full sm:w-auto">
          {FRASES.codigo.boton}
        </Boton>
      </div>
    </form>
  )
}
