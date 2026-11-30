import 'server-only'
import type { Contexto } from '@/lib/auth'
import { assertPermiso } from '@/lib/auth'
import { auditar } from '@/lib/auditoria'
import { comprobarCupoIA, registrarUsoIA } from '@/lib/ai/uso'
import { moduloActivo } from '@/lib/modulos'
import { crearGasto } from '@/lib/gastos/servidor'
import { buscarGastoDuplicado, huellaArchivo, textoDuplicado } from '@/lib/gastos/duplicados'
import { createAdminClient } from '@/lib/supabase/server'
import { urlProtegida } from '@/lib/archivos-servidor'
import { leerDocumentoProveedor } from './ia'
import { avisos, destino, extDe, TIPOS, type Ajustes, type Datos, type Tipo } from './orden'

// Módulo extra «Documentos» (IndunexIA Documentos dentro del ERP, 30-11-2026).
// Cada documento: archivo privado en el almacén de la empresa + una entrada en su índice
// (documentos/<empresa>/archivo/indice.json). Las facturas, tickets y abonos pasan además a Gastos
// (sin revisar), con aviso de repetidos. El listado para la gestoría y el ZIP salen del índice.

const BUCKET = 'documentos'
const TIPOS_MIME = /^(image\/(jpeg|png|webp)|application\/pdf)$/
const MAX_BYTES = 4 * 1024 * 1024
/** Lo que va a Gastos (lo demás solo se archiva). */
export const A_GASTOS: Tipo[] = ['factura', 'ticket', 'abono']

export interface DocArchivo {
    id: string
    creado: string
    origen: 'web' | 'telegram'
    nombre_original: string
    archivo: { ruta: string; tipo: string }
    huella: string
    datos: Datos
    resumen: string
    avisos: string[]
    repetido: string | null
    gasto_id: string | null
    gasto_numero: string | null
    estado: 'revisar' | 'listo'
    carpeta: string[]
    nombre: string
    modelo: string
    ms: number
}

const rutaIndice = (empresaId: string) => `${empresaId}/archivo/indice.json`

export async function exigirModuloDocumentos(ctx: Contexto) {
    assertPermiso(ctx, 'gastos')
    const { data } = await ctx.supabase.from('empresas').select('modulos, nombre, nombre_comercial').eq('id', ctx.empresaId).maybeSingle()
    if (!moduloActivo(data?.modulos, 'documentos')) throw new Error('El módulo extra «Documentos» no está activo en tu empresa (Ajustes → Módulos).')
    return { ajustes: ((data?.modulos as any)?.documentos_ajustes || {}) as Ajustes, empresa: String(data?.nombre_comercial || data?.nombre || 'la empresa') }
}

// Cada documento tiene su ficha propia (archivo/meta/<id>.json): es la fuente de verdad. El índice es un atajo para
// no bajar cien fichas en cada carga; si llega viejo (la caché del almacén), se recompone con la lista de fichas.
const rutaMeta = (empresaId: string, id: string) => `${empresaId}/archivo/meta/${id}.json`

/** Lee un JSON del almacén SIN caché (enlace firmado de un solo uso). */
async function leerJson<T>(ruta: string): Promise<T | null> {
    const { data: u } = await createAdminClient().storage.from(BUCKET).createSignedUrl(ruta, 60)
    if (!u?.signedUrl) return null
    const r = await fetch(`${u.signedUrl}&t=${Date.now()}`, { cache: 'no-store' }).catch(() => null)
    if (!r?.ok) return null
    return (await r.json().catch(() => null)) as T | null
}

async function escribirJson(ruta: string, dato: unknown) {
    const { error } = await createAdminClient().storage.from(BUCKET).upload(ruta, Buffer.from(JSON.stringify(dato)), { contentType: 'application/json', upsert: true, cacheControl: '0' })
    if (error) throw new Error('No se ha podido guardar el archivo de documentos: ' + error.message)
}

