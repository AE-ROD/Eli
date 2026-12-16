"use client"

import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import QRCode from "qrcode"
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize } from "lucide-react"
import { Boton, clasesDeBoton } from "@/components/comunes/boton"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { MarcaDeEli } from "@/components/comunes/marca-de-eli"
import {
  SALA_CADA_MS,
  VUELTAS_SIN_RESPUESTA_PARA_APAGAR,
  type AtendiendoEnSala,
  type ColumnaDeSala,
  type PantallaDeSala,
  type TarjetaDeSala,
} from "@/lib/sala-de-espera"
import { pedirConCodigo } from "@/lib/peticiones"
import { iniciarSondeoVisible } from "@/lib/sondeo-visible"
import { cn } from "@/lib/utils"
import {
  chipsDelResumen,
  etiquetaDeTarjeta,
  fraseDeConQuien,
  fraseDeLleva,
  fraseDeQuedan,
  horaEnZona,
  inicialDe,
  tituloDeCola,
} from "./frases-de-sala"

/** El origen de la página no cambia mientras está abierta: no hay a qué suscribirse. */
const sinSuscripcion = () => () => {}

/** Un fallo se reintenta enseguida, sin esperar la próxima vuelta. */
const REINTENTO_MS = 5_000

const COLOR_DE_CIRCULO: Record<ColumnaDeSala["color"], string> = {
  turquesa: "bg-turquesa",
  azul: "bg-azul",
  lila: "bg-lila",
  naranja: "bg-naranja",
  lima: "bg-lima",
}

/** El borde y la insignia de cada tipo de tarjeta: el color acompaña al texto, no lo reemplaza. */
const ESTILO_DE_TIPO: Record<TarjetaDeSala["tipo"], { tarjeta: string; insignia: string; punto: string }> = {
  reserva: { tarjeta: "border-l-[#3B8FE0] bg-tarjeta", insignia: "bg-azul-suave text-[#0F3F72]", punto: "bg-[#3B8FE0]" },
  "sin-reserva": { tarjeta: "border-l-[#E08A2B] bg-tarjeta", insignia: "bg-naranja-suave text-[#7A3F05]", punto: "bg-[#E08A2B]" },
  atrasada: { tarjeta: "border-l-error bg-[#fff5f4]", insignia: "bg-[#fde8e6] text-[#8f1515]", punto: "bg-error" },
}

interface PropsDePantallaDeSala {
  /** De dónde se piden los datos: `/api/sala` (con sesión) o `/api/sala/publica/[slug]/[token]` (por enlace). */
  fuente: string
  /** En el panel, para volver. Por el enlace no hay adónde volver. */
  volver?: { href: string; texto: string }
  /** Con qué se le habla a quien llega por un enlace que ya no sirve. */
  mensajeSiNoSirve: string
}

type Estado =
  | { tipo: "cargando" }
  | { tipo: "listo"; sala: PantallaDeSala }
  /** El enlace se renovó o se apagó (404), o la sesión se cerró (401): no se insiste. */
  | { tipo: "no-sirve" }

/**
 * La sala de espera para el televisor o la tablet: una columna por
 * profesional con lo que atiende y quién espera con él, y "Próximo turno" para
 * quienes nadie eligió. Sólo lectura. Tapa la pantalla entera. Se actualiza
 * sola cada ~15 s mientras la pestaña está a la vista; si falla, reintenta
 * enseguida, deja lo último que tenía y apaga "En vivo" para que se note.
 * Los tamaños salen del ancho de la pantalla (`em` sobre un tamaño base): se
 * lee a 3 metros en un televisor y se desplaza de costado en una tablet.
 */
