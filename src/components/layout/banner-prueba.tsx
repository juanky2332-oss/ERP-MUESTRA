'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Download, Rocket, Video, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { leerPrueba, diasRestantes, type Prueba } from '@/lib/prueba/reglas'

/** Avisa al servidor del uso de la prueba (nunca molesta: si falla, se calla). */
function apuntar(datos: Record<string, string>) {
    fetch('/api/prueba/uso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos), keepalive: true }).catch(() => { })
}

function dispositivo() {
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) return 'app'
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'movil' : 'ordenador'
}

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/**
 * Franja de la prueba gratis: días que quedan, «Instalar» (la app en el móvil
 * o el ordenador) y videollamada. Solo la ven los usuarios de prueba.
 */
export function BannerPrueba() {
    const [prueba, setPrueba] = useState<Prueba | null>(null)
    const [instalar, setInstalar] = useState<EventoInstalar | null>(null)
    const [ios, setIos] = useState(false)
    const [ayudaIos, setAyudaIos] = useState(false)
    const [instalada, setInstalada] = useState(false)
    const pathname = usePathname()

    // Control de uso: cada pantalla (una vez cada 10 min por pantalla) y la instalación.
    useEffect(() => {
        if (!prueba || !pathname) return
        const clave = 'uso:' + pathname
        const antes = Number(sessionStorage.getItem(clave) || 0)
        if (Date.now() - antes < 10 * 60_000) return
        sessionStorage.setItem(clave, String(Date.now()))
        const d = dispositivo()
        apuntar({ tipo: 'visita', ruta: pathname, dispositivo: d })
        if (d === 'app' && !prueba.uso?.instalada && !localStorage.getItem('uso:instalada')) {
            localStorage.setItem('uso:instalada', '1')
            apuntar({ tipo: 'instalada', dispositivo: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'movil' : 'ordenador' })
        }
    }, [prueba, pathname])

    useEffect(() => {
        createClient().auth.getUser().then(({ data }) => setPrueba(leerPrueba(data.user?.app_metadata)))
        if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { })
        // Se lee una vez al montar (no se puede saber en el servidor).
        const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
        queueMicrotask(() => { setInstalada(!!standalone); setIos(/iPhone|iPad|iPod/.test(navigator.userAgent)) })
        const f = (e: Event) => { e.preventDefault(); setInstalar(e as EventoInstalar) }
        window.addEventListener('beforeinstallprompt', f)
        const ok = () => {
            setInstalada(true); setInstalar(null)
            if (!localStorage.getItem('uso:instalada')) { localStorage.setItem('uso:instalada', '1'); apuntar({ tipo: 'instalada', dispositivo: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? 'movil' : 'ordenador' }) }
        }
        window.addEventListener('appinstalled', ok)
        return () => { window.removeEventListener('beforeinstallprompt', f); window.removeEventListener('appinstalled', ok) }
    }, [])

    if (!prueba) return null
    const dias = diasRestantes(prueba)
    const videollamada = process.env.NEXT_PUBLIC_URL_VIDEOLLAMADA || 'https://transformaconia.com/contacto/?utm_source=erp&utm_medium=prueba'
    // Pasar de la prueba a usarlo de verdad: contacto con el motivo ya puesto.
    const contratar = process.env.NEXT_PUBLIC_URL_CONTRATAR || 'https://transformaconia.com/contacto/?utm_source=erp&utm_medium=prueba&utm_campaign=contratar&motivo=Quiero%20usar%20IndunexIA%20con%20mis%20datos'

    return (
        <div className="degradado text-white text-xs md:text-sm px-3 md:px-8 py-2 flex items-center gap-2 md:gap-4 flex-wrap">
            <span className="font-bold">🎁 Prueba gratis: {dias === 1 ? 'último día' : `te quedan ${dias} días`}</span>
            <span className="hidden md:inline text-white/80">Los datos de ejemplo se pueden borrar: mete los tuyos.</span>
            <div className="ml-auto flex items-center gap-2">
                {!instalada && (instalar || ios) && (
                    <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 font-bold"
                        onClick={async () => {
                            if (instalar) { await instalar.prompt(); setInstalar(null) } else setAyudaIos(v => !v)
                        }}>
                        <Download className="h-3.5 w-3.5" /> Instalar
                    </button>
                )}
                <a href={videollamada} target="_blank" rel="noopener noreferrer" className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 font-bold">
                    <Video className="h-3.5 w-3.5" /> Videollamada
                </a>
                <a href={contratar} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white text-[#5b1aa8] px-2.5 py-1 font-extrabold shadow-sm hover:brightness-95">
                    <Rocket className="h-3.5 w-3.5" /> <span className="sm:hidden">Contratar</span><span className="hidden sm:inline">Quiero usarlo con mis datos</span>
                </a>
            </div>
            {ayudaIos && (
                <div className="w-full flex items-center gap-2 text-white/90">
                    En el iPhone: pulsa <b>Compartir</b> y luego <b>«Añadir a pantalla de inicio»</b>.
                    <button type="button" aria-label="Cerrar" onClick={() => setAyudaIos(false)}><X className="h-3.5 w-3.5" /></button>
                </div>
            )}
        </div>
    )
}
