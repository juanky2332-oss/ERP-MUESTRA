'use client'

// Barra fina de color de marca arriba del todo mientras carga la pantalla siguiente (30-11-2026).
// Empieza al pulsar un enlace interno y termina cuando cambia la ruta. No pide nada al servidor.
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

export function BarraCarga() {
    const pathname = usePathname()
    const [estado, setEstado] = useState<'parada' | 'cargando' | 'fin'>('parada')
    const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        const click = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            const a = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null
            if (!a || a.target === '_blank' || a.hasAttribute('download')) return
            const url = new URL(a.href, location.href)
            if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return
            if (url.pathname === location.pathname && url.search === location.search) return
            setEstado('cargando')
            if (temporizador.current) clearTimeout(temporizador.current)
            temporizador.current = setTimeout(() => setEstado('fin'), 10000) // por si acaso
        }
        document.addEventListener('click', click, true)
        return () => document.removeEventListener('click', click, true)
    }, [])

    useEffect(() => {
        setEstado(e => (e === 'cargando' ? 'fin' : e))
    }, [pathname])

    useEffect(() => {
        if (estado !== 'fin') return
        const t = setTimeout(() => setEstado('parada'), 500)
        return () => clearTimeout(t)
    }, [estado])

    if (estado === 'parada') return null
    return (
        <div aria-hidden className="fixed top-0 inset-x-0 z-[100] h-[3px] pointer-events-none">
            <div key={estado} className={`h-full degradado shadow-[0_0_10px_rgba(176,32,255,.6)] ${estado === 'cargando' ? 'barra-carga' : 'barra-carga-fin'}`} />
        </div>
    )
}