export function PantallaDeSalaDeEspera({ fuente, volver, mensajeSiNoSirve }: PropsDePantallaDeSala) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" })
  const [vueltasFallidas, setVueltasFallidas] = useState(0)
  const [ahora, setAhora] = useState<Date | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const origen = useSyncExternalStore(sinSuscripcion, () => window.location.origin, () => "")
  /** Pide la sala y la muestra. Dice cómo salió: "ok", "fallo" (se reintenta) o "no-sirve" (no se insiste). */
  const cargar = useCallback(async (): Promise<"ok" | "fallo" | "no-sirve"> => {
    const resultado = await pedirConCodigo<PantallaDeSala>(fuente, "No se pudo actualizar la sala de espera")
    if (resultado.ok) {
      setEstado({ tipo: "listo", sala: resultado.datos })
      setVueltasFallidas(0)
      return "ok"
    }
    if (resultado.codigo === 404 || resultado.codigo === 401) {
      setEstado({ tipo: "no-sirve" })
      return "no-sirve"
    }
    setVueltasFallidas((previas) => previas + 1)
    return "fallo"
  }, [fuente])

  useEffect(() => {
    let vigente = true
    let reintento: ReturnType<typeof setTimeout> | null = null
    let sigue = true
    const tocar = async () => {
      if (!vigente || !sigue) return
      const resultado = await cargar()
      if (!vigente) return
      if (resultado === "no-sirve") {
        // El enlace se renovó o se apagó, o la sesión se cerró: insistir no sirve de nada.
        sigue = false
        return
      }
      // Un fallo se reintenta enseguida, sin esperar la próxima vuelta; si sigue fallando, la vuelta siguiente lo intenta otra vez.
      if (reintento) clearTimeout(reintento)
      reintento = resultado === "fallo" ? setTimeout(() => void tocar(), REINTENTO_MS) : null
    }
    void tocar()
    // Con la pestaña oculta no se pide nada; al volver se actualiza en el acto.
    const detener = iniciarSondeoVisible({ alTocar: () => void tocar(), cadaMs: SALA_CADA_MS })
    return () => {
      vigente = false
      detener()
      if (reintento) clearTimeout(reintento)
    }
  }, [cargar])

  // El reloj: se mueve solo, sin pedir nada. Se arma en el navegador (en el servidor no hay "ahora" que coincida).
  useEffect(() => {
    const poner = () => setAhora(new Date())
    poner()
    const intervalo = setInterval(poner, 10_000)
    return () => clearInterval(intervalo)
  }, [])

  const sala = estado.tipo === "listo" ? estado.sala : null
  const filaSlug = sala?.filaSlug ?? null
  const enlaceDeLaFila = filaSlug && origen ? `${origen}/fila/${filaSlug}` : ""

  useEffect(() => {
    if (!enlaceDeLaFila) return
    let vigente = true
    QRCode.toString(enlaceDeLaFila, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#071A31", light: "#FFFFFF" } })
      .then((svg) => {
        if (vigente) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
      })
      .catch(() => {
        // Sin QR queda el enlace escrito.
      })
    return () => {
      vigente = false
    }
  }, [enlaceDeLaFila])

  const pantallaCompleta = () => {
    void document.documentElement.requestFullscreen?.().catch(() => {})
  }

  const enVivo = estado.tipo === "listo" && vueltasFallidas < VUELTAS_SIN_RESPUESTA_PARA_APAGAR

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-crema p-[0.6em] text-navy text-[length:clamp(12px,1.25vw,24px)]">
      <div className="flex shrink-0 items-center justify-between gap-3 pb-[0.4em] print:hidden">
        {volver ? (
          <Link href={volver.href} className={cn(clasesDeBoton({ variante: "fantasma", tamano: "sm" }), "text-sm")}>
            <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={2} />
            {volver.texto}
          </Link>
        ) : (
          <span />
        )}
        <Boton variante="fantasma" tamano="sm" onClick={pantallaCompleta}>
          <Maximize aria-hidden="true" className="size-4" strokeWidth={2} />
          Pantalla completa
        </Boton>
      </div>

      {estado.tipo === "no-sirve" ? (
        <div className="grid flex-1 place-items-center p-6 text-center">
          <p role="alert" className="max-w-[28em] font-serif text-[2em] leading-tight font-medium text-balance">
            {mensajeSiNoSirve}
          </p>
        </div>
      ) : (
        <>
          <Encabezado
            sala={sala}
            ahora={ahora}
            enVivo={enVivo}
            sinConexion={estado.tipo === "listo" && !enVivo}
            qr={qr}
            enlaceDeLaFila={enlaceDeLaFila}
          />
          <Leyenda enVivo={enVivo} />
          {sala ? <Tablero sala={sala} /> : <TableroCargando />}
        </>
      )}
    </div>
  )
}

