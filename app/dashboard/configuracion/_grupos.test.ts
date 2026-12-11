import { describe, expect, it } from "vitest"
import { vocabularioDe } from "@/lib/vocabulario"
import {
  GRUPOS,
  NOMBRE_DE_SECCION,
  agruparSecciones,
  anclaDelHash,
  grupoDeAncla,
  gruposAbiertosAlEntrar,
  nombreDeLaSeccion,
  type AnclaDeConfiguracion,
} from "./_grupos"

const seccion = (id: AnclaDeConfiguracion) => ({ id })

const DE_SIEMPRE = vocabularioDe(null).palabras
const DE_LA_CLINICA = vocabularioDe("odontologia").palabras

/** Lo que ve cada quien, en el orden en que `page.tsx` las arma. */
const DUEÑA_DE_UN_SALON = (
  ["horario", "zona-horaria", "pagina", "servicios", "productos", "plazo-de-cambios", "por-confirmar", "hora-valle", "mensajes", "fila-virtual"] as const
).map(seccion)
// Sin "hora-valle" ni "fila-virtual": en una clínica dental no existen (`lib/permisos.ts`).
const DUEÑA_DE_UNA_CLINICA = (
  ["horario", "zona-horaria", "pagina", "servicios", "sillones", "laboratorios", "productos", "plazo-de-cambios", "por-confirmar", "mensajes"] as const
).map(seccion)
const PROFESIONAL = (["horario", "mi-foto", "pagina"] as const).map(seccion)
/**
 * La dueña de un negocio Independiente (la única que ve «Sedes y horarios» y «Plan»):
 * sin sedes ve el «Horario» de siempre y el llamado a «Sedes y horarios»; con alguna sede activa,
 * «Sedes y horarios» reemplaza a «Horario».
 */
const DUEÑA_INDEPENDIENTE_SIN_SEDES = (
  ["horario", "sedes", "zona-horaria", "pagina", "servicios", "productos", "plan", "plazo-de-cambios", "mensajes"] as const
).map(seccion)
const DUEÑA_INDEPENDIENTE_CON_SEDES = (
  ["sedes", "zona-horaria", "pagina", "servicios", "productos", "plan", "plazo-de-cambios", "mensajes"] as const
).map(seccion)
/** La dueña de un negocio con equipo: sin sedes, con «Plan». */
const DUEÑA_CON_EQUIPO = (["horario", "zona-horaria", "pagina", "servicios", "plan", "mensajes"] as const).map(seccion)

describe("GRUPOS", () => {
  it("cada sección está en exactamente un grupo", () => {
    const todas = GRUPOS.flatMap((grupo) => grupo.secciones)
    expect(new Set(todas).size).toBe(todas.length)
    expect([...todas].sort()).toEqual(Object.keys(NOMBRE_DE_SECCION).sort())
  })
})

