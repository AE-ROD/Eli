"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSession } from "next-auth/react"
import { AnimatePresence } from "framer-motion"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CircleAlert, ListX, MonitorPlay, RefreshCw, UserPlus, Users } from "lucide-react"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { Boton, clasesDeBoton } from "@/components/comunes/boton"
import { ModalAnular } from "@/components/panel/modal-anular"
import { ModalConfirmar } from "@/components/panel/modal-confirmar"
import { TARJETA_DEL_PANEL } from "@/components/panel/estilos"
import { esEstadoActivo, type EstadoActivo, type PagoPedido } from "@/lib/atenciones"
import { formatearMonto } from "@/lib/dinero"
import { formatearHora } from "@/lib/fechas"
import {
  avisoDeComisionesPendientes,
  estadoSiguiente,
  requisitoParaPasarA,
  textoDeMovimiento,
  type ColumnaDeAtencion,
  type LineaPedida,
  type PropinaPedida,
} from "@/lib/acciones-del-tablero"
import {
  actorDeSesion,
  puedeAnotarSinReserva,
  puedeAsignarLineasAOtros,
  puedeCambiarDeProfesionalEnLaSala,
  puedeCobrar,
  puedeGestionarServicios,
  puedeRegistrarPropina,
  puedeVenderPaquetes,
  puedeVaciarFilaVirtual,
  puedeVerSalaDeEspera,
  puedeVerTodoElTablero,
} from "@/lib/permisos"
import { cn } from "@/lib/utils"
import { vocabularioDe } from "@/lib/vocabulario"
import {
  agregarAbono,
  anotarSinReserva,
  anularAtencion,
  cobrarAtencion,
  cobroPedidoEnLaDireccion,
  deshacerLlegada,
  destinoDelCobro,
  guardarServicios,
  leerAtencionesDelDia,
  leerTablero,
  marcarLlegada,
  marcarNoVino,
  moverAtencion,
  quitarAbono,
  vaciarFilaDeHoy,
  aplicarSondeo,
  cambiarProfesionalDeEspera,
  type Atencion,
  type LineaDeServicio,
  type DatosSinReserva,
  type MotivoDeFallo,
  type Reserva,
  type Tablero,
} from "../_datos"
import { Aviso } from "@/components/panel/aviso"
import { TableroCargando, TableroDeColumnas, type DestinoDelFoco } from "./tablero-de-columnas"
import { ModalAnotarSinReserva } from "./modal-anotar-sin-reserva"
import { ModalDeLlegada } from "./modal-de-llegada"
import { ModalCambiarProfesional } from "./modal-cambiar-profesional"
import { ModalServicios } from "./modal-servicios"
import { ModalCobro } from "./modal-cobro"
import type { PaquetesPedidos } from "./paquetes-del-cobro"
import { ModalAbono } from "./modal-abono"
import { frasesDelTablero } from "../_frases"

/**
 * Cada cuánto se sondea solo: lo que hacen los demás en el local aparece sin
 * tocar nada. El sondeo trae sólo reservas y atenciones; el catálogo se pide
 * completo al abrir, al volver a la pestaña y tras cada acción.
 */
const RECARGA_CADA_MS = 30_000

/** Al volver a la pestaña llegan `focus` y `visibilitychange` casi juntos: con una recarga alcanza. */
const PAUSA_ENTRE_RECARGAS_MS = 2_000

/** Lo que se hace después de guardar los servicios, si el editor se abrió porque faltaba algo para avanzar. */
type Despues = { tipo: "mover"; hacia: EstadoActivo } | { tipo: "cobrar" }

type ModalAbierto =
  | { tipo: "anotar" }
  /** Sala de espera: "Llegó" una reserva sin profesional pregunta con quién espera. */
  | { tipo: "llegada"; reserva: Reserva }
  /** Sala de espera: mover a quien espera a otro profesional. */
  | { tipo: "cambiar-profesional"; atencion: Atencion }
  | { tipo: "servicios"; atencion: Atencion; requisito: string | null; despues: Despues | null }
  | { tipo: "cobro"; atencion: Atencion }
  /**
   * `rechazo`: el servidor dijo que ya entró en una caja cerrada o en una
   * liquidación, o que tiene un abono pagado al laboratorio
   * (`corregir-con-ajuste`). El modal sigue abierto con lo escrito
   * y dice cómo se corrige, en vez de cerrarse y perder el motivo (QA#12).
   */
  | { tipo: "anular"; atencion: Atencion; rechazo?: string }
  | { tipo: "vaciar-fila"; personas: number }
  /** Clínica dental: abonar a una prótesis del paciente. */
  | { tipo: "abono"; atencion: Atencion }
  /**
   * "Cobrar" desde la agenda con la atención todavía en espera o en atención,
   * o con la reserva sin llegada: se pregunta antes de moverla, y al
   * confirmar se lleva a "Por cobrar" y se abre el cobro.
   */
  | { tipo: "llevar-a-cobrar"; nombre: string; atencion: Atencion | null; reservaId: string | null }

type ModalDeServicios = Extract<ModalAbierto, { tipo: "servicios" }>

/** `Martes, 6 de octubre`, con mayúscula inicial. */
function fechaLarga(instante: number): string {
  const fecha = new Date(instante).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" })
  return fecha.charAt(0).toUpperCase() + fecha.slice(1)
}

/** "Guardar", o "Guardar y …" con lo que se va a hacer después. */
function textoParaGuardar(atencion: Atencion, despues: Despues | null): string {
  if (!despues) return "Guardar"
  if (despues.tipo === "cobrar") return "Guardar y cobrar"
  const accion = textoDeMovimiento(atencion.estado, despues.hacia)
  return `Guardar y ${accion.charAt(0).toLowerCase()}${accion.slice(1)}`
}

