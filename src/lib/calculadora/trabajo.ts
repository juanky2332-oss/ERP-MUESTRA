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

/** Texto de la línea del presupuesto (lo que ve el cliente: sin costes ni margen). */
export function descripcionTrabajo(e: Pick<EntradaTrabajo, 'nombre' | 'materiales' | 'horas'>): string {
    const partes = [e.nombre.trim() || 'Trabajo']
    const mats = e.materiales.filter(m => m.concepto.trim() && n(m.cantidad) > 0)
    if (mats.length) partes.push('Incluye: ' + mats.map(m => `${m.concepto.trim()} (${n(m.cantidad).toLocaleString('es-ES')})`).join(', '))
    const h = e.horas.filter(x => x.concepto.trim() && n(x.horas) > 0)
    if (h.length) partes.push('Mano de obra: ' + h.map(x => `${x.concepto.trim()} ${n(x.horas).toLocaleString('es-ES')} h`).join(', '))
    return partes.join('\n')
}
