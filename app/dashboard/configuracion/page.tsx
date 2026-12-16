import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { BarraSuperior } from "@/components/panel/barra-superior"
import { SeccionHorario } from "./_componentes/seccion-horario"
import { SeccionPaginaPublica } from "./_componentes/seccion-pagina-publica"
import { SeccionServicios } from "./_componentes/seccion-servicios"
import { SeccionProductos } from "./_componentes/seccion-productos"
import { SeccionPaquetes } from "./_componentes/seccion-paquetes"
import { SelectorHorarioMiembro } from "./_componentes/selector-horario-miembro"
import { SeccionPlazoDeCambios } from "./_componentes/seccion-plazo-de-cambios"
import { SeccionPorConfirmar } from "./_componentes/seccion-por-confirmar"
import { SeccionHoraValle } from "./_componentes/seccion-hora-valle"
import { SeccionMensajesAClientes } from "./_componentes/seccion-mensajes-a-clientes"
import { SeccionWhatsapp } from "./_componentes/seccion-whatsapp"
import { SeccionFilaVirtual } from "./_componentes/seccion-fila-virtual"
import { SeccionSalaDeEspera } from "./_componentes/seccion-sala-de-espera"
import { GruposDeConfiguracion, type SeccionDeConfiguracion } from "./_componentes/grupos-de-configuracion"
import { SeccionSillones } from "./_componentes/seccion-sillones"
import { SeccionLaboratorios } from "./_componentes/seccion-laboratorios"
import { cobroActivoDesde } from "@/lib/acceso"
import { SeccionPlan } from "./_componentes/seccion-plan"
import { SeccionSedes } from "./_componentes/seccion-sedes"
import { SeccionMiFoto } from "./_componentes/seccion-mi-foto"
import { SeccionNombreDelNegocio } from "./_componentes/seccion-nombre-del-negocio"
import { SeccionZonaHoraria } from "./_componentes/seccion-zona-horaria"
import { leerLaboratorios } from "@/lib/protesis-servidor"
import { contarEnviosDelMes } from "@/lib/envios-a-clientes"
import {
  apareceEnLaPagina,
  colorDelNegocio,
  esEnlaceDeResenasValido,
  imagenPublica,
  normalizarInstagram,
} from "@/lib/pagina-del-negocio"
import {
  actorDeSesion,
  esDueño,
  gestionaElNegocio,
  puedeActivarFilaVirtual,
  puedeConfigurarSalaDeEspera,
  puedeActivarMensajesAClientes,
  puedeCambiarDePlan,
  puedeConfigurarHoraValle,
  puedeConfigurarPorConfirmar,
  puedeConfigurarZonaHoraria,
  puedeEditarFotoDelMiembro,
  puedeEditarFotosDelNegocio,
  puedeEditarHorarioDe,
  puedeEditarNombreDelNegocio,
  puedeEditarPaginaDelNegocio,
  puedeEditarPlazoDeCambios,
  puedeFijarComisionDeProducto,
  puedeGestionarLaboratorios,
  puedeGestionarPaquetes,
  puedeGestionarProductos,
  puedeGestionarSedes,
  puedeGestionarServicios,
  puedeGestionarSillones,
  puedeMarcarServicioComoUrgencia,
  puedeVerMensajesAClientes,
  whereDeProductos,
  whereDeSillones,
} from "@/lib/permisos"
import { MAXIMO_DE_PAQUETES } from "@/lib/paquetes"
import { planConocido } from "@/lib/planes"
import { formatearProducto } from "@/lib/productos"
import { leerSedes } from "@/lib/sedes-servidor"
import { ORDEN_DE_SILLONES, SELECCION_DE_SILLON } from "@/lib/sillones"
import { mostrarTelefono } from "@/lib/telefono"
import { vocabularioDe } from "@/lib/vocabulario"
import { zonaVigente } from "@/lib/zonas-de-chile"
import { SELECCION_DE_PAQUETE, formatearPaquete } from "@/app/api/configuracion/paquetes/_paquetes"
import { frasesDeConfiguracion } from "./_frases"
import { sedesDeLaRespuesta } from "./_sedes"
import { EN_EL_EQUIPO } from "@/lib/equipo-activo"

