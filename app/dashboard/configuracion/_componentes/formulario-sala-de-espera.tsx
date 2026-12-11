"use client"

import { useId, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { AnimatePresence } from "framer-motion"
import { Copy, Link2, MonitorPlay, Power, RefreshCw, Tv } from "lucide-react"
import { Boton } from "@/components/comunes/boton"
import { BotonPrimario } from "@/components/comunes/boton-primario"
import { Aviso } from "@/components/panel/aviso"
import { EncabezadoDeTarjeta } from "@/components/panel/encabezado-de-tarjeta"
import { RELLENO_DE_TARJETA, TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { ModalConfirmar } from "@/components/panel/modal-confirmar"
import { pedir, type Resultado } from "@/lib/peticiones"
import { cn } from "@/lib/utils"

const URL_DEL_ENLACE = "/api/configuracion/sala-de-espera"

/** POST: genera el enlace o lo renueva; devuelve la ruta con el token, una sola vez. */
const generarEnlace = (): Promise<Resultado<{ activo: true; enlace: string }>> =>
  pedir(URL_DEL_ENLACE, "No se pudo generar el enlace", { method: "POST" })

/** DELETE: apaga el enlace. */
const apagarEnlace = (): Promise<Resultado<{ activo: false }>> =>
  pedir(URL_DEL_ENLACE, "No se pudo apagar el enlace", { method: "DELETE" })

/** El origen de la página no cambia mientras está abierta: no hay a qué suscribirse. */
const sinSuscripcion = () => () => {}

type Pregunta = "renovar" | "apagar"

/**
 * La tarjeta "Sala de espera": el enlace de sólo lectura para el televisor del
 * local. La dueña lo activa (se muestra UNA vez, para copiarlo), lo renueva (el
 * anterior deja de servir en el acto) o lo apaga. Sólo ella llega acá
 * (`SeccionSalaDeEspera`). La sala por dentro del panel se abre aparte, con
 * sesión.
 */
export function FormularioSalaDeEspera({ activoInicial }: { activoInicial: boolean }) {
  const idDelTitulo = useId()
  const [activo, setActivo] = useState(activoInicial)
  // El enlace en claro, sólo mientras esta página lo tiene: se muestra una vez y no se puede volver a pedir.
  const [ruta, setRuta] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState<"activar" | Pregunta | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const [error, setError] = useState("")
  const [anuncio, setAnuncio] = useState("")
  const origen = useSyncExternalStore(sinSuscripcion, () => window.location.origin, () => "")
  const enlace = ruta ? `${origen}${ruta}` : ""

  const generar = async (accion: "activar" | "renovar") => {
    if (trabajando) return
    setError("")
    setAnuncio("")
    setTrabajando(accion)
    const resultado = await generarEnlace()
    setTrabajando(null)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setPregunta(null)
    setActivo(true)
    setRuta(resultado.datos.enlace)
    setAnuncio(accion === "renovar" ? "Enlace renovado. El anterior ya no funciona." : "Enlace activado")
  }

  const apagar = async () => {
    if (trabajando) return
    setError("")
    setAnuncio("")
    setTrabajando("apagar")
    const resultado = await apagarEnlace()
    setTrabajando(null)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setPregunta(null)
    setActivo(false)
    setRuta(null)
    setAnuncio("Enlace apagado")
  }

  const copiar = async () => {
    setError("")
    try {
      await navigator.clipboard.writeText(enlace)
      setAnuncio("Enlace copiado")
    } catch {
      setError("No se pudo copiar solo. Selecciona el enlace y cópialo a mano.")
    }
  }

  return (
    <section aria-labelledby={idDelTitulo} className={cn(TARJETA_DEL_PANEL, RELLENO_DE_TARJETA)}>
      <EncabezadoDeTarjeta
        id={idDelTitulo}
        nivel={3}
        titulo="Sala de espera"
        subtitulo="Una pantalla para el televisor: quién espera con cada profesional"
        icono={{ figura: Tv }}
      />

      <p className="mt-4 text-sm text-texto-2">
        Muestra una columna por profesional con quién se está atendiendo y quién espera con cada uno. Es sólo para mirar: nadie puede cambiar nada desde ahí. Genera un enlace y ábrelo en el navegador de la tele del local. Si no quieres usar un enlace, abre la sala desde tu panel.
      </p>

      <div className="mt-5 rounded-[20px] bg-superficie p-4 squircle sm:p-5">
        <p className="text-sm font-medium text-navy">{activo ? "El enlace está activo" : "El enlace está apagado"}</p>

        {activo && enlace && (
          <>
            <p className="mt-2 font-mono text-sm break-all text-navy select-all">{enlace}</p>
            <Aviso tono="atencion" rol="status" className="mt-3">
              Cópialo ahora: por seguridad no lo volvemos a mostrar. Quien tenga este enlace ve la sala de espera sin iniciar sesión (nombre, servicio y hora). Si lo pierdes, genera uno nuevo.
            </Aviso>
            <Boton variante="secundario" tamano="sm" onClick={copiar} className="mt-3">
              <Copy aria-hidden="true" className="size-4" strokeWidth={2} />
              Copiar enlace
            </Boton>
          </>
        )}
        {activo && !enlace && (
          <p className="mt-1 text-sm text-texto-2">
            Por seguridad no se vuelve a mostrar. Si necesitas verlo otra vez, renuévalo: el anterior deja de funcionar.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          {!activo ? (
            <BotonPrimario
              type="button"
              tamaño="sm"
              icono={<Link2 className="h-4 w-4" />}
              cargando={trabajando === "activar"}
              onClick={() => void generar("activar")}
            >
              Activar enlace
            </BotonPrimario>
          ) : (
            <>
              <Boton variante="secundario" tamano="sm" onClick={() => setPregunta("renovar")} disabled={trabajando !== null}>
                <RefreshCw aria-hidden="true" className="size-4" strokeWidth={2} />
                Renovar enlace
              </Boton>
              <Boton variante="fantasma" tamano="sm" onClick={() => setPregunta("apagar")} disabled={trabajando !== null}>
                <Power aria-hidden="true" className="size-4" strokeWidth={2} />
                Apagar enlace
              </Boton>
            </>
          )}
        </div>

        <Link
          href="/dashboard/sala"
          className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-navy underline-offset-4 hover:underline anillo-foco rounded-boton"
        >
          <MonitorPlay aria-hidden="true" className="size-4" strokeWidth={2} />
          Abrir la sala de espera en el panel
        </Link>
      </div>

      <p role="status" className="sr-only">
        {anuncio}
      </p>
      {error && <Aviso className="mt-4">{error}</Aviso>}

      <AnimatePresence>
        {pregunta === "renovar" && (
          <ModalConfirmar
            key="renovar"
            titulo="¿Renovar el enlace?"
            descripcion="Se genera un enlace nuevo y el anterior deja de funcionar en el acto: la tele del local mostrará un aviso hasta que abras el enlace nuevo."
            textoConfirmar="Renovar el enlace"
            textoCancelar="Dejarlo como está"
            trabajando={trabajando === "renovar"}
            aviso={error}
            onConfirmar={() => void generar("renovar")}
            onCerrar={() => setPregunta(null)}
          />
        )}
        {pregunta === "apagar" && (
          <ModalConfirmar
            key="apagar"
            titulo="¿Apagar el enlace?"
            descripcion="El enlace deja de funcionar: la tele del local ya no podrá mostrar la sala de espera. Puedes generar uno nuevo cuando quieras. Desde tu panel la sala se sigue viendo."
            textoConfirmar="Apagar el enlace"
            textoCancelar="Dejarlo encendido"
            peligro
            trabajando={trabajando === "apagar"}
            aviso={error}
            onConfirmar={() => void apagar()}
            onCerrar={() => setPregunta(null)}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
