import type { ReactNode } from "react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"

/**
 * Las piezas con que cada `loading.tsx` del panel arma el esqueleto de su
 * pantalla: la barra fija del celular y el encabezado con la medida de
 * `BarraSuperior`, y el cuerpo con el ancho y el relleno de la página real,
 * para que nada salte cuando llegue.
 *
 * Los bloques son decorativos (`Esqueleto` no lo lee el lector de pantalla):
 * lo que se oye es el texto de `role="status"`, y `aria-busy` marca la zona
 * como en carga. El brillo ya se queda quieto con "reducir movimiento"
 * (`Esqueleto`), acá no se repite.
 */

interface PropsDePantallaCargando {
  /** Lo que oye el lector de pantalla: "Cargando la agenda". */
  etiqueta: string
  /** El ancho y el relleno del cuerpo de la página real: `max-w-4xl px-4 …`. */
  cuerpo?: string
  /** Sin botón de acción a la derecha del título (las pantallas que no tienen). */
  sinAccion?: boolean
  children: ReactNode
}

export const CUERPO_ESTANDAR = "px-4 pt-4 pb-12 sm:px-6 escritorio:pt-8"

export function PantallaCargando({ etiqueta, cuerpo = CUERPO_ESTANDAR, sinAccion = false, children }: PropsDePantallaCargando) {
  return (
    <div aria-busy="true" className="min-h-dvh">
      <p role="status" className="sr-only">
        {etiqueta}
      </p>

      {/* El sitio de la barra fija del celular (`BarraSuperior`): 56 px con su borde, el menú y el título. */}
      <div aria-hidden="true" className="border-b border-borde bg-tarjeta pt-[env(safe-area-inset-top)] escritorio:hidden">
        <div className="flex h-14 items-center gap-2 px-2">
          <div className="size-11 rounded-boton bg-superficie" />
          <Esqueleto className="h-5 w-32" />
        </div>
      </div>

      {/* El encabezado: en el celular sólo el subtítulo (el título va en la barra); en el computador, antetítulo, título y subtítulo. */}
      <div aria-hidden="true" className="px-4 pt-3 sm:px-6 escritorio:pt-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-x-6">
          <div className="min-w-0 flex-1">
            <Esqueleto className="h-3 w-24 max-escritorio:hidden" />
            <Esqueleto className="mt-3 h-9 w-3/4 max-w-72 max-escritorio:hidden" />
            <Esqueleto className="h-3.5 w-3/5 max-w-sm escritorio:mt-3 escritorio:h-4" />
          </div>
          {!sinAccion && <Esqueleto className="h-11 w-40 rounded-boton max-escritorio:hidden" />}
        </div>
      </div>

      <div aria-hidden="true" className={cuerpo}>
        {children}
      </div>
    </div>
  )
}

interface PropsDeTarjetaCargando {
  /** Cuántas líneas de texto, además del título. */
  lineas?: number
  /** Sin la línea del título. */
  sinTitulo?: boolean
  className?: string
  children?: ReactNode
}

/** Una tarjeta del panel con un título y unas líneas grises. */
export function TarjetaCargando({ lineas = 2, sinTitulo = false, className, children }: PropsDeTarjetaCargando) {
  return (
    <div className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-3", className)}>
      {!sinTitulo && <Esqueleto className="h-5 w-1/3" />}
      {Array.from({ length: lineas }, (_, linea) => (
        <Esqueleto key={linea} className={linea === lineas - 1 && lineas > 1 ? "w-2/3" : undefined} />
      ))}
      {children}
    </div>
  )
}

interface PropsDeFilasCargando {
  cantidad?: number
  /** El círculo de la foto o de la inicial, a la izquierda. */
  conCirculo?: boolean
  /** Algo a la derecha de cada fila: una cifra, una etiqueta. */
  conCifra?: boolean
  className?: string
}

/** Filas de lista de 56 px (`FILA_DE_LISTA`): un renglón grande, otro chico y, si se pide, una cifra. */
export function FilasCargando({ cantidad = 4, conCirculo = false, conCifra = false, className }: PropsDeFilasCargando) {
  return (
    <div className={cn("divide-y divide-borde", className)}>
      {Array.from({ length: cantidad }, (_, fila) => (
        <div key={fila} className="flex min-h-14 items-center gap-3 py-2 escritorio:min-h-16">
          {conCirculo && <Esqueleto forma="circulo" className="size-10" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Esqueleto className="w-2/5" />
            <Esqueleto className="h-2.5 w-3/5" />
          </div>
          {conCifra && <Esqueleto className="h-5 w-16" />}
        </div>
      ))}
    </div>
  )
}

/**
 * El cuerpo del inicio mientras llega: las tres cifras del día (en el celular,
 * chicas y en fila; en el computador, tarjetas) y debajo la lista del día con
 * el resumen de clientes al lado. Lo usa el `loading.tsx` del panel y el
 * inicio mismo mientras se sabe qué rol tiene quien entró.
 */
export function CuerpoDelInicioCargando() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="grid grid-cols-3 gap-2 escritorio:hidden">
        {[0, 1, 2].map((cifra) => (
          <div key={cifra} className="flex h-[66px] flex-col justify-between rounded-[16px] bg-tarjeta px-2.5 py-2.5 shadow-sm squircle">
            <Esqueleto className="h-[22px] w-12 rounded-campo" />
            <Esqueleto className="h-2.5 w-full" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 max-escritorio:hidden sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        {[0, 1, 2].map((tarjeta) => (
          <div key={tarjeta} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "space-y-3")}>
            <Esqueleto className="h-4 w-1/2" />
            <Esqueleto className="h-8 w-24 rounded-campo" />
            <Esqueleto className="h-3.5 w-3/4" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <TarjetaCargando lineas={3} className="lg:col-span-2" />
        <TarjetaCargando lineas={2} />
      </div>
    </div>
  )
}

/**
 * El botón "Sala de espera" del Tablero (secundario chico, con su ícono)
 * mientras llega: mismo alto (`h-9`) y casi el mismo ancho. Lo usan el
 * `loading.tsx` del Tablero y el Tablero mismo mientras no sabe el rol, para
 * que el botón aparezca en su sitio sin empujar las columnas.
 */
export function BotonDeSalaDeEsperaCargando() {
  return <Esqueleto className="h-9 w-38 rounded-boton" />
}
