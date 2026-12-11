import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { apuntarUso } from '@/lib/prueba/servidor'

/** La app avisa de qué pantalla abre el usuario de prueba y de si la instala (para el panel de control). */
export async function POST(req: Request) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ ok: false }, { status: 401 })
    let b: { tipo?: string; ruta?: string; dispositivo?: string }
    try { b = await req.json() } catch { return NextResponse.json({ ok: false }, { status: 400 }) }
    const ev = b.tipo === 'instalada'
        ? { tipo: 'instalada' as const, dispositivo: b.dispositivo }
        : { tipo: 'visita' as const, ruta: String(b.ruta || '/').slice(0, 200), dispositivo: b.dispositivo }
    try { await apuntarUso(user.id, ev) } catch { /* el control nunca rompe la app */ }
    return NextResponse.json({ ok: true })
}
