import { al, articuloDe, concordar, del, el, ese, pronombreDe, un } from "@/lib/concordancia"
import {
  DIAS_DE_PRUEBA,
  DIAS_EXTRA_POR_REFERIDO,
  PERSONAS_INCLUIDAS_EQUIPO,
  PRECIO_EQUIPO,
  PRECIO_INDEPENDIENTE,
  PRECIO_PERSONA_ADICIONAL,
  formatearPesos,
} from "@/lib/precios"
import { SESIONES_MAXIMAS, SESIONES_MINIMAS, VIGENCIAS_EN_MESES } from "@/lib/paquetes"
import { DIAS_MAXIMOS_DE_ANTICIPACION } from "@/lib/reserva-publica"
import type { AreaDeSoporte } from "@/lib/soporte"
import { conMayuscula, vocabularioDe, type PalabrasDelRubro, type Sustantivo } from "@/lib/vocabulario"

/**
 * El catálogo de preguntas frecuentes del centro de ayuda (/dashboard/ayuda y
 * /soporte), agrupadas por las mismas áreas que una solicitud de soporte
 * (`lib/soporte.ts`). `lib/preguntas-frecuentes.ts` lo resuelve para un rubro y
 * lo busca.
 *
 * Cada pregunta es una función de las palabras del rubro (`vocabularioDe(rubro)
 * .palabras`, `lib/vocabulario.ts`): "Tablero" es "Sala de espera" en una
 * clínica dental, "cliente" es "paciente", "profesional" es "estilista" en un
 * salón. El artículo, el demostrativo, el pronombre y el adjetivo salen del
 * género y el número de la palabra (`lib/concordancia.ts`); ninguna pregunta
 * pega uno a mano. Las que no nombran nada del rubro son texto fijo. Con las
 * palabras neutras (un rubro desconocido o ninguno: la página pública
 * /soporte), cada pregunta dice exactamente lo que decía antes del vocabulario.
 *
 * Cada respuesta cuenta solo lo que el producto hace hoy (`docs/PRODUCTO.md`):
 * nada de WhatsApp, pagos en línea ni app nativa, que no existen. Cuando el
 * producto cambie, se revisan acá también. Los precios y los días se leen de
 * `lib/precios.ts` y de `lib/reserva-publica.ts`: escritos a mano quedarían
 * viejos cuando cambien.
 *
 * Lo que NO se migra, porque no es una palabra del rubro: Agenda, Reportes,
 * Equipo, "Reserva" como acto ("reservas de hoy", "la reserva queda guardada"),
 * "turno" (la franja mañana/tarde/noche), "dueño", "encargado" y "negocio".
 *
 * Cuidado con "hora": en un salón, una barbería y un salón de uñas la reserva
 * se llama "hora", y "¿Qué horas ve cada estilista?" o "sus últimas horas" se
 * leen como minutos de reloj. Donde la palabra choca con el reloj, la frase se
 * escribe de otra forma (`seLlamaHora`); la hora del reloj ("la hora de
 * inicio", "elige otra hora libre") no se toca.
 *
 * Una pregunta que explica algo que la clínica dental no tiene (hora valle,
 * fila virtual, propinas, paquetes de sesiones) se declara `sinClinica` y no se muestra ahí. Si
 * mezcla un tema que sí existe con uno que no, se escribe por rubro (con
 * `enLaClinica`) en vez de ocultarla.
 */

/** Lo que sabe una pregunta del rubro de quien la lee. */
export interface ContextoDeAyuda {
  palabras: PalabrasDelRubro
  /** El rubro es la clínica dental: para lo que se llama o funciona distinto ahí, más allá de las palabras. */
  enLaClinica: boolean
  /**
   * El cobro está encendido (`COBRO_ACTIVO_DESDE`). Sin él (o falso), lo que
   * se dice del plan es "todavía no se cobra" y no aparecen las preguntas que
   * sólo valen con el cobro (`soloConCobro`): Ayuda no se contradice.
   */
  cobroActivo?: boolean
}

/** Un valor fijo, o uno que depende de las palabras del rubro. */
export type DePalabras<T> = T | ((contexto: ContextoDeAyuda) => T)

export interface PreguntaDelCatalogo {
  /** Único y estable: es el `id` del acordeón en la página. */
  id: string
  area: AreaDeSoporte
  pregunta: DePalabras<string>
  /** Párrafos de la respuesta, en el orden en que se leen. */
  respuesta: DePalabras<readonly string[]>
  /** Otras formas de decirlo que la búsqueda también encuentra ("contraseña" → "clave"). */
  palabrasClave: DePalabras<readonly string[]>
  /**
   * Si responde a un problema típico ("no aparecen horas", "no me llega el
   * correo"), no a cómo se usa algo. Son las que se sugieren en el camino
   * "Algo no funciona", antes del formulario.
   */
  paraFallas?: true
  /**
   * Lo que explica no existe en la clínica dental (hora valle, fila virtual,
   * propinas, paquetes de sesiones): ahí la pregunta no se muestra. En cualquier otro rubro, también
   * en uno desconocido, se muestra.
   */
  sinClinica?: true
  /** Explica algo que sólo existe con el cobro encendido (pagar, el modo sólo lectura): sin él no se muestra. */
  soloConCobro?: true
}

// ─── Piezas ──────────────────────────────────────────────────────────────────

const PALABRAS_NEUTRAS = vocabularioDe(null).palabras

/**
 * Si la reserva se llama "hora". Choca con la hora del reloj: se evitan las
 * frases que se leerían como tiempo ("¿Qué horas ve cada estilista?"). Es la
 * misma regla de `app/dashboard/_frases.ts`.
 */
function seLlamaHora(cita: Sustantivo): boolean {
  return cita.singular === "hora"
}

/**
 * La reserva con su artículo, para una frase que ya habla de la hora del reloj:
 * "Abre la reserva… eliges la fecha y la hora" en un salón, "Abre la cita…" en
 * una clínica o sin rubro. Donde la frase no mezcla las dos "hora", se usa la
 * palabra del rubro tal cual.
 */
function laReserva(cita: Sustantivo): string {
  return seLlamaHora(cita) ? "la reserva" : el(cita)
}

/** La sección con su nombre propio, como se lee en el menú: "Tablero", "Sala de espera". */
function comoSeccion(sustantivo: Sustantivo): Sustantivo {
  return {
    ...sustantivo,
    singular: conMayuscula(sustantivo.singular),
    plural: conMayuscula(sustantivo.plural),
  }
}

/** "Nueva cita" / "Nueva hora" / "Nuevo cliente": el botón de crear, con el adjetivo concordado. */
function nuevo(sustantivo: Sustantivo): string {
  return `${conMayuscula(concordar("nuevo", sustantivo))} ${sustantivo.singular}`
}

/**
 * El negocio como lugar, para "Tu QR para el local": el rubro con palabras
 * propias lo nombra con ellas ("el salón", "la clínica") y el que no las tiene
 * sigue diciendo "local". Es la misma regla de `app/dashboard/_frases.ts`.
 */
function elLocal(palabras: PalabrasDelRubro): Sustantivo {
  const sinPalabrasPropias = palabras.negocio.singular === PALABRAS_NEUTRAS.negocio.singular
  return sinPalabrasPropias ? { singular: "local", plural: "locales", genero: "m" } : palabras.negocio
}

/** Formas sueltas que `lib/concordancia.ts` no tiene, elegidas por el género de la palabra. */
function segunElGenero(masculino: string, femenino: string): (sustantivo: Sustantivo) => string {
  return (sustantivo) => (sustantivo.genero === "f" ? femenino : masculino)
}

