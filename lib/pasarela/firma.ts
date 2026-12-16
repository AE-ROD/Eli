import { createHash, createHmac, timingSafeEqual } from "node:crypto"

/**
 * (servidor) La firma de los avisos de Mercado Pago: la cabecera `x-signature`
 * trae `ts=<marca de tiempo>,v1=<hash>`, y el hash es el HMAC-SHA256 (en
 * hexadecimal, con la clave secreta de la aplicación) del texto:
 *
 *     id:<data.id en minúsculas>;request-id:<x-request-id>;ts:<ts>;
 *
 * Si falta `data.id` o `x-request-id`, esa parte se saca del texto. Forma
 * tomada de la documentación de notificaciones de Mercado Pago (webhooks).
 * POR CONFIRMAR: que los avisos de suscripciones (`subscription_preapproval`,
 * `subscription_authorized_payment`) se firmen igual que los de pagos; probar
 * con un aviso real del sandbox (docs/mercadopago-pasos.md).
 *
 * El `ts` sirve para descartar avisos viejos reenviados. Como el contenido
 * nunca se cree (siempre se vuelve a consultar la suscripción), un reenvío no
 * puede dañar: la tolerancia es holgada para no perder avisos legítimos.
 */

export const TOLERANCIA_DEL_TS_MS = 30 * 60 * 1000

function mismoTexto(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a, "utf8").digest(), createHash("sha256").update(b, "utf8").digest())
}

/** El texto que se firma, con las partes que faltan fuera. */
export function textoDeLaFirma(idDelDato: string | null, idDelPedido: string | null, ts: string): string {
  return (
    (idDelDato ? `id:${idDelDato.toLowerCase()};` : "") + (idDelPedido ? `request-id:${idDelPedido};` : "") + `ts:${ts};`
  )
}

export function firmaDeMercadoPago(idDelDato: string | null, idDelPedido: string | null, ts: string, secreto: string): string {
  return createHmac("sha256", secreto).update(textoDeLaFirma(idDelDato, idDelPedido, ts)).digest("hex")
}

function partesDeLaCabecera(cabecera: string): { ts: string | null; v1: string | null } {
  let ts: string | null = null
  let v1: string | null = null
  for (const parte of cabecera.split(",")) {
    const igual = parte.indexOf("=")
    if (igual < 0) continue
    const clave = parte.slice(0, igual).trim()
    const valor = parte.slice(igual + 1).trim()
    if (clave === "ts") ts = valor
    else if (clave === "v1") v1 = valor
  }
  return { ts, v1 }
}

export interface DatosDeLaFirma {
  /** La cabecera `x-signature`. */
  cabeceraDeFirma: string | null
  /** La cabecera `x-request-id`. */
  idDelPedido: string | null
  /** El `data.id` del aviso (de la URL o del cuerpo). */
  idDelDato: string | null
  secreto: string
  /** Ahora, en milisegundos. Sólo para las pruebas. */
  ahora?: number
}

/** ¿El aviso viene de Mercado Pago? Falta cualquier cosa, está mal formada o es vieja: no. */
export function firmaDeMercadoPagoValida({ cabeceraDeFirma, idDelPedido, idDelDato, secreto, ahora = Date.now() }: DatosDeLaFirma): boolean {
  if (!cabeceraDeFirma || !secreto) return false
  const { ts, v1 } = partesDeLaCabecera(cabeceraDeFirma)
  if (!ts || !v1 || !/^\d{1,16}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(v1)) return false

  // Mercado Pago pone el `ts` en milisegundos; por si viniera en segundos.
  const numero = Number(ts)
  const marca = numero < 1e11 ? numero * 1000 : numero
  if (Math.abs(ahora - marca) > TOLERANCIA_DEL_TS_MS) return false

  return mismoTexto(v1.toLowerCase(), firmaDeMercadoPago(idDelDato, idDelPedido, ts, secreto))
}
