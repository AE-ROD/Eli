"use client"

import { useId, useRef, useState } from "react"
import { AnimatePresence } from "framer-motion"
import { Mail, MailCheck, User, UserRound, UsersRound, type LucideIcon } from "lucide-react"
import { BotonPrimario } from "@/components/comunes/boton-primario"
import { CampoFormulario } from "@/components/comunes/campo-formulario"
import { CLASES_DE_ETIQUETA } from "@/components/comunes/estilos-de-campo"
import { CuadroDeIcono } from "@/components/comunes/icono-de-modulo"
import { Aviso } from "@/components/panel/aviso"
import { MarcoDeModal } from "@/components/panel/marco-de-modal"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { nombreDelRol } from "@/lib/nombres-de-roles"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import { invitarAlEquipo, reenviarInvitacion } from "../_datos"
import { frasesDeEquipo } from "../_frases"

interface PropsDeModalInvitar {
  abierto: boolean
  onCerrar: () => void
  onInvitado: () => void
}

/**
 * Los roles que se pueden dar al invitar. El nombre de cada uno sale de
 * `nombreDelRol`, con la palabra del rubro ("Odontólogo" en una clínica
 * dental), y lo que dice cada uno, de `frasesDeEquipo`. Lo que dice cada uno
 * es lo que le permite `lib/permisos.ts`: el encargado gestiona la operación,
 * pero no define comisiones ni anula lo cobrado.
 */
const roles: readonly { id: "worker" | "admin"; icono: LucideIcon }[] = [
  { id: "worker", icono: UserRound },
  { id: "admin", icono: UsersRound },
]

export function ModalInvitar({ abierto, onCerrar, onInvitado }: PropsDeModalInvitar) {
  const [nombre, setNombre] = useState("")
  const [email, setEmail] = useState("")
  const [rol, setRol] = useState<"worker" | "admin">("worker")
  const [error, setError] = useState("")
  // Si el correo ya tenía una invitación vigente: la que se ofrece reenviar.
  const [vigenteId, setVigenteId] = useState<string | null>(null)
  const [exito, setExito] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const enviado = useRef(false)

  const resetear = () => {
    setNombre("")
    setEmail("")
    setRol("worker")
    setError("")
    setVigenteId(null)
    setExito(false)
    setEnviando(false)
  }

  const cerrar = () => {
    resetear()
    onCerrar()
  }

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    // Un doble clic llega antes de que se dibuje el botón ocupado: sin esto, dos invitaciones.
    if (enviado.current) return
    enviado.current = true
    setError("")
    setVigenteId(null)
    setEnviando(true)

    const resultado = await invitarAlEquipo({ nombre, email, rol })
    enviado.current = false

    if (!resultado.ok) {
      setError(resultado.error)
      setVigenteId(resultado.invitacionVigenteId)
      setEnviando(false)
      return
    }

    setExito(true)
    setEnviando(false)
    onInvitado()
  }

  /** La invitación vigente de ese correo, con un enlace nuevo: lo que ofrece el error. */
  const reenviarLaVigente = async () => {
    if (!vigenteId || enviado.current) return
    enviado.current = true
    setError("")
    setEnviando(true)
    const resultado = await reenviarInvitacion(vigenteId)
    enviado.current = false
    setEnviando(false)
    if (!resultado.ok) return setError(resultado.error)
    setVigenteId(null)
    setExito(true)
    onInvitado()
  }

  // El pie queda fuera del <form>: su botón de envío lo nombra con `form`.
  const idDelFormulario = useId()

  return (
    <AnimatePresence>
      {abierto && (
        <MarcoDeModal
          titulo={exito ? "Invitación enviada" : "Invitar al equipo"}
          antetitulo="Equipo"
          bloqueado={enviando}
          alCerrar={cerrar}
          // Los botones van en el pie: en el celular quedan fijos abajo de la hoja.
          pie={
            exito ? (
              <BotonPrimario onClick={cerrar} anchoCompleto variante="secundario" className="escritorio:mt-1">
                Cerrar
              </BotonPrimario>
            ) : (
              <BotonPrimario type="submit" form={idDelFormulario} anchoCompleto cargando={enviando} icono={<Mail className="h-4 w-4" />}>
                Enviar invitación
              </BotonPrimario>
            )
          }
        >
          {exito ? (
            <div>
              <CuadroDeIcono icono={MailCheck} color="turquesa" tamano="lg" />
              <p role="status" className="mt-4 text-pretty text-texto-2">
                <strong className="font-medium break-words text-navy">{nombre}</strong> recibirá un correo en{" "}
                <strong className="font-medium break-all text-navy">{email}</strong> con el enlace para unirse al equipo.
              </p>
            </div>
          ) : (
            <form id={idDelFormulario} onSubmit={enviar} className="space-y-5">
              <CampoFormulario
                etiqueta="Nombre"
                type="text"
                placeholder="Nombre de la persona"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                icono={<User className="h-4 w-4" />}
                required
              />
              <CampoFormulario
                etiqueta="Correo electrónico"
                type="email"
                placeholder="correo@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                icono={<Mail className="h-4 w-4" />}
                required
              />

              <EleccionDeRol elegido={rol} alElegir={setRol} />

              {error && (
                <Aviso
                  accion={
                    vigenteId && (
                      <BotonPrimario type="button" tamaño="sm" variante="secundario" onClick={reenviarLaVigente}>
                        Reenviar invitación
                      </BotonPrimario>
                    )
                  }
                >
                  {error}
                </Aviso>
              )}
            </form>
          )}
        </MarcoDeModal>
      )}
    </AnimatePresence>
  )
}

