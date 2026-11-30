/**
 * Calculadora de costes para CUALQUIER trabajo o servicio (reparación,
 * montaje, mantenimiento, instalación...): material + horas + otros costes,
 * y encima tu margen. Puro: lo usan la web y las pruebas.
 */

export interface LineaMaterial { id: string; concepto: string; cantidad: number; precio: number }
export interface LineaHoras { id: string; concepto: string; horas: number; tarifa: number }
export interface LineaOtro { id: string; concepto: string; importe: number }

export interface EntradaTrabajo {
    modo: 'trabajo'
    nombre: string
    unidades: number
    materiales: LineaMaterial[]
    horas: LineaHoras[]
    otros: LineaOtro[]
    margen: number
}

export interface ResultadoTrabajo {
    costeMaterial: number
    costeHoras: number
    horasTotales: number
    costeOtros: number
    coste: number
    beneficio: number
    precio: number
    precioUnidad: number
    costeUnidad: number
    margenSobreVenta: number
}

const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100
const n = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0)

export function calcularTrabajo(e: Pick<EntradaTrabajo, 'materiales' | 'horas' | 'otros' | 'margen' | 'unidades'>): ResultadoTrabajo {
    const costeMaterial = r2(e.materiales.reduce((s, l) => s + Math.max(0, n(l.cantidad)) * Math.max(0, n(l.precio)), 0))
    const horasTotales = e.horas.reduce((s, l) => s + Math.max(0, n(l.horas)), 0)
    const costeHoras = r2(e.horas.reduce((s, l) => s + Math.max(0, n(l.horas)) * Math.max(0, n(l.tarifa)), 0))
    const costeOtros = r2(e.otros.reduce((s, l) => s + Math.max(0, n(l.importe)), 0))
    const coste = r2(costeMaterial + costeHoras + costeOtros)
    const margen = Math.max(0, n(e.margen))
    const precio = r2(coste * (1 + margen / 100))
    const beneficio = r2(precio - coste)
    const unidades = Math.max(1, Math.round(n(e.unidades)) || 1)
    return {
        costeMaterial, costeHoras, horasTotales: Math.round(horasTotales * 100) / 100, costeOtros, coste, beneficio, precio,
        precioUnidad: r2(precio / unidades), costeUnidad: r2(coste / unidades),
        margenSobreVenta: precio > 0 ? Math.round((beneficio / precio) * 1000) / 10 : 0,
    }
}

const cifra = (x: number) => x.toLocaleString('es-ES', { maximumFractionDigits: 2 })

/** Junta las horas del mismo puesto y tarifa («Oficial 1 h» + «Oficial 1 h» → «Oficial 2 h»). */
function horasAgrupadas(horas: LineaHoras[]) {
    const m = new Map<string, { concepto: string; horas: number; tarifa: number }>()
    for (const h of horas) {
        const concepto = h.concepto.trim()
        if (!concepto || n(h.horas) <= 0) continue
        const clave = concepto.toLowerCase() + '|' + n(h.tarifa)
        const prev = m.get(clave)
        if (prev) prev.horas = Math.round((prev.horas + n(h.horas)) * 100) / 100
        else m.set(clave, { concepto, horas: n(h.horas), tarifa: n(h.tarifa) })
    }
    return [...m.values()]
}

/** Texto de la línea del presupuesto unificado (lo que ve el cliente: sin costes ni margen). */
export function descripcionTrabajo(e: Pick<EntradaTrabajo, 'nombre' | 'materiales' | 'horas'>): string {
    const partes = [e.nombre.trim() || 'Trabajo']
    const mats = e.materiales.filter(m => m.concepto.trim() && n(m.cantidad) > 0)
    if (mats.length) partes.push('Material: ' + mats.map(m => `${m.concepto.trim()} ×${cifra(n(m.cantidad))}`).join(' · '))
    const h = horasAgrupadas(e.horas)
    if (h.length) partes.push('Mano de obra: ' + h.map(x => `${x.concepto} ${cifra(x.horas)} h`).join(' · '))
    return partes.join('\n')
}

export type ModoPresupuesto = 'unificado' | 'desglosado'
export interface LineaDoc { descripcion: string; cantidad: number; precio_unitario: number; importe: number }

/**
 * Líneas del presupuesto que sale de la calculadora.
 * - unificado: una sola línea con el trabajo entero (unidades × precio por unidad).
 * - desglosado: cada material, cada puesto de mano de obra (horas juntas) y cada otro coste en su línea,
 *   con TU margen ya repartido en el precio de cada una (el cliente nunca ve costes ni margen).
 */
export function lineasPresupuesto(e: EntradaTrabajo, modo: ModoPresupuesto, descripcionUnificada?: string): { lineas: LineaDoc[]; base: number } {
    const r = calcularTrabajo(e)
    const uds = Math.max(1, Math.round(n(e.unidades)) || 1)
    if (modo === 'unificado') {
        const importe = r2(r.precioUnidad * uds)
        return { lineas: [{ descripcion: (descripcionUnificada ?? descripcionTrabajo(e)).trim(), cantidad: uds, precio_unitario: r.precioUnidad, importe }], base: importe }
    }
    const k = 1 + Math.max(0, n(e.margen)) / 100
    const lineas: LineaDoc[] = []
    const add = (descripcion: string, cantidad: number, coste: number) => {
        const precio = r2(coste * k)
        const cant = Math.round(cantidad * 1000) / 1000
        if (cant > 0 && precio > 0) lineas.push({ descripcion, cantidad: cant, precio_unitario: precio, importe: r2(cant * precio) })
    }
    for (const m of e.materiales) if (m.concepto.trim()) add(m.concepto.trim(), n(m.cantidad) * uds, n(m.precio))
    for (const h of horasAgrupadas(e.horas)) add(`Mano de obra · ${h.concepto} (horas)`, h.horas * uds, h.tarifa)
    for (const o of e.otros) if (o.concepto.trim()) add(o.concepto.trim(), uds, n(o.importe))
    return { lineas, base: r2(lineas.reduce((s, l) => s + l.importe, 0)) }
}
