/**
 * Módulos EXTRA del ERP (30-11-2026: se venden aparte del plan, según la empresa).
 * El ERP base (clientes, presupuestos, albaranes, facturas, cobros, gastos, informes...)
 * va por plan; encima se activan los módulos extra que encajan con la actividad de cada una.
 * El plan NO los activa ni los quita: se contratan sueltos.
 * Se guardan en empresas.modulos = { <id>: true|false }.
 */
export interface Modulo {
    id: string
    nombre: string
    menu: string
    href: string
    descripcion: string
    paraQuien: string
}

export const MODULOS: Modulo[] = [
    {
        id: 'calculadora_mecanizado',
        nombre: 'Calculadora de costes',
        menu: 'Calculadora de costes',
        href: '/calculadora',
        descripcion: 'Coste de cualquier trabajo o servicio (material, horas y otros costes) con tu margen. Para piezas: peso y coste de material por forma y medidas, creces, piezas por barra, tiempos de máquina, tratamientos y margen. Crea presupuestos con la pieza calculada y ajusta precios con el mercado.',
        paraQuien: 'Cualquier taller o empresa de servicios; con extras para mecanizado, calderería y metal',
    },
    {
        id: 'presupuesto_plano',
        nombre: 'Presupuesto desde plano',
        menu: 'Presupuesto desde plano',
        href: '/planos',
        descripcion: 'Sube el plano, una foto con medidas o un esquema: la IA lee lo dibujado y el ERP calcula con tus precios. Piezas mecanizadas (a la calculadora), calderería e inox (despiece, corte, plegado, soldadura y acabado) y esquemas eléctricos, neumáticos o hidráulicos (lista de materiales con tu catálogo).',
        paraQuien: 'Talleres de mecanizado, calderería, inoxidable y montajes eléctricos',
    },
    {
        id: 'documentos',
        nombre: 'Documentos (IndunexIA Documentos)',
        menu: 'Documentos de proveedores',
        href: '/documentos',
        descripcion: 'Fotos o PDF de facturas, tickets y albaranes de proveedor, todos de golpe: se leen solos (proveedor, CIF, número, fecha, base, IVA y total), se comprueban las cuentas y los repetidos, las facturas y tickets pasan a Gastos y todo queda archivado por carpetas (tipo, año, trimestre y proveedor). Listado y ZIP para la gestoría con un clic, o directo a una carpeta de tu ordenador.',
        paraQuien: 'Cualquier empresa que recibe papeles de proveedores: ferreterías, distribución, talleres e instaladores',
    },
]

/** Los módulos extra se contratan aparte: el plan no los toca. */
export const ES_EXTRA = new Set(MODULOS.map(m => m.id))

/**
 * Funciones que dependen del PLAN contratado (Básico / Profesional / Pro).
 * Ya están en el menú normal; si la empresa no las tiene, se ocultan del menú,
 * su pantalla muestra «no incluido en tu plan» y el servidor las bloquea.
 */
export interface FuncionPlan { id: string; nombre: string; descripcion: string; href?: string }

export const FUNCIONES_PLAN: FuncionPlan[] = [
    { id: 'gastos_ia', nombre: 'Gastos por foto con IA', descripcion: 'Subes la foto del ticket o la factura (web o Telegram) y la IA lee proveedor, importe e IVA.' },
    { id: 'firmados', nombre: 'Albaranes y partes firmados', descripcion: 'Firma del cliente en pantalla o foto del papel firmado, unida a su albarán y factura, con expediente PDF.', href: '/albaranes-firmados' },
    { id: 'informes', nombre: 'Informes', descripcion: 'Ventas, cobros, gastos, resultado y márgenes por periodo y cliente.', href: '/informes' },
    { id: 'fiscal', nombre: 'Fiscal y asesor', descripcion: 'Calendario de Hacienda, IVA del trimestre y paquete para tu asesoría.', href: '/fiscal' },
    { id: 'telegram', nombre: 'Telegram', descripcion: 'Avisos y trabajar desde el bot de Telegram (cobros, gastos por foto, albaranes, informes).' },
    { id: 'asistente', nombre: 'Asistente con IA', descripcion: 'Asistente propio en la app (y en Telegram) que prepara presupuestos, facturas y correos con tu confirmación.' },
]

export type PlanId = 'basico' | 'profesional' | 'pro'

/** Qué lleva cada plan (lo mismo que se vende en transformaconia.com/erp-industria/). */
export const PLANES: { id: PlanId; nombre: string; modulos: Record<string, boolean> }[] = [
    { id: 'basico', nombre: 'Básico', modulos: { gastos_ia: false, firmados: false, informes: false, fiscal: false, telegram: false, asistente: false } },
    { id: 'profesional', nombre: 'Profesional', modulos: { gastos_ia: true, firmados: true, informes: true, fiscal: true, telegram: true, asistente: false } },
    { id: 'pro', nombre: 'Pro', modulos: { gastos_ia: true, firmados: true, informes: true, fiscal: true, telegram: true, asistente: true } },
]

/** Plan que coincide exactamente con los módulos activos (o null si está personalizado). */
export function planDe(modulos: Record<string, any> | null | undefined): PlanId | null {
    for (const p of PLANES) if (Object.keys(p.modulos).every(k => moduloActivo(modulos, k) === p.modulos[k])) return p.id
    return null
}

/** Ruta del menú → función del plan que la habilita. */
export const RUTA_FUNCION: Record<string, string> = Object.fromEntries(FUNCIONES_PLAN.filter(f => f.href).map(f => [f.href!, f.id]))

export function moduloActivo(modulos: Record<string, any> | null | undefined, id: string): boolean {
    // Lo que el plan contratado no incluye, nunca está activo
    const plan = modulos?.plan_contratado ? PLANES.find(p => p.id === modulos.plan_contratado) : null
    if (plan && !ES_EXTRA.has(id) && plan.modulos[id] === false) return false
    // Sin configurar = activo (compatibilidad con empresas creadas antes de los módulos)
    return modulos?.[id] !== false
}