export async function leerIndice(empresaId: string): Promise<DocArchivo[]> {
    const admin = createAdminClient().storage.from(BUCKET)
    const [indice, fichas] = await Promise.all([
        leerJson<DocArchivo[]>(rutaIndice(empresaId)).then(l => (Array.isArray(l) ? l : [])),
        admin.list(`${empresaId}/archivo/meta`, { limit: 1000, sortBy: { column: 'name', order: 'asc' } }).then(r => (r.data || []).map(f => f.name.replace(/\.json$/, ''))),
    ])
    const ids = new Set(fichas)
    // Lo que está en el índice y ya no tiene ficha, fuera (se borró); lo que tiene ficha y falta en el índice, se lee
    const vivos = indice.filter(d => ids.has(d.id))
    const faltan = fichas.filter(id => !vivos.some(d => d.id === id))
    const recuperados = (await Promise.all(faltan.map(id => leerJson<DocArchivo>(rutaMeta(empresaId, id))))).filter((d): d is DocArchivo => !!d)
    const lista = [...vivos, ...recuperados].sort((a, b) => b.creado.localeCompare(a.creado))
    if (recuperados.length || vivos.length !== indice.length) await escribirJson(rutaIndice(empresaId), lista).catch(() => { })
    return lista
}

async function guardarIndice(empresaId: string, lista: DocArchivo[], cambiado?: DocArchivo) {
    if (cambiado) await escribirJson(rutaMeta(empresaId, cambiado.id), cambiado)
    await escribirJson(rutaIndice(empresaId), lista)
}

/** Reparte los datos de la lectura (y lo que haya corregido el usuario) en la forma común. */
const normalizar = (d: Partial<Datos>): Datos => ({
    tipo: (d.tipo && d.tipo in TIPOS ? d.tipo : 'otro') as Tipo,
    proveedor: String(d.proveedor || '').trim().slice(0, 160),
    cif: String(d.cif || '').toUpperCase().replace(/\s/g, '').slice(0, 20),
    numero: String(d.numero || '').trim().slice(0, 60),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha || '')) ? String(d.fecha) : '',
    vencimiento: /^\d{4}-\d{2}-\d{2}$/.test(String(d.vencimiento || '')) ? String(d.vencimiento) : '',
    referencia: String(d.referencia || '').trim().slice(0, 80),
    base: d.base == null || d.base === ('' as any) ? null : Number(d.base),
    iva: d.iva == null || d.iva === ('' as any) ? null : Number(d.iva),
    retencion: d.retencion == null || d.retencion === ('' as any) ? null : Number(d.retencion),
    total: d.total == null || d.total === ('' as any) ? null : Number(d.total),
})

