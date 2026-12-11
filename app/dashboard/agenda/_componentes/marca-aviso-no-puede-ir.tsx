import { CalendarX } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * "Avisó que no puede ir": la clienta respondió "No puedo ir" al recordatorio.
 * Naranja oscuro (pasa el contraste sobre blanco y sobre los pasteles de la
 * agenda) y siempre con un ícono: el color solo no dice nada. Sin `conTexto` se
 * ve el ícono y la frase queda para el lector de pantalla y el `title`, como
 * `MarcaConfirmo`: en un bloque angosto no hay lugar para escribirla.
 */
export function MarcaAvisoNoPuedeIr({ texto, conTexto = false, className }: { texto: string; conTexto?: boolean; className?: string }) {
  return (
    <span title={texto} className={cn("inline-flex shrink-0 items-center gap-0.5 align-middle text-xs font-semibold text-[#9A4A00]", className)}>
      <CalendarX aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
      <span className={conTexto ? undefined : "sr-only"}>{texto}</span>
    </span>
  )
}
