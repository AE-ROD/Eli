"use client"

import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { Esqueleto } from "@/components/comunes/esqueleto"
import { Boton } from "@/components/comunes/boton"
import { Aviso } from "@/components/panel/aviso"
import { CAMPO, CAMPO_CON_ERROR, ERROR_DE_CAMPO, ETIQUETA } from "@/components/panel/estilos"
import { MarcoDeModal } from "@/components/panel/marco-de-modal"
import { deCentavos } from "@/lib/atenciones"
import { formatearMonto, montoParaEscribir } from "@/lib/dinero"
import {
  NOMBRE_DE_LA_ETAPA_DEL_ODONTOGRAMA,
  errorDePiezaYCaras,
  type EtapaRespuesta,
  type OrigenDeVersion,
  type PlanRespuesta,
  type PrestacionRespuesta,
} from "@/lib/edicion-del-plan"
import { carasDe, nombreDeCara, nombreDePieza, ordenarCaras, piezasDe, type Cara } from "@/lib/odontograma"
import { cn } from "@/lib/utils"
import {
  agregarEtapa,
  agregarPrestacion,
  cambiarEstadoDePrestacion,
  cambiarPrestacion,
  cambiarValorDePrestacion,
  crearVersionDelPlan,
  correrDias,
  leerCitasDelPaciente,
  leerOdontologos,
  leerServicios,
  type CambiosDePrestacion,
  type CitaDelPaciente,
  type PrestacionNueva,
  type ServicioDeLaClinica,
} from "../_datos"
import { citasParaAgendar, cuandoEsLaCita, leerValor } from "../_formato"
import type { UsuarioDeLaFicha } from "./ficha-del-paciente"

/**
 * Los dos botones del pie de cada modal, uno al lado del otro (también en el
 * celular, donde quedan fijos al pie de la hoja: apilados le quitaban al
 * formulario el alto que el teclado deja libre).
 * `esperando`: todavía falta algo para poder confirmar (lo que se elige está cargando).
 *
 * Los modales que crean algo (versión, etapa, prestación) y el del valor
 * mandan una sola vez: un candado (`enviado`) frena el segundo envío de un
 * doble clic aunque el botón todavía no se vea cargando, y si sale bien
 * `guardando` no se suelta: el botón sigue cargando mientras el modal se
 * desvanece, en vez de volver a habilitarse y crear otro igual. Sólo un error
 * suelta el candado.
 */
function PieDelModal({
  texto,
  form,
  guardando,
  esperando = false,
  alCerrar,
}: {
  texto: string
  /** El id del `<form>`: el pie va en el `pie` del marco, fuera de él (en el celular, fijo abajo de la hoja). */
  form: string
  guardando: boolean
  esperando?: boolean
  alCerrar: () => void
}) {
  return (
    <div className="flex gap-3 escritorio:pt-1">
      <Boton type="button" variante="secundario" className="w-full" disabled={guardando} onClick={alCerrar}>
        Cancelar
      </Boton>
      <Boton type="submit" form={form} className="w-full" cargando={guardando || esperando}>
        {texto}
      </Boton>
    </div>
  )
}

interface PropsDeCampoDeValor {
  /** El `useId` del modal: el campo es `${id}-valor`. */
  id: string
  valor: string
  error?: string
  placeholder: string
  autoFocus?: boolean
  alCambiar: (texto: string) => void
}