// ─── Encabezado ──────────────────────────────────────────────────────────────

function Encabezado({
  sala,
  ahora,
  enVivo,
  sinConexion,
  qr,
  enlaceDeLaFila,
}: {
  sala: PantallaDeSala | null
  ahora: Date | null
  enVivo: boolean
  sinConexion: boolean
  qr: string | null
  enlaceDeLaFila: string
}) {
  const chips = sala ? chipsDelResumen(sala.resumen) : []
  const enlaceCorto = enlaceDeLaFila.replace(/^https?:\/\//, "")
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-[1.4em] gap-y-[0.5em] rounded-[1.2em] bg-tarjeta px-[1.1em] py-[0.6em] shadow-sm squircle">
      <div className="min-w-0">
        <h1 className="font-serif text-[2em] leading-none font-medium tracking-[-0.02em] break-words">{sala?.negocio.nombre ?? " "}</h1>
        <p className="mt-[0.2em] text-[1em] text-texto-2">Sala de espera</p>
      </div>

      <div>
        <p className="font-serif text-[2.5em] leading-none font-medium tabular-nums" aria-label="Hora actual">
          {ahora && sala ? horaEnZona(ahora, sala.zona) : ahora ? horaEnZona(ahora, "America/Santiago") : "--:--"}
        </p>
        <p
          role="status"
          className={cn("mt-[0.2em] inline-flex items-center gap-[0.4em] font-semibold", sinConexion ? "text-error" : "text-[#0B5D55]")}
        >
          <span
            aria-hidden="true"
            className={cn("inline-block size-[0.65em] rounded-full", enVivo ? "animate-pulse bg-[#14A08F] motion-reduce:animate-none" : "bg-error")}
          />
          {enVivo ? "En vivo" : sinConexion ? "Sin conexión, reintentando" : "Conectando…"}
        </p>
      </div>

      <ul className="flex min-w-0 flex-wrap gap-[0.4em]" aria-label="Resumen">
        {chips.map((chip) => (
          <li
            key={chip.resto}
            className={cn(
              "rounded-[0.7em] px-[0.7em] py-[0.25em] whitespace-nowrap",
              chip.alerta ? "bg-[#fde8e6] text-[#8f1515]" : "bg-superficie"
            )}
          >
            <b className="text-[1.15em] font-bold">{chip.cifra}</b> {chip.resto}
          </li>
        ))}
      </ul>

      {enlaceDeLaFila && (
        <div className="ml-auto flex items-center gap-[0.8em]">
          <div className="size-[5em] shrink-0 rounded-[0.6em] border-2 border-navy bg-white p-[0.25em]">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- un data: generado en el navegador
              <img src={qr} alt={`Código QR para anotarse en la fila: ${enlaceDeLaFila}`} className="block size-full" />
            ) : null}
          </div>
          <div className="max-w-[16em]">
            <p className="font-serif text-[1.15em] leading-tight font-medium">Anótate desde tu celular</p>
            <p className="mt-[0.2em] font-semibold break-words">
              {enlaceCorto.split("/").map((tramo, indice) => (
                <Fragment key={indice}>
                  {indice > 0 && (
                    <>
                      /<wbr />
                    </>
                  )}
                  {tramo}
                </Fragment>
              ))}
            </p>
          </div>
        </div>
      )}
    </header>
  )
}

