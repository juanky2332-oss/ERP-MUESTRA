// TEMPORAL (11-12-2026): comprueba que el envío por el buzón de la empresa funciona. Solo con la clave y solo a info@. Se borra después.
import { NextResponse } from 'next/server'
import { enviarCorreo, remitente } from '@/lib/email/mailer'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
    const clave = process.env.CORREO_PRUEBA_CLAVE
    if (!clave || req.headers.get('x-clave') !== clave) return NextResponse.json({ ok: false }, { status: 404 })
    try {
        const r = await enviarCorreo({ to: 'info@transformaconia.com', subject: 'Prueba de envío del ERP desde info@', cuerpo: 'Si lees esto, los correos del ERP ya salen desde info@transformaconia.com.' }, { nombre: 'IndunexIA' })
        return NextResponse.json({ ok: true, desde: remitente(), id: r.messageId })
    } catch (e) {
        return NextResponse.json({ ok: false, desde: remitente(), error: String((e as Error).message) })
    }
}