/** La columna de una atención: la de su estado. Las anuladas no tienen; por las dudas, "En espera". */
function columnaDe(atencion: Atencion): ColumnaDeAtencion {
  return esEstadoActivo(atencion.estado) || atencion.estado === "finalizada" ? atencion.estado : "en-espera"
}

/** La tarjeta de una atención, en la columna donde estaba: adonde vuelve el foco si se recarga. */
const tarjetaDe = (atencion: Atencion): DestinoDelFoco => ({ atencionId: atencion.id, columna: columnaDe(atencion) })

/**
 * El Tablero. `salaDeEsperaVisible` lo decide el servidor con la sesión (ver
 * `page.tsx`): el panel siembra la sesión recién al hidratar, así que sin esto
 * el HTML no sabría si dibujar "Sala de espera" y el botón aparecería (o un
 * bloque gris desaparecería) empujando las columnas.
 */
export function PantallaDelTablero({ salaDeEsperaVisible = false }: { salaDeEsperaVisible?: boolean }) {
  const { data: sesion, status: estadoDeSesion } = useSession()
  const router = useRouter()
  const actor = actorDeSesion(sesion)
  const rubro = useRubroDelPanel()
  // Sala de espera por profesional: dueña y encargado la ven, eligen con quién espera quien llega y mueven a alguien de profesional.
  const conSalaDeEspera = puedeCambiarDeProfesionalEnLaSala(actor)
  // Las palabras del rubro: "Tablero" / "Sala de espera", "No vino" / "No asistió", "servicio" / "prestación".
  // Memorizadas: `recargar` depende de ellas, y una copia nueva en cada dibujo la recrearía y reiniciaría el intervalo de recarga.
  const palabras = useMemo(() => vocabularioDe(rubro).palabras, [rubro])
  const frases = useMemo(() => frasesDelTablero(palabras), [palabras])

  const [tablero, setTablero] = useState<Tablero | null>(null)
  const [errorDeCarga, setErrorDeCarga] = useState("")
  /** El instante de la última recarga: contra él se mide lo atrasado y el "hace cuánto". */
  const [ahora, setAhora] = useState(0)
  const [aviso, setAviso] = useState("")
  /** Lo que conviene saber después de cobrar, sin ser un error: líneas que quedaron sin % de comisión (#65). */
  const [avisoDeCobro, setAvisoDeCobro] = useState("")
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set())
  /** Adonde va el foco cuando se dibuje lo que cambió (ver `DestinoDelFoco`). */
  const [foco, setFoco] = useState<DestinoDelFoco | null>(null)

  const [modal, setModal] = useState<ModalAbierto | null>(null)
  const [avisoDelModal, setAvisoDelModal] = useState("")
  const [guardando, setGuardando] = useState(false)
  /** Sube cada vez que un abono falla: el modal vuelve a leer las prótesis y su saldo. */
  const [versionDelAbono, setVersionDelAbono] = useState(0)

  // El número del último pedido de recarga: si llega la respuesta de uno
  // anterior (más lento), se descarta en vez de pisar datos más nuevos.
  const ultimoPedido = useRef(0)
  const inicioDeLaUltimaRecarga = useRef(0)
  // Si ya llegó un tablero completo (con su catálogo), y cuántas recargas
  // completas están en camino: el sondeo de sólo atenciones espera a ambas.
  const hayCatalogo = useRef(false)
  const completasEnCamino = useRef(0)

  // Guardas contra el doble envío. El estado (`guardando`, `enCurso`) dibuja
  // el botón ocupado, pero recién en el render siguiente: un doble clic o un
  // Enter repetido llegaban antes y mandaban el pedido dos veces. El segundo
  // encontraba la atención ya movida y avisaba "La atención cambió" aunque la
  // acción hubiera salido bien. Un ref se lee al instante.
  const enviandoDesdeUnModal = useRef(false)
  const idsEnviando = useRef(new Set<string>())

  /** Pide el tablero completo y lo muestra. Devuelve lo que llegó, o `null` si falló o ya había otro pedido más nuevo. */
  const recargar = useCallback(async (): Promise<Tablero | null> => {
    const numero = ++ultimoPedido.current
    inicioDeLaUltimaRecarga.current = Date.now()
    // El día se calcula en cada recarga: si la pestaña sigue abierta pasada
    // la medianoche, la siguiente recarga ya trae el día nuevo.
    completasEnCamino.current++
    const resultado = await leerTablero(new Date(), palabras)
    completasEnCamino.current--
    if (numero !== ultimoPedido.current) return null

    setAhora(Date.now())
    if (!resultado.ok) {
      setErrorDeCarga(resultado.error)
      return null
    }
    hayCatalogo.current = true
    setTablero(resultado.datos)
    setErrorDeCarga("")
    return resultado.datos
  }, [palabras])

  /**
   * El sondeo de cada 30 segundos: sólo reservas y atenciones, que son lo que
   * cambia; el catálogo que ya se ve se conserva. Si todavía no hay catálogo
   * (la primera carga falló), pide el tablero completo. Si hay una recarga
   * completa en camino, no pide nada: ésa ya trae todo, y una respuesta más
   * nueva sin catálogo la descartaría.
   */
  const sondear = useCallback(async (): Promise<void> => {
    if (!hayCatalogo.current) {
      await recargar()
      return
    }
    if (completasEnCamino.current > 0) return

    const numero = ++ultimoPedido.current
    inicioDeLaUltimaRecarga.current = Date.now()
    const resultado = await leerAtencionesDelDia(new Date(), palabras)
    if (numero !== ultimoPedido.current) return

    setAhora(Date.now())
    if (!resultado.ok) {
      setErrorDeCarga(resultado.error)
      return
    }
    setTablero((previo) => previo && aplicarSondeo(previo, resultado.datos))
    setErrorDeCarga("")
  }, [palabras, recargar])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- primera carga del tablero; el estado se escribe recién cuando llega la respuesta
    recargar()

    // Con la pestaña escondida no se sondea: al volver se recarga una vez, completa.
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") sondear()
    }, RECARGA_CADA_MS)

    const alVolver = () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - inicioDeLaUltimaRecarga.current < PAUSA_ENTRE_RECARGAS_MS) return
      recargar()
    }
    document.addEventListener("visibilitychange", alVolver)
    window.addEventListener("focus", alVolver)

    return () => {
      clearInterval(intervalo)
      document.removeEventListener("visibilitychange", alVolver)
      window.removeEventListener("focus", alVolver)
    }
  }, [recargar, sondear])

  const focoAplicado = useCallback(() => setFoco(null), [])

  // ─── Cambios locales, mientras llega la recarga ───────────────────────────

  const marcarEnCurso = (id: string, activo: boolean) =>
    setEnCurso((previos) => {
      const siguientes = new Set(previos)
      if (activo) siguientes.add(id)
      else siguientes.delete(id)
      return siguientes
    })

  /**
   * Una acción de tarjeta, una sola vez por tarjeta a la vez: mientras su
   * pedido no vuelve, otro clic, otro Enter o soltarla en otra columna no
   * mandan nada.
   */
  const enTarjeta = async (id: string, accion: () => Promise<void>) => {
    if (idsEnviando.current.has(id)) return
    idsEnviando.current.add(id)
    marcarEnCurso(id, true)
    try {
      await accion()
    } finally {
      idsEnviando.current.delete(id)
      marcarEnCurso(id, false)
    }
  }

  /** Lo que confirma un modal, una sola vez: el segundo envío se descarta mientras el primero no vuelve. */
  const desdeUnModal = async (accion: () => Promise<void>) => {
    if (enviandoDesdeUnModal.current) return
    enviandoDesdeUnModal.current = true
    setGuardando(true)
    setAvisoDelModal("")
    try {
      await accion()
    } finally {
      enviandoDesdeUnModal.current = false
    }
  }

  /** La atención como la devolvió el servidor: reemplaza a la que se veía, o se suma si es nueva. */
  const ponerAtencion = (atencion: Atencion) =>
    setTablero(
      (previo) =>
        previo && {
          ...previo,
          atenciones: previo.atenciones.some((otra) => otra.id === atencion.id)
            ? previo.atenciones.map((otra) => (otra.id === atencion.id ? atencion : otra))
            : [...previo.atenciones, atencion],
        }
    )

  const quitarAtencion = (id: string) =>
    setTablero((previo) => previo && { ...previo, atenciones: previo.atenciones.filter((otra) => otra.id !== id) })

  /** El foco sigue a la atención a su columna nueva (o, si ya no se ve, a esa columna). */
  const seguirA = (atencion: Atencion) => setFoco({ atencionId: atencion.id, columna: columnaDe(atencion) })

  const cerrarModal = () => {
    setModal(null)
    setAvisoDelModal("")
    setGuardando(false)
  }

  const abrirModal = (abierto: ModalAbierto) => {
    setAviso("")
    setAvisoDeCobro("")
    setAvisoDelModal("")
    setGuardando(false)
    setModal(abierto)
  }

  /**
   * Lo que se veía quedó viejo: se cierra lo abierto, se avisa y se recarga.
   *
   * La recarga se puede llevar el botón que se apretó (la atención la movió
   * otro, o la reserva ya llegó), y el foco caía al `<body>`. Cuando llega el
   * tablero nuevo, el foco va a la tarjeta en su lugar nuevo o, si ya no
   * está, al título de su columna: lugares que la recarga no se lleva. Se
   * espera a la recarga para no enfocar la tarjeta vieja, que se desmonta
   * apenas llega la nueva.
   */
  const tableroDesactualizado = (destino: DestinoDelFoco, mensaje = frases.avisoDeCambio) => {
    cerrarModal()
    setAviso(mensaje)
    recargar().then(() => setFoco(destino))
  }

  /** Un fallo dentro de un modal: si el tablero quedó viejo se recarga; si no, se avisa adentro. */
  const falloEnModal = (fallo: { error: string; motivo: MotivoDeFallo }, atencion: Atencion) => {
    setGuardando(false)
    if (fallo.motivo === "desactualizada") return tableroDesactualizado(tarjetaDe(atencion))
    setAvisoDelModal(fallo.error)
  }

  // ─── Acciones de las tarjetas ─────────────────────────────────────────────

  /** La reserva llegó. Sala de espera: si no tiene profesional, antes se pregunta con quién espera. */
  const llego = (reserva: Reserva) => {
    if (conSalaDeEspera && reserva.profesional === null) return abrirModal({ tipo: "llegada", reserva })
    return marcarLaLlegada(reserva)
  }

  const marcarLaLlegada = (reserva: Reserva) =>
    enTarjeta(reserva.id, async () => {
      setAviso("")
      const resultado = await marcarLlegada(reserva.id)

      if (!resultado.ok) {
        // Otro ya la marcó, la cancelaron o no es de hoy: el mensaje del
        // servidor dice cuál, y se muestra tal cual.
        if (resultado.motivo === "desactualizada") {
          return tableroDesactualizado({ reservaId: reserva.id, columna: "reservas" }, frases.conRecarga(resultado.error))
        }
        return setAviso(resultado.error)
      }

      const atencion = resultado.datos
      setTablero(
        (previo) =>
          previo && {
            ...previo,
            reservas: previo.reservas.filter((otra) => otra.id !== reserva.id),
            atenciones: [...previo.atenciones, atencion],
          }
      )
      seguirA(atencion)
      recargar()
    })

  /**
   * Confirma "Llegó" desde el selector "¿Con quién espera?". `null` = "Próximo
   * turno más rápido": el servidor elige y valida (aquí sólo se sugiere).
   */
  const confirmarLlegada = (reserva: Reserva, esperaConId: string | null) =>
    desdeUnModal(async () => {
      const resultado = await marcarLlegada(reserva.id, esperaConId)
      if (!resultado.ok) {
        setGuardando(false)
        if (resultado.motivo === "desactualizada" && esperaConId === null) {
          return tableroDesactualizado({ reservaId: reserva.id, columna: "reservas" }, frases.conRecarga(resultado.error))
        }
        // Con un profesional elegido, un 404 es que ya no está: se dice adentro y se puede elegir otro.
        return setAvisoDelModal(resultado.error)
      }

      const atencion = resultado.datos
      setTablero(
        (previo) =>
          previo && {
            ...previo,
            reservas: previo.reservas.filter((otra) => otra.id !== reserva.id),
            atenciones: [...previo.atenciones, atencion],
          }
      )
      cerrarModal()
      seguirA(atencion)
      recargar()
    })

  /** "Cambiar de profesional": mueve a quien espera a otra columna de la sala de espera, o la deja sin elegir. */
  const cambiarProfesional = (atencion: Atencion, esperaConId: string | null) =>
    desdeUnModal(async () => {
      const resultado = await cambiarProfesionalDeEspera(atencion.id, esperaConId)
      if (!resultado.ok) return falloEnModal(resultado, atencion)
      ponerAtencion({ ...atencion, esperaConId: resultado.datos.esperaConId })
      cerrarModal()
      setFoco(tarjetaDe(atencion))
      recargar()
    })

  /** La reserva no llegó: sale de "Reservas de hoy" y la cita queda "No vino" ("No asistió" en una clínica). */
  const noVino = (reserva: Reserva) =>
    enTarjeta(reserva.id, async () => {
      setAviso("")
      const resultado = await marcarNoVino(reserva.id, palabras)

      if (!resultado.ok) {
        // Ya llegó, la cancelaron o la movieron: el mensaje del servidor dice cuál.
        if (resultado.motivo === "desactualizada") {
          return tableroDesactualizado({ columna: "reservas" }, frases.conRecarga(resultado.error))
        }
        return setAviso(resultado.error)
      }

      setTablero((previo) => previo && { ...previo, reservas: previo.reservas.filter((otra) => otra.id !== reserva.id) })
      setFoco({ columna: "reservas" })
      recargar()
    })

  /** La llegada se marcó por error: la atención se borra y la reserva vuelve a "Reservas de hoy". */
  const deshacer = (atencion: Atencion) =>
    enTarjeta(atencion.id, async () => {
      setAviso("")
      const resultado = await deshacerLlegada(atencion.id)

      if (!resultado.ok) {
        // Ya empezó, o ya no está: se dice por qué y se recarga.
        if (resultado.motivo === "desactualizada") return tableroDesactualizado(tarjetaDe(atencion), frases.conRecarga(resultado.error))
        return setAviso(resultado.error)
      }

      quitarAtencion(atencion.id)
      // La reserva vuelve con la recarga; el foco, al título de su columna.
      setFoco({ columna: "reservas" })
      recargar()
    })

  const editarServicios = (atencion: Atencion, despues: Despues | null = null, requisito: string | null = null) =>
    abrirModal({ tipo: "servicios", atencion, despues, requisito })

  /**
   * Mover a otra columna. Si se sabe que falta algo, no se le pregunta al
   * servidor para recibir un 400: se abre el editor de servicios, y al
   * guardar se sigue con el movimiento.
   */
  const mover = (atencion: Atencion, hacia: EstadoActivo) => {
    setAviso("")
    const falta = requisitoParaPasarA(atencion.lineas, hacia, palabras)
    if (falta) return editarServicios(atencion, { tipo: "mover", hacia }, falta)

    return enTarjeta(atencion.id, async () => {
      const resultado = await moverAtencion(atencion.id, hacia)

      if (!resultado.ok) {
        if (resultado.motivo === "desactualizada") return tableroDesactualizado(tarjetaDe(atencion))
        // El profesional ve sólo sus líneas: lo que falta puede estar en las de
        // otro, y eso lo sabe el servidor. Se abre el editor con su mensaje.
        if (resultado.motivo === "falta-requisito") {
          return editarServicios(atencion, { tipo: "mover", hacia }, resultado.error)
        }
        return setAviso(resultado.error)
      }

      ponerAtencion(resultado.datos)
      seguirA(resultado.datos)
      recargar()
    })
  }

  /** Cobrar. Si a alguna línea le falta quién la hizo, primero el editor; si no, el cobro. */
  const cobrar = (atencion: Atencion) => {
    const falta = requisitoParaPasarA(atencion.lineas, "finalizada", palabras)
    if (falta) return editarServicios(atencion, { tipo: "cobrar" }, falta)
    abrirModal({ tipo: "cobro", atencion })
  }

  // ─── Lo que confirman los modales ─────────────────────────────────────────

  const guardarServiciosDe = (abierto: ModalDeServicios, lineas: LineaPedida[]) =>
    desdeUnModal(async () => {
      const guardado = await guardarServicios(abierto.atencion.id, lineas, palabras)
      if (!guardado.ok) return falloEnModal(guardado, abierto.atencion)

      const atencion = guardado.datos
      ponerAtencion(atencion)

      const { despues } = abierto
      if (!despues) {
        // La tarjeta no se movió: el foco vuelve solo al botón que abrió el editor.
        cerrarModal()
        recargar()
        return
      }

      // Se guardó, pero si todavía no alcanza para avanzar, el editor sigue
      // abierto diciendo qué falta.
      const falta = requisitoParaPasarA(atencion.lineas, despues.tipo === "cobrar" ? "finalizada" : despues.hacia, palabras)
      if (falta) {
        setGuardando(false)
        setModal({ ...abierto, atencion, requisito: falta })
        return
      }

      if (despues.tipo === "cobrar") {
        abrirModal({ tipo: "cobro", atencion })
        return
      }

      const movida = await moverAtencion(atencion.id, despues.hacia)
      if (!movida.ok) {
        // Los servicios ya quedaron guardados: el editor sigue abierto con lo
        // que dijo el servidor, y se puede volver a intentar.
        if (movida.motivo === "falta-requisito") {
          setGuardando(false)
          setModal({ ...abierto, atencion, requisito: movida.error })
          return
        }
        setModal({ ...abierto, atencion })
        return falloEnModal(movida, atencion)
      }
      ponerAtencion(movida.datos)
      cerrarModal()
      seguirA(movida.datos)
      recargar()
    })

  const cobrarCon = (atencion: Atencion, pagos: PagoPedido[], propinas: PropinaPedida[], paquetes: PaquetesPedidos) =>
    desdeUnModal(async () => {
      const resultado = await cobrarAtencion(atencion.id, pagos, propinas, paquetes)

      if (resultado.ok) {
        ponerAtencion(resultado.datos)
        cerrarModal()
        setAvisoDeCobro(avisoDeComisionesPendientes(actor, resultado.datos, palabras) ?? "")
        seguirA(resultado.datos)
        recargar()
        return
      }

      // Con paquetes, lo que cambió puede ser el paquete (se le acabaron las
      // sesiones, venció, lo dejaron de ofrecer): el servidor dice cuál, y se
      // muestra en vez del aviso genérico.
      if (resultado.motivo === "desactualizada" && (paquetes.ventas.length > 0 || paquetes.usos.length > 0)) {
        return tableroDesactualizado(tarjetaDe(atencion), frases.conRecarga(resultado.error))
      }

      if (resultado.motivo !== "falta-requisito") return falloEnModal(resultado, atencion)

      // Un 400 con los pagos cuadrados contra el total que se veía: la
      // atención cambió en el servidor (otro le sumó o le quitó un servicio)
      // y el total ya es otro. Se recarga y el cobro sigue abierto con el
      // total nuevo, los pagos escritos y el mensaje del servidor.
      const fresco = await recargar()
      const actual = fresco?.atenciones.find((otra) => otra.id === atencion.id)
      if (!actual || actual.estado !== "por-cobrar" || requisitoParaPasarA(actual.lineas, "finalizada", palabras)) {
        // Ya no se puede cobrar desde acá: la movieron, o le falta algo que
        // se completa en el editor. Se cierra y se dice por qué.
        return tableroDesactualizado(tarjetaDe(atencion), frases.conRecarga(resultado.error))
      }
      setModal({ tipo: "cobro", atencion: actual })
      setGuardando(false)
      const totalNuevo = actual.total
      setAvisoDelModal(
        totalNuevo !== undefined && totalNuevo !== atencion.total
          ? `El total cambió mientras tanto: ahora es ${formatearMonto(totalNuevo)}. ${resultado.error}`
          : resultado.error
      )
    })

  const anular = (atencion: Atencion, motivo: string) =>
    desdeUnModal(async () => {
      const resultado = await anularAtencion(atencion.id, motivo)
      // Ya entró en una liquidación o en un cierre de caja, o lleva un abono
      // ya pagado al laboratorio: la atención no cambió, no hay nada que
      // recargar ni reintentar. El modal se queda con el motivo escrito y el
      // mensaje del servidor, que dice cómo se corrige (con un ajuste, o
      // anulando primero el pago al laboratorio), y ya no ofrece anular.
      if (!resultado.ok && resultado.motivo === "corregir-con-ajuste") {
        setGuardando(false)
        setModal({ tipo: "anular", atencion, rechazo: resultado.error })
        return
      }
      // Otro 409 o un 404: el mensaje del servidor se muestra tal cual, y se
      // recarga por si la atención cambió.
      if (!resultado.ok && resultado.motivo === "desactualizada") {
        setGuardando(false)
        return tableroDesactualizado(tarjetaDe(atencion), frases.conRecarga(resultado.error))
      }
      if (!resultado.ok) return falloEnModal(resultado, atencion)

      // Las anuladas no tienen columna: sale del tablero, y el foco va al
      // título de la columna donde estaba.
      quitarAtencion(atencion.id)
      cerrarModal()
      setFoco({ columna: columnaDe(atencion) })
      recargar()
    })

  /**
   * Clínica dental: agrega un abono a una prótesis. Cualquier rechazo (el
   * monto pasa el saldo, la atención ya se cobró, la prótesis se anuló) se
   * dice adentro con el mensaje del servidor, y el modal vuelve a leer las
   * prótesis; el tablero se recarga por detrás.
   */
  const abonar = (atencion: Atencion, protesisId: string, monto: number) =>
    desdeUnModal(async () => {
      const resultado = await agregarAbono(atencion.id, protesisId, monto)
      if (!resultado.ok) {
        setGuardando(false)
        setAvisoDelModal(resultado.error)
        setVersionDelAbono((n) => n + 1)
        recargar()
        return
      }
      ponerAtencion(resultado.datos)
      cerrarModal()
      recargar()
    })

  /** Quita un abono antes de cobrar. El botón se va con la línea: el foco, a la tarjeta. */
  const quitarElAbono = (atencion: Atencion, linea: LineaDeServicio) =>
    enTarjeta(atencion.id, async () => {
      setAviso("")
      const resultado = await quitarAbono(atencion.id, linea.id)
      if (!resultado.ok) {
        if (resultado.motivo === "desactualizada") return tableroDesactualizado(tarjetaDe(atencion), frases.conRecarga(resultado.error))
        return setAviso(resultado.error)
      }
      ponerAtencion(resultado.datos)
      setFoco(tarjetaDe(resultado.datos))
      recargar()
    })

  /** "Vaciar la fila de hoy": anula a todos los que esperan en la fila virtual; los que ya se atienden siguen. */
  const vaciarFila = () =>
    desdeUnModal(async () => {
      const resultado = await vaciarFilaDeHoy()
      if (!resultado.ok) {
        setGuardando(false)
        return setAvisoDelModal(resultado.error)
      }
      cerrarModal()
      recargar()
    })

  const anotar = (datos: DatosSinReserva) =>
    desdeUnModal(async () => {
      const resultado = await anotarSinReserva(datos)
      // Acá un 404 es un cliente que ya no existe, no un tablero viejo: se avisa
      // adentro y el modal queda abierto con lo que se cargó.
      if (!resultado.ok) {
        setGuardando(false)
        setAvisoDelModal(resultado.error)
        return
      }

      ponerAtencion(resultado.datos)
      cerrarModal()
      seguirA(resultado.datos)
      recargar()
    })

  /**
   * "Cobrar" desde la agenda, ya confirmado: marca la llegada si hacía falta,
   * lleva la atención paso a paso hasta "Por cobrar" y abre el cobro. Si a
   * algún paso le falta algo (quién hizo un servicio), se abre el editor con
   * lo que falta y se sigue desde la tarjeta.
   */
  const llevarACobrar = (abierto: Extract<ModalAbierto, { tipo: "llevar-a-cobrar" }>) =>
    desdeUnModal(async () => {
      let actual = abierto.atencion
      if (!actual && abierto.reservaId) {
        const reservaId = abierto.reservaId
        const llegada = await marcarLlegada(reservaId)
        if (!llegada.ok) {
          setGuardando(false)
          if (llegada.motivo === "desactualizada") {
            return tableroDesactualizado({ reservaId, columna: "reservas" }, frases.conRecarga(llegada.error))
          }
          return setAvisoDelModal(llegada.error)
        }
        actual = llegada.datos
        const nueva = llegada.datos
        setTablero(
          (previo) =>
            previo && {
              ...previo,
              reservas: previo.reservas.filter((otra) => otra.id !== reservaId),
              atenciones: [...previo.atenciones, nueva],
            }
        )
      }
      if (!actual) return cerrarModal()

      while (actual.estado !== "por-cobrar") {
        const hacia = estadoSiguiente(actual.estado)
        if (!hacia) return tableroDesactualizado(tarjetaDe(actual))
        const falta = requisitoParaPasarA(actual.lineas, hacia, palabras)
        if (falta) return editarServicios(actual, { tipo: "mover", hacia }, falta)
        const movida = await moverAtencion(actual.id, hacia)
        if (!movida.ok) {
          if (movida.motivo === "falta-requisito") return editarServicios(actual, { tipo: "mover", hacia }, movida.error)
          return falloEnModal(movida, actual)
        }
        ponerAtencion(movida.datos)
        actual = movida.datos
      }

      seguirA(actual)
      cobrar(actual)
      recargar()
    })

  // ─── Pantalla ─────────────────────────────────────────────────────────────

  const listo = tablero !== null && estadoDeSesion !== "loading"

  // Desde la agenda se llega con `?cobrar=<citaId>`: con la atención por
  // cobrar se abre el cobro (nada se escribe hasta cobrar); si todavía no
  // está por cobrar, se pregunta antes de moverla. El parámetro se saca de la
  // dirección, para que recargar o volver no lo repita. Sólo una vez, cuando
  // ya cargaron el tablero y la sesión.
  const cobroAlLlegar = useRef(true)
  useEffect(() => {
    if (!listo || !cobroAlLlegar.current) return
    cobroAlLlegar.current = false
    const pedido = cobroPedidoEnLaDireccion(window.location.search)
    if (!pedido.habia) return
    router.replace(`${window.location.pathname}${pedido.resto ? `?${pedido.resto}` : ""}`, { scroll: false })
    if (!pedido.citaId) return
    const textos = frases.cobrarDesdeLaAgenda
    // Lo decide `lib/permisos.ts`; el servidor lo vuelve a mirar al cobrar.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la dirección sólo se lee en el navegador, al llegar
    if (!puedeCobrar(actor)) return setAvisoDeCobro(textos.sinPermiso)
    const destino = destinoDelCobro(tablero, pedido.citaId)
    if (destino.tipo === "cobrar") {
      setFoco(tarjetaDe(destino.atencion))
      return cobrar(destino.atencion)
    }
    if (destino.tipo === "avanzar") {
      return abrirModal({ tipo: "llevar-a-cobrar", nombre: destino.atencion.cliente.nombre, atencion: destino.atencion, reservaId: null })
    }
    if (destino.tipo === "llegada") {
      const nombre = destino.reserva.cliente?.nombre ?? frases.sinCliente
      return abrirModal({ tipo: "llevar-a-cobrar", nombre, atencion: null, reservaId: destino.reserva.id })
    }
    if (destino.tipo === "cobrada") {
      setFoco(tarjetaDe(destino.atencion))
      return setAvisoDeCobro(textos.cobrada(destino.atencion.cliente.nombre))
    }
    setAvisoDeCobro(textos.noEsta)
    // Sólo al llegar: lo demás cambia en cada render y no debe volver a correr esto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo])
  const puedeAnotar = listo && puedeAnotarSinReserva(actor)
  // Quienes esperan en la fila virtual (#85). Vaciarla se ofrece aunque la
  // fila esté apagada: apagarla no saca a nadie.
  const esperandoEnFila = listo
    ? tablero.atenciones.filter((atencion) => atencion.turno !== null && atencion.estado === "en-espera").length
    : 0
  const puedeVaciarFila = esperandoEnFila > 0 && puedeVaciarFilaVirtual(actor)
  // Hasta hidratar, lo que dijo el servidor; después, la sesión del navegador (que es la misma).
  const verSalaDeEspera = estadoDeSesion === "loading" ? salaDeEsperaVisible : puedeVerSalaDeEspera(actor)

  return (
    <div className="min-h-screen">
      {/* En el teléfono la cabecera muestra la acción como botón de ícono: no hace falta otro abajo. */}
      <BarraSuperior
        titulo={frases.titulo}
        subtitulo={ahora ? fechaLarga(ahora) : "Cargando..."}
        accionPrincipal={
          puedeAnotar ? { texto: "Anotar sin reserva", onClick: () => abrirModal({ tipo: "anotar" }), icono: UserPlus } : undefined
        }
      />

      <div className="space-y-4 px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
        {/*
          La fila virtual encendida (#85) y la sala de espera por profesional: sus pantallas para el televisor o la tablet del local.
          "Sala de espera" sólo depende del rol: sale sin esperar los datos, ya en el HTML del servidor
          (`salaDeEsperaVisible`), en el mismo sitio que el bloque gris de `loading.tsx`: nada salta al llegar.
        */}
        {(verSalaDeEspera || (listo && (tablero.filaVirtual || puedeVaciarFila))) && (
          <div className="flex flex-wrap gap-3">
            {verSalaDeEspera && (
              <Link href="/dashboard/sala" className={clasesDeBoton({ variante: "secundario", tamano: "sm" })}>
                <Users aria-hidden="true" className="size-4" strokeWidth={2} />
                Sala de espera
              </Link>
            )}
            {listo && tablero.filaVirtual && (
              <Link
                href="/dashboard/fila"
                className={clasesDeBoton({ variante: "secundario", tamano: "sm" })}
              >
                <MonitorPlay aria-hidden="true" className="size-4" strokeWidth={2} />
                Pantalla de la fila
              </Link>
            )}
            {puedeVaciarFila && (
              <Boton
                variante="fantasma"
                tamano="sm"
                onClick={() => abrirModal({ tipo: "vaciar-fila", personas: esperandoEnFila })}
              >
                <ListX aria-hidden="true" className="size-4" strokeWidth={2} />
                Vaciar la fila de hoy
              </Boton>
            )}
          </div>
        )}

        {aviso && (
          <Aviso tono="error" rol="alert">
            {aviso}
          </Aviso>
        )}

        {avisoDeCobro && (
          <Aviso tono="atencion" rol="status">
            {avisoDeCobro}
          </Aviso>
        )}

        {tablero && errorDeCarga && (
          <Aviso
            tono="error"
            rol="alert"
            accion={
              <Boton variante="secundario" tamano="sm" onClick={recargar}>
                <RefreshCw aria-hidden="true" className="size-4" strokeWidth={2} />
                Reintentar ahora
              </Boton>
            }
          >
            {frases.noSePudoActualizar(errorDeCarga)}
          </Aviso>
        )}

        {listo && tablero.truncado && (
          <Aviso tono="atencion" rol="status">
            {frases.hayMasAtenciones}
          </Aviso>
        )}

        {!tablero && errorDeCarga ? (
          <div className={cn(TARJETA_DEL_PANEL, "flex flex-col items-center gap-4 px-6 py-10 text-center")}>
            <p role="alert" className="flex max-w-md items-start gap-2 text-sm font-medium text-error">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
              {errorDeCarga}
            </p>
            <Boton variante="secundario" tamano="sm" onClick={recargar}>
              <RefreshCw aria-hidden="true" className="size-4" strokeWidth={2} />
              Reintentar
            </Boton>
          </div>
        ) : !listo ? (
          <TableroCargando />
        ) : (
          <TableroDeColumnas
            tablero={tablero}
            actor={actor}
            ahora={ahora}
            enCurso={enCurso}
            foco={foco}
            onFocoAplicado={focoAplicado}
            onLlego={llego}
            onNoVino={noVino}
            onDeshacerLlegada={deshacer}
            onMover={mover}
            onCobrar={cobrar}
            onEditar={(atencion) => editarServicios(atencion)}
            onAnular={(atencion) => abrirModal({ tipo: "anular", atencion })}
            onAbonar={(atencion) => abrirModal({ tipo: "abono", atencion })}
            onQuitarAbono={quitarElAbono}
            onCambiarProfesional={conSalaDeEspera ? (atencion) => abrirModal({ tipo: "cambiar-profesional", atencion }) : undefined}
          />
        )}
      </div>

      <AnimatePresence>
        {tablero && modal?.tipo === "anotar" && (
          <ModalAnotarSinReserva
            key="anotar"
            catalogo={tablero.catalogo}
            eligeProfesional={puedeAsignarLineasAOtros(actor)}
            servicioObligatorio={!puedeVerTodoElTablero(actor)}
            puedeConfigurarServicios={puedeGestionarServicios(actor)}
            conEspera={conSalaDeEspera}
            aviso={avisoDelModal}
            guardando={guardando}
            onAnotar={anotar}
            onCerrar={cerrarModal}
          />
        )}

        {tablero && modal?.tipo === "llegada" && (
          <ModalDeLlegada
            key={`llegada-${modal.reserva.id}`}
            cliente={modal.reserva.cliente?.nombre ?? ""}
            servicio={modal.reserva.titulo}
            hora={formatearHora(modal.reserva.inicio)}
            duracionMin={Math.round((new Date(modal.reserva.fin).getTime() - new Date(modal.reserva.inicio).getTime()) / 60_000)}
            aviso={avisoDelModal}
            guardando={guardando}
            onConfirmar={(esperaConId) => confirmarLlegada(modal.reserva, esperaConId)}
            onCerrar={cerrarModal}
          />
        )}

        {tablero && modal?.tipo === "cambiar-profesional" && (
          <ModalCambiarProfesional
            key={`cambiar-profesional-${modal.atencion.id}`}
            cliente={modal.atencion.cliente.nombre}
            actualId={modal.atencion.esperaConId ?? null}
            aviso={avisoDelModal}
            guardando={guardando}
            onGuardar={(esperaConId) => cambiarProfesional(modal.atencion, esperaConId)}
            onCerrar={cerrarModal}
          />
        )}

        {tablero && modal?.tipo === "servicios" && (
          <ModalServicios
            key={`servicios-${modal.atencion.id}`}
            atencion={modal.atencion}
            catalogo={tablero.catalogo}
            eligeProfesional={puedeAsignarLineasAOtros(actor)}
            puedeConfigurarServicios={puedeGestionarServicios(actor)}
            requisito={modal.requisito}
            textoDelBoton={textoParaGuardar(modal.atencion, modal.despues)}
            aviso={avisoDelModal}
            guardando={guardando}
            onGuardar={(lineas) => guardarServiciosDe(modal, lineas)}
            onCerrar={cerrarModal}
          />
        )}

        {tablero && modal?.tipo === "cobro" && (
          <ModalCobro
            key={`cobro-${modal.atencion.id}`}
            atencion={modal.atencion}
            mediosDePago={tablero.catalogo.mediosDePago}
            profesionales={tablero.catalogo.profesionales}
            conPropinas={puedeRegistrarPropina(actor)}
            conPaquetes={puedeVenderPaquetes(actor)}
            aviso={avisoDelModal}
            guardando={guardando}
            onCobrar={(pagos, propinas, paquetes) => cobrarCon(modal.atencion, pagos, propinas, paquetes)}
            onCambiarPagos={() => setAvisoDelModal("")}
            onCerrar={cerrarModal}
          />
        )}

        {modal?.tipo === "anular" && (
          <ModalAnular
            key={`anular-${modal.atencion.id}`}
            atencion={modal.atencion}
            aviso={avisoDelModal}
            rechazo={modal.rechazo}
            guardando={guardando}
            onAnular={(motivo) => anular(modal.atencion, motivo)}
            onCerrar={cerrarModal}
          />
        )}

        {modal?.tipo === "abono" && (
          <ModalAbono
            key={`abono-${modal.atencion.id}`}
            atencion={modal.atencion}
            aviso={avisoDelModal}
            guardando={guardando}
            version={versionDelAbono}
            onAbonar={(protesisId, monto) => abonar(modal.atencion, protesisId, monto)}
            onCerrar={cerrarModal}
          />
        )}

        {modal?.tipo === "llevar-a-cobrar" && (
          <ModalConfirmar
            key="llevar-a-cobrar"
            titulo={frases.cobrarDesdeLaAgenda.titulo(modal.nombre)}
            descripcion={modal.atencion ? frases.cobrarDesdeLaAgenda.avanzar : frases.cobrarDesdeLaAgenda.llegada}
            textoConfirmar={frases.cobrarDesdeLaAgenda.confirmar}
            textoCancelar={frases.cobrarDesdeLaAgenda.cancelar}
            trabajando={guardando}
            aviso={avisoDelModal}
            onConfirmar={() => void llevarACobrar(modal)}
            onCerrar={cerrarModal}
          />
        )}

        {modal?.tipo === "vaciar-fila" && (
          <ModalConfirmar
            key="vaciar-fila"
            titulo="¿Vaciar la fila de hoy?"
            descripcion={`${
              modal.personas === 1 ? "La persona que espera" : `Las ${modal.personas} personas que esperan`
            } en la fila virtual ${modal.personas === 1 ? "queda" : "quedan"} fuera de la fila: su atención se anula y su celular dirá que ya no está en la fila. Quienes ya se están atendiendo siguen igual. No se deshace.`}
            textoConfirmar="Vaciar la fila"
            textoCancelar="Dejarla"
            peligro
            trabajando={guardando}
            aviso={avisoDelModal}
            onConfirmar={vaciarFila}
            onCerrar={cerrarModal}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