/** Lee un documento y lo archiva (web o Telegram). Una llamada a la IA; si el archivo ya estaba, ninguna. */
export async function archivarDocumento(ctx: Contexto, archivo: { datos: Buffer; tipo: string; nombre: string }, origen: 'web' | 'telegram' = 'web'): Promise<{ doc: DocArchivo; nuevo: boolean }> {
    const { ajustes, empresa } = await exigirModuloDocumentos(ctx)
    if (ctx.rol === 'lectura') throw new Error('Tu usuario es de solo lectura.')
    if (!TIPOS_MIME.test(archivo.tipo)) throw new Error(`«${archivo.nombre}»: solo JPG, PNG, WEBP o PDF.`)
    if (archivo.datos.length > MAX_BYTES) throw new Error(`«${archivo.nombre}» pasa de 4 MB: haz la foto con menos resolución o divide el PDF.`)

    const huella = huellaArchivo(archivo.datos)
    const lista = await leerIndice(ctx.empresaId)
    const yaEsta = lista.find((x) => x.huella === huella)
    if (yaEsta) return { doc: yaEsta, nuevo: false } // mismo archivo: no se vuelve a pagar la IA

    const cupo = await comprobarCupoIA(ctx)
    if (!cupo.ok) throw new Error(cupo.mensaje)
    const { lectura, modelo, tokens, ms } = await leerDocumentoProveedor([{ datos: archivo.datos, tipo: archivo.tipo }], empresa)
    registrarUsoIA(ctx, { accion: 'documento_ia', modelo, tokensEntrada: tokens.entrada, tokensSalida: tokens.salida }).catch(() => { })

    const datos = normalizar(lectura)
    const id = crypto.randomUUID()
    const ext = extDe(archivo.tipo)
    const ruta = `${ctx.empresaId}/archivo/${id}.${ext}`
    const up = await createAdminClient().storage.from(BUCKET).upload(ruta, archivo.datos, { contentType: archivo.tipo, upsert: false })
    if (up.error) throw new Error('No se ha podido guardar el archivo: ' + up.error.message)

    const av = lectura.legible === false ? ['No se lee bien: repite la foto con más luz y de frente.', ...avisos(datos)] : avisos(datos)
    let repetido: string | null = null
    let gasto: { id: string; numero: string } | null = null
    if (A_GASTOS.includes(datos.tipo) && datos.total != null) {
        const dup = await buscarGastoDuplicado(ctx, { numero_factura: datos.numero, numero: datos.numero, proveedor: datos.proveedor, proveedor_cif: datos.cif, fecha: datos.fecha, total: datos.total, huella })
        if (dup) repetido = textoDuplicado(dup)
        else if (Math.abs(datos.total) > 0) {
            // Pasa a Gastos sin revisar: el dueño lo confirma con un vistazo (y si algo falla, está el aviso)
            const g = await crearGasto(ctx, {
                fecha: datos.fecha || null, proveedor: datos.proveedor || null, proveedor_cif: datos.cif || null, numero: datos.numero || null,
                concepto: lectura.resumen || TIPOS[datos.tipo].nombre, base_imponible: datos.base, iva_importe: datos.iva, retencion_importe: datos.retencion,
                total: Math.abs(datos.total), archivo_url: urlProtegida(BUCKET, ruta), origen: 'ia', revisado: false,
                ocr_data: { numero: datos.numero, _huella: huella, documento_id: id, tipo_documento: datos.tipo, fuente: 'documentos' },
            }).catch(() => null)
            if (g) gasto = { id: g.id, numero: g.numero }
        }
    }
    const dest = destino(datos, ajustes, ext)
    const doc: DocArchivo = {
        id, creado: new Date().toISOString(), origen, nombre_original: archivo.nombre.slice(0, 120), archivo: { ruta, tipo: archivo.tipo }, huella, datos,
        resumen: lectura.resumen || '', avisos: av, repetido, gasto_id: gasto?.id || null, gasto_numero: gasto?.numero || null,
        estado: av.length || repetido ? 'revisar' : 'listo', carpeta: dest.carpeta, nombre: dest.nombre, modelo, ms,
    }
    // Se relee justo antes de escribir por si otra subida ha entrado mientras se leía este
    const actual = await leerIndice(ctx.empresaId)
    await guardarIndice(ctx.empresaId, [doc, ...actual.filter((x) => x.id !== id)], doc)
    await auditar(ctx, 'documento_archivado', { tipo: 'documento', id, ref: `${TIPOS[datos.tipo].nombre} ${datos.proveedor} ${datos.numero}`.trim() }, { origen, avisos: av.length, repetido: !!repetido, gasto: gasto?.numero || null })
    return { doc, nuevo: true }
}

