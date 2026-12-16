import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { administradorDeSesion, respuestaNoEncontrada } from "@/lib/plataforma"

// POST /api/plataforma/codigos/[id]/anular — dar de baja un código sin canjear
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await administradorDeSesion(await getServerSession(authOptions))
  if (!admin) return respuestaNoEncontrada()

  const { id } = await params

  try {
    // Un solo paso, atómico: sólo se anula un código que nadie canjeó ni anuló
    // ya. Si entre que el administrador lo vio y tocó "Dar de baja" alguien lo
    // canjeó, el UPDATE no encuentra fila y se responde 409; nunca se anula un
    // código canjeado.
    const { count } = await prisma.codigoPromocional.updateMany({
      where: { id, canjeadoEn: null, anuladoEn: null },
      data: { anuladoEn: new Date(), anuladoPorEmail: admin.email },
    })
    if (count === 1) return NextResponse.json({ ok: true })

    // No se anuló: ¿no existe, o ya no se puede?
    const existente = await prisma.codigoPromocional.findUnique({
      where: { id },
      select: { canjeadoEn: true, anuladoEn: true },
    })
    if (!existente) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    return NextResponse.json(
      { error: existente.canjeadoEn ? "Ya se canjeó" : "Ya estaba dado de baja" },
      { status: 409 }
    )
  } catch (error) {
    registrarError("al dar de baja un código promocional", error)
    return NextResponse.json({ error: "No se pudo dar de baja el código" }, { status: 500 })
  }
}
