'use server'

// Módulo extra «Documentos» (IndunexIA Documentos dentro del ERP). Ver lib/documentos-ia/servidor.ts.
import { revalidatePath } from 'next/cache'
import { getContexto, mensajeError } from '@/lib/auth'
import { archivarDocumento, borrarDocumento, corregirDocumento, exigirModuloDocumentos, leerIndice, marcarListo, urlDocumento, type DocArchivo } from '@/lib/documentos-ia/servidor'
import { CARPETA_DEFECTO, NOMBRE_DEFECTO, type Ajustes, type Datos } from '@/lib/documentos-ia/orden'

export type DocVista = DocArchivo & { url: string }
type R<T> = { success: true; data: T } | { success: false; error: string }

const vista = (d: DocArchivo): DocVista => ({ ...d, url: urlDocumento(d) })

export async function getDocumentosIA(): Promise<R<{ docs: DocVista[]; ajustes: Ajustes }>> {
    try {
        const ctx = await getContexto()
        const { ajustes } = await exigirModuloDocumentos(ctx)
        const docs = (await leerIndice(ctx.empresaId)).map(vista)
        return { success: true, data: { docs, ajustes: { carpeta: ajustes.carpeta || CARPETA_DEFECTO, nombre: ajustes.nombre || NOMBRE_DEFECTO } } }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}

/** Un archivo por llamada: el navegador los manda de uno en uno y enseña el progreso. */
export async function subirDocumentoIA(form: FormData): Promise<R<{ doc: DocVista; nuevo: boolean }>> {
    try {
        const ctx = await getContexto()
        const f = form.get('archivo')
        if (!f || typeof f !== 'object' || !(f as File).size) throw new Error('No ha llegado ningún archivo.')
        const a = f as File
        const r = await archivarDocumento(ctx, { datos: Buffer.from(await a.arrayBuffer()), tipo: a.type, nombre: a.name || 'documento' }, 'web')
        revalidatePath('/documentos')
        if (r.doc.gasto_id) revalidatePath('/gastos')
        return { success: true, data: { doc: vista(r.doc), nuevo: r.nuevo } }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}

export async function corregirDocumentoIA(id: string, cambios: Partial<Datos>): Promise<R<DocVista>> {
    try {
        const ctx = await getContexto()
        const d = await corregirDocumento(ctx, id, cambios)
        revalidatePath('/documentos')
        return { success: true, data: vista(d) }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}

export async function marcarDocumentoListo(id: string): Promise<R<null>> {
    try {
        const ctx = await getContexto()
        await marcarListo(ctx, id)
        revalidatePath('/documentos')
        return { success: true, data: null }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}

export async function borrarDocumentoIA(id: string): Promise<R<null>> {
    try {
        const ctx = await getContexto()
        await borrarDocumento(ctx, id)
        revalidatePath('/documentos')
        revalidatePath('/gastos')
        return { success: true, data: null }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}

/** Plantillas de carpeta y nombre (se guardan en empresas.modulos.documentos_ajustes). */
export async function guardarAjustesDocumentos(aj: Ajustes): Promise<R<null>> {
    try {
        const ctx = await getContexto()
        await exigirModuloDocumentos(ctx)
        if (!['propietario', 'administrador'].includes(ctx.rol)) throw new Error('Solo propietario o administrador cambian cómo se archiva.')
        const { data } = await ctx.supabase.from('empresas').select('modulos').eq('id', ctx.empresaId).single()
        const carpeta = String(aj.carpeta || CARPETA_DEFECTO).slice(0, 120)
        const nombre = String(aj.nombre || NOMBRE_DEFECTO).slice(0, 120)
        const { error } = await ctx.supabase.from('empresas').update({ modulos: { ...(data?.modulos || {}), documentos_ajustes: { carpeta, nombre } } }).eq('id', ctx.empresaId)
        if (error) throw error
        return { success: true, data: null }
    } catch (e) {
        return { success: false, error: mensajeError(e) }
    }
}
