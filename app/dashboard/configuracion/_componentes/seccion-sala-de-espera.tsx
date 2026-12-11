import { estadoDelEnlaceDeSala } from "@/lib/sala-de-espera-servidor"
import { puedeConfigurarSalaDeEspera, type Actor } from "@/lib/permisos"
import { FormularioSalaDeEspera } from "./formulario-sala-de-espera"

/**
 * "Sala de espera" en Configuración. Sólo la dueña la ve y la cambia
 * (`puedeConfigurarSalaDeEspera`): para el resto, y en una clínica dental, no
 * se muestra nada. Lee de la base si el enlace está encendido, del negocio de
 * la sesión, y nunca el enlace mismo (sólo se guarda su hash). El ancla
 * (`#sala-de-espera`) la pone `GruposDeConfiguracion`, como la de las demás.
 */
export async function SeccionSalaDeEspera({ actor }: { actor: Actor }) {
  if (!puedeConfigurarSalaDeEspera(actor)) return null

  const estado = await estadoDelEnlaceDeSala(actor)
  if (!estado) return null

  return <FormularioSalaDeEspera activoInicial={estado.activo} />
}
