'use client'

import { useEffect, useRef, useState } from 'react'
import { Eraser, Loader2, PenLine } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { firmarEnPantalla } from '@/actions/firmados'

/**
 * El cliente firma con el dedo en el móvil o la tableta. Se guarda como PDF
 * (albarán + hoja de conformidad con la firma) y se une al albarán.
 */
export function FirmarPantallaDialog({ albaran, onCerrar, onFirmado }: {
    albaran: { id: string; numero: string; cliente_razon_social?: string | null }
    onCerrar: () => void
    onFirmado?: () => void
}) {
    const lienzo = useRef<HTMLCanvasElement>(null)
    const dibujando = useRef(false)
    const ultimo = useRef<{ x: number; y: number } | null>(null)
    const [trazos, setTrazos] = useState(0)
    const [firmante, setFirmante] = useState('')
    const [dni, setDni] = useState('')
    const [incidencias, setIncidencias] = useState('')
    const [guardando, setGuardando] = useState(false)

    // Ajusta el lienzo a su tamaño real en pantalla (nítido en móviles con DPR 2-3)
    useEffect(() => {
        const c = lienzo.current
        if (!c) return
        const preparar = () => {
            const r = c.getBoundingClientRect()
            if (!r.width) return
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr)
            const g = c.getContext('2d')!
            g.setTransform(dpr, 0, 0, dpr, 0, 0)
            g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0f172a'
            setTrazos(0)
        }
        const t = setTimeout(preparar, 60)
        return () => clearTimeout(t)
    }, [])

    const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const r = e.currentTarget.getBoundingClientRect()
        return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        dibujando.current = true
        ultimo.current = punto(e)
        const g = e.currentTarget.getContext('2d')!
        g.beginPath(); g.arc(ultimo.current.x, ultimo.current.y, 1.1, 0, Math.PI * 2); g.fillStyle = '#0f172a'; g.fill()
    }
    const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!dibujando.current || !ultimo.current) return
        e.preventDefault()
        const p = punto(e)
        const g = e.currentTarget.getContext('2d')!
        g.beginPath(); g.moveTo(ultimo.current.x, ultimo.current.y); g.lineTo(p.x, p.y); g.stroke()
        ultimo.current = p
    }
    const terminar = () => {
        if (dibujando.current) setTrazos(n => n + 1)
        dibujando.current = false; ultimo.current = null
    }
    const borrar = () => {
        const c = lienzo.current
        if (!c) return
        c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
        setTrazos(0)
    }

    const guardar = async () => {
        if (!trazos) { toast.error('Falta la firma del cliente'); return }
        if (firmante.trim().length < 2) { toast.error('Escribe el nombre de quien firma'); return }
        const c = lienzo.current!
        // Fondo blanco para que el PDF se vea igual en papel
        const copia = document.createElement('canvas')
        copia.width = c.width; copia.height = c.height
        const g = copia.getContext('2d')!
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, copia.width, copia.height); g.drawImage(c, 0, 0)
        setGuardando(true)
        const r = await firmarEnPantalla({ albaranId: albaran.id, firmaPngBase64: copia.toDataURL('image/png'), firmante, dni, incidencias })
        setGuardando(false)
        if (!r.success) { toast.error(r.error || 'No se pudo guardar la firma'); return }
        toast.success(`Albarán ${albaran.numero} firmado y guardado en su expediente`)
        onFirmado?.()
        onCerrar()
    }

    return (
        <Dialog open onOpenChange={o => { if (!o && !guardando) onCerrar() }}>
            <DialogContent className="sm:max-w-xl max-h-[95dvh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><PenLine className="h-5 w-5 text-primary" /> Firma del cliente · {albaran.numero}</DialogTitle>
                    <DialogDescription>{albaran.cliente_razon_social || 'Cliente'} firma con el dedo. Se guarda el albarán con la firma en su expediente.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="relative rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-white">
                        <canvas ref={lienzo} data-testid="lienzo-firma" aria-label="Zona para firmar"
                            className="block w-full h-48 sm:h-56 touch-none cursor-crosshair rounded-xl"
                            onPointerDown={empezar} onPointerMove={mover} onPointerUp={terminar} onPointerLeave={terminar} onPointerCancel={terminar} />
                        {!trazos && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">Firme aquí</span>}
                        <Button type="button" variant="ghost" size="sm" className="absolute right-1 top-1 h-7 text-xs text-slate-500" onClick={borrar}><Eraser className="h-3.5 w-3.5 mr-1" /> Borrar</Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1"><Label htmlFor="firmante">Nombre de quien firma *</Label><Input id="firmante" value={firmante} onChange={e => setFirmante(e.target.value)} placeholder="Nombre y apellidos" autoComplete="off" /></div>
                        <div className="space-y-1"><Label htmlFor="dni">DNI (opcional)</Label><Input id="dni" value={dni} onChange={e => setDni(e.target.value)} placeholder="12345678Z" autoComplete="off" /></div>
                    </div>
                    <div className="space-y-1"><Label htmlFor="incidencias">Incidencias u observaciones (opcional)</Label><Textarea id="incidencias" rows={2} value={incidencias} onChange={e => setIncidencias(e.target.value)} placeholder="Falta una pieza, entrega parcial..." /></div>
                    <div className="flex justify-end gap-2 pt-1">
                        <Button variant="outline" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
                        <Button onClick={guardar} disabled={guardando}>{guardando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <PenLine className="h-4 w-4 mr-2" />} Guardar firma</Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