export default async function PaginaConfiguracion() {
  const session = await getServerSession(authOptions)
  const actor = actorDeSesion(session)
  if (!actor) redirect("/iniciar-sesion")
  // Las palabras del rubro del negocio de la sesión: "Prestaciones" en una clínica dental.
  const frases = frasesDeConfiguracion(vocabularioDe(actor.rubro).palabras)

  // Horario propio: el dueño no es miembro del equipo (clave null → horario
  // general del negocio); encargado y profesional tienen su propio memberId.
  const memberIdPropio = actor.memberId
  // Quien edita el horario de otros (dueño y encargado) abre en el horario
  // general del negocio (§5: el encargado lleva los horarios); el propio del
  // encargado está en su pestaña. El profesional, en el suyo.
  const editaElGeneral = puedeEditarHorarioDe(actor, null)
  const horarioInicial = editaElGeneral ? null : memberIdPropio

  // El % de cada producto sólo se le pide a la base para la dueña.
  const conPorcentaje = puedeFijarComisionDeProducto(actor)

  // Clínica dental: los sillones los gestionan dueña y encargado, como los
  // servicios; el odontólogo no ve la sección. En otro rubro, ni se piden.
  const gestionaSillones = puedeGestionarSillones(actor)
  // Los laboratorios de las prótesis: sólo la dueña de una clínica dental.
  const gestionaLaboratorios = puedeGestionarLaboratorios(actor)

  // "Mi foto": quien tiene una membresía en el negocio y puede cambiar la suya.
  // La dueña no es del equipo (sin `memberId`), así que no la tiene. El `where`
  // lleva el negocio de la sesión, como toda consulta.
  const membresiaConFotoPropia =
    actor.memberId && puedeEditarFotoDelMiembro(actor, { id: actor.memberId }) ? actor.memberId : null

  // Plan Independiente: sólo la dueña gestiona las sedes, y con sedes su sección reemplaza a «Horario».
  const gestionaSedes = puedeGestionarSedes(actor)
  // El plan lo cambia sólo la dueña (lo paga ella).
  const cambiaDePlan = puedeCambiarDePlan(actor)

  // Paquetes de sesiones: quien gestiona los servicios, y no en una clínica dental.
  const gestionaPaquetes = puedeGestionarPaquetes(actor)

  const [horariosActuales, horarioDelNegocio, servicios, productos, pagina, sillones, laboratorios, miMembresia, sedes, invitacionesPendientes, paquetes] = await Promise.all([
    prisma.workSchedule.findMany({
      // `sedeId: null`: el horario de una sede es de la sede (sección "Sedes y horarios"), no el general ni el de nadie.
      where: { businessId: actor.businessId, memberId: horarioInicial, sedeId: null },
      orderBy: { dayOfWeek: "asc" },
    }),
    // Para quien ve sólo el suyo: si no tiene horario propio, atiende en el
    // del negocio, y eso es lo que se le muestra (no un ejemplo inventado).
    horarioInicial
      ? prisma.workSchedule.findMany({
          where: { businessId: actor.businessId, memberId: null, sedeId: null },
          orderBy: { dayOfWeek: "asc" },
        })
      : Promise.resolve(undefined),
    prisma.service.findMany({
      where: { businessId: actor.businessId },
      orderBy: { createdAt: "asc" },
    }),
    puedeGestionarProductos(actor)
      ? prisma.producto.findMany({
          where: whereDeProductos(actor),
          select: { id: true, name: true, priceCents: true, active: true, commissionPercent: conPorcentaje },
          orderBy: { createdAt: "asc" },
          take: 200,
        })
      : Promise.resolve([]),
    // La página pública: todo rol la ve; sólo dueño y encargado la editan.
    prisma.business.findUnique({
      where: { id: actor.businessId },
      select: {
        name: true,
        slug: true,
        address: true,
        comuna: true,
        whatsapp: true,
        instagram: true,
        enlaceResenas: true,
        color: true,
        logoUrl: true,
        coverUrl: true,
        mediosDePago: true,
        cancelacionHorasAntes: true,
        timezone: true,
        plan: true,
        listaDeEsperaActiva: true,
        avisoDeVueltaActivo: true,
        pideResenas: true,
        members: {
          where: EN_EL_EQUIPO,
          select: { id: true, role: true, especialidad: true, user: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    gestionaSillones
      ? prisma.sillon.findMany({
          where: whereDeSillones(actor),
          select: SELECCION_DE_SILLON,
          orderBy: ORDEN_DE_SILLONES,
          take: 100,
        })
      : Promise.resolve([]),
    gestionaLaboratorios ? leerLaboratorios(actor) : Promise.resolve([]),
    membresiaConFotoPropia
      ? prisma.businessMember.findFirst({
          where: { id: membresiaConFotoPropia, businessId: actor.businessId, ...EN_EL_EQUIPO },
          select: { id: true, role: true, fotoUrl: true },
        })
      : Promise.resolve(null),
    // Sedes (plan Independiente, sólo la dueña): las del negocio de la sesión (`whereDeSedes`), con su horario y
    // las horas que tienen por delante: lo mismo que responde `GET /api/configuracion/sedes`.
    gestionaSedes ? leerSedes(prisma, actor) : Promise.resolve([]),
    // Para saber si se puede pasar a Independiente: con una invitación sin aceptar (también vencida; la regla del
    // servidor la cuenta) no se puede. Sólo se cuenta para quien cambia el plan.
    cambiaDePlan
      ? prisma.workerInvitation.count({ where: { businessId: actor.businessId, acceptedAt: null } })
      : Promise.resolve(0),
    // Los paquetes del negocio de la sesión: lo mismo que responde `GET /api/configuracion/paquetes`.
    gestionaPaquetes
      ? prisma.paqueteDeSesiones.findMany({
          where: { businessId: actor.businessId },
          select: SELECCION_DE_PAQUETE,
          orderBy: { createdAt: "asc" },
          take: MAXIMO_DE_PAQUETES,
        })
      : Promise.resolve([]),
  ])

  // Las sedes como las usa la pantalla (franjas `{ startTime, endTime }`); sin ellas, la lista vacía.
  const sedesDelNegocio = sedesDeLaRespuesta(sedes) ?? []

  // Dueño y encargado editan el horario de cualquier miembro: cargan el
  // equipo para el selector de tabs. El profesional sólo ve el propio.
  const puedeEditarHorarioDeOtros = editaElGeneral

  const miembros = puedeEditarHorarioDeOtros
    ? await prisma.businessMember.findMany({
        where: { businessId: actor.businessId, ...EN_EL_EQUIPO },
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      })
    : []

  const miembrosParaElSelector = miembros.map((m: (typeof miembros)[number]) => ({
    id: m.id,
    nombre: m.user.name,
    email: m.user.email,
    role: m.role,
  }))

  // Mensajes a clientes (#74-#78): dueña y encargado los ven; el profesional no.
  const mensajesDelMes =
    pagina && puedeVerMensajesAClientes(actor) ? await contarEnviosDelMes(actor.businessId, pagina.timezone) : null

  const tieneEquipo = miembrosParaElSelector.length > 0
  const usuarioDeInstagram = normalizarInstagram(pagina?.instagram)
  const nombreActor = session?.user?.name ?? "Yo"

  // Las secciones que este rol y este rubro ven, en el orden de siempre; la
  // agrupación (qué va en qué grupo) y el plegado los resuelve `GruposDeConfiguracion`.
  // Cada `id` es el ancla (`/dashboard/configuracion#horario`): los pasos de la
  // lista de inicio del panel y la agenda llevan a algunas.
  const secciones: SeccionDeConfiguracion[] = []

  // Con alguna sede activa, «Sedes y horarios» reemplaza a «Horario»: el horario general ya no se edita
  // (el servidor lo rechaza con 409 mientras haya sedes activas) y se lo muestra por sede. Sin sedes, con
  // todas desactivadas y para todo otro rol, no cambia nada.
  if (!(gestionaSedes && sedesDelNegocio.some((sede) => sede.activo))) {
    secciones.push({
      // Horario: quien gestiona el negocio y tiene equipo → selector de tabs; el resto → directo.
      id: "horario",
      contenido:
        puedeEditarHorarioDeOtros && tieneEquipo ? (
          <SelectorHorarioMiembro
            horariosDelDueño={horariosActuales}
            miembros={miembrosParaElSelector}
            // El encargado ve el general con el nombre del negocio; la dueña, con el suyo.
            nombreDelDueño={esDueño(actor) ? nombreActor : (pagina?.name ?? frases.pagina.negocioSinNombre)}
            sufijoDelGeneral={esDueño(actor) ? "(tú)" : "Horario general"}
            // El encargado se ve también en su propia pestaña: con "(tú)", para que no parezca repetido.
            memberIdPropio={esDueño(actor) ? null : memberIdPropio}
          />
        ) : (
          <SeccionHorario
            horariosIniciales={horariosActuales}
            memberId={horarioInicial}
            horarioDelNegocio={horarioDelNegocio}
            titulo={esDueño(actor) ? "Mi horario" : "Mi horario de atención"}
          />
        ),
    })
  }

  // Sedes y horarios: la dueña de un negocio Independiente. Sin sedes, el llamado a «Trabajo en más de un lugar»
  // (junto al Horario de siempre); con sedes, la lista con la grilla de cada una.
  if (gestionaSedes) {
    secciones.push({
      id: "sedes",
      contenido: (
        <SeccionSedes sedesIniciales={sedesDelNegocio} direccionDelNegocio={pagina?.address ?? ""} comunaDelNegocio={pagina?.comuna ?? ""} />
      ),
    })
  }

  // Zona horaria: sólo la dueña. Se muestra la zona con que el negocio trabaja de verdad
  // (`zonaVigente`: la guardada, o Santiago si no hay una válida).
  if (pagina && puedeConfigurarZonaHoraria(actor)) {
    secciones.push({ id: "zona-horaria", contenido: <SeccionZonaHoraria zonaGuardada={zonaVigente(pagina.timezone).id} /> })
  }

  // Mi foto: cada integrante sube la suya (el profesional no ve Equipo).
  if (miMembresia) {
    secciones.push({
      id: "mi-foto",
      contenido: (
        <SeccionMiFoto
          miembroId={miMembresia.id}
          nombre={nombreActor}
          fotoInicial={imagenPublica(miMembresia.fotoUrl)}
          apareceEnLaPagina={apareceEnLaPagina(miMembresia.role)}
        />
      ),
    })
  }

  if (pagina) {
    secciones.push({
      id: "pagina",
      contenido: (
        <div className="space-y-6">
          {/* El nombre del negocio, arriba de su página: todo rol lo ve; "Editar nombre" sólo quien edita la página. */}
          <SeccionNombreDelNegocio nombreInicial={pagina.name} soloLectura={!puedeEditarNombreDelNegocio(actor)} />
          <SeccionPaginaPublica
            slug={pagina.slug}
            nombreDelNegocio={pagina.name}
            soloLectura={!puedeEditarPaginaDelNegocio(actor)}
            puedeEditarFotos={puedeEditarFotosDelNegocio(actor)}
            fotosIniciales={{ logo: imagenPublica(pagina.logoUrl), portada: imagenPublica(pagina.coverUrl) }}
            inicial={{
              address: pagina.address ?? "",
              comuna: pagina.comuna ?? "",
              whatsapp: mostrarTelefono(pagina.whatsapp),
              instagram: usuarioDeInstagram ? `@${usuarioDeInstagram}` : "",
              enlaceResenas: pagina.enlaceResenas ?? "",
              color: colorDelNegocio(pagina.color).clave,
              mediosDePago: pagina.mediosDePago,
              // Sólo quienes aparecen en "Equipo" de la página pública.
              especialidades: pagina.members
                .filter((miembro) => apareceEnLaPagina(miembro.role))
                .map((miembro) => ({
                  memberId: miembro.id,
                  nombre: miembro.user.name,
                  especialidad: miembro.especialidad ?? "",
                })),
            }}
          />
        </div>
      ),
    })
  }

  // Plan: sólo la dueña. El que se muestra es el de la base, no el de la sesión (que puede ir un paso atrás).
  const planDelNegocio = planConocido(pagina?.plan)
  if (cambiaDePlan && planDelNegocio) {
    secciones.push({
      id: "plan",
      contenido: (
        <SeccionPlan
          plan={planDelNegocio}
          integrantes={pagina?.members.length ?? 0}
          invitacionesPendientes={invitacionesPendientes}
          cobroActivo={cobroActivoDesde() !== null}
        />
      ),
    })
  }

  // Servicios: dueño y encargado, no el profesional
  if (puedeGestionarServicios(actor)) {
    // "Es una urgencia" sólo en una clínica dental: lo pregunta `lib/permisos.ts` y el servidor lo vuelve a decidir.
    secciones.push({
      id: "servicios",
      contenido: <SeccionServicios serviciosIniciales={servicios} puedeMarcarUrgencia={puedeMarcarServicioComoUrgencia(actor)} />,
    })
  }

  // Paquetes de sesiones: debajo de los servicios, para quien los gestiona; no existen en la clínica dental
  if (gestionaPaquetes) {
    secciones.push({
      id: "paquetes",
      contenido: (
        <SeccionPaquetes
          paquetesIniciales={paquetes.map(formatearPaquete)}
          serviciosIniciales={servicios.map(({ id, name, price, active }) => ({ id, name, price, active }))}
        />
      ),
    })
  }

  // Sillones: sólo en una clínica dental, para dueña y encargado
  if (gestionaSillones) {
    secciones.push({ id: "sillones", contenido: <SeccionSillones sillonesIniciales={sillones} /> })
  }

  // Laboratorios: sólo en una clínica dental, para la dueña
  if (gestionaLaboratorios) {
    secciones.push({ id: "laboratorios", contenido: <SeccionLaboratorios laboratoriosIniciales={laboratorios} /> })
  }

  // Productos (#67): dueña y encargado; el % de comisión, sólo la dueña
  if (puedeGestionarProductos(actor)) {
    secciones.push({
      id: "productos",
      contenido: (
        <SeccionProductos
          productosIniciales={productos.map((producto) => formatearProducto(producto, conPorcentaje))}
          conPorcentaje={conPorcentaje}
        />
      ),
    })
  }

  // Plazo del enlace para cancelar o reagendar: dueño y encargado
  if (puedeEditarPlazoDeCambios(actor)) {
    secciones.push({
      id: "plazo-de-cambios",
      contenido: <SeccionPlazoDeCambios horasIniciales={pagina?.cancelacionHorasAntes ?? 24} />,
    })
  }

  // Las tres siguientes son de servidor y leen lo suyo; se montan con el mismo permiso
  // que ellas se preguntan (y devuelven null sin negocio), para que su grupo no quede vacío.
  if (pagina && puedeConfigurarPorConfirmar(actor)) {
    secciones.push({ id: "por-confirmar", contenido: <SeccionPorConfirmar actor={actor} /> })
  }
  if (pagina && puedeConfigurarHoraValle(actor)) {
    secciones.push({ id: "hora-valle", contenido: <SeccionHoraValle actor={actor} /> })
  }

  if (pagina && mensajesDelMes) {
    secciones.push({
      id: "mensajes",
      contenido: (
        <>
          <SeccionMensajesAClientes
            inicial={{
              interruptores: {
                listaDeEsperaActiva: pagina.listaDeEsperaActiva,
                avisoDeVueltaActivo: pagina.avisoDeVueltaActivo,
                pideResenas: pagina.pideResenas,
              },
              tieneEnlaceDeResenas: esEnlaceDeResenasValido(pagina.enlaceResenas),
              puedeCambiar: puedeActivarMensajesAClientes(actor),
              mes: mensajesDelMes,
            }}
          />
          {/* Sólo la dueña (`puedeVerWhatsappDelNegocio`): devuelve null al resto. */}
          <SeccionWhatsapp actor={actor} />
        </>
      ),
    })
  }

  if (pagina && puedeActivarFilaVirtual(actor)) {
    secciones.push({ id: "fila-virtual", contenido: <SeccionFilaVirtual actor={actor} /> })
  }

  // La sala de espera por profesional: el enlace del televisor, sólo para la dueña (no en una clínica dental).
  if (pagina && puedeConfigurarSalaDeEspera(actor)) {
    secciones.push({ id: "sala-de-espera", contenido: <SeccionSalaDeEspera actor={actor} /> })
  }

  return (
    <div className="min-h-dvh">
      <BarraSuperior
        titulo="Configuración"
        subtitulo={frases.pagina.subtitulo(gestionaElNegocio(actor))}
      />

      <div className="max-w-3xl px-4 pt-6 pb-10 sm:px-6">
        <GruposDeConfiguracion secciones={secciones} />
      </div>
    </div>
  )
}