/** El valor de una prestación, en pesos: el de "Agregar prestación" y el de "Completar el valor" o "Cambiar el valor". */
function CampoDeValor({ id, valor, error, placeholder, autoFocus = false, alCambiar }: PropsDeCampoDeValor) {
  return (
    <div>
      <label htmlFor={`${id}-valor`} className={ETIQUETA}>
        Valor
      </label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-texto-2">
          $
        </span>
        <input
          id={`${id}-valor`}
          autoFocus={autoFocus}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error-valor` : undefined}
          className={cn(CAMPO, "pl-7 text-base tabular-nums", error && CAMPO_CON_ERROR)}
        />
      </div>
      {error && (
        <p id={`${id}-error-valor`} className={ERROR_DE_CAMPO}>
          {error}
        </p>
      )}
    </div>
  )
}

// ─── Nueva versión ───────────────────────────────────────────────────────────

interface PropsDeModalNuevaVersion {
  pacienteId: string
  /** La versión vigente, o `null` si el paciente todavía no tiene plan. */
  versionVigente: number | null
  conOdontograma: boolean
  alTerminar: (plan: PlanRespuesta) => void
  alCerrar: () => void
}

/**
 * Armar el plan, o una versión nueva: desde el odontograma, copiando la
 * vigente, o vacía. Con un plan vigente se dice qué pasa con él: queda como
 * versión anterior.
 */
export function ModalNuevaVersion({ pacienteId, versionVigente, conOdontograma, alTerminar, alCerrar }: PropsDeModalNuevaVersion) {
  const opciones: { id: OrigenDeVersion; titulo: string; texto: string }[] = [
    ...(conOdontograma
      ? [
          {
            id: "odontograma" as const,
            titulo: "Desde el odontograma",
            texto: `Una etapa «${NOMBRE_DE_LA_ETAPA_DEL_ODONTOGRAMA}» con una restauración por cada pieza con caries y una exodoncia por cada extracción indicada, del odontograma guardado.`,
          },
        ]
      : []),
    ...(versionVigente !== null
      ? [{ id: "copia" as const, titulo: "Copiando la versión vigente", texto: "Parte igual a la vigente, con lo aprobado y lo agendado, para cambiarla." }]
      : []),
    { id: "vacio", titulo: "Vacía", texto: "Sin etapas: las agregas tú." },
  ]
  const [desde, setDesde] = useState<OrigenDeVersion>(opciones[0].id)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const enviado = useRef(false)
  const id = useId()

  const armar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviado.current) return
    enviado.current = true
    setAviso("")
    setGuardando(true)
    const resultado = await crearVersionDelPlan(pacienteId, desde)
    if (!resultado.ok) {
      enviado.current = false
      setGuardando(false)
      return setAviso(resultado.error)
    }
    alTerminar(resultado.datos)
  }

  return (
    <MarcoDeModal
      titulo={versionVigente === null ? "Armar el plan de tratamiento" : `Versión ${versionVigente + 1} del plan`}
      descripcion={
        versionVigente === null
          ? "Elige con qué empieza. Después se agregan etapas y prestaciones."
          : `La versión ${versionVigente} deja de estar vigente y queda como anterior.`
      }
      bloqueado={guardando}
      ancho="lg"
      alCerrar={alCerrar}
      pie={<PieDelModal texto={versionVigente === null ? "Armar el plan" : `Armar la versión ${versionVigente + 1}`} guardando={guardando} form={`${id}-formulario`} alCerrar={alCerrar} />}
    >
      <form id={`${id}-formulario`} onSubmit={armar} className="space-y-5">
        <fieldset>
          <legend className={ETIQUETA}>Con qué empieza</legend>
          <div className="space-y-2">
            {opciones.map((opcion) => (
              <label
                key={opcion.id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[16px] border-[1.5px] px-4 py-3 squircle",
                  desde === opcion.id ? "border-navy bg-lila-suave/60" : "border-borde hover:bg-superficie"
                )}
              >
                <input
                  type="radio"
                  name={`${id}-desde`}
                  value={opcion.id}
                  checked={desde === opcion.id}
                  onChange={() => setDesde(opcion.id)}
                  className="anillo-foco mt-1 size-4 shrink-0 cursor-pointer accent-navy"
                />
                <span>
                  <span className="block font-medium">{opcion.titulo}</span>
                  <span className="mt-0.5 block text-sm text-texto-2">{opcion.texto}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}

// ─── Nueva etapa ─────────────────────────────────────────────────────────────

export function ModalNuevaEtapa({ pacienteId, alTerminar, alCerrar }: { pacienteId: string; alTerminar: (plan: PlanRespuesta) => void; alCerrar: () => void }) {
  const [nombre, setNombre] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const enviado = useRef(false)
  const id = useId()

  const agregar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviado.current) return
    if (nombre.trim() === "") return setAviso("Escribe el nombre de la etapa")
    enviado.current = true
    setAviso("")
    setGuardando(true)
    const resultado = await agregarEtapa(pacienteId, nombre.trim())
    if (!resultado.ok) {
      enviado.current = false
      setGuardando(false)
      return setAviso(resultado.error)
    }
    alTerminar(resultado.datos)
  }

  return (
    <MarcoDeModal
      titulo="Agregar etapa"
      descripcion="Una etapa son tratamientos que se hacen juntos y se aprueban juntos. Va al final del plan, por aprobar."
      bloqueado={guardando}
      alCerrar={alCerrar}
      pie={<PieDelModal texto="Agregar etapa" guardando={guardando} form={`${id}-formulario`} alCerrar={alCerrar} />}
    >
      <form id={`${id}-formulario`} onSubmit={agregar} className="space-y-5" noValidate>
        <div>
          <label htmlFor={`${id}-nombre`} className={ETIQUETA}>
            Nombre de la etapa
          </label>
          <input
            id={`${id}-nombre`}
            autoFocus
            maxLength={80}
            placeholder="Por ejemplo, Higiene y urgencia"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className={cn(CAMPO, "text-base")}
          />
        </div>
        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}

// ─── Prestación ──────────────────────────────────────────────────────────────

interface PropsDeCamposDePiezaYCaras {
  /** El `useId` del modal: los campos son `${id}-pieza` y `${id}-error-caras`. */
  id: string
  /** El número de la pieza como texto; "" es boca completa. */
  pieza: string
  caras: Cara[]
  error?: string
  alElegirPieza: (texto: string) => void
  alAlternarCara: (cara: Cara) => void
}

/** Qué lado del diente es cada cara, dicho en llano, debajo de su nombre. */
const AYUDA_DE_CARA: Record<Cara, string> = {
  V: "hacia el labio o la mejilla",
  P: "hacia el paladar",
  L: "hacia la lengua",
  M: "hacia el centro de la boca",
  D: "hacia el fondo de la boca",
  O: "la que mastica",
  I: "el borde que corta",
}

/** La pieza (o boca completa) y sus caras: los de "Agregar prestación" y los de "Editar prestación". */
function CamposDePiezaYCaras({ id, pieza, caras, error, alElegirPieza, alAlternarCara }: PropsDeCamposDePiezaYCaras) {
  const numeroDePieza = pieza === "" ? null : Number(pieza)
  const carasPosibles = numeroDePieza === null ? [] : carasDe(numeroDePieza)
  return (
    <>
      <div>
        <label htmlFor={`${id}-pieza`} className={ETIQUETA}>
          Pieza
        </label>
        <select
          id={`${id}-pieza`}
          autoFocus
          value={pieza}
          onChange={(e) => alElegirPieza(e.target.value)}
          className={cn(CAMPO, "cursor-pointer text-base")}
        >
          <option value="">Boca completa</option>
          <optgroup label="Dentición permanente">
            {piezasDe("permanente").map((numero) => (
              <option key={numero} value={numero}>
                {numero} · {nombreDePieza(numero)}
              </option>
            ))}
          </optgroup>
          <optgroup label="Dentición temporal">
            {piezasDe("temporal").map((numero) => (
              <option key={numero} value={numero}>
                {numero} · {nombreDePieza(numero)}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {numeroDePieza !== null && (
        <fieldset aria-describedby={error ? `${id}-error-caras` : undefined}>
          <legend className={ETIQUETA}>Caras del diente (sólo si el tratamiento es en algunas)</legend>
          <p className="-mt-1 mb-2 text-xs text-pretty text-texto-2">Cada cara es un lado del diente. Marca las que se tratan.</p>
          <div className="flex flex-wrap gap-2">
            {carasPosibles.map((cara) => (
              <label
                key={cara}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-[14px] border-[1.5px] px-3 text-sm squircle",
                  caras.includes(cara) ? "border-navy bg-lila-suave/60" : "border-borde hover:bg-superficie"
                )}
              >
                <input
                  type="checkbox"
                  checked={caras.includes(cara)}
                  onChange={() => alAlternarCara(cara)}
                  className="anillo-foco size-4 shrink-0 cursor-pointer accent-navy"
                />
                <span className="flex flex-col leading-tight">
                  <span className="capitalize">{nombreDeCara(cara)}</span>
                  <span className="text-xs text-texto-2">{AYUDA_DE_CARA[cara]}</span>
                </span>
              </label>
            ))}
          </div>
          {error && (
            <p id={`${id}-error-caras`} className={ERROR_DE_CAMPO}>
              {error}
            </p>
          )}
        </fieldset>
      )}
    </>
  )
}

/** El valor del selector de profesional: nadie, el dueño o un miembro (su id). */
const SIN_ASIGNAR = ""
const DEL_DUEÑO = "duenio"

interface PropsDeModalPrestacion {
  pacienteId: string
  etapa: EtapaRespuesta
  usuario: UsuarioDeLaFicha
  alTerminar: (plan: PlanRespuesta) => void
  alCerrar: () => void
}

/**
 * Una prestación nueva en una etapa por aprobar: la pieza (o boca completa) y
 * sus caras, la prestación (un servicio de la clínica, que trae su nombre y
 * su precio, o un nombre escrito), quién la hace y el valor. La pieza y las
 * caras se revisan con la regla del servidor (`errorDePiezaYCaras`).
 */
export function ModalPrestacion({ pacienteId, etapa, usuario, alTerminar, alCerrar }: PropsDeModalPrestacion) {
  const [pieza, setPieza] = useState("")
  const [caras, setCaras] = useState<Cara[]>([])
  const [servicioId, setServicioId] = useState("")
  const [nombre, setNombre] = useState("")
  const [profesional, setProfesional] = useState(usuario.rol === "owner" ? DEL_DUEÑO : (usuario.memberId ?? SIN_ASIGNAR))
  const [valor, setValor] = useState("")
  const [servicios, setServicios] = useState<ServicioDeLaClinica[] | null>(null)
  const [odontologos, setOdontologos] = useState<{ id: string; nombre: string }[]>([])
  const [errores, setErrores] = useState<{ caras?: string; nombre?: string; valor?: string }>({})
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const enviado = useRef(false)
  const id = useId()

  // Si no llegan, se dice: sin los servicios queda escribir el nombre; sin el equipo, elegirse a sí misma o nadie.
  const [avisoDeCarga, setAvisoDeCarga] = useState<string[]>([])

  // Los servicios, para todos; el equipo, sólo para la dueña (el servidor no se lo da a nadie más).
  useEffect(() => {
    let vigente = true
    leerServicios().then((resultado) => {
      if (!vigente) return
      setServicios(resultado.ok ? resultado.datos : [])
      if (!resultado.ok) setAvisoDeCarga((previos) => [...previos, `${resultado.error.replace(/\.?$/, ".")} Puedes escribir el nombre de la prestación.`])
    })
    if (usuario.rol === "owner") {
      leerOdontologos().then((resultado) => {
        if (!vigente) return
        if (resultado.ok) setOdontologos(resultado.datos)
        else setAvisoDeCarga((previos) => [...previos, `${resultado.error.replace(/\.?$/, ".")} Por ahora sólo puedes elegirte a ti o dejarla sin asignar.`])
      })
    }
    return () => {
      vigente = false
    }
  }, [usuario.rol])

  const numeroDePieza = pieza === "" ? null : Number(pieza)
  const servicio = servicios?.find((candidato) => candidato.id === servicioId) ?? null

  const elegirPieza = (texto: string) => {
    setPieza(texto)
    // Las caras que la pieza nueva no tiene se sueltan.
    const posibles: Cara[] = texto === "" ? [] : carasDe(Number(texto))
    setCaras((previas) => previas.filter((cara) => posibles.includes(cara)))
    setErrores((previos) => ({ ...previos, caras: undefined }))
  }

  const elegirServicio = (otroId: string) => {
    setServicioId(otroId)
    const elegido = servicios?.find((candidato) => candidato.id === otroId)
    // El precio del servicio, para verlo y cambiarlo si hace falta.
    if (elegido) setValor(elegido.price !== null ? montoParaEscribir(elegido.price) : "")
    setErrores((previos) => ({ ...previos, nombre: undefined }))
  }

  const alternarCara = (cara: Cara) => {
    setCaras((previas) => (previas.includes(cara) ? previas.filter((c) => c !== cara) : ordenarCaras([...previas, cara])))
    setErrores((previos) => ({ ...previos, caras: undefined }))
  }

  const agregar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviado.current) return
    const errorDeCaras = errorDePiezaYCaras(numeroDePieza, caras) ?? undefined
    const errorDeNombre = !servicio && nombre.trim() === "" ? "Escribe qué prestación es o elige un servicio" : undefined
    const leido = leerValor(valor)
    const errorDeValor = leido.ok ? undefined : leido.error
    setErrores({ caras: errorDeCaras, nombre: errorDeNombre, valor: errorDeValor })
    if (errorDeCaras || errorDeNombre || !leido.ok) return

    const datos: PrestacionNueva = {
      pieza: numeroDePieza,
      caras,
      ...(servicio && { serviceId: servicio.id }),
      ...(nombre.trim() !== "" && { nombre: nombre.trim() }),
      ...(leido.centavos !== null && { valorCents: leido.centavos }),
      ...(profesional === DEL_DUEÑO ? { delDueño: true } : profesional !== SIN_ASIGNAR ? { memberId: profesional } : {}),
    }
    enviado.current = true
    setAviso("")
    setGuardando(true)
    const resultado = await agregarPrestacion(pacienteId, etapa.id, datos)
    if (!resultado.ok) {
      enviado.current = false
      setGuardando(false)
      return setAviso(resultado.error)
    }
    alTerminar(resultado.datos)
  }

  const yo = usuario.nombre ? `Yo (${usuario.nombre})` : "Yo"

  return (
    <MarcoDeModal
      titulo="Agregar prestación"
      antetitulo={`Etapa ${etapa.orden} · ${etapa.nombre}`}
      bloqueado={guardando}
      ancho="lg"
      alCerrar={alCerrar}
      pie={<PieDelModal texto="Agregar prestación" guardando={guardando} form={`${id}-formulario`} alCerrar={alCerrar} />}
    >
      <form id={`${id}-formulario`} onSubmit={agregar} className="space-y-5" noValidate>
        <CamposDePiezaYCaras
          id={id}
          pieza={pieza}
          caras={caras}
          error={errores.caras}
          alElegirPieza={elegirPieza}
          alAlternarCara={alternarCara}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-servicio`} className={ETIQUETA}>
              Servicio de la clínica
            </label>
            <select
              id={`${id}-servicio`}
              value={servicioId}
              onChange={(e) => elegirServicio(e.target.value)}
              disabled={servicios === null}
              className={cn(CAMPO, "cursor-pointer text-base")}
            >
              <option value="">{servicios === null ? "Cargando servicios..." : "Ninguno: escribo el nombre"}</option>
              {(servicios ?? []).map((candidato) => (
                <option key={candidato.id} value={candidato.id}>
                  {candidato.name}
                  {candidato.price !== null ? ` · ${formatearMonto(candidato.price)}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-nombre`} className={ETIQUETA}>
              {servicio ? "Nombre (si no es el del servicio)" : "Nombre de la prestación"}
            </label>
            <input
              id={`${id}-nombre`}
              maxLength={120}
              placeholder={servicio?.name ?? "Por ejemplo, Destartraje"}
              value={nombre}
              onChange={(e) => {
                setNombre(e.target.value)
                setErrores((previos) => ({ ...previos, nombre: undefined }))
              }}
              aria-invalid={errores.nombre ? true : undefined}
              aria-describedby={errores.nombre ? `${id}-error-nombre` : undefined}
              className={cn(CAMPO, "text-base", errores.nombre && CAMPO_CON_ERROR)}
            />
            {errores.nombre && (
              <p id={`${id}-error-nombre`} className={ERROR_DE_CAMPO}>
                {errores.nombre}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-profesional`} className={ETIQUETA}>
              Quién la hace
            </label>
            <select
              id={`${id}-profesional`}
              value={profesional}
              onChange={(e) => setProfesional(e.target.value)}
              className={cn(CAMPO, "cursor-pointer text-base")}
            >
              {usuario.rol === "owner" && <option value={DEL_DUEÑO}>{yo}</option>}
              {usuario.rol !== "owner" && usuario.memberId && <option value={usuario.memberId}>{yo}</option>}
              {odontologos.map((odontologo) => (
                <option key={odontologo.id} value={odontologo.id}>
                  {odontologo.nombre}
                </option>
              ))}
              <option value={SIN_ASIGNAR}>Sin asignar</option>
            </select>
          </div>
          <CampoDeValor
            id={id}
            valor={valor}
            error={errores.valor}
            placeholder={servicio ? "El del servicio" : "0"}
            alCambiar={(texto) => {
              setValor(texto)
              setErrores((previos) => ({ ...previos, valor: undefined }))
            }}
          />
        </div>

        {avisoDeCarga.map((texto) => (
          <Aviso key={texto} tono="atencion">
            {texto}
          </Aviso>
        ))}
        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}

// ─── Editar pieza, caras y nombre ────────────────────────────────────────────

interface PropsDeModalEditarPrestacion {
  pacienteId: string
  prestacion: PrestacionRespuesta
  /** "Restauración (pieza 16)". */
  nombre: string
  alTerminar: (plan: PlanRespuesta) => void
  alCerrar: () => void
}

/**
 * Corregir la pieza, las caras o el nombre de una prestación de una etapa
 * por aprobar (en una aprobada el servidor no lo deja: ese presupuesto ya se
 * aceptó). Se manda sólo lo que cambió; la pieza y las caras se revisan con
 * la regla del servidor (`errorDePiezaYCaras`). El valor y quién la hace se
 * cambian en la tabla.
 */
export function ModalEditarPrestacion({ pacienteId, prestacion, nombre: titulo, alTerminar, alCerrar }: PropsDeModalEditarPrestacion) {
  const [pieza, setPieza] = useState(prestacion.pieza === null ? "" : String(prestacion.pieza))
  const [caras, setCaras] = useState<Cara[]>(prestacion.caras as Cara[])
  const [nombre, setNombre] = useState(prestacion.nombre)
  const [errores, setErrores] = useState<{ caras?: string; nombre?: string }>({})
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const enviado = useRef(false)
  const id = useId()

  const elegirPieza = (texto: string) => {
    setPieza(texto)
    const posibles: Cara[] = texto === "" ? [] : carasDe(Number(texto))
    setCaras((previas) => previas.filter((cara) => posibles.includes(cara)))
    setErrores((previos) => ({ ...previos, caras: undefined }))
  }

  const alternarCara = (cara: Cara) => {
    setCaras((previas) => (previas.includes(cara) ? previas.filter((c) => c !== cara) : ordenarCaras([...previas, cara])))
    setErrores((previos) => ({ ...previos, caras: undefined }))
  }

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviado.current) return
    const numeroDePieza = pieza === "" ? null : Number(pieza)
    const errorDeCaras = errorDePiezaYCaras(numeroDePieza, caras) ?? undefined
    const errorDeNombre = nombre.trim() === "" ? "Escribe qué prestación es" : undefined
    setErrores({ caras: errorDeCaras, nombre: errorDeNombre })
    if (errorDeCaras || errorDeNombre) return

    const cambios: CambiosDePrestacion = {}
    const cambioLaPieza = numeroDePieza !== prestacion.pieza
    const cambiaronLasCaras = caras.join(",") !== ordenarCaras(prestacion.caras as Cara[]).join(",")
    if (cambioLaPieza) cambios.pieza = numeroDePieza
    // Con la pieza van siempre las caras: las de antes pueden no ser de la nueva.
    if (cambioLaPieza || cambiaronLasCaras) cambios.caras = caras
    if (nombre.trim() !== prestacion.nombre) cambios.nombre = nombre.trim()
    if (Object.keys(cambios).length === 0) return alCerrar()

    enviado.current = true
    setAviso("")
    setGuardando(true)
    const resultado = await cambiarPrestacion(pacienteId, prestacion.id, cambios)
    if (!resultado.ok) {
      enviado.current = false
      setGuardando(false)
      return setAviso(resultado.error)
    }
    alTerminar(resultado.datos)
  }

  return (
    <MarcoDeModal
      titulo="Editar prestación"
      antetitulo={titulo}
      bloqueado={guardando}
      ancho="lg"
      alCerrar={alCerrar}
      pie={<PieDelModal texto="Guardar cambios" guardando={guardando} form={`${id}-formulario`} alCerrar={alCerrar} />}
    >
      <form id={`${id}-formulario`} onSubmit={guardar} className="space-y-5" noValidate>
        <CamposDePiezaYCaras
          id={id}
          pieza={pieza}
          caras={caras}
          error={errores.caras}
          alElegirPieza={elegirPieza}
          alAlternarCara={alternarCara}
        />
        <div>
          <label htmlFor={`${id}-nombre`} className={ETIQUETA}>
            Nombre de la prestación
          </label>
          <input
            id={`${id}-nombre`}
            maxLength={120}
            value={nombre}
            onChange={(e) => {
              setNombre(e.target.value)
              setErrores((previos) => ({ ...previos, nombre: undefined }))
            }}
            aria-invalid={errores.nombre ? true : undefined}
            aria-describedby={errores.nombre ? `${id}-error-nombre` : undefined}
            className={cn(CAMPO, "text-base", errores.nombre && CAMPO_CON_ERROR)}
          />
          {errores.nombre && (
            <p id={`${id}-error-nombre`} className={ERROR_DE_CAMPO}>
              {errores.nombre}
            </p>
          )}
        </div>
        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}

// ─── Valor ───────────────────────────────────────────────────────────────────

interface PropsDeModalValor {
  pacienteId: string
  prestacion: PrestacionRespuesta
  /** "Exodoncia (pieza 38)". */
  nombre: string
  alTerminar: (plan: PlanRespuesta) => void
  alCerrar: () => void
}

/**
 * El valor de una prestación de una etapa por aprobar (en una aprobada el
 * servidor no lo deja cambiar: ese presupuesto ya se aceptó). Sobre todo para
 * completar el que falta: "Desde el odontograma" deja en $0 la prestación que
 * no tiene un servicio de la clínica que le corresponda.
 */
export function ModalValor({ pacienteId, prestacion, nombre, alTerminar, alCerrar }: PropsDeModalValor) {
  const falta = prestacion.valorCents === 0
  const [valor, setValor] = useState(falta ? "" : montoParaEscribir(deCentavos(prestacion.valorCents)))
  const [error, setError] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const enviado = useRef(false)
  const id = useId()

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (enviado.current) return
    const leido = leerValor(valor)
    if (!leido.ok) return setError(leido.error)
    if (leido.centavos === null) return setError("Escribe el valor en pesos, por ejemplo 45.000")
    enviado.current = true
    setAviso("")
    setGuardando(true)
    const resultado = await cambiarValorDePrestacion(pacienteId, prestacion.id, leido.centavos)
    if (!resultado.ok) {
      enviado.current = false
      setGuardando(false)
      return setAviso(resultado.error)
    }
    alTerminar(resultado.datos)
  }

  return (
    <MarcoDeModal
      titulo={falta ? "Completar el valor" : "Cambiar el valor"}
      descripcion={nombre}
      bloqueado={guardando}
      alCerrar={alCerrar}
      pie={<PieDelModal texto="Guardar valor" guardando={guardando} form={`${id}-formulario`} alCerrar={alCerrar} />}
    >
      <form id={`${id}-formulario`} onSubmit={guardar} className="space-y-5" noValidate>
        <CampoDeValor
          id={id}
          valor={valor}
          error={error || undefined}
          placeholder="Por ejemplo, 45.000"
          autoFocus
          alCambiar={(texto) => {
            setValor(texto)
            setError("")
          }}
        />
        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}

// ─── Agendar ─────────────────────────────────────────────────────────────────

interface PropsDeModalAgendar {
  pacienteId: string
  prestacion: PrestacionRespuesta
  /** "Restauración (pieza 16)". */
  nombre: string
  zona: string
  hoy: string
  alTerminar: (plan: PlanRespuesta) => void
  alCerrar: () => void
}

/** Hasta cuántos días por delante se ofrecen citas para agendar una prestación. */
const DIAS_HACIA_ADELANTE = 365

/**
 * Marcar una prestación como agendada pide la cita: una de las que el
 * paciente tiene por delante (pendiente o confirmada). La cita se crea en la
 * agenda; acá sólo se elige.
 */
export function ModalAgendar({ pacienteId, prestacion, nombre, zona, hoy, alTerminar, alCerrar }: PropsDeModalAgendar) {
  const [citas, setCitas] = useState<CitaDelPaciente[] | null>(null)
  // Que no se pudieran leer no es "no tiene citas por delante": se dice y se puede reintentar.
  const [errorDeCitas, setErrorDeCitas] = useState("")
  const [intento, setIntento] = useState(0)
  const [citaId, setCitaId] = useState("")
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState("")
  const id = useId()

  // Las de hoy en adelante, hasta un año: las que pueden recibir la prestación.
  useEffect(() => {
    let vigente = true
    leerCitasDelPaciente(pacienteId, hoy, correrDias(hoy, DIAS_HACIA_ADELANTE)).then((resultado) => {
      if (!vigente) return
      if (!resultado.ok) return setErrorDeCitas(resultado.error)
      const proximas = citasParaAgendar(resultado.datos, new Date())
      setCitas(proximas)
      setCitaId(proximas[0]?.id ?? "")
    })
    return () => {
      vigente = false
    }
  }, [pacienteId, hoy, intento])

  const reintentar = () => {
    setErrorDeCitas("")
    setIntento((previo) => previo + 1)
  }

  const agendar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    if (!citaId) return setAviso("Elige la cita.")
    setAviso("")
    setGuardando(true)
    const resultado = await cambiarEstadoDePrestacion(pacienteId, prestacion.id, "agendada", citaId)
    setGuardando(false)
    if (!resultado.ok) return setAviso(resultado.error)
    alTerminar(resultado.datos)
  }

  return (
    <MarcoDeModal
      titulo="¿En qué cita se hace?"
      descripcion={nombre}
      bloqueado={guardando}
      alCerrar={alCerrar}
      pie={
        citas !== null && citas.length === 0 ? (
          <div className="flex gap-3 escritorio:pt-1">
            <Boton type="button" variante="secundario" className="w-full" onClick={alCerrar}>
              Cerrar
            </Boton>
            <Boton href={`/dashboard/agenda?nueva=1&cliente=${encodeURIComponent(pacienteId)}`} className="w-full">
              Ir a la agenda
            </Boton>
          </div>
        ) : (
          <PieDelModal texto="Marcar agendada" guardando={guardando} esperando={citas === null && !errorDeCitas} form={`${id}-formulario`} alCerrar={alCerrar} />
        )
      }
    >
      <form id={`${id}-formulario`} onSubmit={agendar} className="space-y-5">
        {errorDeCitas ? (
          <Aviso
            accion={
              <Boton type="button" variante="secundario" tamano="sm" onClick={reintentar}>
                Reintentar
              </Boton>
            }
          >
            {errorDeCitas}
          </Aviso>
        ) : citas === null ? (
          <div aria-busy="true" className="space-y-2">
            <span className="sr-only">Cargando las citas del paciente...</span>
            {[0, 1, 2].map((fila) => (
              <Esqueleto key={fila} className="h-14 w-full rounded-campo" />
            ))}
          </div>
        ) : citas.length === 0 ? (
          <Aviso tono="info" titulo="El paciente no tiene citas por delante">
            Agéndale una en la agenda y vuelve a marcarla.
          </Aviso>
        ) : (
          <fieldset>
            <legend className={ETIQUETA}>Citas por delante</legend>
            <div className="space-y-2">
              {citas.map((cita) => (
                <label
                  key={cita.id}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-[16px] border-[1.5px] px-4 py-2.5 squircle",
                    citaId === cita.id ? "border-navy bg-lila-suave/60" : "border-borde hover:bg-superficie"
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-cita`}
                    value={cita.id}
                    checked={citaId === cita.id}
                    onChange={() => setCitaId(cita.id)}
                    className="anillo-foco size-4 shrink-0 cursor-pointer accent-navy"
                  />
                  <span>
                    <span className="block font-medium tabular-nums">{cuandoEsLaCita(cita.startTime, zona, hoy)}</span>
                    <span className="block text-sm text-texto-2">{cita.title}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {aviso && <Aviso>{aviso}</Aviso>}
      </form>
    </MarcoDeModal>
  )
}
