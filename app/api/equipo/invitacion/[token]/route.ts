import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"
import { hashDeToken } from "@/lib/tokens"
import { normalizarEmail } from "@/lib/validaciones"

// GET /api/equipo/invitacion/[token] — consultar datos de la invitación (público).
// Lo pide cualquiera que tenga el enlace, así que responde sólo lo que la
// pantalla de aceptar muestra: nada más del negocio.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  // Público y sin sesión: sin tope, cualquiera podía probar tokens a ritmo de
  // script y leer el nombre y el correo de cada invitación que acertara. Va
  // antes de buscar el token, así que también cuentan los que no existen.
  // Mismo límite que `aceptar` (`auth`, por IP): el `proxy` deja estas rutas
  // fuera del límite del panel porque cada una trae el suyo.
  const { permitido } = await verificarLimite("auth", obtenerIp(request))
  if (!permitido) {
    return NextResponse.json({ error: "Demasiados intentos, intenta más tarde" }, { status: 429 })
  }

  const { token } = await params

  // La base guarda el hash del token (lib/tokens.ts), no el token del enlace.
  const invitacion = await prisma.workerInvitation.findUnique({
    where: { tokenHash: hashDeToken(token) },
    include: { business: { select: { name: true, type: true } } },
  })

  if (!invitacion) {
    return NextResponse.json({ error: "Invitación no encontrada" }, { status: 404 })
  }

  if (invitacion.acceptedAt) {
    return NextResponse.json({ error: "Esta invitación ya fue aceptada" }, { status: 410 })
  }

  if (invitacion.expiresAt < new Date()) {
    return NextResponse.json({ error: "Esta invitación ha expirado" }, { status: 410 })
  }

  // Si ese correo ya tiene cuenta en Eli: la pantalla ofrece iniciar sesión en
  // vez de pedir una contraseña nueva que el servidor rechazaría. Quien tiene
  // el enlace ya ve el correo en la pantalla, así que esto no le revela nada
  // de otras cuentas.
  const cuenta = await prisma.user.findFirst({
    where: { email: { equals: normalizarEmail(invitacion.email), mode: "insensitive" } },
    select: { id: true },
  })

  return NextResponse.json({
    cuentaExistente: !!cuenta,
    nombre: invitacion.name,
    email: invitacion.email,
    rol: invitacion.role,
    negocio: invitacion.business.name,
    // Para nombrar el rol con la palabra del rubro ("Odontólogo" en una clínica dental).
    rubro: invitacion.business.type,
  })
}
