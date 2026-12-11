import { NextResponse } from 'next/server'
import { validarAlta, pareceBot } from '@/lib/prueba/reglas'
import { crearPrueba, ErrorAlta } from '@/lib/prueba/servidor'

export const maxDuration = 60

/** Alta pública de la prueba gratis (formulario de /prueba). */
export async function POST(req: Request) {
    if (process.env.PRUEBAS_ACTIVAS !== '1') {
        return NextResponse.json({ ok: false, error: 'Las pruebas gratis abren muy pronto. Déjanos tus datos en contacto y te avisamos.' }, { status: 503 })
    }
    let body: Record<string, unknown>
    try { body = await req.json() } catch { return NextResponse.json({ ok: false, error: 'Datos no válidos.' }, { status: 400 }) }

    // A un bot se le contesta como si todo fuera bien, sin crear nada.
    if (pareceBot(body)) return NextResponse.json({ ok: true, bot: true })

    const v = validarAlta(body)
    if (!v.ok) return NextResponse.json({ ok: false, error: v.error }, { status: 400 })

    try {
        const r = await crearPrueba(v.datos)
        return NextResponse.json({ ok: true, email: r.email, password: r.password, correoEnviado: r.correoEnviado, app: v.datos.app })
    } catch (e) {
        if (e instanceof ErrorAlta) return NextResponse.json({ ok: false, error: e.message }, { status: 409 })
        console.error('Alta de prueba:', e)
        return NextResponse.json({ ok: false, error: 'No hemos podido crear tu prueba ahora mismo. Inténtalo en unos minutos o escríbenos.' }, { status: 500 })
    }
}