describe("agruparSecciones", () => {
  it("reparte las dieciséis secciones en los cinco grupos, en su orden, lleguen como lleguen", () => {
    const grupos = agruparSecciones(
      [...DUEÑA_DE_UN_SALON, seccion("paquetes"), seccion("sillones"), seccion("laboratorios"), seccion("mi-foto"), seccion("sedes"), seccion("plan")].reverse(),
      DE_SIEMPRE
    )
    expect(grupos.map((grupo) => [grupo.id, grupo.secciones.map((s) => s.id)])).toEqual([
      ["horario-y-equipo", ["horario", "sedes", "mi-foto"]],
      ["tu-negocio", ["pagina", "productos", "plan"]],
      ["catalogo-y-clinica", ["servicios", "paquetes", "sillones", "laboratorios"]],
      ["mensajes", ["mensajes"]],
      ["mas-adelante", ["hora-valle", "por-confirmar", "fila-virtual", "zona-horaria", "plazo-de-cambios"]],
    ])
  })

  it("los paquetes de sesiones van debajo de los servicios, en «Catálogo», y #paquetes abre ese grupo", () => {
    const grupos = agruparSecciones([seccion("paquetes"), ...DUEÑA_DE_UN_SALON], DE_SIEMPRE)
    const catalogo = grupos.find((grupo) => grupo.id === "catalogo-y-clinica")

    expect(catalogo?.titulo).toBe("Catálogo")
    expect(catalogo?.secciones.map((s) => s.id)).toEqual(["servicios", "paquetes"])
    expect(catalogo?.resumen).toBe("Servicios · Paquetes de sesiones")
    expect(grupoDeAncla("#paquetes", grupos)).toBe("catalogo-y-clinica")
    // Quien no los gestiona (o una clínica dental) no tiene la sección: el ancla no abre nada.
    expect(grupoDeAncla("#paquetes", agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA))).toBeNull()
  })

  it("lo opcional va al final, en «Más adelante»: descuentos, faltas, fila, zona horaria y plazo para cancelar", () => {
    const grupos = agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)
    const ultimo = grupos[grupos.length - 1]
    expect(ultimo.id).toBe("mas-adelante")
    expect(ultimo.titulo).toBe("Más adelante (opcional)")
    expect(ultimo.recomendado).toBe(false)
    expect(ultimo.resumen).toBe(
      "Descuento en horas tranquilas · Reservas por confirmar · Fila virtual · Zona horaria · Cancelar o reagendar"
    )
  })

  it("«Recomendado» marca los grupos con lo esencial: horario o sedes, servicios y página pública", () => {
    const grupos = agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)
    expect(Object.fromEntries(grupos.map((grupo) => [grupo.id, grupo.recomendado]))).toEqual({
      "horario-y-equipo": true,
      "tu-negocio": true,
      "catalogo-y-clinica": true,
      mensajes: false,
      "mas-adelante": false,
    })
    // Con sedes, el grupo del horario sigue recomendado por «Sedes y horarios».
    expect(agruparSecciones(DUEÑA_INDEPENDIENTE_CON_SEDES, DE_SIEMPRE)[0].recomendado).toBe(true)
    // Sólo «Mi foto» no lo hace recomendado.
    expect(agruparSecciones([seccion("mi-foto")], DE_SIEMPRE)[0].recomendado).toBe(false)
  })

  it("una clínica dental no tiene hora valle ni fila virtual: «Más adelante» sigue con lo demás", () => {
    const grupos = agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA)
    expect(grupos.map((grupo) => [grupo.id, grupo.secciones.map((s) => s.id)])).toEqual([
      ["horario-y-equipo", ["horario"]],
      ["tu-negocio", ["pagina", "productos"]],
      ["catalogo-y-clinica", ["servicios", "sillones", "laboratorios"]],
      ["mensajes", ["mensajes"]],
      ["mas-adelante", ["por-confirmar", "zona-horaria", "plazo-de-cambios"]],
    ])
    expect(grupos.find((grupo) => grupo.id === "mas-adelante")?.resumen).toBe(
      "Reservas por confirmar · Zona horaria · Cancelar o reagendar"
    )
  })

  it("si un grupo quedara sin secciones visibles, no existe (la clínica del encargado sin «Cancelar o reagendar» ni las de la dueña)", () => {
    const grupos = agruparSecciones((["horario", "mensajes"] as const).map(seccion), DE_LA_CLINICA)
    expect(grupos.map((grupo) => grupo.id)).toEqual(["horario-y-equipo", "mensajes"])
  })

  it("no muestra un grupo sin ninguna sección visible: el profesional ve sólo dos grupos", () => {
    const grupos = agruparSecciones(PROFESIONAL, DE_SIEMPRE)
    expect(grupos.map((grupo) => grupo.id)).toEqual(["horario-y-equipo", "tu-negocio"])
    expect(grupos.every((grupo) => grupo.secciones.length > 0)).toBe(true)
  })

  it("sin ninguna sección visible no hay grupos", () => {
    expect(agruparSecciones([], DE_SIEMPRE)).toEqual([])
  })

  it("el orden de las secciones de un grupo es el del grupo, no el de entrada", () => {
    const revueltas = (["productos", "pagina"] as const).map(seccion)
    expect(agruparSecciones(revueltas, DE_SIEMPRE)[0].secciones.map((s) => s.id)).toEqual(["pagina", "productos"])
  })

  it("conserva el resto de lo que trae cada sección (el contenido ya renderizado)", () => {
    const grupos = agruparSecciones([{ id: "horario" as const, contenido: "<Horario />" }], DE_SIEMPRE)
    expect(grupos[0].secciones[0].contenido).toBe("<Horario />")
  })

  it("«Mi foto» va con el horario: la dueña (que no es del equipo) no la tiene, el resto sí", () => {
    const grupos = agruparSecciones(PROFESIONAL, DE_SIEMPRE)
    expect(grupos[0].secciones.map((s) => s.id)).toEqual(["horario", "mi-foto"])
    expect(grupos[0].resumen).toBe("Horario · Mi foto")
    expect(agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)[0].resumen).toBe("Horario")
  })

  it("la zona horaria va en «Más adelante» y sólo la tiene la dueña: el encargado y el profesional no la ven", () => {
    const delEncargado = (["horario", "pagina", "servicios"] as const).map(seccion)
    expect(agruparSecciones(delEncargado, DE_SIEMPRE).map((grupo) => grupo.id)).not.toContain("mas-adelante")
    expect(agruparSecciones(PROFESIONAL, DE_SIEMPRE).flatMap((grupo) => grupo.secciones.map((s) => s.id))).not.toContain("zona-horaria")
    // Una clínica dental también la tiene: no depende del rubro.
    expect(agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA).at(-1)?.secciones.map((s) => s.id)).toContain("zona-horaria")
  })

  it("«Sedes y horarios» va con el horario y «Plan» con tu negocio", () => {
    const sinSedes = agruparSecciones(DUEÑA_INDEPENDIENTE_SIN_SEDES, DE_SIEMPRE)
    expect(sinSedes[0].resumen).toBe("Horario · Sedes y horarios")
    expect(sinSedes.find((grupo) => grupo.id === "tu-negocio")?.resumen).toBe("Página pública · Productos · Plan")
  })

  it("con alguna sede activa, «Sedes y horarios» reemplaza a «Horario»: el grupo no repite el horario", () => {
    const conSedes = agruparSecciones(DUEÑA_INDEPENDIENTE_CON_SEDES, DE_LA_CLINICA)
    expect(conSedes[0].secciones.map((s) => s.id)).toEqual(["sedes"])
    expect(conSedes[0].resumen).toBe("Sedes y horarios")
    expect(conSedes[0].titulo).toBe("Horario y equipo")
  })

  it("la dueña de un negocio con equipo ve «Plan» pero no «Sedes y horarios»", () => {
    const grupos = agruparSecciones(DUEÑA_CON_EQUIPO, DE_SIEMPRE)
    expect(grupos[0].secciones.map((s) => s.id)).toEqual(["horario"])
    expect(grupos.find((grupo) => grupo.id === "tu-negocio")?.secciones.map((s) => s.id)).toEqual(["pagina", "plan"])
  })

  it("quien no es la dueña no ve ni «Sedes y horarios» ni «Plan»", () => {
    const todas = agruparSecciones(PROFESIONAL, DE_SIEMPRE).flatMap((grupo) => grupo.secciones.map((s) => s.id))
    expect(todas).not.toContain("sedes")
    expect(todas).not.toContain("plan")
  })

  it("el resumen nombra sólo las secciones visibles, separadas por «·»", () => {
    const grupos = agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)
    const porId = Object.fromEntries(grupos.map((grupo) => [grupo.id, grupo.resumen]))
    expect(porId["tu-negocio"]).toBe("Página pública · Productos")
    expect(porId["catalogo-y-clinica"]).toBe("Servicios")
    expect(porId["mas-adelante"]).toBe(
      "Descuento en horas tranquilas · Reservas por confirmar · Fila virtual · Zona horaria · Cancelar o reagendar"
    )
  })

  it("el encargado de una clínica (sin laboratorios ni las secciones de la dueña) ve su grupo reducido", () => {
    const encargado = (["horario", "pagina", "servicios", "sillones", "productos", "plazo-de-cambios", "mensajes"] as const).map(seccion)
    const grupos = agruparSecciones(encargado, DE_LA_CLINICA)
    expect(grupos.map((grupo) => grupo.id)).toEqual(["horario-y-equipo", "tu-negocio", "catalogo-y-clinica", "mensajes", "mas-adelante"])
    expect(grupos.find((grupo) => grupo.id === "catalogo-y-clinica")?.resumen).toBe("Prestaciones · Sillones")
    expect(grupos.find((grupo) => grupo.id === "mas-adelante")?.resumen).toBe("Cancelar o reagendar")
  })

  it("«Servicios» y «Mensajes a clientes» se llaman como el rubro: Prestaciones y Mensajes a pacientes en una clínica dental", () => {
    const resumenes = (palabras: typeof DE_SIEMPRE, secciones: readonly { id: AnclaDeConfiguracion }[]) =>
      Object.fromEntries(agruparSecciones(secciones, palabras).map((grupo) => [grupo.id, grupo.resumen]))
    const clinica = resumenes(DE_LA_CLINICA, DUEÑA_DE_UNA_CLINICA)
    expect(clinica["catalogo-y-clinica"]).toBe("Prestaciones · Sillones · Laboratorios")
    expect(clinica["mensajes"]).toBe("Mensajes a pacientes")
    for (const rubro of ["salon", "barberia", "spa-de-unas", "otro", null]) {
      const delRubro = resumenes(vocabularioDe(rubro).palabras, DUEÑA_DE_UN_SALON)
      expect(delRubro["catalogo-y-clinica"]).toBe("Servicios")
      expect(delRubro["mensajes"]).toBe("Mensajes a clientes")
    }
  })

  describe("títulos", () => {
    const titulos = (grupos: ReturnType<typeof agruparSecciones>) => grupos.map((grupo) => grupo.titulo)

    it("los cinco, con las palabras del rubro", () => {
      expect(titulos(agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA))).toEqual([
        "Horario y equipo",
        "Tu clínica",
        "Catálogo y clínica",
        "Mensajes",
        "Más adelante (opcional)",
      ])
      expect(titulos(agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE))[1]).toBe("Tu negocio")
      expect(titulos(agruparSecciones(DUEÑA_DE_UN_SALON, vocabularioDe("salon").palabras))[1]).toBe("Tu salón")
      expect(titulos(agruparSecciones(DUEÑA_DE_UN_SALON, vocabularioDe("barberia").palabras))[1]).toBe("Tu barbería")
      expect(titulos(agruparSecciones(DUEÑA_DE_UN_SALON, vocabularioDe("spa-de-unas").palabras))[1]).toBe("Tu salón de uñas")
    })

    it("un salón no tiene nada de clínica: el grupo se llama «Catálogo»", () => {
      expect(titulos(agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE))[2]).toBe("Catálogo")
    })
  })
})