function Leyenda({ enVivo }: { enVivo: boolean }) {
  const etiquetas: { texto: string; clases: string; punto: string }[] = [
    { texto: "Con reserva", clases: ESTILO_DE_TIPO.reserva.insignia, punto: ESTILO_DE_TIPO.reserva.punto },
    { texto: "Sin reserva", clases: ESTILO_DE_TIPO["sin-reserva"].insignia, punto: ESTILO_DE_TIPO["sin-reserva"].punto },
    { texto: "Atrasada", clases: ESTILO_DE_TIPO.atrasada.insignia, punto: ESTILO_DE_TIPO.atrasada.punto },
  ]
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-[0.6em] py-[0.5em]">
      {etiquetas.map((etiqueta) => (
        <span key={etiqueta.texto} className={cn("inline-flex items-center gap-[0.4em] rounded-full px-[0.8em] py-[0.1em] font-semibold", etiqueta.clases)}>
          <span aria-hidden="true" className={cn("inline-block size-[0.55em] rounded-full", etiqueta.punto)} />
          {etiqueta.texto}
        </span>
      ))}
      <span className="ml-auto text-texto-2">{enVivo ? "Se actualiza sola" : "Mostrando lo último que llegó"}</span>
    </div>
  )
}

// ─── Tablero de columnas ─────────────────────────────────────────────────────

/** Si hay columnas fuera de la vista a cada lado: para el degradado del borde y las flechas. */
function useDesborde(caja: { current: HTMLDivElement | null }) {
  const [desborde, setDesborde] = useState({ izquierda: false, derecha: false })
  useEffect(() => {
    const nodo = caja.current
    if (!nodo) return
    const medir = () => {
      const izquierda = nodo.scrollLeft > 1
      const derecha = nodo.scrollLeft + nodo.clientWidth < nodo.scrollWidth - 1
      setDesborde((previo) => (previo.izquierda === izquierda && previo.derecha === derecha ? previo : { izquierda, derecha }))
    }
    const cuadro = requestAnimationFrame(medir)
    nodo.addEventListener("scroll", medir, { passive: true })
    const observador = new ResizeObserver(medir)
    observador.observe(nodo)
    for (const hijo of Array.from(nodo.children)) observador.observe(hijo)
    return () => {
      cancelAnimationFrame(cuadro)
      nodo.removeEventListener("scroll", medir)
      observador.disconnect()
    }
  }, [caja])
  return desborde
}

