import { FuncionRequerida } from '@/components/modulos/funcion-requerida'

export const dynamic = 'force-dynamic'

export default function Layout({ children }: { children: React.ReactNode }) {
    return <FuncionRequerida id="informes">{children}</FuncionRequerida>
}