describe("nombreDeLaSeccion", () => {
  it("sin rubro, el nombre fijo de cada sección", () => {
    for (const ancla of Object.keys(NOMBRE_DE_SECCION) as AnclaDeConfiguracion[]) {
      expect(nombreDeLaSeccion(ancla, DE_SIEMPRE)).toBe(NOMBRE_DE_SECCION[ancla])
    }
  })

  it("en una clínica dental cambian sólo dos", () => {
    const cambiadas = (Object.keys(NOMBRE_DE_SECCION) as AnclaDeConfiguracion[]).filter(
      (ancla) => nombreDeLaSeccion(ancla, DE_LA_CLINICA) !== NOMBRE_DE_SECCION[ancla]
    )
    expect(cambiadas).toEqual(["servicios", "mensajes"])
  })
})

describe("anclaDelHash", () => {
  it("quita el # y devuelve el ancla", () => {
    expect(anclaDelHash("#servicios")).toBe("servicios")
    expect(anclaDelHash("servicios")).toBe("servicios")
  })

  it("sin ancla, null", () => {
    expect(anclaDelHash("")).toBeNull()
    expect(anclaDelHash("#")).toBeNull()
  })

  it("decodifica lo codificado, y un % suelto no rompe", () => {
    expect(anclaDelHash("#hora%2Dvalle")).toBe("hora-valle")
    expect(anclaDelHash("#100%")).toBe("100%")
  })
})

