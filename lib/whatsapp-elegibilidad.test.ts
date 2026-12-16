import { describe, it, expect } from "vitest"
import { accesoDelNegocio, DIAS_DE_GRACIA_DE_PAGO, DIAS_DE_GRACIA_INICIAL, DIAS_DE_MARGEN_DE_RENOVACION } from "./acceso"
import { impedimentoParaWhatsapp, type NegocioParaElegibilidad } from "./whatsapp-elegibilidad"

const DIA = 24 * 60 * 60 * 1000
const AHORA = new Date("2026-10-06T13:00:00.000Z")
const mas = (dias: number) => new Date(AHORA.getTime() + dias * DIA)
const ANTES = mas(-5)
const DESPUES = mas(26)
/** El cobro encendido hace tiempo: los negocios de los casos son posteriores y no tienen gracia inicial. */
const COBRO = mas(-200)
const CREADO = mas(-100)

const VERIFICADA = { emailVerificadoEn: mas(-30) }

const negocio = (extra: Partial<NegocioParaElegibilidad> = {}): NegocioParaElegibilidad => ({
  createdAt: CREADO,
  pruebaTerminaEl: DESPUES,
  user: VERIFICADA,
  suscripcion: null,
  codigosCanjeados: [],
  ...extra,
})

const suscripcion = (estado: string, periodoHasta: Date | null) => ({ estado, periodoHasta })

describe("¿puede el negocio mandar WhatsApp pagado por Eli? (la regla del acceso + correo verificado)", () => {
  it("dueña verificada y dentro de la prueba: sí", () => {
    expect(impedimentoParaWhatsapp(negocio(), AHORA, COBRO)).toBeNull()
  })

  it("dueña sin el correo confirmado: no, aunque tenga acceso (también con el cobro apagado)", () => {
    for (const cobro of [COBRO, null]) {
      expect(impedimentoParaWhatsapp(negocio({ user: { emailVerificadoEn: null } }), AHORA, cobro)).toBe("correo-sin-verificar")
      expect(impedimentoParaWhatsapp(negocio({ user: null }), AHORA, cobro)).toBe("correo-sin-verificar")
      expect(impedimentoParaWhatsapp(negocio({ user: { emailVerificadoEn: new Date("nada") } }), AHORA, cobro)).toBe("correo-sin-verificar")
    }
  })

  it("sin negocio: no (falla cerrado)", () => {
    expect(impedimentoParaWhatsapp(null, AHORA, COBRO)).toBe("correo-sin-verificar")
    expect(impedimentoParaWhatsapp(undefined, AHORA, null)).toBe("correo-sin-verificar")
  })

  it("prueba vencida (o que vence justo ahora) y sin suscripción: no", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES }), AHORA, COBRO)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: AHORA }), AHORA, COBRO)).toBe("sin-acceso")
  })

  it("sin la fecha de la prueba, o con una que no se entiende, la prueba no cuenta (falla cerrado)", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: null }), AHORA, COBRO)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: new Date("nada") }), AHORA, COBRO)).toBe("sin-acceso")
    // Lo pagado sí sigue contando.
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: null, suscripcion: suscripcion("activa", DESPUES) }), AHORA, COBRO)).toBeNull()
  })

  it("con el cobro APAGADO y el correo verificado: sí, aunque la prueba haya vencido hace mucho", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: mas(-900) }), AHORA, null)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: null, createdAt: null }), AHORA, null)).toBeNull()
  })

  it("suscripción cancelada: sí hasta lo pagado, no después", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("cancelada", DESPUES) }), AHORA, COBRO)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("cancelada", mas(-1)) }), AHORA, COBRO)).toBe("sin-acceso")
  })

  it(`pago fallido: sí dentro de los ${DIAS_DE_GRACIA_DE_PAGO} días de gracia, no fuera de ellos`, () => {
    const dentro = mas(-(DIAS_DE_GRACIA_DE_PAGO - 1))
    const fuera = mas(-(DIAS_DE_GRACIA_DE_PAGO + 1))
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("pago-fallido", dentro) }), AHORA, COBRO)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("pago-fallido", fuera) }), AHORA, COBRO)).toBe("sin-acceso")
  })

  it(`suscripción activa: sí con el período vigente y con el margen de renovación (${DIAS_DE_MARGEN_DE_RENOVACION} días); no pasado el margen`, () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", DESPUES) }), AHORA, COBRO)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", mas(-1)) }), AHORA, COBRO)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", mas(-(DIAS_DE_MARGEN_DE_RENOVACION + 1))) }), AHORA, COBRO)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", null) }), AHORA, COBRO)).toBe("sin-acceso")
  })

  it("un código canjeado vigente (corre la misma fecha de la prueba): sí; vencido: no", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: DESPUES, codigosCanjeados: [{ id: "cod-1" }] }), AHORA, COBRO)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, codigosCanjeados: [{ id: "cod-1" }] }), AHORA, COBRO)).toBe("sin-acceso")
  })

  it(`gracia inicial: un negocio que existía al encender el cobro tiene ${DIAS_DE_GRACIA_INICIAL} días; sin fecha de creación, no`, () => {
    const cobroReciente = mas(-10)
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: mas(-400), createdAt: mas(-500) }), AHORA, cobroReciente)).toBeNull()
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: mas(-400), createdAt: null }), AHORA, cobroReciente)).toBe("sin-acceso")
  })

  it("un estado de suscripción desconocido no da acceso (falla cerrado)", () => {
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: suscripcion("ACTIVA", DESPUES) }), AHORA, COBRO)).toBe("sin-acceso")
    expect(impedimentoParaWhatsapp(negocio({ pruebaTerminaEl: ANTES, suscripcion: { estado: null, periodoHasta: DESPUES } }), AHORA, COBRO)).toBe("sin-acceso")
  })
})

