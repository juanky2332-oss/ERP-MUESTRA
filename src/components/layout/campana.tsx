'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Bell } from 'lucide-react'

/** Campana de cobros con el número de facturas vencidas o que vencen hoy (lo trae el aviso de cobros). */
export function Campana() {
    const [n, setN] = useState(0)
    useEffect(() => {
        setN((window as any).__cobrosPendientes || 0)
        const f = (e: Event) => setN(Number((e as CustomEvent).detail) || 0)
        window.addEventListener('cobros-pendientes', f)
        return () => window.removeEventListener('cobros-pendientes', f)
    }, [])
    return (
        <Link href="/cobros" className="toque relative inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
            title={n ? `${n} factura${n === 1 ? '' : 's'} vencida${n === 1 ? '' : 's'} o que vence${n === 1 ? '' : 'n'} hoy` : 'Cobros y vencimientos'}>
            <Bell className="h-4 w-4" />
            {n > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-[18px] text-center ring-2 ring-background animate-in zoom-in-50 duration-300">
                    {n > 9 ? '9+' : n}
                </span>
            )}
        </Link>
    )
}
