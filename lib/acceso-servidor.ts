import type { Prisma } from "@prisma/client"
import { accesoDelNegocio, cobroActivoDesde, type AccesoDelNegocio } from "@/lib/acceso"
import { prisma } from "@/lib/prisma"

/**
 * El lado servidor de `lib/acceso.ts`: lee del negocio lo que decide el acceso
 * (fin de la prueba, suscripción, si canjeó un código) y pregunta a la regla
 * pura. Siempre de la BASE, nunca de la sesión.
 */

type Db = Pick<Prisma.TransactionClient, "business">

export interface AccesoConDetalle extends AccesoDelNegocio {
  /** La fecha en que se enciende el cobro, o `null` si está apagado. */
  cobroDesde: Date | null
  suscripcion: { estado: string; plan: string; personas: number; periodoHasta: Date | null; canceladaEn: Date | null } | null
  /** El código canjeado por el negocio, si hay uno. */
  codigo: { meses: number; canjeadoEn: Date | null } | null
  pruebaTerminaEl: Date
}

/** El acceso del negocio (`null` si el negocio no existe). */
export async function leerAcceso(
  businessId: string,
  ahora: Date = new Date(),
  db: Db = prisma,
  cobroDesde: Date | null = cobroActivoDesde()
): Promise<AccesoConDetalle | null> {
  const negocio = await db.business.findUnique({
    where: { id: businessId },
    select: {
      createdAt: true,
      pruebaTerminaEl: true,
      suscripcion: { select: { estado: true, plan: true, personas: true, periodoHasta: true, canceladaEn: true } },
      codigosCanjeados: { select: { meses: true, canjeadoEn: true }, orderBy: { canjeadoEn: "desc" }, take: 1 },
    },
  })
  if (!negocio) return null

  const codigo = negocio.codigosCanjeados[0] ?? null
  const acceso = accesoDelNegocio({
    pruebaTerminaEl: negocio.pruebaTerminaEl,
    suscripcion: negocio.suscripcion,
    creadoEl: negocio.createdAt,
    ahora,
    cobroDesde,
    codigoCanjeado: codigo !== null,
  })
  return { ...acceso, cobroDesde, suscripcion: negocio.suscripcion, codigo, pruebaTerminaEl: negocio.pruebaTerminaEl }
}

/**
 * ¿El negocio quedó en modo sólo lectura? Sólo con el cobro encendido y sin
 * acceso. Con el cobro apagado ni consulta la base: devuelve `false` siempre.
 * Lo calcula `lib/auth.ts` al revalidar el token y lo aplica `proxy.ts`.
 */
export async function negocioSinAcceso(businessId: string, ahora: Date = new Date()): Promise<boolean> {
  const cobroDesde = cobroActivoDesde()
  if (!cobroDesde) return false
  const acceso = await leerAcceso(businessId, ahora, prisma, cobroDesde)
  // Un negocio que no existe no es "sin acceso": sin negocio, el token ya no trae `businessId`.
  return acceso ? !acceso.tiene : false
}
