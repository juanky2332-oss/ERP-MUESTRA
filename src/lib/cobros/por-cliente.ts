/**
 * Cobros de UN cliente (o de todos si no se indica): lista y totales salen de
 * las mismas facturas, para que el asistente nunca mezcle cifras de otros
 * clientes (fallo visto el 11-12-2026: «4 vencidas» de un cliente que tenía 3).
 */
export interface FacturaMin { cliente_razon_social?: string | null; info: { pendiente: number } }

const r2 = (n: number) => Math.round(n * 100) / 100

export function soloCliente<T extends FacturaMin>(fs: T[], nombre?: string | null): T[] {
    const n = String(nombre || '').trim().toLowerCase()
    return n ? fs.filter(f => String(f.cliente_razon_social || '').toLowerCase().includes(n)) : fs
}

export function totalesCobro<T extends FacturaMin>(pendientes: T[], vencidas: T[]) {
    return {
        pendiente: r2(pendientes.reduce((a, f) => a + f.info.pendiente, 0)),
        vencido: r2(vencidas.reduce((a, f) => a + f.info.pendiente, 0)),
        numPendientes: pendientes.length,
        numVencidas: vencidas.length,
    }
}
