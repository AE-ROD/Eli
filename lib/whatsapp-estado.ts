import { prisma } from "@/lib/prisma"
import { fechaYMinutosEn, zonaDelNegocio } from "@/lib/zona-horaria"
import { whatsappActivo } from "@/lib/whatsapp"
import { cuotaDisponible, type CuotaDeWhatsapp } from "@/lib/whatsapp-cuotas"

/**
 * (servidor) Lo que la dueña ve de WhatsApp en Configuración › Mensajes a
 * clientes. Con WhatsApp apagado en el servidor (faltan variables de entorno)
 * sólo se dice eso: ni cuota ni números. `businessId` sale de la sesión.
 */
export type EstadoDeWhatsapp = { activo: false } | { activo: true; mes: string; cuota: CuotaDeWhatsapp }

export async function leerEstadoDeWhatsapp(businessId: string, ahora: Date = new Date()): Promise<EstadoDeWhatsapp | null> {
  if (!whatsappActivo()) return { activo: false }
  const negocio = await prisma.business.findFirst({ where: { id: businessId }, select: { plan: true, timezone: true } })
  if (!negocio) return null
  const cuota = await cuotaDisponible(prisma, businessId, negocio.plan, ahora, negocio.timezone)
  return { activo: true, mes: fechaYMinutosEn(ahora, zonaDelNegocio(negocio.timezone)).fecha.slice(0, 7), cuota }
}
