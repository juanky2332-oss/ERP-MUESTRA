import 'server-only'
import { createHash } from 'crypto'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { Contexto } from '@/lib/auth'
import { subirArchivo } from '@/lib/archivos-servidor'
import { pdfDeDocumento } from '@/lib/documentos/servidor'
import { registrarFirmado, type TipoFirmado } from '@/lib/firmados/servidor'

/**
 * Firma del cliente en la pantalla (móvil o tableta) al entregar o al terminar
 * el trabajo. Se genera UN PDF con el albarán tal cual + una hoja de
 * conformidad con la firma, quién firma, cuándo, las incidencias y la huella
 * SHA-256 del albarán firmado. Ese PDF se guarda como cualquier otro documento
 * firmado (mismo expediente, mismo sello FIRMADO, misma auditoría).
 */

const MAX_FIRMA_BYTES = 600_000

export interface DatosFirmaPantalla {
    albaranId: string
    firmaPngBase64: string
    firmante: string
    dni?: string | null
    incidencias?: string | null
    tipo?: TipoFirmado
    lugar?: string | null
}

const txt = (s: string) => (s || '').replace(/[^\x20-\x7E -ÿ]/g, '-')

export async function firmarAlbaranEnPantalla(ctx: Contexto, d: DatosFirmaPantalla) {
    const firmante = (d.firmante || '').trim()
    if (firmante.length < 2) throw new Error('Escribe el nombre de quien firma')
    const base64 = (d.firmaPngBase64 || '').replace(/^data:image\/png;base64,/, '')
    const png = Buffer.from(base64, 'base64')
    if (png.length < 200 || png.subarray(1, 4).toString('latin1') !== 'PNG') throw new Error('La firma está vacía o no es válida')
    if (png.length > MAX_FIRMA_BYTES) throw new Error('La firma es demasiado grande')

    const { data: alb } = await ctx.supabase.from('albaranes').select('*').eq('id', d.albaranId).maybeSingle()
    if (!alb) throw new Error('El albarán no existe')

    const pdfAlbaran = await pdfDeDocumento(alb, 'albaran', ctx)
    const huella = createHash('sha256').update(pdfAlbaran).digest('hex')
    const ahora = new Date()
    const cuando = ahora.toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })

    const salida = await PDFDocument.load(pdfAlbaran)
    const fuente = await salida.embedFont(StandardFonts.Helvetica)
    const negrita = await salida.embedFont(StandardFonts.HelveticaBold)
    const img = await salida.embedPng(png)
    const pag = salida.addPage([595.28, 841.89])
    let y = 780
    const linea = (t: string, opts: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) => {
        pag.drawText(txt(t).slice(0, 100), { x: 50, y, size: opts.size || 11, font: opts.bold ? negrita : fuente, color: opts.color ? rgb(...opts.color) : rgb(0.1, 0.1, 0.12) })
        y -= (opts.size || 11) + 8
    }
    linea('CONFORMIDAD DEL CLIENTE', { size: 18, bold: true }); y -= 6
    linea(`Albarán ${alb.numero} · ${alb.cliente_razon_social || ''}`, { size: 12, bold: true })
    linea(`Fecha del albarán: ${alb.fecha ? new Date(alb.fecha).toLocaleDateString('es-ES') : '-'}`)
    y -= 6
    linea('El abajo firmante declara haber recibido el material o el trabajo descrito en el albarán anterior.')
    y -= 10
    linea(`Firmado por: ${firmante}${d.dni ? ' · DNI ' + d.dni.trim() : ''}`, { bold: true })
    linea(`Fecha y hora: ${cuando} (hora de España)`)
    if (d.lugar) linea(`Lugar: ${d.lugar}`)
    linea(`Registrado por: ${ctx.nombre} en la app`)
    y -= 10
    const incid = (d.incidencias || '').trim()
    if (incid) {
        linea('Incidencias anotadas por el cliente:', { bold: true, color: [0.8, 0.2, 0.1] })
        for (let i = 0; i < incid.length && i < 600; i += 95) linea(incid.slice(i, i + 95))
    } else {
        linea('Sin incidencias.', { color: [0.05, 0.55, 0.3] })
    }
    y -= 10
    const ancho = 300, alto = Math.min(150, ancho * (img.height / img.width))
    pag.drawRectangle({ x: 50, y: y - alto - 10, width: ancho + 20, height: alto + 20, borderColor: rgb(0.75, 0.75, 0.8), borderWidth: 1 })
    pag.drawImage(img, { x: 60, y: y - alto, width: ancho, height: alto })
    y -= alto + 30
    linea('Firma del cliente', { size: 9, color: [0.45, 0.45, 0.5] })
    pag.drawText(txt(`Huella SHA-256 del albarán firmado: ${huella}`), { x: 50, y: 50, size: 7, font: fuente, color: rgb(0.5, 0.5, 0.5) })
    pag.drawText(txt(`Firma capturada en pantalla el ${ahora.toISOString()}`), { x: 50, y: 40, size: 7, font: fuente, color: rgb(0.5, 0.5, 0.5) })
    const final = Buffer.from(await salida.save())

    const sub = await subirArchivo(ctx, 'albaranes-firmados', 'pantalla', final, 'application/pdf', 'pdf')
    return registrarFirmado(ctx, {
        archivo_url: sub.url,
        archivo_nombre: `Albaran_${String(alb.numero).replace(/[^\w.-]+/g, '-')}_firmado.pdf`,
        archivo_tipo: 'application/pdf',
        albaran_id: alb.id,
        origen: 'pantalla',
        datos: {
            tipo: d.tipo || 'albaran',
            numero_documento: alb.numero,
            fecha_documento: ahora.toISOString().slice(0, 10),
            cliente: alb.cliente_razon_social,
            firmado: true,
            firmante_nombre: firmante,
            firmante_dni: d.dni?.trim() || null,
            incidencias: incid || null,
            descripcion: `Firmado en pantalla · huella ${huella.slice(0, 16)}`,
        },
    })
}
