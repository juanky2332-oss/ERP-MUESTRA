import 'server-only'
import { TIPOS, type Datos, type Tipo } from './orden'

// Módulo extra «Documentos» (motor de IndunexIA Documentos dentro del ERP, 30-11-2026).
// Lee facturas, tickets y albaranes con un modelo con visión BARATO: la IA solo transcribe lo que ve;
// las cuentas (base + IVA = total), el CIF, los repetidos y la carpeta los decide el código.
// Coste: una sola llamada por documento, con la foto ya reducida en el navegador (≤ 1.600 px).
export const MODELO_DOCUMENTOS = process.env.OPENAI_MODEL_DOCUMENTOS || 'gpt-5.4-mini'

export interface LecturaDoc extends Datos {
    legible: boolean
    resumen: string
    forma_pago: string
    lineas: { descripcion: string; cantidad: number | null; importe: number | null }[]
}

const num = { type: ['number', 'null'] }
const obj = (props: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props })

const ESQUEMA = {
    name: 'lectura_documento',
    strict: true,
    schema: obj({
        legible: { type: 'boolean' },
        tipo: { type: 'string', enum: Object.keys(TIPOS) },
        proveedor: { type: 'string' },
        cif: { type: 'string' },
        numero: { type: 'string' },
        fecha: { type: 'string' },
        vencimiento: { type: 'string' },
        referencia: { type: 'string' },
        base: num,
        iva: num,
        retencion: num,
        total: num,
        forma_pago: { type: 'string' },
        resumen: { type: 'string' },
        lineas: { type: 'array', items: obj({ descripcion: { type: 'string' }, cantidad: num, importe: num }) },
    }),
}

const PROMPT = (empresa: string) => `Lees documentos que RECIBE la empresa «${empresa}» (facturas de proveedores, tickets, abonos, albaranes, presupuestos y pedidos) para archivarlos y pasarlos a contabilidad.
Reglas:
- "proveedor" y "cif" son los del EMISOR (quien cobra o entrega), nunca los de «${empresa}», que es el cliente.
- Copia los datos tal y como aparecen. Lo que no se ve: texto vacío o null. No calcules ni inventes importes.
- "tipo": factura (factura completa con CIF de las dos partes), ticket (factura simplificada o tique de compra), abono (rectificativa o importe negativo), albaran (entrega sin importes o con importes pero titulado albarán), presupuesto, pedido u otro.
- Fechas en formato AAAA-MM-DD. Importes en euros con punto decimal. "iva" = cuota total de IVA; "base" = base imponible total; "retencion" = IRPF retenido si lo hay.
- "referencia": número de pedido, obra o albarán que cite el documento.
- "lineas": como mucho 15 líneas, las principales.
- "resumen": una frase con qué es (p. ej. «Factura de material eléctrico de octubre»).
- Si está borroso o cortado, legible=false.`

/** Una llamada por documento. Devuelve la lectura y los tokens para apuntar el coste. */
export async function leerDocumentoProveedor(archivos: { datos: Buffer; tipo: string }[], empresa: string) {
    const key = process.env.OPENAI_API_KEY
    if (!key) throw new Error('Falta OPENAI_API_KEY en el servidor.')
    const adjuntos = archivos.map((a, i) =>
        a.tipo.includes('pdf')
            ? { type: 'file', file: { filename: `doc-${i + 1}.pdf`, file_data: `data:application/pdf;base64,${a.datos.toString('base64')}` } }
            : { type: 'image_url', image_url: { url: `data:${a.tipo};base64,${a.datos.toString('base64')}`, detail: 'high' } },
    )
    const t0 = Date.now()
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
            model: MODELO_DOCUMENTOS,
            reasoning_effort: process.env.OPENAI_ESFUERZO_DOCUMENTOS || 'low',
            max_completion_tokens: 6000,
            response_format: { type: 'json_schema', json_schema: ESQUEMA },
            messages: [
                { role: 'system', content: PROMPT(empresa) },
                { role: 'user', content: [...adjuntos, { type: 'text', text: 'Extrae los datos del documento.' }] },
            ],
        }),
        signal: AbortSignal.timeout(110000),
    })
    const j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } }
    if (!r.ok) throw new Error(`No se ha podido leer el documento (${j.error?.message || r.status}).`)
    const txt = j.choices?.[0]?.message?.content
    if (!txt) throw new Error('No se ha podido leer el documento. Prueba con una foto más nítida.')
    const l = JSON.parse(txt) as LecturaDoc
    l.tipo = (l.tipo in TIPOS ? l.tipo : 'otro') as Tipo
    return { lectura: l, modelo: MODELO_DOCUMENTOS, tokens: { entrada: j.usage?.prompt_tokens || 0, salida: j.usage?.completion_tokens || 0 }, ms: Date.now() - t0 }
}
