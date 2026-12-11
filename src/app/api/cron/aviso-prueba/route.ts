// TEMPORAL (11-12-2026): comprueba que el aviso de altas llega por Telegram. Solo con la clave. Se borra después.
import { NextResponse } from 'next/server'
import { enviar } from '@/lib/telegram/api'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
    const clave = process.env.CORREO_PRUEBA_CLAVE
    if (!clave || req.headers.get('x-clave') !== clave) return NextResponse.json({ ok: false }, { status: 404 })
    const chat = process.env.PRUEBAS_AVISO_CHAT_ID
    if (!chat) return NextResponse.json({ ok: false, error: 'sin chat' })
    const r = await enviar(chat, '✅ <b>Prueba del aviso</b>\nA partir de ahora te llega aquí un mensaje cada vez que alguien se apunte a la prueba gratis de 14 días.')
    return NextResponse.json({ ok: true, r })
}
