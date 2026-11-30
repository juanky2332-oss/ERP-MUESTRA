'use server'

// Reescribir el correo de reclamación en otro tono (30-11-2026, reel «Cobra sin apuros»:
// «¿Lo quieres más cercano, que es buen cliente? Se lo dices con tus palabras… y lo cambia»).
// Modelo barato (una llamada corta) y el usuario siempre revisa antes de enviar.
import OpenAI from 'openai'
import { getContexto, assertPermiso, mensajeError } from '@/lib/auth'
import { comprobarCupoIA, registrarUsoIA } from '@/lib/ai/uso'

const MODELO = process.env.OPENAI_MODEL_TEXTO || 'gpt-4o-mini'

export async function reescribirReclamacion(cuerpo: string, instruccion: string): Promise<{ success: true; cuerpo: string } | { success: false; error: string }> {
    try {
        const ctx = await getContexto()
        assertPermiso(ctx, 'cobros')
        const cupo = await comprobarCupoIA(ctx)
        if (!cupo.ok) throw new Error(cupo.mensaje)
        const texto = String(cuerpo || '').slice(0, 4000)
        const como = String(instruccion || '').slice(0, 300).trim()
        if (!texto.trim() || !como) throw new Error('Falta el texto o cómo lo quieres.')
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
        const r = await openai.chat.completions.create({
            model: MODELO,
            temperature: 0.4,
            max_tokens: 700,
            messages: [
                { role: 'system', content: 'Reescribes correos de reclamación de pago de una empresa española a un cliente. Castellano de España, educado y claro. Mantén EXACTOS el número de factura, los importes, las fechas y los datos de pago; no añadas datos nuevos, ni amenazas, ni firma (se añade sola). Devuelve solo el cuerpo del correo.' },
                { role: 'user', content: `Cómo lo quiero: ${como}\n\nCorreo actual:\n${texto}` },
            ],
        })
        registrarUsoIA(ctx, { accion: 'reescribir_reclamacion', modelo: MODELO, tokensEntrada: r.usage?.prompt_tokens, tokensSalida: r.usage?.completion_tokens }).catch(() => { })
        const nuevo = r.choices[0]?.message?.content?.trim()
        if (!nuevo) throw new Error('No se ha podido reescribir. Prueba otra vez.')
        return { success: true, cuerpo: nuevo }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}