/** Las columnas grises mientras llega la sala, con la forma de `ColumnaDeProfesional`: nadie ve un texto en un televisor vacío. */
function TableroCargando() {
  return (
    <div aria-busy="true" className="relative min-h-0 flex-1">
      <p role="status" className="sr-only">
        Cargando la sala de espera
      </p>
      <div aria-hidden="true" className="flex h-full gap-[0.5em] overflow-hidden pb-1">
        {[0, 1, 2].map((columna) => (
          <section key={columna} className={cn(CLASES_DE_COLUMNA, "bg-superficie")}>
            <div className="flex items-center gap-[0.6em]">
              <Esqueleto forma="circulo" className="size-[2.3em]" />
              <Esqueleto className="h-[1.2em] w-1/2" />
            </div>
            {[0, 1].map((persona) => (
              <Esqueleto key={persona} className="mt-[0.7em] h-[4em] w-full rounded-[0.9em]" />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

function Tablero({ sala }: { sala: PantallaDeSala }) {
  const caja = useRef<HTMLDivElement>(null)
  const desborde = useDesborde(caja)
  const mover = (direccion: -1 | 1) => {
    const nodo = caja.current
    if (nodo) nodo.scrollBy({ left: direccion * Math.max(240, nodo.clientWidth * 0.6), behavior: "smooth" })
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={caja} className="flex h-full gap-[0.5em] overflow-x-auto overflow-y-hidden pb-1 snap-x" tabIndex={0} aria-label="Columnas de la sala de espera">
        {/* "Próximo turno" va primero en una tablet (siempre a la vista) y al final en un televisor. */}
        <ColumnaDeProximoTurno proximo={sala.proximoTurno} className="max-[1279px]:order-first" />
        {sala.columnas.length === 0 && (
          <p className="flex-1 self-start rounded-[1.2em] bg-superficie p-[1em] text-[1.3em] text-texto-2">
            Hoy no hay profesionales con horario. Quienes lleguen aparecen en «Próximo turno».
          </p>
        )}
        {sala.columnas.map((columna, indice) => (
          <ColumnaDeProfesional key={`${indice}-${columna.nombre}`} columna={columna} />
        ))}
      </div>

      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 z-10 w-[4em] bg-linear-to-r from-crema to-transparent transition-opacity duration-200",
          desborde.izquierda ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0 right-0 z-10 w-[4em] bg-linear-to-l from-crema to-transparent transition-opacity duration-200",
          desborde.derecha ? "opacity-100" : "opacity-0"
        )}
      />
      {desborde.izquierda && (
        <button
          type="button"
          onClick={() => mover(-1)}
          aria-label="Ver las columnas de la izquierda"
          className="absolute top-1/2 left-1 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-tarjeta text-navy shadow-md anillo-foco print:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      )}
      {desborde.derecha && (
        <button
          type="button"
          onClick={() => mover(1)}
          aria-label="Ver las columnas de la derecha"
          className="absolute top-1/2 right-1 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-tarjeta text-navy shadow-md anillo-foco print:hidden"
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  )
}

const CLASES_DE_COLUMNA =
  "flex min-h-0 min-w-[17rem] flex-1 snap-start flex-col gap-[0.5em] overflow-hidden rounded-[1.4em] p-[0.7em] min-[1500px]:min-w-[11.5em]"

function ColumnaDeProfesional({ columna }: { columna: ColumnaDeSala }) {
  return (
    <section aria-label={`Fila de ${columna.nombre}`} className={cn(CLASES_DE_COLUMNA, "bg-superficie")}>
      <div className="flex items-center gap-[0.6em]">
        <span
          aria-hidden="true"
          className={cn("grid size-[2.3em] shrink-0 place-items-center rounded-full font-serif text-[1.3em] font-medium", COLOR_DE_CIRCULO[columna.color])}
        >
          {inicialDe(columna.nombre)}
        </span>
        <h2 className="min-w-0 font-serif text-[1.6em] leading-tight font-medium break-words">{columna.nombre}</h2>
      </div>

      {columna.atendiendo ? (
        <Atendiendo atendiendo={columna.atendiendo} />
      ) : (
        <div className="rounded-[0.9em] bg-[#0B5D55] px-[0.7em] py-[0.5em] text-white">
          <p className="text-[0.9em] font-semibold tracking-[0.08em] text-[#bfe9e3] uppercase">Libre ahora</p>
          <p className="font-serif text-[1.5em] leading-tight font-medium">Disponible</p>
          {columna.proximaReserva && <p className="text-[0.95em] text-[#e8f3f1]">Próxima reserva {columna.proximaReserva}</p>}
        </div>
      )}

      <p className="px-[0.1em] pt-[0.1em] text-[0.9em] font-semibold tracking-[0.06em] text-texto-2 uppercase">
        {tituloDeCola(columna.cola.length + columna.ocultas)}
      </p>
      <Cola tarjetas={columna.cola} ocultas={columna.ocultas} />
    </section>
  )
}

function Atendiendo({ atendiendo }: { atendiendo: AtendiendoEnSala }) {
  return (
    <div className="rounded-[0.9em] bg-navy px-[0.7em] py-[0.5em] text-white">
      <p className="text-[0.9em] font-semibold tracking-[0.08em] text-[#bfe9e3] uppercase">Atendiendo a</p>
      <p className="font-serif text-[1.5em] leading-tight font-medium break-words">{atendiendo.nombre}</p>
      {atendiendo.servicio && <p className="text-[1em] break-words text-[#e8edf2]">{atendiendo.servicio}</p>}
      <p className="mt-[0.15em] text-[0.9em] text-[#c5cfd9]">Termina ~{atendiendo.terminaA}</p>
    </div>
  )
}

function ColumnaDeProximoTurno({ proximo, className }: { proximo: PantallaDeSala["proximoTurno"]; className?: string }) {
  return (
    <section
      aria-label="Próximo turno"
      className={cn(CLASES_DE_COLUMNA, "bg-turquesa-suave shadow-[inset_0_0_0_2px_var(--color-turquesa)] min-[1500px]:flex-[1.18]", className)}
    >
      <div className="flex items-center gap-[0.6em]">
        <span aria-hidden="true" className="grid size-[2.3em] shrink-0 place-items-center rounded-full bg-white text-[1.3em] shadow-[inset_0_0_0_2px_var(--color-navy)]">
          ★
        </span>
        <h2 className="min-w-0 font-serif text-[1.6em] leading-tight font-medium">Próximo turno</h2>
      </div>
      <div className="rounded-[0.9em] bg-white px-[0.7em] py-[0.5em] shadow-[inset_0_0_0_2px_var(--color-navy)]">
        <p className="text-[0.9em] font-semibold tracking-[0.08em] text-[#0B5D55] uppercase">Llegaron sin elegir</p>
        <p className="text-[1em] leading-snug">Pasan con quien se libera primero.</p>
      </div>
      <p className="px-[0.1em] pt-[0.1em] text-[0.9em] font-semibold tracking-[0.06em] text-texto-2 uppercase">
        {proximo.tarjetas.length + proximo.ocultas === 0 ? "Nadie esperando" : `En espera · ${proximo.tarjetas.length + proximo.ocultas}`}
      </p>
      <Cola tarjetas={proximo.tarjetas} ocultas={proximo.ocultas} />
    </section>
  )
}

function Cola({ tarjetas, ocultas }: { tarjetas: TarjetaDeSala[]; ocultas: number }) {
  return (
    <ol className="flex min-h-0 flex-col gap-[0.4em] overflow-hidden">
      {tarjetas.map((tarjeta, indice) => (
        <Tarjeta key={`${indice}-${tarjeta.nombre}-${tarjeta.hora ?? tarjeta.numero ?? ""}`} tarjeta={tarjeta} />
      ))}
      {ocultas > 0 && <li className="px-[0.2em] text-[1em] font-semibold text-texto-2">y {ocultas} más</li>}
    </ol>
  )
}

function Tarjeta({ tarjeta }: { tarjeta: TarjetaDeSala }) {
  const estilo = ESTILO_DE_TIPO[tarjeta.tipo]
  const conQuien = fraseDeConQuien(tarjeta.conQuien)
  const quedan = fraseDeQuedan(tarjeta)
  const lleva = fraseDeLleva(tarjeta)
  return (
    <li className={cn("flex flex-col gap-[0.15em] rounded-[1em] border-l-[0.4em] px-[0.7em] py-[0.5em] shadow-sm", estilo.tarjeta)}>
      <div className="flex items-baseline justify-between gap-[0.4em]">
        <p className="min-w-0 text-[1.35em] leading-tight font-bold break-words">{tarjeta.nombre}</p>
        {tarjeta.sinElegir && (
          <span className="shrink-0 rounded-full px-[0.6em] text-[0.8em] font-semibold whitespace-nowrap shadow-[inset_0_0_0_2px_var(--color-navy)]">
            Sin elegir
          </span>
        )}
      </div>
      {tarjeta.servicio && <p className="text-[1em] break-words">{tarjeta.servicio}</p>}
      <p className="flex flex-wrap items-center gap-x-[0.4em]">
        <span className={cn("inline-flex items-center gap-[0.35em] rounded-full px-[0.6em] py-[0.05em] text-[0.95em] font-semibold", estilo.insignia)}>
          <span aria-hidden="true" className={cn("inline-block size-[0.5em] rounded-full", estilo.punto)} />
          {etiquetaDeTarjeta(tarjeta)}
        </span>
        {!tarjeta.llego && tarjeta.tipo !== "atrasada" && <span className="text-[0.9em] text-texto-2">Aún no llega</span>}
      </p>
      {conQuien && <p className="font-bold text-[#0B5D55]">{conQuien}</p>}
      {(quedan || lleva) && (
        <p className={cn("flex flex-wrap items-baseline gap-x-[0.5em]", tarjeta.tipo === "atrasada" && "text-[#8f1515]")}>
          {quedan && <b className="text-[1.05em] font-bold">{quedan}</b>}
          {lleva && <span className="text-[0.85em] text-texto-2">{lleva}</span>}
        </p>
      )}
    </li>
  )
}