/** El usuario corrige los datos: se recalculan avisos, carpeta y nombre, y se actualiza su gasto si lo hay. */
export async function corregirDocumento(ctx: Contexto, id: string, cambios: Partial<Datos>): Promise<DocArchivo> {
    const { ajustes } = await exigirModuloDocumentos(ctx)
    if (ctx.rol === 'lectura') throw new Error('Tu usuario es de solo lectura.')
    const lista = await leerIndice(ctx.empresaId)
    const i = lista.findIndex((x) => x.id === id)
    if (i < 0) throw new Error('Ese documento ya no está.')
    const d = lista[i]
    const datos = normalizar({ ...d.datos, ...cambios })
    const av = avisos(datos)
    const dest = destino(datos, ajustes, extDe(d.archivo.tipo))
    let gasto = d.gasto_id ? { id: d.gasto_id, numero: d.gasto_numero || '' } : null
    if (gasto) {
        await ctx.supabase.from('gastos').update({
            fecha: datos.fecha || undefined, proveedor: datos.proveedor || undefined, proveedor_cif: datos.cif, base_imponible: datos.base ?? 0, iva_importe: datos.iva ?? 0,
            retencion_importe: datos.retencion ?? 0, total: datos.total != null ? Math.abs(datos.total) : undefined, importe: datos.total != null ? Math.abs(datos.total) : undefined,
        }).eq('id', gasto.id)
    } else if (A_GASTOS.includes(datos.tipo) && datos.total && !d.repetido) {
        const g = await crearGasto(ctx, {
            fecha: datos.fecha || null, proveedor: datos.proveedor || null, proveedor_cif: datos.cif || null, numero: datos.numero || null, concepto: d.resumen || TIPOS[datos.tipo].nombre,
            base_imponible: datos.base, iva_importe: datos.iva, retencion_importe: datos.retencion, total: Math.abs(datos.total), archivo_url: urlProtegida(BUCKET, d.archivo.ruta),
            origen: 'ia', revisado: false, ocr_data: { numero: datos.numero, _huella: d.huella, documento_id: id, tipo_documento: datos.tipo, fuente: 'documentos' },
        })
        gasto = { id: g.id, numero: g.numero }
    }
    const nuevo: DocArchivo = { ...d, datos, avisos: av, carpeta: dest.carpeta, nombre: dest.nombre, gasto_id: gasto?.id || null, gasto_numero: gasto?.numero || null, estado: av.length || d.repetido ? 'revisar' : 'listo' }
    lista[i] = nuevo
    await guardarIndice(ctx.empresaId, lista, nuevo)
    await auditar(ctx, 'documento_corregido', { tipo: 'documento', id, ref: `${datos.proveedor} ${datos.numero}`.trim() }, { avisos: av.length })
    return nuevo
}

/** Lo da por bueno aunque tenga avisos (p. ej. un ticket sin CIF) o descarta el aviso de repetido. */
export async function marcarListo(ctx: Contexto, id: string) {
    await exigirModuloDocumentos(ctx)
    const lista = await leerIndice(ctx.empresaId)
    const d = lista.find((x) => x.id === id)
    if (!d) throw new Error('Ese documento ya no está.')
    d.estado = 'listo'
    await guardarIndice(ctx.empresaId, lista, d)
}

/** Quita el documento del archivo (y su gasto si aún está sin revisar). */
export async function borrarDocumento(ctx: Contexto, id: string) {
    await exigirModuloDocumentos(ctx)
    if (!['propietario', 'administrador', 'administracion', 'finanzas'].includes(ctx.rol)) throw new Error('Tu usuario no puede borrar documentos.')
    const lista = await leerIndice(ctx.empresaId)
    const d = lista.find((x) => x.id === id)
    if (!d) return
    if (d.gasto_id) await ctx.supabase.from('gastos').delete().eq('id', d.gasto_id).eq('revisado', false)
    await createAdminClient().storage.from(BUCKET).remove([d.archivo.ruta, rutaMeta(ctx.empresaId, id)])
    await guardarIndice(ctx.empresaId, lista.filter((x) => x.id !== id))
    await auditar(ctx, 'documento_borrado', { tipo: 'documento', id, ref: `${d.datos.proveedor} ${d.datos.numero}`.trim() }, {})
}

export const urlDocumento = (d: DocArchivo) => urlProtegida(BUCKET, d.archivo.ruta)
