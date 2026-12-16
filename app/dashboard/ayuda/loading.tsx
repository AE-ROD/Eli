import { Esqueleto } from "@/components/comunes/esqueleto"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { PantallaCargando, TarjetaCargando } from "../_componentes/esqueleto-de-pantalla"

/** La ayuda mientras llega: el buscador y las preguntas, en el ancho de `ayuda/page.tsx`. */
export default function CargandoLaAyuda() {
  return (
    <PantallaCargando etiqueta={FRASES_DE_CARGA.ayuda} cuerpo="max-w-4xl space-y-4 px-4 pt-6 pb-12 sm:px-6 escritorio:pt-8" sinAccion>
      <Esqueleto className="h-12 w-full rounded-campo" />
      <TarjetaCargando lineas={3} />
      <TarjetaCargando lineas={3} />
    </PantallaCargando>
  )
}
