import { getContexto } from '@/lib/auth'
import { moduloActivo } from '@/lib/modulos'
import { EmptyState } from '@/components/ui/empty-state'
import { FolderArchive } from 'lucide-react'

export const dynamic = 'force-dynamic'
// Cada documento se lee con una llamada a la IA (≈ 5-20 s)
export const maxDuration = 120

/** «Documentos» es un módulo extra: solo si la empresa lo tiene activo. */
export default async function DocumentosLayout({ children }: { children: React.ReactNode }) {
    const ctx = await getContexto()
    const { data: e } = await ctx.supabase.from('empresas').select('modulos').eq('id', ctx.empresaId).maybeSingle()
    if (!moduloActivo(e?.modulos, 'documentos')) {
        return <EmptyState icon={FolderArchive} title="Módulo extra no activado" description="«Documentos» lee y archiva las facturas, tickets y albaranes de tus proveedores. Es un módulo extra: actívalo en Ajustes → Módulos si lo tienes contratado." actionLabel="Ir a Ajustes" actionHref="/ajustes" />
    }
    return children
}
