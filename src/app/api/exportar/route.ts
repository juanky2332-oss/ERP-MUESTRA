import { NextResponse } from 'next/server'
import { zipSync, strToU8 } from 'fflate'
import { requirePermiso, mensajeError } from '@/lib/auth'
import { auditar } from '@/lib/auditoria'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

/**
 * «Te llevas tus datos»: ZIP con todas las tablas de la empresa en CSV (se abren
 * con Excel) + una copia completa en JSON. Va con la sesión del usuario, así que
 * RLS garantiza que solo salen los datos de SU empresa. Solo propietario/admin.
 */
const TABLAS: { tabla: string; archivo: string; orden?: string }[] = [
    { tabla: 'empresas', archivo: 'empresa' },
    { tabla: 'contactos', archivo: 'clientes', orden: 'razon_social' },
    { tabla: 'contacto_personas', archivo: 'clientes_personas' },
    { tabla: 'contacto_direcciones', archivo: 'clientes_direcciones' },
    { tabla: 'proveedores', archivo: 'proveedores' },
    { tabla: 'catalogo', archivo: 'catalogo' },
    { tabla: 'presupuestos', archivo: 'presupuestos', orden: 'fecha' },
    { tabla: 'albaranes', archivo: 'albaranes', orden: 'fecha' },
    { tabla: 'facturas', archivo: 'facturas', orden: 'fecha' },
    { tabla: 'cobros', archivo: 'cobros' },
    { tabla: 'gastos', archivo: 'gastos', orden: 'fecha' },
    { tabla: 'albaranes_firmados', archivo: 'albaranes_y_partes_firmados' },
    { tabla: 'eventos', archivo: 'agenda' },
    { tabla: 'calculos_piezas', archivo: 'calculos' },
    { tabla: 'perfiles', archivo: 'usuarios' },
    { tabla: 'auditoria', archivo: 'auditoria' },
]

function celda(v: unknown): string {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function aCsv(filas: Record<string, unknown>[]): string {
    if (!filas.length) return '\uFEFF(sin datos)\r\n'
    const cols = [...new Set(filas.flatMap(f => Object.keys(f)))]
    return '\uFEFF' + [cols.join(';'), ...filas.map(f => cols.map(c => celda(f[c])).join(';'))].join('\r\n') + '\r\n'
}

export async function GET() {
    try {
        const ctx = await requirePermiso('ajustes')
        const archivos: Record<string, Uint8Array> = {}
        const json: Record<string, unknown[]> = {}
        const resumen: string[] = []
        for (const t of TABLAS) {
            const filas: Record<string, unknown>[] = []
            for (let desde = 0; ; desde += 1000) {
                let q = ctx.supabase.from(t.tabla).select('*').range(desde, desde + 999)
                if (t.orden) q = q.order(t.orden, { ascending: true })
                const { data, error } = await q
                if (error) { resumen.push(`${t.archivo}: no se pudo leer (${error.message})`); break }
                filas.push(...(data || []))
                if (!data || data.length < 1000) break
            }
            json[t.tabla] = filas
            archivos[`${t.archivo}.csv`] = strToU8(aCsv(filas))
            resumen.push(`${t.archivo}.csv: ${filas.length} filas`)
        }
        const fecha = new Date().toISOString().slice(0, 10)
        archivos['copia_completa.json'] = strToU8(JSON.stringify({ exportado: new Date().toISOString(), por: ctx.nombre, datos: json }, null, 1))
        archivos['LEEME.txt'] = strToU8([
            `Exportación de datos · ${fecha}`, `Generada por ${ctx.nombre}`, '',
            'Cada .csv es una tabla y se abre con Excel (separador punto y coma, UTF-8).',
            'copia_completa.json tiene todo junto para importarlo en otro programa.',
            'Los archivos (tickets, PDFs firmados, logos) se descargan desde la app; en las tablas va su ruta.', '',
            ...resumen,
        ].join('\r\n'))
        const zip = zipSync(archivos, { level: 6 })
        await auditar(ctx, 'datos_exportados', { tipo: 'empresa', id: ctx.empresaId, ref: fecha }, { tablas: resumen })
        return new NextResponse(new Uint8Array(zip), {
            headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="datos-empresa-${fecha}.zip"`, 'Cache-Control': 'no-store' },
        })
    } catch (e) {
        return NextResponse.json({ error: mensajeError(e) }, { status: 403 })
    }
}