describe("grupoDeAncla", () => {
  const grupos = agruparSecciones([...DUEÑA_DE_UNA_CLINICA, seccion("mi-foto")], DE_LA_CLINICA)

  it.each([
    ["#mi-foto", "horario-y-equipo"],
    ["#horario", "horario-y-equipo"],
    ["#zona-horaria", "mas-adelante"],
    ["#pagina", "tu-negocio"],
    ["#productos", "tu-negocio"],
    ["#servicios", "catalogo-y-clinica"],
    ["#sillones", "catalogo-y-clinica"],
    ["#laboratorios", "catalogo-y-clinica"],
    ["#plazo-de-cambios", "mas-adelante"],
    ["#por-confirmar", "mas-adelante"],
    ["#mensajes", "mensajes"],
  ])("%s abre %s", (hash, esperado) => {
    expect(grupoDeAncla(hash, grupos)).toBe(esperado)
  })

  it("#sedes abre «Horario y equipo» y #plan abre «Tu negocio», sólo si la sección existe", () => {
    const independiente = agruparSecciones(DUEÑA_INDEPENDIENTE_CON_SEDES, DE_SIEMPRE)
    expect(grupoDeAncla("#sedes", independiente)).toBe("horario-y-equipo")
    expect(grupoDeAncla("#plan", independiente)).toBe("tu-negocio")
    // Con sedes, «Horario» deja de existir: su ancla ya no abre nada.
    expect(grupoDeAncla("#horario", independiente)).toBeNull()
    // Quien no la ve (el profesional, o un negocio con equipo para #sedes) no abre nada.
    expect(grupoDeAncla("#sedes", agruparSecciones(DUEÑA_CON_EQUIPO, DE_SIEMPRE))).toBeNull()
    expect(grupoDeAncla("#plan", agruparSecciones(PROFESIONAL, DE_SIEMPRE))).toBeNull()
  })

  it("#hora-valle y #fila-virtual abren su grupo en un salón, y nada en una clínica dental", () => {
    const delSalon = agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)
    expect(grupoDeAncla("#hora-valle", delSalon)).toBe("mas-adelante")
    expect(grupoDeAncla("#fila-virtual", delSalon)).toBe("mas-adelante")
    expect(grupoDeAncla("#hora-valle", grupos)).toBeNull()
    expect(grupoDeAncla("#fila-virtual", grupos)).toBeNull()
  })

  it("«Sala de espera» va en «Más adelante», después de la fila virtual, y #sala-de-espera abre ese grupo; sin la sección (profesional, clínica dental) no abre nada", () => {
    const conSala = agruparSecciones([...DUEÑA_DE_UN_SALON, seccion("sala-de-espera")], DE_SIEMPRE)
    expect(conSala.find((grupo) => grupo.id === "mas-adelante")?.secciones.map((s) => s.id)).toEqual([
      "hora-valle",
      "por-confirmar",
      "fila-virtual",
      "sala-de-espera",
      "zona-horaria",
      "plazo-de-cambios",
    ])
    expect(grupoDeAncla("#sala-de-espera", conSala)).toBe("mas-adelante")
    expect(nombreDeLaSeccion("sala-de-espera", DE_SIEMPRE)).toBe("Sala de espera")
    expect(grupoDeAncla("#sala-de-espera", agruparSecciones(PROFESIONAL, DE_SIEMPRE))).toBeNull()
    expect(grupoDeAncla("#sala-de-espera", agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA))).toBeNull()
  })

  it("un hash desconocido o vacío no abre nada", () => {
    expect(grupoDeAncla("#no-existe", grupos)).toBeNull()
    expect(grupoDeAncla("#", grupos)).toBeNull()
    expect(grupoDeAncla("", grupos)).toBeNull()
    // Es el id de un grupo, no de una sección.
    expect(grupoDeAncla("#tu-negocio", grupos)).toBeNull()
  })

  it("el ancla de una sección que este rol o rubro no ve no abre nada", () => {
    const delSalon = agruparSecciones(DUEÑA_DE_UN_SALON, DE_SIEMPRE)
    expect(grupoDeAncla("#sillones", delSalon)).toBeNull()
    expect(grupoDeAncla("#laboratorios", delSalon)).toBeNull()
    expect(grupoDeAncla("#hora-valle", agruparSecciones(PROFESIONAL, DE_SIEMPRE))).toBeNull()
    // La dueña no es del equipo y no tiene «Mi foto».
    expect(grupoDeAncla("#mi-foto", delSalon)).toBeNull()
    // La zona horaria es de la dueña: quien no la ve no abre nada con su ancla.
    expect(grupoDeAncla("#zona-horaria", agruparSecciones(PROFESIONAL, DE_SIEMPRE))).toBeNull()
  })

  it("distingue mayúsculas, como el id del elemento", () => {
    expect(grupoDeAncla("#Servicios", grupos)).toBeNull()
  })
})

describe("gruposAbiertosAlEntrar", () => {
  it("abre sólo el primer grupo", () => {
    expect(gruposAbiertosAlEntrar(agruparSecciones(DUEÑA_DE_UNA_CLINICA, DE_LA_CLINICA))).toEqual(["horario-y-equipo"])
  })

  it("el primer grupo es el primero visible, no el primero de la lista de grupos", () => {
    const sinHorario = agruparSecciones((["servicios", "mensajes"] as const).map(seccion), DE_SIEMPRE)
    expect(gruposAbiertosAlEntrar(sinHorario)).toEqual(["catalogo-y-clinica"])
  })

  it("sin grupos no abre ninguno", () => {
    expect(gruposAbiertosAlEntrar([])).toEqual([])
  })
})
