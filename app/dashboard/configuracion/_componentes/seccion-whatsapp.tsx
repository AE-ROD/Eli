import { MessageCircle } from "lucide-react"
import { Insignia } from "@/components/comunes/insignia"
import { Aviso } from "@/components/panel/aviso"
import { EncabezadoDeTarjeta } from "@/components/panel/encabezado-de-tarjeta"
import { TARJETA_DEL_PANEL, RELLENO_DE_TARJETA } from "@/components/panel/estilos"
import { cn } from "@/lib/utils"
import { puedeVerWhatsappDelNegocio, type Actor } from "@/lib/permisos"
import { leerEstadoDeWhatsapp } from "@/lib/whatsapp-estado"

const numero = (valor: number) => new Intl.NumberFormat("es-CL").format(valor)

/** "2026-12" → "diciembre". */
function nombreDelMes(mes: string): string {
  const [año, n] = mes.split("-").map(Number)
  if (!año || !n) return "este mes"
  return new Intl.DateTimeFormat("es-CL", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(año, n - 1, 1)))
}

/**
 * (servidor) La tarjeta "WhatsApp" dentro de Configuración › Mensajes a
 * clientes. Sólo la dueña (`puedeVerWhatsappDelNegocio`); a los demás no se les
 * monta. Lee lo suyo (`lib/whatsapp-estado.ts`, con el negocio de la sesión).
 *
 * Sin WhatsApp en el servidor sólo dice que Eli lo está conectando. Con él,
 * dice qué se manda y cuánto lleva el mes frente a lo que incluye el plan. No
 * hay interruptor propio: va encendido mientras el servidor lo tenga y sólo
 * le llega a quien aceptó recibir mensajes por WhatsApp.
 */
export async function SeccionWhatsapp({ actor }: { actor: Actor }) {
  if (!puedeVerWhatsappDelNegocio(actor)) return null
  const estado = await leerEstadoDeWhatsapp(actor.businessId)
  if (!estado) return null

  return (
    <section aria-labelledby="titulo-whatsapp" className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA, "mt-6")}>
      <EncabezadoDeTarjeta
        id="titulo-whatsapp"
        nivel={3}
        titulo="WhatsApp"
        subtitulo="Recordatorios y confirmaciones desde el número de Eli"
        icono={{ figura: MessageCircle }}
        accion={<Insignia tono={estado.activo ? "lima" : "gris"}>{estado.activo ? "Activo" : "Apagado"}</Insignia>}
      />

      {!estado.activo ? (
        <Aviso tono="info" className="mt-5">
          Eli todavía está conectando WhatsApp. Mientras tanto, los recordatorios y las confirmaciones salen por correo, como siempre.
        </Aviso>
      ) : (
        <>
          <p className="mt-5 text-sm text-texto-2">
            Eli le manda por WhatsApp el recordatorio de su hora (con los botones «Confirmo» y «No puedo ir») y la confirmación de su reserva,
            sólo a quien aceptó recibir mensajes por WhatsApp. El correo sale siempre, también como respaldo.
          </p>
          <div className="mt-4 rounded-[20px] bg-superficie p-4 squircle sm:p-5">
            <p className="text-[13px] text-texto-2">Este mes ({nombreDelMes(estado.mes)})</p>
            <p className="mt-1 font-serif text-3xl font-medium text-navy">
              {numero(estado.cuota.usados)} de {numero(estado.cuota.incluidos)}
              <span className="ml-2 font-sans text-sm font-normal text-texto-2">mensajes</span>
            </p>
          </div>
          {!estado.cuota.disponible && (
            <Aviso tono="atencion" className="mt-3">
              Llegaste al tope de mensajes de WhatsApp que incluye tu plan este mes. Los avisos siguen saliendo por correo.
            </Aviso>
          )}
        </>
      )}
    </section>
  )
}
