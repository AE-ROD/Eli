"use client"

import { useId, useState, type FormEvent } from "react"
import { Plus } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { Aviso } from "@/components/panel/aviso"
import { CAMPO, CAMPO_CON_ERROR, ERROR_DE_CAMPO, ETIQUETA, RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { MESES_DE_UN_CODIGO, textoDeMeses } from "@/lib/plataforma-textos"
import { cn } from "@/lib/utils"
import { crearCodigo, type Codigo } from "./datos"

interface PropsDeFormularioDeCodigo {
  alCrear: (codigo: Codigo) => void
}

export function FormularioDeCodigo({ alCrear }: PropsDeFormularioDeCodigo) {
  const idDeEtiqueta = useId()
  const idDeMeses = useId()
  const [etiqueta, setEtiqueta] = useState("")
  const [meses, setMeses] = useState<number>(12)
  const [errorDeEtiqueta, setErrorDeEtiqueta] = useState("")
  const [aviso, setAviso] = useState("")
  const [creando, setCreando] = useState(false)

  const enviar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (creando) return
    setAviso("")
    const limpia = etiqueta.trim()
    if (limpia.length < 2) return setErrorDeEtiqueta("Escribe al menos 2 caracteres.")
    setErrorDeEtiqueta("")

    setCreando(true)
    const resultado = await crearCodigo({ etiqueta: limpia, meses })
    setCreando(false)
    if (!resultado.ok) return setAviso(resultado.error)
    setEtiqueta("")
    alCrear(resultado.datos)
  }

  return (
    <form onSubmit={enviar} noValidate className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-4")}>
      <div>
        <h2 className="font-serif text-xl text-navy">Crear un código</h2>
        <p className="text-sm text-texto-2">Sirve una sola vez y regala el plan Equipo por la duración que elijas.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div>
          <label htmlFor={idDeEtiqueta} className={ETIQUETA}>
            Nombre del negocio o persona
          </label>
          <input
            id={idDeEtiqueta}
            value={etiqueta}
            maxLength={60}
            autoComplete="off"
            aria-invalid={errorDeEtiqueta ? true : undefined}
            aria-describedby={errorDeEtiqueta ? `${idDeEtiqueta}-error` : undefined}
            onChange={(evento) => setEtiqueta(evento.target.value)}
            className={cn(CAMPO, errorDeEtiqueta && CAMPO_CON_ERROR)}
          />
          {errorDeEtiqueta && (
            <p id={`${idDeEtiqueta}-error`} className={ERROR_DE_CAMPO}>
              {errorDeEtiqueta}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={idDeMeses} className={ETIQUETA}>
            Duración
          </label>
          <select
            id={idDeMeses}
            value={meses}
            onChange={(evento) => setMeses(Number(evento.target.value))}
            className={cn(CAMPO, "cursor-pointer")}
          >
            {MESES_DE_UN_CODIGO.map((opcion) => (
              <option key={opcion} value={opcion}>
                {textoDeMeses(opcion)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {aviso && <Aviso>{aviso}</Aviso>}

      <Boton type="submit" cargando={creando} icono={<Plus />} className="w-full sm:w-auto">
        {creando ? "Creando…" : "Crear código"}
      </Boton>
    </form>
  )
}