describe("la regla es la misma de lib/acceso.ts (con el correo verificado)", () => {
  const CASOS: [string, Partial<NegocioParaElegibilidad>, Date | null][] = [
    ["prueba vigente", {}, COBRO],
    ["prueba vencida", { pruebaTerminaEl: ANTES }, COBRO],
    ["prueba que vence justo ahora", { pruebaTerminaEl: AHORA }, COBRO],
    ["cobro apagado, prueba vencida", { pruebaTerminaEl: mas(-900) }, null],
    ["cobro que se enciende mañana", { pruebaTerminaEl: ANTES }, mas(1)],
    ["gracia inicial vigente", { pruebaTerminaEl: mas(-400), createdAt: mas(-500) }, mas(-10)],
    ["gracia inicial vencida", { pruebaTerminaEl: mas(-400), createdAt: mas(-500) }, mas(-(DIAS_DE_GRACIA_INICIAL + 1))],
    ["código vigente", { codigosCanjeados: [{ id: "c" }] }, COBRO],
    ["código vencido", { pruebaTerminaEl: ANTES, codigosCanjeados: [{ id: "c" }] }, COBRO],
    ["activa vigente", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", DESPUES) }, COBRO],
    ["activa en el margen", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", mas(-1)) }, COBRO],
    ["activa vencida", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("activa", mas(-10)) }, COBRO],
    ["pago fallido en gracia", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("pago-fallido", mas(-2)) }, COBRO],
    ["pago fallido fuera de gracia", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("pago-fallido", mas(-10)) }, COBRO],
    ["cancelada vigente", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("cancelada", DESPUES) }, COBRO],
    ["cancelada vencida", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("cancelada", mas(-1)) }, COBRO],
    ["cancelada sin período", { pruebaTerminaEl: ANTES, suscripcion: suscripcion("cancelada", null) }, COBRO],
  ]

  it.each(CASOS)("%s: WhatsApp puede mandar sí y sólo sí el negocio tiene acceso", (_caso, extra, cobroDesde) => {
    const datos = negocio(extra)
    const acceso = accesoDelNegocio({
      pruebaTerminaEl: datos.pruebaTerminaEl as Date,
      suscripcion: datos.suscripcion ? { estado: datos.suscripcion.estado as string, periodoHasta: datos.suscripcion.periodoHasta ?? null } : null,
      creadoEl: datos.createdAt as Date,
      ahora: AHORA,
      cobroDesde,
      codigoCanjeado: (datos.codigosCanjeados?.length ?? 0) > 0,
    })
    expect(impedimentoParaWhatsapp(datos, AHORA, cobroDesde) === null).toBe(acceso.tiene)
    // Y con el correo sin verificar, nunca.
    expect(impedimentoParaWhatsapp({ ...datos, user: { emailVerificadoEn: null } }, AHORA, cobroDesde)).toBe("correo-sin-verificar")
  })
})
