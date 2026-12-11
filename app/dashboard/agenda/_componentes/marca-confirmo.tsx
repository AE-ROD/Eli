import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * "Confirmó": la clienta avisó con "Confirmar mi hora" que va a ir. Una marca
 * discreta (un check) para las tarjetas de la agenda. Sin `conTexto` sólo se ve
 * el check, y la palabra queda para el lector de pantalla y el `title`: en un
 * bloque angosto no hay lugar para escribirla.
 */
export function MarcaConfirmo({ texto, conTexto = false, className }: { texto: string; conTexto?: boolean; className?: string }) {
  return (
    <span title={texto} className={cn("inline-flex shrink-0 items-center gap-0.5 align-middle text-xs font-medium", className)}>
      <Check aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
      <span className={conTexto ? undefined : "sr-only"}>{texto}</span>
    </span>
  )
}
