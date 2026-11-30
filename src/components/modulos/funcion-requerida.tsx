import { Lock } from 'lucide-react'
import { getContexto } from '@/lib/auth'
import { empresaTiene, nombreFuncion } from '@/lib/modulos-servidor'
import { EmptyState } from '@/components/ui/empty-state'

/** Envoltorio de layout: si la empresa no tiene la función en su plan, lo explica en vez de mostrar la pantalla. */
export async function FuncionRequerida({ id, children }: { id: string; children: React.ReactNode }) {
    const ctx = await getContexto()
    if (!(await empresaTiene(ctx, id))) {
        return <EmptyState icon={Lock} title={`${nombreFuncion(id)}: no incluido en tu plan`} description="Esta función forma parte de un plan superior. Se activa en Ajustes → Módulos." actionLabel="Ir a Ajustes" actionHref="/ajustes" />
    }
    return <>{children}</>
}
