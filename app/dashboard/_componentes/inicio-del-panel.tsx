"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import {
  actorDeSesion,
  esClinicaDental,
  puedeGestionarSillones,
  puedeInvitarNegocios,
  veElPanelDeSuDia,
  veLaListaDeInicio,
} from "@/lib/permisos"
import {
  leerListaDeInicio,
  marcarEnlaceCompartido,
  mostrarListaDeInicio,
  type DatosDeListaDeInicio,
} from "@/lib/lista-de-inicio"
import { leerInvitacion, type DatosDeInvitacion } from "@/lib/invitar-negocios"
import { Aviso } from "@/components/panel/aviso"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { useRubroDelPanel } from "@/components/panel/contexto-rubro"
import { fechaLargaEn } from "@/lib/fechas"
import { vocabularioDe } from "@/lib/vocabulario"
import { frasesDelInicio } from "../_frases"
import { FRASES_DE_CARGA } from "../_frases-de-carga"
import { CuerpoDelInicioCargando } from "./esqueleto-de-pantalla"
import { leerEstadisticas, type EstadisticasDelPanel } from "../_datos"
import { VistaDiaProfesional } from "./vista-dia-profesional"
import { EstadisticasDelNegocio } from "./estadisticas-del-negocio"
import { CitasDeHoy } from "./citas-de-hoy"
import { ResumenDeClientes } from "./resumen-de-clientes"
import { EnlaceDeReservas } from "./enlace-de-reservas"
import { CitasPorHora } from "./citas-por-hora"
import { ResumenDelNegocio } from "./resumen-del-negocio"
import { ListaDeInicio } from "./lista-de-inicio"
import { QrDelLocal } from "./qr-del-local"
import { InvitarNegocios } from "./invitar-negocios"
import { InicioDeLaClinica } from "./inicio-de-la-clinica"
import { NumerosDelDia } from "./numeros-del-dia"

/**
 * La agenda abre el modal de cita nueva al llegar con `?nueva=1`, y lo saca de
 * la dirección: recargar o volver atrás no lo abre otra vez.
 */
const AGENDA_CON_CITA_NUEVA = "/dashboard/agenda?nueva=1"

/**
 * El Inicio del panel (la página, `app/dashboard/page.tsx`, es el servidor que
 * le pasa lo que ya sabe). `listaDeInicio` es "Deja tu negocio listo" leída en
 * el servidor: llega con la página y no aparece después empujando todo hacia
 * abajo (CLS 0,86 en el celular cuando se pedía al montar). `null`: no la ve o
 * no hay nada que mostrar; `undefined`: el servidor no la pudo leer y se pide
 * al montar, como antes.
 */
