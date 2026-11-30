/**
 * ¿Este gasto ya estaba registrado? Reglas puras (las usan la web, Telegram y las pruebas).
 * Un gasto repetido es IVA deducido dos veces: por eso se avisa ANTES de guardar.
 */
export interface GastoComparable {
    id?: string
    numero?: string | null          // «G-01-2026 / F-123» en la BD, o el nº de la factura del proveedor
    numero_factura?: string | null  // nº de la factura del proveedor (ocr_data.numero)
    proveedor?: string | null
    proveedor_cif?: string | null
    fecha?: string | null
    total?: number | string | null
    huella?: string | null          // SHA-256 del archivo
}

export type MotivoDuplicado = 'mismo archivo' | 'mismo proveedor y nº de factura' | 'mismo proveedor, fecha e importe'

const limpio = (s?: string | null) => (s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '')
const SIN_NUMERO = new Set(['', 'SN', 'SINNUMERO', 'NA', 'NULL'])
const nombreProveedor = (s?: string | null) => limpio(s).replace(/(SL|SLU|SA|SAU|SCOOP|CB|SLL)$/, '')

/** Nº de factura del proveedor, a partir del campo propio o del «G-xx / nº» guardado. */
export function numeroFacturaDe(g: GastoComparable): string {
    const n = g.numero_factura ?? (g.numero?.includes(' / ') ? g.numero.split(' / ').slice(1).join(' / ') : null)
    const l = limpio(n)
    return SIN_NUMERO.has(l) ? '' : l
}

export function mismoProveedor(a: GastoComparable, b: GastoComparable): boolean {
    const ca = limpio(a.proveedor_cif), cb = limpio(b.proveedor_cif)
    if (ca && cb) return ca === cb
    const na = nombreProveedor(a.proveedor), nb = nombreProveedor(b.proveedor)
    return !!na && na.length >= 3 && na === nb
}

export function motivoDuplicado(nuevo: GastoComparable, existente: GastoComparable): MotivoDuplicado | null {
    if (nuevo.huella && existente.huella && nuevo.huella === existente.huella) return 'mismo archivo'
    if (!mismoProveedor(nuevo, existente)) return null
    const na = numeroFacturaDe(nuevo), nb = numeroFacturaDe(existente)
    if (na && nb && na === nb) return 'mismo proveedor y nº de factura'
    const fa = (nuevo.fecha || '').slice(0, 10), fb = (existente.fecha || '').slice(0, 10)
    const ta = Number(nuevo.total), tb = Number(existente.total)
    if (fa && fa === fb && Number.isFinite(ta) && ta > 0 && Math.abs(ta - tb) < 0.01) return 'mismo proveedor, fecha e importe'
    return null
}
