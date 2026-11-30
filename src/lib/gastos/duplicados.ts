import 'server-only'
import { createHash } from 'crypto'
import type { Contexto } from '@/lib/auth'
import { motivoDuplicado, type GastoComparable, type MotivoDuplicado } from '@/lib/gastos/duplicados-reglas'

export const huellaArchivo = (b: Buffer | Uint8Array) => createHash('sha256').update(b).digest('hex')

export interface Duplicado { id: string; numero: string; fecha: string | null; total: number; proveedor: string | null; motivo: MotivoDuplicado }

/** Busca entre los gastos de la empresa (últimos 2 años) uno igual al que se va a guardar. */
export async function buscarGastoDuplicado(ctx: Pick<Contexto, 'supabase'>, nuevo: GastoComparable): Promise<Duplicado | null> {
    const desde = new Date(Date.now() - 730 * 86400000).toISOString().slice(0, 10)
    const { data } = await ctx.supabase.from('gastos')
        .select('id, numero, fecha, total, proveedor, proveedor_cif, ocr_data')
        .gte('fecha', desde).order('fecha', { ascending: false }).limit(3000)
    for (const g of data || []) {
        const existente: GastoComparable = { ...g, numero_factura: g.ocr_data?.numero ?? null, huella: g.ocr_data?._huella ?? null }
        const motivo = motivoDuplicado(nuevo, existente)
        if (motivo && g.id !== nuevo.id) return { id: g.id, numero: g.numero, fecha: g.fecha, total: Number(g.total || 0), proveedor: g.proveedor, motivo }
    }
    return null
}

export function textoDuplicado(d: Duplicado): string {
    const fecha = d.fecha ? new Date(d.fecha).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' }) : ''
    return `Parece repetido (${d.motivo}): ya tienes ${d.numero} de ${d.proveedor || 'ese proveedor'}${fecha ? ' del ' + fecha : ''} por ${d.total.toLocaleString('es-ES', { minimumFractionDigits: 2 })} €.`
}
