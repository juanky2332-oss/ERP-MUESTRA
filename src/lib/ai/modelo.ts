// Modelos de IA del ERP (30-11-2026). Por defecto el pequeño de la familia gpt-5.4: lee tickets, facturas y albaranes
// igual de bien que gpt-4o y cuesta en torno a la sexta parte. Se puede cambiar por variable de entorno sin tocar código.
export const MODELO_TEXTO_BARATO = 'gpt-5.4-mini'

/**
 * Parámetros según la familia del modelo.
 * - gpt-5.x / o*: razonan; piden reasoning_effort y max_completion_tokens (no max_tokens).
 *   Con herramientas (el asistente) la API solo los admite con reasoning_effort «none», y entonces sí acepta temperature.
 * - gpt-4o y anteriores: temperature y max_tokens de siempre.
 */
export function opcionesModelo(modelo: string, o: { maxTokens?: number; temperatura?: number; esfuerzo?: 'none' | 'low' | 'medium' } = {}): Record<string, unknown> {
    if (/^(gpt-5|o\d)/.test(modelo)) {
        const esfuerzo = o.esfuerzo || 'low'
        return {
            reasoning_effort: esfuerzo,
            ...(esfuerzo === 'none' && o.temperatura != null ? { temperature: o.temperatura } : {}),
            // el razonamiento también cuenta como salida: margen para que no se quede a medias
            ...(o.maxTokens ? { max_completion_tokens: esfuerzo === 'none' ? o.maxTokens : Math.max(o.maxTokens * 4, 3000) } : {}),
        }
    }
    return { ...(o.temperatura != null ? { temperature: o.temperatura } : {}), ...(o.maxTokens ? { max_tokens: o.maxTokens } : {}) }
}
