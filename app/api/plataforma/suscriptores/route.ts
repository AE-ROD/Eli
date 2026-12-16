import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import type { Prisma } from "@prisma/client"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { nombreDeRubro } from "@/lib/rubros"
import {
  POR_PAGINA,
  administradorDeSesion,
  busquedaPedida,
  paginaPedida,
  paginar,
  respuestaNoEncontrada,
} from "@/lib/plataforma"
import { dondeDeEstado, esEstadoDeAcceso, estadoDelNegocio } from "@/lib/plataforma-estados"
import { cobroActivoDesde } from "@/lib/acceso"

/**
 * GET /api/plataforma/suscriptores?q=&pagina=&estado= — los negocios de Eli,
 * para el administrador de la plataforma.
 *
 * LO QUE SE MUESTRA, y nada más: nombre del negocio, rubro, plan, fecha de
 * alta, estado de acceso, cuántas personas hay y nombre y correo de la dueña
 * (el dueño del producto decidió verlos para acompañar al cliente). JAMÁS
 * clientes, citas, cobros, ventas, fichas, notas ni teléfonos: cada consulta
 * escoge sus campos uno por uno (nada de `include` ni de `select` abierto).
 * No filtra por `businessId` porque es la vista de TODOS los negocios; por eso
 * la puerta es el administrador verificado (`administradorDeSesion`), y todo
 * lo demás es 404.
 */
export async function GET(request: NextRequest) {
  const admin = await administradorDeSesion(await getServerSession(authOptions))
  if (!admin) return respuestaNoEncontrada()

  const parametros = request.nextUrl.searchParams
  const pagina = paginaPedida(parametros.get("pagina"))
  const q = busquedaPedida(parametros.get("q"))
  const estadoPedido = parametros.get("estado")
  if (estadoPedido && !esEstadoDeAcceso(estadoPedido)) {
    return NextResponse.json({ error: "El estado no es válido" }, { status: 400 })
  }

  try {
    const ahora = new Date()
    // Las mismas reglas que el acceso (`lib/acceso.ts`): con el cobro encendido, la gracia inicial no es "sin acceso".
    const cobroDesde = cobroActivoDesde()
    const filtros: Prisma.BusinessWhereInput[] = []
    if (q) {
      filtros.push({
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { user: { email: { contains: q, mode: "insensitive" } } },
        ],
      })
    }
    if (estadoPedido) filtros.push(dondeDeEstado(estadoPedido as Parameters<typeof dondeDeEstado>[0], ahora, cobroDesde))
    const where: Prisma.BusinessWhereInput = filtros.length > 0 ? { AND: filtros } : {}

    const [negocios, total, resumenTotal, resumenPrueba, resumenCodigo, resumenPagando, resumenSinAcceso] =
      await Promise.all([
        prisma.business.findMany({
          where,
          select: {
            name: true,
            type: true,
            plan: true,
            createdAt: true,
            pruebaTerminaEl: true,
            user: { select: { name: true, email: true } },
            suscripcion: { select: { estado: true, periodoHasta: true } },
            codigosCanjeados: { select: { meses: true, canjeadoEn: true } },
            _count: { select: { members: { where: { archivadoEn: null } } } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          take: POR_PAGINA,
          skip: (pagina - 1) * POR_PAGINA,
        }),
        prisma.business.count({ where }),
        prisma.business.count(),
        prisma.business.count({ where: dondeDeEstado("prueba", ahora, cobroDesde) }),
        prisma.business.count({ where: dondeDeEstado("codigo", ahora, cobroDesde) }),
        prisma.business.count({ where: dondeDeEstado("activa", ahora, cobroDesde) }),
        prisma.business.count({ where: dondeDeEstado("sin-acceso", ahora, cobroDesde) }),
      ])

    const items = negocios.map((negocio) => ({
      nombre: negocio.name,
      rubro: nombreDeRubro(negocio.type),
      plan: negocio.plan,
      altaEl: negocio.createdAt,
      estado: estadoDelNegocio(negocio, ahora, cobroDesde),
      // La dueña cuenta como una persona más; los archivados ya no están en el equipo.
      personas: negocio._count.members + 1,
      duena: { nombre: negocio.user.name, correo: negocio.user.email },
    }))

    return NextResponse.json({
      ...paginar(items, total, pagina),
      resumen: {
        total: resumenTotal,
        prueba: resumenPrueba,
        codigo: resumenCodigo,
        pagando: resumenPagando,
        sinAcceso: resumenSinAcceso,
      },
    })
  } catch (error) {
    registrarError("al listar los suscriptores de la plataforma", error)
    return NextResponse.json({ error: "No se pudo cargar la lista de suscriptores" }, { status: 500 })
  }
}