export function InicioDelPanel({ listaDeInicio: listaDelServidor }: { listaDeInicio?: DatosDeListaDeInicio | null }) {
  const [estadisticas, setEstadisticas] = useState<EstadisticasDelPanel | null>(null)
  const [aviso, setAviso] = useState("")
  const router = useRouter()
  const { data: sesion, status: estadoSesion } = useSession()
  // "Nueva hora" en un salón, "Nueva cita" en una clínica o sin rubro.
  const nuevaCita = frasesDelInicio(vocabularioDe(useRubroDelPanel()).palabras).nuevaCita
  // El panel del profesional es su día (F-014), no el tablero del negocio:
  // dueño y encargado siguen viendo exactamente lo de antes, sin tocar su rama.
  // Mientras no se sabe el rol no se elige ninguna rama: evita el parpadeo de
  // mostrarle a un profesional el tablero de administración por un instante.
  const rolConocido = estadoSesion !== "loading"
  const verPanelDeSuDia = veElPanelDeSuDia(actorDeSesion(sesion))
  const slugDelNegocio = sesion?.user?.businessSlug ?? ""
  const nombreDelNegocio = sesion?.user?.businessName ?? ""
  const verListaDeInicio = veLaListaDeInicio(actorDeSesion(sesion))
  const [listaDeInicio, setListaDeInicio] = useState<DatosDeListaDeInicio | null>(listaDelServidor ?? null)
  const verInvitacion = puedeInvitarNegocios(actorDeSesion(sesion))
  // Clínica dental: "Sillones ahora", la sala de espera y los presupuestos,
  // arriba de lo de siempre (dueña, encargado y odontólogo). En otro rubro, nada.
  const clinica = esClinicaDental(actorDeSesion(sesion))
  const [invitacion, setInvitacion] = useState<DatosDeInvitacion | null>(null)

  useEffect(() => {
    leerEstadisticas().then((resultado) => {
      if (resultado.ok) setEstadisticas(resultado.datos)
      else setAviso(resultado.error)
    })
  }, [])

  // La lista de inicio es un extra: si no llega, simplemente no se muestra,
  // sin aviso. Normalmente ya vino del servidor y se dibuja de entrada; igual
  // se vuelve a pedir al montar, en silencio, porque al volver con "Atrás" Next
  // restaura la página con lo que traía la visita anterior (un paso ya hecho
  // seguiría pendiente). Sólo para el dueño (al resto el endpoint le da 401).
  useEffect(() => {
    if (!verListaDeInicio) return
    let vigente = true
    leerListaDeInicio().then((resultado) => {
      if (vigente && resultado.ok) setListaDeInicio(resultado.datos)
    })
    return () => {
      vigente = false
    }
  }, [verListaDeInicio])

  // Lo mismo con la tarjeta de invitar: un extra, sólo del dueño.
  useEffect(() => {
    if (!verInvitacion) return
    leerInvitacion().then((resultado) => {
      if (resultado.ok) setInvitacion(resultado.datos)
    })
  }, [verInvitacion])

  // Al copiar, mandar o compartir el enlace: se anota en el servidor y el paso
  // se marca en la lista sin recargar. Sin esperar ni avisar si falla: el
  // enlace ya salió.
  const alCompartirElEnlace = useCallback(() => {
    void marcarEnlaceCompartido()
    setListaDeInicio((lista) => (lista ? { ...lista, pasos: { ...lista.pasos, enlace: true } } : lista))
  }, [])

  // Si las cifras no llegaron, los bloques que viven de ellas no se dibujan:
  // dirían "Cargando..." para siempre debajo del aviso. El enlace de reservas
  // no depende de ellas y se queda.
  const sinEstadisticas = aviso !== ""
  const citasDeHoy = estadisticas?.citasHoyLista ?? null
  // El día en la zona del negocio, la misma con que el servidor contó "hoy".
  // Recién con las cifras: en el servidor (y en la primera pintura) no hay
  // fecha, así el HTML no cambia al hidratar ni dice el día del dispositivo.
  const subtitulo = estadisticas ? fechaLargaEn(estadisticas.zona) : undefined

  return (
    <div className="min-h-dvh">
      <BarraSuperior
        titulo="Inicio"
        subtitulo={subtitulo}
        accionPrincipal={{
          texto: nuevaCita,
          onClick: () => router.push(AGENDA_CON_CITA_NUEVA),
        }}
      />

      {/*
        En columna con `gap` (lo mismo que el `space-y` de antes): así, en el
        celular, la invitación plegada baja con `order` debajo del enlace.
      */}
      <div className="flex flex-col gap-4 px-4 pt-3 pb-10 sm:gap-6 sm:px-6 escritorio:pt-6">
        {aviso && <Aviso>{aviso}</Aviso>}

        {!rolConocido ? (
          <div aria-busy="true">
            <p role="status" className="sr-only">
              {FRASES_DE_CARGA.inicio}
            </p>
            <div aria-hidden="true">
              <CuerpoDelInicioCargando />
            </div>
          </div>
        ) : verPanelDeSuDia ? (
          <>
            {clinica && <InicioDeLaClinica gestionaSillones={false} />}
            {!sinEstadisticas && <VistaDiaProfesional estadisticas={estadisticas} />}
          </>
        ) : (
          <>
            {/* En el celular, las tres cifras del día en chico y arriba de todo; en el computador, las tarjetas grandes de abajo. */}
            {!sinEstadisticas && <NumerosDelDia estadisticas={estadisticas} className="escritorio:hidden" />}

            {clinica && <InicioDeLaClinica gestionaSillones={puedeGestionarSillones(actorDeSesion(sesion))} />}

            {listaDeInicio && mostrarListaDeInicio(listaDeInicio) && <ListaDeInicio pasos={listaDeInicio.pasos} />}

            {/* En el celular, plegada en una fila y después del enlace de reservas. */}
            {invitacion && (
              <div className="max-escritorio:order-1">
                <InvitarNegocios datos={invitacion} />
              </div>
            )}

            {!sinEstadisticas && (
              <>
                <div className="max-escritorio:hidden">
                  <EstadisticasDelNegocio estadisticas={estadisticas} />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
                  <CitasDeHoy citas={citasDeHoy} zona={estadisticas?.zona} className="lg:col-span-2" />
                  <ResumenDeClientes estadisticas={estadisticas} />
                </div>
              </>
            )}

            {slugDelNegocio && (
              <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2 xl:items-start">
                <EnlaceDeReservas
                  slug={slugDelNegocio}
                  alCompartir={verListaDeInicio ? alCompartirElEnlace : undefined}
                  conQr
                />
                <QrDelLocal slug={slugDelNegocio} nombreNegocio={nombreDelNegocio} />
              </div>
            )}

            {!sinEstadisticas && (
              <div className="grid grid-cols-1 gap-4 max-escritorio:order-2 sm:gap-6 lg:grid-cols-2">
                <CitasPorHora citas={citasDeHoy} zona={estadisticas?.zona} />
                <ResumenDelNegocio estadisticas={estadisticas} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
