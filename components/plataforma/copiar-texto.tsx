"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Copy } from "lucide-react"
import { Boton } from "@/components/comunes/boton"

/** Copia al portapapeles; si el navegador no lo deja (sin permiso o sin https), devuelve false. */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    return false
  }
}

interface PropsDeBotonCopiar {
  texto: string
  etiqueta: string
  variante?: "primario" | "secundario"
}

/** Un botón que copia `texto` y dice "Copiado" un momento. Si no pudo copiar, lo avisa: no se queda callado. */
export function BotonCopiar({ texto, etiqueta, variante = "secundario" }: PropsDeBotonCopiar) {
  const [estado, setEstado] = useState<"quieto" | "copiado" | "fallo">("quieto")
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (espera.current) clearTimeout(espera.current)
  }, [])

  const alTocar = async () => {
    setEstado((await copiar(texto)) ? "copiado" : "fallo")
    if (espera.current) clearTimeout(espera.current)
    espera.current = setTimeout(() => setEstado("quieto"), 2500)
  }

  return (
    <div className="flex flex-col gap-1">
      <Boton
        variante={variante}
        tamano="sm"
        className="min-h-11"
        onClick={() => void alTocar()}
        icono={estado === "copiado" ? <Check /> : <Copy />}
      >
        {estado === "copiado" ? "Copiado" : etiqueta}
      </Boton>
      <span role="status" className="text-xs text-error empty:hidden">
        {estado === "fallo" ? "No se pudo copiar. Selecciona el texto y cópialo a mano." : ""}
      </span>
    </div>
  )
}
