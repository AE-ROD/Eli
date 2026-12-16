"use client"

import { createContext, useContext, useState, type ReactNode } from "react"
import { ModalPrecios } from "@/components/panel/modal-precios"

interface PreciosContextType {
  abrirPrecios: () => void
}

const PreciosContext = createContext<PreciosContextType>({ abrirPrecios: () => {} })

export function usePrecios() {
  return useContext(PreciosContext)
}

interface Props {
  children: ReactNode
  diasTrialRestantes?: number
  /** El cobro está encendido (`COBRO_ACTIVO_DESDE`): el modal habla de activar el plan en vez de "muy pronto". */
  cobroActivo?: boolean
}

/** El modal de precios del panel. Con el cobro apagado sólo muestra los planes; encendido, lleva a "Activar mi plan". */
export function ProveedorDePrecios({ children, diasTrialRestantes, cobroActivo = false }: Props) {
  const [abierto, setAbierto] = useState(false)

  return (
    <PreciosContext.Provider value={{ abrirPrecios: () => setAbierto(true) }}>
      {children}
      <ModalPrecios abierto={abierto} onCerrar={() => setAbierto(false)} diasTrialRestantes={diasTrialRestantes} cobroActivo={cobroActivo} />
    </PreciosContext.Provider>
  )
}
