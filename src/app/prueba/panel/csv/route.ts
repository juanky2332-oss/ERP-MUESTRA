import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { esAdminPruebas, listarPruebas } from '@/lib/prueba/servidor'

export const dynamic = 'force-dynamic'

/** Las pruebas en CSV (se abre con Excel), solo para el responsable. */
export async function GET() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !esAdminPruebas(user.email, user.app_metadata)) return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    const filas = await listarPruebas()
    const cab = ['Alta', 'Hasta', 'Estado', 'Nombre', 'Empresa', 'Sector', 'Email', 'Móvil', 'App', 'Origen', 'Días que entró', 'Pantallas', 'Última vez', 'Instalada', 'Desde', 'Lo que más usa', 'Creado', 'IA (€)']
    const esc = (v: unknown) => { const s = String(v ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
    const lineas = filas.map(f => {
        const p = f.prueba, u = p.uso
        return [p.desde, p.hasta, f.estado, p.ficha?.nombre, p.ficha?.empresa, p.ficha?.sector, f.email, p.ficha?.movil, p.app, p.ficha?.origen, u?.dias?.length || 0, u?.visitas || 0, u?.ultima || '', u?.instalada || '', u?.dispositivo || '', f.top.join(' / '),
            Object.entries(f.creados).filter(([, n]) => n).map(([t, n]) => `${n} ${t}`).join(' / '), (Number(p.gasto) || 0).toFixed(2).replace('.', ',')].map(esc).join(';')
    })
    const csv = '﻿' + [cab.join(';'), ...lineas].join('\n')
    return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="pruebas-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } })
}
