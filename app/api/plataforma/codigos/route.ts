import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { z } from "zod"
import type { Prisma } from "@prisma/client"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { verificarLimite } from "@/lib/rate-limit"
import { registrarError } from "@/lib/registro-de-errores"
import { respuestaDeDatosInvalidos } from "@/lib/respuesta-de-validacion"
import { CuerpoDemasiadoGrande, leerJsonConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import {
  DIAS_PARA_CANJEAR_UN_CODIGO,
  POR_PAGINA,
  administradorDeSesion,
  busquedaPedida,
  paginaPedida,
  paginar,
  respuestaNoEncontrada,
} from "@/lib/plataforma"
import {
  INTENTOS_DE_CODIGO,
  LARGO_MAXIMO_DE_ETIQUETA,
  LARGO_MINIMO_DE_ETIQUETA,
  MESES_DE_UN_CODIGO,
  dondeDeEstadoDeCodigo,
  esEstadoDeCodigo,
  estadoDeCodigo,
  generarCodigo,
  venceElCanje,
  CAMPOS_DEL_CODIGO,
  codigoParaLaPantalla,
} from "@/lib/plataforma-codigos"

// GET /api/plataforma/codigos?q=&pagina=&estado= — la lista de códigos
export async function GET(request: NextRequest) {
  const admin = await administradorDeSesion(await getServerSession(authOptions))
  if (!admin) return respuestaNoEncontrada()

  const parametros = request.nextUrl.searchParams
  const pagina = paginaPedida(parametros.get("pagina"))
  const q = busquedaPedida(parametros.get("q"))
  const estadoPedido = parametros.get("estado")
  if (estadoPedido && !esEstadoDeCodigo(estadoPedido)) {
    return NextResponse.json({ error: "El estado no es válido" }, { status: 400 })
  }

  try {
    const ahora = new Date()
    const filtros: Prisma.CodigoPromocionalWhereInput[] = []
    if (q) {
      filtros.push({
        OR: [{ codigo: { contains: q.toUpperCase() } }, { etiqueta: { contains: q, mode: "insensitive" } }],
      })
    }
    if (estadoPedido && esEstadoDeCodigo(estadoPedido)) filtros.push(dondeDeEstadoDeCodigo(estadoPedido, ahora))
    const where: Prisma.CodigoPromocionalWhereInput = filtros.length > 0 ? { AND: filtros } : {}

    const [codigos, total] = await Promise.all([
      prisma.codigoPromocional.findMany({
        where,
        select: CAMPOS_DEL_CODIGO,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: POR_PAGINA,
        skip: (pagina - 1) * POR_PAGINA,
      }),
      prisma.codigoPromocional.count({ where }),
    ])

    return NextResponse.json(
      paginar(
        codigos.map((codigo) => codigoParaLaPantalla(codigo, ahora)),
        total,
        pagina
      )
    )
  } catch (error) {
    registrarError("al listar los códigos promocionales", error)
    return NextResponse.json({ error: "No se pudo cargar la lista de códigos" }, { status: 500 })
  }
}

const crearSchema = z.object({
  etiqueta: z
    .string({ required_error: "Escribe para quién es el código", invalid_type_error: "El nombre no es válido" })
    .trim()
    .min(LARGO_MINIMO_DE_ETIQUETA, `El nombre debe tener al menos ${LARGO_MINIMO_DE_ETIQUETA} caracteres`)
    .max(LARGO_MAXIMO_DE_ETIQUETA, `El nombre no puede pasar de ${LARGO_MAXIMO_DE_ETIQUETA} caracteres`),
  meses: z
    .number({ required_error: "Elige la duración", invalid_type_error: "La duración no es válida" })
    .refine((meses) => (MESES_DE_UN_CODIGO as readonly number[]).includes(meses), {
      message: "La duración debe ser de 1, 3, 6 o 12 meses",
    }),
})

function esChoqueDeUnico(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002"
}

// POST /api/plataforma/codigos — crear un código nuevo
export async function POST(request: NextRequest) {
  const admin = await administradorDeSesion(await getServerSession(authOptions))
  if (!admin) return respuestaNoEncontrada()

  const { permitido } = await verificarLimite("plataformaCrearCodigo", `usuario:${admin.id}`)
  if (!permitido) {
    return NextResponse.json(
      { error: "Ya creaste muchos códigos en esta hora. Espera un rato e intenta de nuevo." },
      { status: 429 }
    )
  }

  try {
    const { etiqueta, meses } = crearSchema.parse(await leerJsonConTope(request))
    const meses_ = meses as (typeof MESES_DE_UN_CODIGO)[number]
    const ahora = new Date()
    // Hasta el final del día que dice el mensaje ("Vale hasta el 23"), en hora de Chile.
    const venceCanjeEn = venceElCanje(ahora, DIAS_PARA_CANJEAR_UN_CODIGO)

    // El código choca con otro sólo por mala suerte del azar (el UNIQUE de la
    // base es quien lo decide): se prueba con otro azar, unas pocas veces.
    for (let intento = 0; intento < INTENTOS_DE_CODIGO; intento++) {
      try {
        const creado = await prisma.codigoPromocional.create({
          data: {
            codigo: generarCodigo(etiqueta, meses_),
            etiqueta,
            plan: "equipo",
            meses: meses_,
            venceCanjeEn,
            creadoPorEmail: admin.email,
          },
          select: CAMPOS_DEL_CODIGO,
        })
        return NextResponse.json({ codigo: codigoParaLaPantalla(creado, ahora) }, { status: 201 })
      } catch (error) {
        if (!esChoqueDeUnico(error)) throw error
      }
    }
    registrarError("al generar un código promocional: el azar chocó varias veces", new Error("sin código libre"))
    return NextResponse.json({ error: "No se pudo generar un código. Intenta de nuevo." }, { status: 503 })
  } catch (error) {
    if (error instanceof CuerpoDemasiadoGrande) return respuestaDeCuerpoDemasiadoGrande()
    if (error instanceof z.ZodError) return respuestaDeDatosInvalidos(error)
    if (error instanceof SyntaxError) return NextResponse.json({ error: "El pedido no es válido" }, { status: 400 })
    registrarError("al crear un código promocional", error)
    return NextResponse.json({ error: "No se pudo crear el código" }, { status: 500 })
  }
}