/** El radio no se ve: el anillo del foco lo dibuja la fila entera cuando el radio de adentro lo tiene. */
const ANILLO_DE_LA_FILA =
  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--anillo) has-focus-visible:shadow-[0_0_0_6px_var(--halo)]"

/**
 * Elegir el rol entre dos, los dos a la vista. Son radios nativos: el lector
 * de pantalla dice cuál está elegido y las flechas pasan de uno al otro. Antes
 * eran botones que no decían cuál estaba elegido.
 */
function EleccionDeRol({ elegido, alElegir }: { elegido: "worker" | "admin"; alElegir: (rol: "worker" | "admin") => void }) {
  const nombreDelGrupo = useId()
  const rubro = useRubroDelPanel()
  const { roles: descripciones } = frasesDeEquipo(vocabularioDe(rubro).palabras)

  return (
    <fieldset className="min-w-0">
      <legend className={cn(CLASES_DE_ETIQUETA, "mb-2")}>Rol</legend>
      <div className="flex flex-col gap-2">
        {roles.map((opcion) => {
          const esElElegido = elegido === opcion.id
          return (
            <label
              key={opcion.id}
              className={cn(
                "relative flex cursor-pointer items-center gap-3 rounded-campo border-[1.5px] bg-tarjeta py-3 pr-4 pl-3 text-navy squircle transition-[border-color] duration-150 ease-suave",
                ANILLO_DE_LA_FILA,
                esElElegido ? "border-navy" : "border-borde hover:border-texto-2"
              )}
            >
              <input
                type="radio"
                name={nombreDelGrupo}
                value={opcion.id}
                checked={esElElegido}
                onChange={() => alElegir(opcion.id)}
                className="sr-only"
              />
              <CuadroDeIcono icono={opcion.icono} color="turquesa" activo={esElElegido} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{nombreDelRol(opcion.id, rubro)}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-texto-2">
                  {opcion.id === "admin" ? descripciones.encargado : descripciones.quienAtiende}
                </span>
              </span>
              {/* El círculo vacío o con el punto: lo que dice que es una elección, con contraste de 3:1. */}
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] bg-tarjeta transition-colors duration-150 ease-suave",
                  esElElegido ? "border-navy" : "border-texto-2"
                )}
              >
                <span
                  className={cn(
                    "size-2.5 rounded-full bg-navy transition-transform duration-150 ease-suave",
                    esElElegido ? "scale-100" : "scale-0"
                  )}
                />
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