/** "él" / "ella": quien hace algo, cuando la palabra ya se dijo. */
const ellaOEl = segunElGenero("él", "ella")
/** "ellos" / "ellas". */
const ellasOEllos = segunElGenero("ellos", "ellas")
/** "los" / "las": el artículo plural solo, y el pronombre de varios ("asignarlas"). */
const lasOLos = segunElGenero("los", "las")

/** "del que" / "de la que": "a nombre de la estilista que eligió… o, con…, de la que estaba libre". */
function delQue(sustantivo: Sustantivo): string {
  const articulo = articuloDe(sustantivo)
  return articulo === "el" ? "del que" : `de ${articulo} que`
}

/** "o", o "u" ante una palabra que empieza con "o" o "ho": "encargado o estilista", "encargado u odontólogo". */
function oUAntesDe(siguiente: string): string {
  return /^h?o/i.test(siguiente) ? "u" : "o"
}

/** "3, 6 o 12": los plazos que ofrece un paquete de sesiones, además de "No vence". */
const MESES_DE_VIGENCIA = new Intl.ListFormat("es", { type: "disjunction" }).format(
  VIGENCIAS_EN_MESES.filter((meses) => meses !== null).map(String),
)

// ─── El catálogo ─────────────────────────────────────────────────────────────

export const CATALOGO: readonly PreguntaDelCatalogo[] = [
  // ─── Agenda ────────────────────────────────────────────────────────────────
  {
    id: "agenda-nueva-cita",
    area: "agenda",
    pregunta: ({ palabras: { cita } }) => `¿Cómo agendo ${un(cita)} desde el panel?`,
    respuesta: ({ palabras: { cliente, profesional, servicio, cita } }) => [
      `En Agenda, toca "${nuevo(cita)}". Escribe ${el(servicio)}, elige ${el(cliente)}, la fecha y la hora de inicio y de término. El dueño y el encargado eligen además ${el(profesional)} que atiende. El precio es opcional.`,
      `Las reservas que tus ${cliente.plural} hacen desde tu página pública aparecen solas en la agenda.`,
    ],
    palabrasClave: ({ palabras: { cita } }) => ["agendar", `crear ${cita.singular}`, "reservar", "turno", "hora"],
  },
  {
    id: "agenda-vistas",
    area: "agenda",
    pregunta: "¿Puedo ver la agenda por día, semana o mes?",
    respuesta: [
      "Sí. Arriba de la agenda eliges la vista Día, Semana o Mes, y con las flechas pasas al día, la semana o el mes anterior o siguiente.",
    ],
    palabrasClave: ["calendario", "vista", "semanal", "mensual", "diaria"],
  },
  {
    id: "agenda-cancelar-cita",
    area: "agenda",
    pregunta: ({ palabras: { cita } }) => `¿Cómo cancelo ${un(cita)}?`,
    respuesta: ({ palabras: { cita, tablero } }) => [
      `Abre ${el(cita)} en la agenda y toca "Cancelar ${cita.singular}". No se borra: queda en la agenda marcada como ${concordar("cancelado", cita)}.`,
      `Desde el mismo detalle puedes marcar${pronombreDe(cita)} como ${concordar("completado", cita)}. Ojo: ${un(cita)} ${concordar("marcado", cita)} como ${concordar("completado", cita)} en la agenda no suma ingresos en Reportes; lo que suma es lo que se cobra en ${el(comoSeccion(tablero))}.`,
    ],
    palabrasClave: ({ palabras: { cita } }) => [
      "anular",
      "eliminar",
      "borrar",
      concordar("cancelado", cita),
      concordar("completado", cita),
    ],
  },
  {
    id: "agenda-cambiar-hora",
    area: "agenda",
    // "¿Puedo cambiar la hora de una hora?" se lee como reloj: en un salón se pregunta por reprogramar.
    pregunta: ({ palabras: { cita } }) =>
      seLlamaHora(cita) ? `¿Puedo reprogramar ${un(cita)}?` : `¿Puedo cambiar la hora de ${un(cita)}?`,
    respuesta: ({ palabras: { cliente, profesional, cita } }) => [
      `Sí. Abre ${laReserva(cita)} en la agenda y toca "Cambiar fecha y hora": eliges la fecha, la hora de inicio y la de término y, si eres dueño o encargado, ${el(profesional)}.`,
      `Si a esa hora ya hay algo, está bloqueada o queda fuera del horario, Eli te avisa antes de guardar y puedes confirmar igual. Tus ${cliente.plural} también pueden cambiar su hora desde el enlace de su correo de confirmación, dentro del plazo que fijes.`,
    ],
    palabrasClave: ["reprogramar", "mover", "cambiar fecha", "reagendar"],
  },
  {
    id: "agenda-no-puede-ir",
    area: "agenda",
    pregunta: ({ palabras: { cliente } }) => `¿Qué pasa si ${un(cliente)} avisa que no puede ir?`,
    respuesta: ({ palabras: { cliente, cita, profesional, tablero } }) => [
      `Cuando ${el(cliente)} responde "No puedo ir" al recordatorio, ${el(cita)} no se cancela sola: sigue ${concordar("agendado", cita)} y queda ${concordar("marcado", cita)} con "Avisó que no puede ir" en la agenda y en ${el(comoSeccion(tablero))}. Además le llega un correo ${al(profesional)} de ${el(cita)} y al dueño.`,
      `Tú decides: toca "Cancelar ${cita.singular}" para dejar libre el horario, o "Mantener ${el(cita)}" para quitar el aviso y dejar todo como estaba. Si ${el(cliente)} cambia de idea y confirma, el aviso se borra solo.`,
    ],
    palabrasClave: ["no puedo ir", "avisó", "no puede", "no va a ir", "recordatorio", "cancelar"],
  },
  {
    id: "agenda-profesional-ve",
    area: "agenda",
    // "¿Qué horas ve cada estilista?" se lee como reloj: en un salón se pregunta por la agenda.
    pregunta: ({ palabras: { profesional, cita } }) =>
      seLlamaHora(cita)
        ? `¿Qué agenda ve cada ${profesional.singular}?`
        : `¿Qué ${cita.plural} ve cada ${profesional.singular}?`,
    respuesta: ({ palabras: { profesional } }) => [
      `Cada ${profesional.singular} ve su propia agenda. El dueño y el encargado ven la de todo el negocio.`,
    ],
    palabrasClave: ({ palabras: { profesional, cita } }) => [
      "permisos",
      "rol",
      `ver ${cita.plural}`,
      profesional.singular,
    ],
  },
  {
    id: "agenda-no-veo-cita",
    area: "agenda",
    pregunta: ({ palabras: { cita } }) => `No veo ${un(cita)} en la agenda`,
    respuesta: ({ palabras: { cliente, profesional, cita }, enLaClinica }) => {
      // El selector de la página pública se llama distinto en la clínica.
      const cualquiera = enLaClinica ? "La primera hora disponible" : "Cualquiera disponible"
      return [
        "Revisa la vista (Día, Semana o Mes) y la fecha en que estás parado: con las flechas pasas al día, la semana o el mes anterior o siguiente.",
        `Si eres ${profesional.singular}, ves solo ${el(cita, "plural")} ${concordar("asignado", cita, "plural")} a ti. Las reservas de la página pública llegan a nombre ${del(profesional)} que eligió ${el(cliente)} o, con "${cualquiera}", ${delQue(profesional)} estaba libre. ${conMayuscula(el(cita, "plural"))} sin ${profesional.singular} (por ejemplo, ${lasOLos(cita)} de antes de que se pudiera elegir) solo ${lasOLos(cita)} ven el dueño y el encargado, que pueden asignar${lasOLos(cita)} desde el detalle ${del(cita)}.`,
      ]
    },
    palabrasClave: ({ palabras: { profesional, cita } }) => [
      "no aparece",
      "no veo",
      "falta",
      `${cita.singular} ${concordar("perdido", cita)}`,
      "reserva",
      profesional.singular,
    ],
    paraFallas: true,
  },
  {
    id: "agenda-no-encuentro-cliente",
    area: "agenda",
    pregunta: ({ palabras: { cliente, cita } }) => `Al crear ${un(cita)} no encuentro ${al(cliente)}`,
    respuesta: ({ palabras: { cliente, cita } }) => [
      `En "${nuevo(cita)}" ${el(cliente)} se elige de la lista: escribe al menos 2 letras de su nombre, correo o teléfono y tóca${pronombreDe(cliente)} cuando aparezca.`,
      `Si no aparece, todavía no está en ${conMayuscula(cliente.plural)}. Agréga${pronombreDe(cliente)} en ${conMayuscula(cliente.plural)} con "${nuevo(cliente)}" y vuelve a crear ${el(cita)}.`,
    ],
    palabrasClave: ({ palabras: { cliente, cita } }) => [
      "no aparece",
      `buscar ${cliente.singular}`,
      `${concordar("nuevo", cita)} ${cita.singular}`,
      "no encuentro",
      "no me deja",
    ],
    paraFallas: true,
  },

  // ─── Reservas en línea ─────────────────────────────────────────────────────
  {
    id: "reservas-enlace",
    area: "reservas",
    pregunta: "¿Dónde está mi enlace de reservas?",
    respuesta: ({ palabras }) => [
      `En el inicio del panel, en "Tu enlace de reservas". Cópialo y compártelo donde te encuentren tus ${palabras.cliente.plural}, como tu Instagram.`,
      `Ahí mismo tienes "Tu QR para ${el(elLocal(palabras))}": un código que lleva a la misma página, para imprimirlo y dejarlo a la vista.`,
    ],
    palabrasClave: ["link", "página pública", "url", "compartir", "qr", "instagram"],
  },
  {
    id: "reservas-sin-cuenta",
    area: "reservas",
    pregunta: ({ palabras: { cliente } }) => `¿Mis ${cliente.plural} necesitan una cuenta para reservar?`,
    respuesta: ({ palabras: { servicioDeLaReserva, citaParaElCliente } }) => [
      `No. En tu página eligen ${el(servicioDeLaReserva)}, el día y la hora, y dejan su nombre y apellido. El teléfono y el correo son opcionales.`,
      `Si dejan su correo, les llega la confirmación de la reserva y un recordatorio el día anterior. También pueden agregar ${el(citaParaElCliente)} a su calendario.`,
    ],
    palabrasClave: ({ palabras: { cliente } }) => [
      "registrarse",
      cliente.singular,
      "confirmación",
      "recordatorio",
      "correo",
    ],
  },
  {
    id: "reservas-sin-horas",
    area: "reservas",
    pregunta: "¿Por qué mi página no muestra horas disponibles?",
    respuesta: ({ palabras: { servicio } }) => [
      `La página ofrece solo los días y horas que caen dentro de tu horario de atención, y solo ${el(servicio, "plural")} que tienes ${concordar("cargado", servicio, "plural")}. Revisa los dos en Configuración.`,
      `Tampoco se ofrecen las horas que ya pasaron, las que ya están tomadas ni los días a más de ${DIAS_MAXIMOS_DE_ANTICIPACION} días desde hoy.`,
    ],
    palabrasClave: ({ palabras: { servicio } }) => [
      "no aparecen horas",
      "disponibilidad",
      "horario",
      servicio.plural,
      "sin horarios",
    ],
    paraFallas: true,
  },
  {
    id: "reservas-aviso",
    area: "reservas",
    pregunta: "¿Cómo me entero cuando alguien reserva?",
    respuesta: ({ palabras: { cliente, servicio, cita, tablero } }) => [
      `Te llega un correo con ${el(cliente)}, ${el(servicio)}, la fecha y la hora. ${conMayuscula(laReserva(cita))} aparece en la Agenda y, el día que corresponde, en "Reservas de hoy" ${del(comoSeccion(tablero))}.`,
    ],
    palabrasClave: ["notificación", "aviso", "nueva reserva", "correo"],
  },
  {
    id: "reservas-no-llega-aviso",
    area: "reservas",
    pregunta: "No me llega el correo cuando alguien reserva",
    respuesta: ({ palabras: { profesional, cita, tablero } }) => [
      `El aviso va al correo con que entra a Eli el dueño del negocio y, si ${el(cita)} quedó a nombre de ${un(profesional)}, también al de ${ese(profesional)}. Revisa la carpeta de spam o correo no deseado.`,
      `Aunque el correo no llegue, la reserva queda guardada: la ves en la Agenda y, el día que corresponde, en "Reservas de hoy" ${del(comoSeccion(tablero))}.`,
    ],
    palabrasClave: ["no llega", "no me llega", "spam", "aviso", "correo", "notificación"],
    paraFallas: true,
  },
  {
    id: "reservas-cancelar-cliente",
    area: "reservas",
    pregunta: ({ palabras: { cliente } }) =>
      `¿${conMayuscula(un(cliente))} puede cancelar o cambiar su reserva por su cuenta?`,
    // El botón del correo y de la pantalla de reserva confirmada lo lee quien reservó: lleva la palabra de la reserva para él.
    respuesta: ({ palabras: { citaParaElCliente } }) => [
      `Sí, sin cuenta. El correo de confirmación (y la pantalla de reserva confirmada) trae "Cancelar o cambiar mi ${citaParaElCliente.singular}": desde ahí la cancela o elige otra hora libre. Cuando lo hace, te llega un correo.`,
      'Puede hacerlo hasta 24 horas antes, o el plazo que elijas en Configuración, en "Plazo para cancelar o reagendar (horas)" (de 0 a 72). Pasado el plazo, tiene que contactarte.',
    ],
    palabrasClave: ({ palabras: { cliente } }) => ["cancelar reserva", "reprogramar", "cambiar hora", cliente.singular],
  },

  // ─── Tablero del día ───────────────────────────────────────────────────────
  {
    id: "tablero-para-que",
    area: "tablero",
    pregunta: ({ palabras: { tablero } }) => `¿Para qué sirve ${el(comoSeccion(tablero))}?`,
    respuesta: ({ palabras: { servicio, tablero } }) => [
      `Es el día en columnas: Reservas de hoy, En espera, En atención, Por cobrar y Finalizado. Ahí anotas quién llegó, qué ${servicio.plural} se hicieron, quién ${lasOLos(servicio)} hizo y cuánto se cobró.`,
      `Lo cobrado en ${el(comoSeccion(tablero))} es lo que suma a los ingresos de Reportes.`,
    ],
    palabrasClave: ["columnas", "atenciones", "día", "llegadas", "flujo"],
  },
  {
    id: "tablero-sin-reserva",
    area: "tablero",
    pregunta: "¿Cómo anoto a alguien que llegó sin reserva?",
    respuesta: ({ palabras: { profesional, tablero } }) => [
      `En ${el(comoSeccion(tablero))}, toca "Anotar sin reserva". Queda en la columna En espera y desde ahí sigue el mismo camino que una reserva. ${conMayuscula(un(profesional))} lo anota ${concordar("asignado", profesional)} a sí ${concordar("mismo", profesional)}.`,
    ],
    palabrasClave: ({ palabras: { cita } }) => ["walk in", `sin ${cita.singular}`, "llegó sin reserva", "anotar"],
  },
  {
    id: "tablero-medios-de-pago",
    area: "tablero",
    pregunta: "¿Puedo registrar un cobro con varios medios de pago?",
    respuesta: [
      "Sí. Un cobro se puede repartir entre efectivo, tarjeta de débito, tarjeta de crédito, transferencia y billetera digital. Los montos tienen que sumar exactamente el total.",
      "Eli registra cómo te pagaron; el pago en sí lo recibes tú en el local, como siempre.",
    ],
    palabrasClave: ["pago dividido", "efectivo", "tarjeta", "transferencia", "cobrar"],
  },
  {
    id: "tablero-llego-por-error",
    area: "tablero",
    pregunta: 'Marqué "Llegó" por error, ¿cómo lo deshago?',
    respuesta: [
      "Mientras la atención no haya empezado, se deshace y la reserva vuelve a su columna. Si ya empezó, hay que anularla: queda el registro de quién, cuándo y por qué.",
    ],
    palabrasClave: ["deshacer", "error", "llegada", "anular"],
    paraFallas: true,
  },
  {
    id: "tablero-corregir-cobro",
    area: "tablero",
    pregunta: "Me equivoqué en un cobro, ¿cómo lo corrijo?",
    respuesta: ({ palabras: { servicio } }) => [
      "Lo cobrado no se edita, para que las cuentas cierren. El dueño puede anular el cobro, también días después desde Reportes. Deja de sumar a los ingresos y queda en el historial de anuladas.",
      `Antes de cobrar, en cambio, ${el(servicio, "plural")} y los precios se pueden corregir.`,
    ],
    palabrasClave: ["anular cobro", "error", "corregir", "devolución", "editar"],
    paraFallas: true,
  },
  {
    id: "tablero-quien-cobra",
    area: "tablero",
    pregunta: "¿Por qué no puedo cobrar una atención?",
    respuesta: ({ palabras: { profesional } }) => [
      `Cobran el dueño y el encargado. ${conMayuscula(un(profesional))} lleva sus atenciones hasta Por cobrar, y el cobro lo registra el dueño o el encargado.`,
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["permisos", "rol", "cobrar", profesional.singular, "no me deja"],
    paraFallas: true,
  },

  // Paquetes de sesiones (`lib/paquetes.ts`): no existen en la clínica dental, que tiene su plan de tratamiento.
  {
    id: "paquetes-que-es",
    area: "tablero",
    pregunta: "¿Qué es un paquete de sesiones?",
    respuesta: ({ palabras: { cliente, servicio } }) => [
      `Son varias sesiones de ${un(servicio)} que tu ${cliente.singular} paga de una vez, a mejor precio. Por ejemplo, "6 sesiones de Depilación láser por $150.000".`,
      "Tú creas el paquete, lo vendes al cobrar y Eli lleva la cuenta de las sesiones que quedan.",
    ],
    palabrasClave: ["paquete", "pack", "sesiones", "bono", "promoción", "prepago"],
    sinClinica: true,
  },
  {
    id: "paquetes-crear",
    area: "tablero",
    pregunta: "¿Cómo creo un paquete de sesiones?",
    respuesta: ({ palabras: { servicio } }) => [
      '1. Entra a Configuración y busca "Paquetes de sesiones".',
      '2. Toca "Crear paquete".',
      `3. Elige ${el(servicio)}, escribe cuántas sesiones trae (entre ${SESIONES_MINIMAS} y ${SESIONES_MAXIMAS}) y el precio del paquete completo.`,
      `4. Elige hasta cuándo vale ("No vence", o ${MESES_DE_VIGENCIA} meses) y toca "Crear paquete".`,
      "Mientras escribes, Eli te muestra en cuánto queda cada sesión. Los paquetes los crean el dueño y el encargado.",
    ],
    palabrasClave: ["crear paquete", "nuevo paquete", "armar", "configuración", "precio", "pack"],
    sinClinica: true,
  },
  {
    id: "paquetes-vender",
    area: "tablero",
    pregunta: "¿Cómo vendo un paquete?",
    respuesta: ({ palabras: { cliente, tablero } }) => [
      `1. En ${el(comoSeccion(tablero))}, toca "Cobrar" en la atención ${del(cliente)}.`,
      '2. Toca "Vender paquete" y elige el paquete.',
      "3. Registra el pago como siempre. El paquete se suma al total y la plata entra ese día.",
      `El paquete queda a nombre ${del(cliente)}, así que la atención tiene que ser de alguien de tu lista de ${conMayuscula(cliente.plural)}.`,
      "Los paquetes se venden solo al cobrar: en tu página de reservas no se compran.",
    ],
    palabrasClave: ["vender paquete", "cobrar paquete", "no me deja vender", "pack", "página de reservas"],
    sinClinica: true,
  },
  {
    id: "paquetes-usar-sesion",
    area: "tablero",
    pregunta: "¿Cómo descuento una sesión del paquete?",
    respuesta: ({ palabras: { cliente, servicio } }) => [
      `El cobro lo ofrece solo. Al cobrar ${un(servicio)} para el que ${el(cliente)} tiene un paquete, aparece marcado "Usar 1 sesión de su paquete", con las sesiones que le quedan.`,
      `${conMayuscula(ese(servicio))} queda ${concordar("cubierto", servicio)} por el paquete y se paga solo lo demás. Si esta vez prefiere pagarlo aparte, desmarca la casilla.`,
    ],
    palabrasClave: ["usar sesión", "descontar", "canjear", "ocupar sesión", "cubierta por el paquete", "pack"],
    sinClinica: true,
  },
  {
    id: "paquetes-mismo-dia",
    area: "tablero",
    pregunta: "Compró el paquete y se atiende hoy mismo, ¿qué hago?",
    respuesta: ({ palabras: { servicio } }) => [
      `Todo va en el mismo cobro. Al agregar el paquete con "Vender paquete", queda marcado "Usar la primera sesión hoy": ${el(servicio)} de hoy queda ${concordar("cubierto", servicio)} y se paga solo el paquete.`,
      "Si hoy no va a usar ninguna sesión, desmarca la casilla.",
    ],
    palabrasClave: ["primera sesión", "mismo día", "hoy", "comprar y usar", "pack"],
    sinClinica: true,
  },
  {
    id: "paquetes-anular-atencion",
    area: "tablero",
    pregunta: "Anulé una atención donde se usó una sesión, ¿se pierde?",
    respuesta: ({ palabras: { cliente } }) => [
      `No. Al anular la atención, la sesión vuelve al paquete y ${el(cliente)} la puede usar otro día.`,
      "La atención donde vendiste el paquete es distinta: no se puede anular si ya se usó una sesión en otra atención o si el paquete se devolvió.",
    ],
    palabrasClave: ["anular", "sesión perdida", "recuperar sesión", "devolver sesión", "error", "pack"],
    sinClinica: true,
  },

  // Sala de espera por profesional (`lib/sala-de-espera.ts`): no existe en la clínica dental.
  {
    id: "sala-que-es",
    area: "tablero",
    pregunta: ({ palabras: { profesional } }) => `¿Qué es la Sala de espera por ${profesional.singular}?`,
    respuesta: ({ palabras: { profesional, tablero } }) => [
      `Es una pantalla para la tele o la tablet del local. Tiene una columna por ${profesional.singular} que trabaja hoy, con la persona que está atendiendo y quiénes esperan con cada uno.`,
      'Quien llega queda esperando con alguien: lo eliges al marcar la llegada, y si no eliges a nadie, queda en "Próximo turno". Es solo para mirar: desde la pantalla nadie puede cambiar nada.',
      `La abren el dueño y el encargado desde el botón "Sala de espera" ${del(comoSeccion(tablero))}. Se actualiza sola cada pocos segundos. Para mover a alguien a otra columna, usa el botón de las dos flechas de su tarjeta.`,
    ],
    palabrasClave: ["sala de espera", "pantalla", "tele", "televisor", "tablet", "columnas", "quién espera", "fila", "kanban"],
    sinClinica: true,
  },
  {
    id: "sala-en-el-televisor",
    area: "tablero",
    pregunta: "¿Cómo muestro la Sala de espera en la tele del local?",
    respuesta: () => [
      '1. Entra a Configuración y busca "Sala de espera" (la ve solo el dueño).',
      '2. Toca "Activar enlace" y copia el enlace que aparece. Por seguridad se muestra una sola vez.',
      '3. Ábrelo en el navegador de la tele o la tablet y toca "Pantalla completa".',
      'No necesita iniciar sesión, así que quien tenga el enlace ve la pantalla. Si el enlace se filtra, toca "Renovar enlace": el anterior deja de funcionar al instante. También puedes apagarlo.',
      "La pantalla muestra el nombre con la inicial del apellido, el servicio y la hora; nunca teléfonos, correos ni precios.",
    ],
    palabrasClave: ["tele", "televisor", "tablet", "enlace", "compartir", "pantalla completa", "link", "renovar", "apagar", "sala de espera"],
    sinClinica: true,
  },
  {
    id: "sala-proximo-turno",
    area: "tablero",
    pregunta: 'Qué es "Próximo turno más rápido"',
    respuesta: ({ palabras: { profesional } }) => [
      `Al marcar una llegada, Eli te propone dejar a la persona con quien se libere primero. Cuenta lo que está atendiendo cada ${profesional.singular}, a quienes ya esperan con cada uno y las reservas que vienen: si alguien está libre pero tiene una reserva en 10 minutos y no alcanza a atender antes, no es el más rápido.`,
      'Si prefieres, eliges a una persona de la lista, que muestra cuántos esperan con cada uno. Quienes se anotan solos en la fila virtual quedan en "Próximo turno" hasta que alguien los asigne, y la pantalla dice con quién pasarían.',
      'Los tiempos son una estimación, por eso se muestran como "~15 min".',
    ],
    palabrasClave: ["próximo turno", "más rápido", "recomendado", "asignar", "elegir profesional", "quién atiende", "llegada", "libre"],
    sinClinica: true,
  },

  // ─── Clientes ──────────────────────────────────────────────────────────────
  {
    id: "clientes-agregar",
    area: "clientes",
    pregunta: ({ palabras: { cliente } }) => `¿Cómo agrego ${un(cliente)}?`,
    respuesta: ({ palabras: { cliente } }) => [
      `En ${conMayuscula(cliente.plural)}, toca "${nuevo(cliente)}" y escribe su nombre, correo y teléfono.`,
      `Quien reserva desde tu página pública queda guardado como ${cliente.singular} sin que hagas nada.`,
    ],
    palabrasClave: ({ palabras: { cliente } }) => [
      `crear ${cliente.singular}`,
      `${concordar("nuevo", cliente)} ${cliente.singular}`,
      "registrar",
    ],
  },
  {
    id: "clientes-buscar",
    area: "clientes",
    pregunta: ({ palabras: { cliente } }) => `¿Cómo encuentro a ${un(cliente)}?`,
    respuesta: ({ palabras: { cliente } }) => [
      `En ${conMayuscula(cliente.plural)}, usa el buscador: busca por nombre, correo o teléfono. También puedes filtrar por etiqueta.`,
    ],
    palabrasClave: ["buscar", "filtrar", "etiqueta", "encontrar"],
  },
  {
    id: "clientes-historial",
    area: "clientes",
    pregunta: ({ palabras: { cliente } }) => `¿Dónde veo el historial y las notas de ${un(cliente)}?`,
    // "sus últimas horas" se lee como reloj: en un salón se habla de las últimas visitas.
    respuesta: ({ palabras: { cliente, profesional, cita } }) => [
      `Abre su ficha en ${conMayuscula(cliente.plural)}: ahí están sus datos, ${
        seLlamaHora(cita) ? "sus últimas visitas" : `sus ${concordar("último", cita, "plural")} ${cita.plural}`
      } y sus notas.`,
      `${conMayuscula(un(profesional))} ve en el historial solo ${el(cita, "plural")} que atendió ${ellaOEl(profesional)}, y de la ficha puede editar solo las notas.`,
    ],
    palabrasClave: ["ficha", "notas", "historial", "visitas"],
  },
  {
    id: "clientes-no-puedo-editar",
    area: "clientes",
    pregunta: ({ palabras: { cliente } }) => `No puedo cambiar los datos de ${un(cliente)}`,
    respuesta: ({ palabras: { cliente, profesional } }) => [
      `Cambiar los datos de ${un(cliente)} (nombre, teléfono, correo, etiquetas) y borrar${pronombreDe(cliente)} lo hacen el dueño y el encargado. ${conMayuscula(un(profesional))}, en la ficha, puede editar solo las notas.`,
    ],
    palabrasClave: ({ palabras: { cliente, profesional } }) => [
      `editar ${cliente.singular}`,
      "no me deja",
      "permisos",
      `borrar ${cliente.singular}`,
      profesional.singular,
    ],
    paraFallas: true,
  },
  {
    id: "paquetes-cuantas-quedan",
    area: "clientes",
    pregunta: ({ palabras: { cliente } }) => `¿Dónde veo cuántas sesiones le quedan a ${un(cliente)}?`,
    respuesta: ({ palabras: { cliente } }) => [
      `Abre su ficha en ${conMayuscula(cliente.plural)}. En "Paquetes" aparece cada uno con lo que le queda, por ejemplo "Le quedan 4 de 6", cuándo lo compró y cuándo vence.`,
      "Lo ve todo el equipo. Los montos los ven solo el dueño y el encargado.",
    ],
    palabrasClave: ["saldo", "sesiones restantes", "cuántas le quedan", "ficha", "paquete", "pack"],
    sinClinica: true,
  },
  {
    id: "paquetes-vencimiento",
    area: "clientes",
    pregunta: "¿Los paquetes vencen?",
    respuesta: ({ palabras: { cliente } }) => [
      `Solo si tú les pones un plazo. Al crear el paquete eliges "No vence" o que valga ${MESES_DE_VIGENCIA} meses, contados desde el día de la compra.`,
      `Un paquete vencido ya no se puede usar al cobrar. El dueño todavía puede devolverlo desde la ficha ${del(cliente)}.`,
    ],
    palabrasClave: ["vencimiento", "vence", "vencido", "vigencia", "plazo", "caduca", "pack"],
    sinClinica: true,
  },
  {
    id: "paquetes-devolver",
    area: "clientes",
    pregunta: "¿Cómo devuelvo un paquete?",
    respuesta: ({ palabras: { cliente } }) => [
      `1. Abre la ficha ${del(cliente)} en ${conMayuscula(cliente.plural)}.`,
      '2. En "Paquetes", toca "Devolver".',
      "3. Elige cómo se devuelve la plata y confirma.",
      "Si no usó ninguna sesión, se devuelve todo. Si usó alguna, se devuelven las que le quedan, por lo que vale cada una.",
      "Solo el dueño puede devolver. Eli deja anotado cuánto, cuándo y cómo; la plata se la entregas tú. Después, el paquete no se puede usar más.",
    ],
    palabrasClave: ["devolución", "devolver plata", "reembolso", "arrepentimiento", "no me deja devolver", "pack"],
    sinClinica: true,
  },

  // ─── Reportes ──────────────────────────────────────────────────────────────
  {
    id: "reportes-que-muestra",
    area: "reportes",
    pregunta: "¿Qué muestra Reportes?",
    respuesta: ({ palabras: { profesional, servicio } }) => [
      `El historial de todo lo cobrado, con un resumen: ingresos, cantidad de atenciones, ticket promedio y el desglose por medio de pago, por ${profesional.singular} y por ${servicio.singular}.`,
      `Puedes filtrar por período (hoy, ayer, esta semana, este mes o un rango de fechas), por turno, por ${profesional.singular}, por ${servicio.singular} y por medio de pago.`,
    ],
    palabrasClave: ["ingresos", "ventas", "filtros", "resumen", "ticket promedio"],
  },
  {
    id: "reportes-falta-ingreso",
    area: "reportes",
    pregunta: "¿Por qué un ingreso no aparece en Reportes?",
    respuesta: ({ palabras: { profesional, cita, tablero } }) => [
      `Reportes suma solo las atenciones cobradas en ${el(comoSeccion(tablero))}. ${conMayuscula(un(cita))} ${concordar("marcado", cita)} como ${concordar("completado", cita)} en la Agenda sin pasar por el cobro no suma: no queda registro de cuánto se cobró ni cómo.`,
      `Revisa también los filtros: el período, el turno o ${un(profesional)} ${concordar("elegido", profesional)} pueden estar dejándola fuera. Y si el cobro se anuló, aparece en Anuladas.`,
    ],
    palabrasClave: ["no aparece", "falta", "ingresos", "no suma", "anuladas"],
    paraFallas: true,
  },
  {
    id: "reportes-turnos",
    area: "reportes",
    pregunta: "¿Cómo se cuentan los turnos mañana, tarde y noche?",
    respuesta: [
      "Mañana es antes de las 12, tarde de 12 a 18 y noche desde las 18. El día y el turno se calculan con la hora del dispositivo con que miras el reporte.",
    ],
    palabrasClave: ["turno", "mañana", "tarde", "noche", "horario", "zona horaria"],
  },
  {
    id: "reportes-exportar",
    area: "reportes",
    pregunta: "¿Puedo exportar los reportes a Excel?",
    respuesta: ({ palabras: { cliente } }) => [
      "Los reportes se ven en el panel, pero no se descargan.",
      `Lo que sí se descarga, en un archivo CSV que abre Excel: ${el(cliente, "plural")} y las atenciones de un rango de fechas, desde ${conMayuscula(cliente.plural)} con "Exportar" (dueño y encargado), y el comprobante de cada liquidación.`,
    ],
    palabrasClave: ["excel", "descargar", "exportar", "pdf", "planilla"],
  },
  {
    id: "reportes-profesional",
    area: "reportes",
    pregunta: ({ palabras: { profesional } }) => `¿Qué ve ${un(profesional)} en Reportes?`,
    respuesta: ({ palabras: { servicio } }) => [
      `Solo lo suyo: ${el(servicio, "plural")} que atendió y cuánto sumaron. No ve los totales del negocio ni los medios de pago.`,
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["permisos", "rol", profesional.singular, "privacidad"],
  },
  {
    id: "paquetes-reportes-cero",
    area: "reportes",
    pregunta: "¿Por qué una sesión de paquete aparece en $0 en Reportes?",
    respuesta: [
      'Porque esa plata ya entró el día que vendiste el paquete. La sesión aparece en $0, con "(con paquete)", para no contarla dos veces.',
      "Así, el total de cada día es lo que de verdad entró ese día.",
    ],
    palabrasClave: ["con paquete", "cero", "no suma", "ingresos", "sesión gratis", "pack"],
    sinClinica: true,
  },

  // ─── Equipo ────────────────────────────────────────────────────────────────
  {
    id: "equipo-invitar",
    area: "equipo",
    pregunta: "¿Cómo invito a alguien a mi equipo?",
    respuesta: ({ palabras: { profesional } }) => [
      `En Equipo, toca "Invitar al equipo" y escribe su nombre, su correo y su rol (encargado ${oUAntesDe(profesional.singular)} ${profesional.singular}). Le llega un correo con un enlace para crear su cuenta o, si ya tiene una en Eli (por ejemplo, porque trabaja en otro negocio), para sumarse con ella.`,
      `El enlace vale 7 días y sirve una sola vez. También puedes invitarte a ti mismo como ${profesional.singular} de tu negocio, si además de administrarlo atiendes.`,
    ],
    palabrasClave: ({ palabras: { profesional } }) => [
      "invitar",
      `agregar ${profesional.singular}`,
      "sumar",
      "trabajador",
      "invitación",
    ],
  },
  {
    id: "equipo-no-llego",
    area: "equipo",
    pregunta: "La invitación no le llegó a la persona que invité",
    respuesta: [
      "Pídele que revise su carpeta de spam o correo no deseado, y revisa que el correo esté bien escrito.",
      "Si no la encuentra o el enlace venció, reenvíala desde Equipo, en las invitaciones pendientes: le llega un enlace nuevo y el anterior deja de servir.",
    ],
    palabrasClave: ["no llega", "spam", "correo", "invitación", "vencida"],
    paraFallas: true,
  },
  {
    id: "equipo-invitacion-pendiente",
    area: "equipo",
    pregunta: "Me dice que ya existe una invitación pendiente",
    respuesta: [
      "Ya invitaste a ese correo y la invitación sigue vigente. En Equipo, en las invitaciones pendientes, puedes reenviarla (le llega un enlace nuevo y el anterior deja de servir) o anularla. Se puede reenviar hasta 3 veces por hora.",
      "Si la invitación venció, invitar de nuevo a ese correo la reemplaza por una nueva.",
    ],
    palabrasClave: ["invitación pendiente", "volver a invitar", "reenviar", "no me deja", "vencida"],
    paraFallas: true,
  },
  {
    id: "equipo-roles",
    area: "equipo",
    pregunta: "¿Qué puede hacer cada rol?",
    respuesta: ({ palabras: { cliente, profesional, tablero } }) => [
      `Dueño: todo. Encargado: equipo, agenda, horarios, ${cliente.plural} y los cobros ${del(comoSeccion(tablero))}. ${conMayuscula(profesional.singular)}: su agenda, sus atenciones y lo que ${ellaOEl(profesional)} atendió en Reportes; también ve ${el(cliente, "plural")} del negocio y puede crear${lasOLos(cliente)}.`,
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["permisos", "encargado", profesional.singular, "dueño", "rol"],
  },
  {
    id: "equipo-horarios",
    area: "equipo",
    pregunta: "¿Cada persona del equipo tiene su propio horario?",
    respuesta: ({ palabras: { profesional } }) => [
      `Sí. En Configuración, el dueño y el encargado eligen a quién le editan el horario. Cada ${profesional.singular} puede editar el suyo.`,
    ],
    palabrasClave: ["horario", "turnos", "disponibilidad", "configuración"],
  },
  {
    id: "equipo-varios-negocios",
    area: "equipo",
    pregunta: "¿Puedo trabajar en más de un negocio con la misma cuenta?",
    // "ves tus horas" se lee como reloj: en un salón se habla de la agenda.
    respuesta: ({ palabras: { profesional, cita } }) => [
      `Sí. Una cuenta puede ser dueña de un negocio y trabajar en otros, y el dueño también puede ser ${profesional.singular} de su propio negocio. Al iniciar sesión eliges con qué negocio y con qué rol entras, y lo cambias cuando quieras con el botón de las flechas, junto a tu nombre en la barra lateral.`,
      `Cada vez ves solo lo de ese negocio y ese rol: como ${profesional.singular} ves ${
        seLlamaHora(cita) ? "tu agenda" : `tus ${cita.plural}`
      } y tu plata, y tus atenciones llevan comisión como las de cualquiera del equipo.`,
    ],
    palabrasClave: ["dos negocios", "otro negocio", "cambiar de negocio", "varios locales", "cuenta", "rol"],
  },
  {
    id: "paquetes-comision",
    area: "equipo",
    pregunta: ({ palabras: { profesional } }) => `¿Cuándo gana su comisión ${el(profesional)} por un paquete?`,
    respuesta: [
      "Al atender cada sesión, no al vender el paquete. Cada vez que se usa una sesión, quien la atendió gana su comisión sobre lo que vale esa sesión.",
      "La venta del paquete no le suma comisión a nadie.",
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["comisión", "paquete", "sesión", "venta", profesional.singular, "pack"],
    sinClinica: true,
  },

  // Sacar a alguien del equipo (`lib/sacar-del-equipo.ts`).
  {
    id: "equipo-sacar-como",
    area: "equipo",
    pregunta: "¿Cómo saco a alguien del equipo?",
    respuesta: [
      "1. En Equipo, busca a la persona.",
      '2. Toca "Sacar del equipo". En el celular está en el botón de opciones, al lado de su nombre.',
      '3. Lee el aviso y confirma con "Sacar del equipo".',
      "Desde ese momento deja de aparecer en la agenda y en tu página de reservas. Su horario y sus bloqueos se borran.",
    ],
    palabrasClave: ["eliminar", "borrar", "quitar", "despedir", "renunció", "se fue", "dar de baja", "desvincular"],
  },
  {
    id: "equipo-sacar-quien",
    area: "equipo",
    pregunta: "¿Quién puede sacar a quién del equipo?",
    respuesta: ({ palabras: { profesional } }) => [
      `El dueño puede sacar a cualquiera. El encargado, solo a ${el(profesional, "plural")}. ${conMayuscula(un(profesional))} no puede sacar a nadie.`,
      "Nadie puede sacarse a sí mismo, y al dueño no lo saca nadie.",
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["permisos", "rol", "encargado", "dueño", profesional.singular, "quitar"],
  },
  {
    id: "equipo-sacar-no-deja",
    area: "equipo",
    pregunta: "No me deja sacar a alguien del equipo",
    respuesta: ({ palabras: { cita, tablero } }) => [
      `Pasa cuando esa persona todavía tiene ${cita.plural} por delante o una atención abierta en ${el(comoSeccion(tablero))}. Eli te dice cuántas son y te lleva a verlas.`,
      `${conMayuscula(el(cita, "plural"))}: muéve${lasOLos(cita)} a otra persona o cancéla${lasOLos(cita)} desde la Agenda.`,
      `La atención abierta: cóbrala o anúlala en ${el(comoSeccion(tablero))}.`,
      "Después vuelve a intentarlo.",
    ],
    palabrasClave: ["no me deja", "todavía no puedes sacar", "por delante", "atención abierta", "quitar", "eliminar"],
    paraFallas: true,
  },
  {
    id: "equipo-sacar-plata",
    area: "equipo",
    pregunta: "¿Qué pasa con la plata que le debo a quien saqué del equipo?",
    respuesta: [
      "No se pierde. Lo que le quedó pendiente sigue en Liquidaciones, con su nombre, hasta que se lo pagues.",
      "Tener plata pendiente no impide sacar a la persona: Eli te lo avisa antes de confirmar.",
    ],
    palabrasClave: ["liquidación", "pendiente", "comisiones", "propinas", "adelantos", "pagar", "deuda"],
  },
  {
    id: "equipo-sacar-historial",
    area: "equipo",
    pregunta: "¿Se borra el historial de quien saqué del equipo?",
    respuesta: [
      "No. Sus atenciones pasadas, sus comisiones y sus liquidaciones quedan guardadas, y Reportes las sigue mostrando con su nombre.",
    ],
    palabrasClave: ["historial", "atenciones pasadas", "reportes", "se pierde", "borrar", "datos"],
  },
  {
    id: "equipo-sacar-acceso",
    area: "equipo",
    pregunta: "¿Cuánto tarda en perder el acceso quien saqué del equipo?",
    respuesta: [
      "Unos minutos. Después ya no puede entrar a tu negocio.",
      "Su cuenta de Eli sigue siendo suya: si trabaja en otro negocio, ahí entra como siempre.",
    ],
    palabrasClave: ["acceso", "entrar", "sesión", "sigue viendo", "bloquear", "cuenta"],
  },
  {
    id: "equipo-sacar-vuelve",
    area: "equipo",
    pregunta: "¿Qué hago si alguien que saqué vuelve al equipo?",
    respuesta: [
      'Invita de nuevo a esa persona desde Equipo, con "Invitar al equipo". Cuando acepta, vuelve con su historial de antes y con el rol que elijas en la invitación.',
      "Su horario hay que cargarlo otra vez en Configuración.",
    ],
    palabrasClave: ["volver", "reincorporar", "invitar de nuevo", "regresa", "recontratar", "invitación"],
  },

  // ─── Cuenta y plan ─────────────────────────────────────────────────────────
  {
    id: "cuenta-precios",
    area: "cuenta-y-plan",
    pregunta: "¿Cuánto cuesta Eli?",
    respuesta: [
      `Independiente: ${formatearPesos(PRECIO_INDEPENDIENTE)} al mes, para cuando solo tú atiendes. Equipo: ${formatearPesos(PRECIO_EQUIPO)} al mes con hasta ${PERSONAS_INCLUIDAS_EQUIPO} personas que atienden, y ${formatearPesos(PRECIO_PERSONA_ADICIONAL)} al mes por cada persona más.`,
      "Los precios no incluyen IVA (se les suma el 19 %) y se pagan mes a mes; no hay plan anual. Los dos planes traen todas las funciones.",
    ],
    palabrasClave: ["precio", "valor", "plan", "mensualidad", "suscripción", "costo", "independiente", "equipo"],
  },
  {
    id: "cuenta-prueba",
    area: "cuenta-y-plan",
    pregunta: "¿Cómo funciona la prueba gratis?",
    respuesta: ({ cobroActivo }) => [
      `Tienes ${DIAS_DE_PRUEBA} días gratis, sin tarjeta, contados desde que creas tu negocio.`,
      cobroActivo
        ? 'Cuando termina, activa tu plan en "Activar mi plan", con tarjeta o con un código. Si no lo activas, tu negocio queda en modo solo lectura: puedes mirar todo, pero no agendar ni cobrar, y tus datos están a salvo.'
        : "Todavía no se cobra: cuando se pueda activar un plan desde el panel, te avisaremos.",
    ],
    palabrasClave: ["prueba gratis", "gratis", "días", "tarjeta", "cobro", "pagar"],
  },
  {
    id: "cuenta-quien-cuenta",
    area: "cuenta-y-plan",
    pregunta: "¿Quién cuenta como persona que atiende?",
    respuesta: ({ palabras: { profesional } }) => [
      `${conMayuscula(el(profesional, "plural"))}, siempre, y el dueño si también atiende. El encargado no cuenta.`,
    ],
    palabrasClave: ({ palabras: { profesional } }) => ["personas", profesional.plural, "plan equipo", "precio"],
  },
  {
    id: "cuenta-dias-extra",
    area: "cuenta-y-plan",
    pregunta: "¿Cómo sumo días a mi prueba?",
    respuesta: [
      `Invitando a otro negocio con tu enlace de invitación, que está en el inicio del panel. Cuando ese negocio recibe su primera reserva desde su página, sumas ${DIAS_EXTRA_POR_REFERIDO} días a tu prueba. Se gana una sola vez por negocio.`,
    ],
    palabrasClave: ["referidos", "invitar negocio", "días extra", "recomendar"],
  },
  {
    id: "cuenta-activar-plan",
    area: "cuenta-y-plan",
    soloConCobro: true,
    pregunta: "¿Cómo activo mi plan?",
    respuesta: [
      'Entra a "Activar mi plan" (desde el aviso de la barra lateral o desde Configuración › Plan). Elige tu plan y cuántas personas atienden, y toca "Pagar con tarjeta": la tarjeta la escribes en la página de Mercado Pago, nunca en Eli.',
      "Solo la dueña del negocio puede activar el plan. Los precios no incluyen IVA (se les suma el 19 %) y se cobran cada mes.",
    ],
    palabrasClave: ["activar", "pagar", "suscripción", "tarjeta", "mercado pago", "contratar", "plan"],
  },
  {
    id: "cuenta-codigo",
    area: "cuenta-y-plan",
    pregunta: "Tengo un código, ¿dónde lo uso?",
    respuesta: [
      'En "Activar mi plan", toca "¿Tienes algún código?", escríbelo y toca "Canjear". No importan las mayúsculas. Cada código sirve una sola vez y se puede canjear hasta el día que dice el mensaje con que te lo mandaron (hasta el final de ese día).',
      'Solo la dueña lo puede canjear, y cada negocio canjea un solo código. Si tu negocio tiene varias sedes, primero pasa a Equipo desde Configuración › Plan, eligiendo qué sede queda.',
    ],
    palabrasClave: ["código", "promocional", "canjear", "regalo", "meses gratis", "invitación"],
  },
  {
    id: "cuenta-dar-de-baja",
    area: "cuenta-y-plan",
    pregunta: "¿Cómo me doy de baja?",
    respuesta: [
      'En "Activar mi plan", toca "Dar de baja" y confirma. Tu plan sigue activo hasta la fecha que ya pagaste; después tu negocio queda en modo solo lectura y no se borra nada.',
      "Puedes volver a activarlo cuando quieras.",
    ],
    palabrasClave: ["cancelar", "baja", "dejar de pagar", "anular suscripción", "cerrar cuenta"],
  },
  {
    id: "cuenta-si-no-pago",
    area: "cuenta-y-plan",
    soloConCobro: true,
    pregunta: "¿Qué pasa si no pago?",
    respuesta: [
      "Si falla el cobro de tu tarjeta, tienes 7 días para actualizarla y sigues usando Eli con normalidad.",
      "Si termina tu prueba, tu plan gratis o tu plan pagado y no lo activas, tu negocio queda en modo solo lectura: puedes mirar todo, pero no agendar ni cobrar. Tus datos están a salvo y no se borran; al activar tu plan vuelve todo.",
    ],
    palabrasClave: ["no pagar", "bloqueado", "solo lectura", "tarjeta rechazada", "vence", "prueba terminó"],
  },
  {
    id: "cuenta-contrasena",
    area: "cuenta-y-plan",
    pregunta: "Olvidé mi contraseña",
    respuesta: [
      'En Iniciar sesión, toca "¿Olvidaste tu contraseña?" y escribe tu correo. Te llega un enlace para crear una nueva; vale una hora y sirve una sola vez. Al cambiarla se cierran las sesiones abiertas en otros dispositivos.',
      "Si creaste tu cuenta con Google, no tienes contraseña en Eli: entra con el botón de Google.",
    ],
    palabrasClave: ["clave", "contraseña", "recuperar", "restablecer", "no puedo entrar", "login"],
    paraFallas: true,
  },
  {
    id: "cuenta-google",
    area: "cuenta-y-plan",
    pregunta: "Entro con Google y me pide correo y contraseña",
    respuesta: [
      "Cada cuenta entra de una sola forma: la que se creó con correo y contraseña entra con ellos, y la que se creó con Google, con Google. Usa la forma con la que creaste tu cuenta.",
    ],
    palabrasClave: ["google", "gmail", "iniciar sesión", "no puedo entrar", "login"],
    paraFallas: true,
  },
  {
    id: "cuenta-no-llega-recuperacion",
    area: "cuenta-y-plan",
    pregunta: "No me llega el correo para recuperar la contraseña",
    respuesta: [
      "Revisa la carpeta de spam o correo no deseado, y que escribiste el mismo correo con el que creaste tu cuenta.",
      "Si creaste tu cuenta con Google, no te llega ningún correo: no tienes contraseña en Eli. Entra con el botón de Google.",
    ],
    palabrasClave: ["no llega", "no me llega", "recuperar", "contraseña", "clave", "spam", "correo"],
    paraFallas: true,
  },

  // ─── Otro ──────────────────────────────────────────────────────────────────
  {
    id: "otro-app",
    area: "otro",
    pregunta: "¿Eli tiene una app para instalar?",
    respuesta: [
      "No hay una app para descargar. Eli funciona en el navegador del teléfono, la tablet o el computador, con la misma cuenta.",
    ],
    palabrasClave: ["app", "aplicación", "celular", "teléfono", "android", "iphone", "descargar"],
  },
  {
    id: "otro-pago-en-linea",
    area: "otro",
    pregunta: ({ palabras: { cliente } }) => `¿Mis ${cliente.plural} pueden pagar en línea al reservar?`,
    respuesta: ({ palabras: { cliente, tablero } }) => [
      `No. Eli no cobra a tus ${cliente.plural}: ${ellasOEllos(cliente)} reservan en tu página y te pagan en el local. En ${el(comoSeccion(tablero))} registras cuánto y cómo te pagaron.`,
    ],
    palabrasClave: ["pago en línea", "pagar online", "abono", "webpay", "transferencia"],
  },
  {
    id: "otro-whatsapp",
    area: "otro",
    pregunta: "¿Eli se conecta con WhatsApp?",
    respuesta: [
      "No. Lo que sí puedes hacer es copiar tu enlace de reservas y mandarlo o publicarlo donde quieras.",
    ],
    palabrasClave: ["whatsapp", "mensajes", "chat", "integración"],
  },
  {
    id: "otro-respuesta",
    area: "otro",
    pregunta: "¿Cómo me responden después de escribirles?",
    respuesta: [
      "Cuando nos escribes desde aquí, tu mensaje queda registrado con un número de caso y te llega un correo con ese número. Te respondemos por correo.",
    ],
    palabrasClave: ["contacto", "soporte", "respuesta", "caso", "correo", "ayuda"],
  },
]
