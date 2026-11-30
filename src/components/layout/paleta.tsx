'use client'

// Búsqueda rápida (30-11-2026): Ctrl+K (o «/») en el ordenador y la lupa en el móvil.
// Ir a cualquier pantalla, crear un documento o encontrar un cliente, factura, presupuesto, albarán o gasto.
// No gasta IA: es una búsqueda normal en la base de datos.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Command as CommandPrimitive } from 'cmdk'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
    Search, LayoutDashboard, Users, Truck, Package, FileText, Box, FileInput, Receipt, Wallet, CalendarDays, BarChart3,
    Landmark, FileSignature, Mail, Settings, Calculator, ScanLine, FolderArchive, Plus, Building2, Loader2, CornerDownLeft, History,
} from 'lucide-react'
import { searchGlobal, type SearchResult } from '@/actions/search'
import { useEmpresa } from '@/hooks/use-empresa'
import { MODULOS, moduloActivo, RUTA_FUNCION } from '@/lib/modulos'
import { cn, formatCurrency } from '@/lib/utils'

type Entrada = { id: string; texto: string; extra?: string; icono: React.ElementType; href: string; claves?: string }

const PANTALLAS: Entrada[] = [
    { id: 'p-inicio', texto: 'Inicio', icono: LayoutDashboard, href: '/', claves: 'panel resumen dashboard' },
    { id: 'p-clientes', texto: 'Clientes', icono: Users, href: '/contactos', claves: 'contactos fichas' },
    { id: 'p-proveedores', texto: 'Proveedores', icono: Truck, href: '/proveedores' },
    { id: 'p-catalogo', texto: 'Catálogo', icono: Package, href: '/catalogo', claves: 'productos precios articulos' },
    { id: 'p-presupuestos', texto: 'Presupuestos', icono: FileText, href: '/presupuestos', claves: 'ofertas' },
    { id: 'p-albaranes', texto: 'Albaranes', icono: Box, href: '/albaranes', claves: 'entregas' },
    { id: 'p-facturas', texto: 'Facturas', icono: FileInput, href: '/facturas' },
    { id: 'p-gastos', texto: 'Gastos', icono: Receipt, href: '/gastos', claves: 'tickets compras' },
    { id: 'p-cobros', texto: 'Cobros y vencimientos', icono: Wallet, href: '/cobros', claves: 'impagos deben vencidas reclamar' },
    { id: 'p-agenda', texto: 'Agenda', icono: CalendarDays, href: '/agenda', claves: 'citas calendario eventos' },
    { id: 'p-informes', texto: 'Informes', icono: BarChart3, href: '/informes', claves: 'graficas ventas beneficio' },
    { id: 'p-fiscal', texto: 'Fiscal y asesor', icono: Landmark, href: '/fiscal', claves: 'impuestos iva hacienda gestoria trimestre' },
    { id: 'p-firmados', texto: 'Albaranes y partes firmados', icono: FileSignature, href: '/albaranes-firmados', claves: 'firma' },
    { id: 'p-correos', texto: 'Correos', icono: Mail, href: '/emails', claves: 'emails' },
    { id: 'p-ajustes', texto: 'Ajustes', icono: Settings, href: '/ajustes', claves: 'configuracion empresa logo telegram usuarios' },
]
const ICONO_MODULO: Record<string, React.ElementType> = { calculadora_mecanizado: Calculator, presupuesto_plano: ScanLine, documentos: FolderArchive }

const CREAR: Entrada[] = [
    { id: 'c-factura', texto: 'Nueva factura', icono: FileInput, href: '/facturas/new' },
    { id: 'c-presupuesto', texto: 'Nuevo presupuesto', icono: FileText, href: '/presupuestos/new' },
    { id: 'c-albaran', texto: 'Nuevo albarán', icono: Box, href: '/albaranes/new' },
    { id: 'c-gasto', texto: 'Registrar gasto', icono: Receipt, href: '/gastos/new', claves: 'ticket' },
    { id: 'c-cliente', texto: 'Nuevo cliente', icono: Users, href: '/contactos?nuevo=1' },
    { id: 'c-evento', texto: 'Nuevo evento en la agenda', icono: CalendarDays, href: '/agenda?nuevo=1', claves: 'cita' },
]

const TIPO: Record<SearchResult['type'] | 'cliente', { etiqueta: string; icono: React.ElementType; color: string }> = {
    factura: { etiqueta: 'Factura', icono: FileInput, color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
    presupuesto: { etiqueta: 'Presupuesto', icono: FileText, color: 'bg-primary/10 text-primary' },
    albaran: { etiqueta: 'Albarán', icono: Box, color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
    albaran_firmado: { etiqueta: 'Firmado', icono: FileSignature, color: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
    gasto: { etiqueta: 'Gasto', icono: Receipt, color: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
    cliente: { etiqueta: 'Cliente', icono: Building2, color: 'bg-violet-500/10 text-violet-600 dark:text-violet-400' },
}

const normal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const RECIENTES = 'erp-paleta-recientes'
function leerRecientes(): Entrada[] { try { return JSON.parse(localStorage.getItem(RECIENTES) || '[]').slice(0, 5) } catch { return [] } }

/** Abre la búsqueda rápida desde cualquier botón */
export function abrirPaleta() { window.dispatchEvent(new Event('abrir-paleta')) }

export function Paleta() {
    const router = useRouter()
    const { data: empresa } = useEmpresa()
    const [abierta, setAbierta] = useState(false)
    const [q, setQ] = useState('')
    const [resultados, setResultados] = useState<SearchResult[]>([])
    const [buscando, setBuscando] = useState(false)
    const [recientes, setRecientes] = useState<Entrada[]>([])
    const turno = useRef(0)

    // Atajos: Ctrl/Cmd+K siempre; «/» si no se está escribiendo en otro campo
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => {
            const escribiendo = /input|textarea|select/i.test((e.target as HTMLElement)?.tagName || '') || (e.target as HTMLElement)?.isContentEditable
            if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setAbierta(a => !a) }
            else if (e.key === '/' && !escribiendo && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setAbierta(true) }
        }
        const abrir = () => setAbierta(true)
        window.addEventListener('keydown', tecla)
        window.addEventListener('abrir-paleta', abrir)
        return () => { window.removeEventListener('keydown', tecla); window.removeEventListener('abrir-paleta', abrir) }
    }, [])

    useEffect(() => { if (abierta) setRecientes(leerRecientes()); else { setQ(''); setResultados([]) } }, [abierta])

    // Búsqueda en la base de datos (espera 250 ms a que se deje de escribir)
    useEffect(() => {
        const texto = q.trim()
        if (texto.length < 2) { setResultados([]); setBuscando(false); return }
        setBuscando(true)
        const mio = ++turno.current
        const t = setTimeout(async () => {
            try { const r = await searchGlobal(texto); if (mio === turno.current) setResultados(r) }
            catch { if (mio === turno.current) setResultados([]) }
            finally { if (mio === turno.current) setBuscando(false) }
        }, 250)
        return () => clearTimeout(t)
    }, [q])

    const pantallas = useMemo(() => {
        const visibles = PANTALLAS.filter(p => !RUTA_FUNCION[p.href] || moduloActivo(empresa?.modulos, RUTA_FUNCION[p.href]))
        const extras = MODULOS.filter(m => moduloActivo(empresa?.modulos, m.id)).map(m => ({ id: 'm-' + m.id, texto: m.menu, icono: ICONO_MODULO[m.id] || Calculator, href: m.href, claves: 'modulo extra' }))
        return [...visibles, ...extras]
    }, [empresa?.modulos])

    const filtra = (lista: Entrada[]) => {
        const t = normal(q.trim())
        if (!t) return lista
        return lista.filter(e => normal(`${e.texto} ${e.claves || ''}`).includes(t))
    }
    const irA = filtra(pantallas)
    const crear = filtra(CREAR)

    const ir = (e: Entrada, guardar = false) => {
        if (guardar) {
            const nuevos = [{ ...e, icono: undefined as any }, ...leerRecientes().filter(r => r.href !== e.href)].slice(0, 5)
            try { localStorage.setItem(RECIENTES, JSON.stringify(nuevos)) } catch { /* sin almacenamiento: no pasa nada */ }
        }
        setAbierta(false)
        router.push(e.href)
    }

    const fila = 'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm cursor-pointer select-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[selected=true]:bg-accent transition-colors'
    const icono = 'h-8 w-8 shrink-0 rounded-lg flex items-center justify-center bg-muted text-muted-foreground'

    return (
        <Dialog open={abierta} onOpenChange={setAbierta}>
            <DialogContent showCloseButton={false} className="p-0 gap-0 overflow-hidden sm:max-w-xl top-[12%] translate-y-0 sm:top-[14%] rounded-2xl border-border/70 shadow-2xl">
                <DialogTitle className="sr-only">Búsqueda rápida</DialogTitle>
                <DialogDescription className="sr-only">Ir a una pantalla, crear un documento o buscar clientes y documentos</DialogDescription>
                <CommandPrimitive shouldFilter={false} loop className="flex flex-col">
                    <div className="flex items-center gap-3 border-b px-4">
                        {buscando ? <Loader2 className="h-5 w-5 text-primary animate-spin shrink-0" /> : <Search className="h-5 w-5 text-muted-foreground shrink-0" />}
                        <CommandPrimitive.Input
                            value={q}
                            onValueChange={setQ}
                            autoFocus
                            placeholder="Busca un cliente, una factura o una pantalla…"
                            className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
                        />
                        <kbd className="hidden sm:inline-flex h-6 items-center rounded-md border bg-muted px-1.5 text-[10px] font-bold text-muted-foreground">ESC</kbd>
                    </div>
                    <CommandPrimitive.List className="max-h-[min(60vh,440px)] overflow-y-auto overscroll-contain p-2 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-extrabold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground">
                        {q.trim().length >= 2 && !buscando && resultados.length === 0 && irA.length === 0 && crear.length === 0 && (
                            <div className="py-10 text-center">
                                <p className="text-sm font-bold">Nada con «{q.trim()}»</p>
                                <p className="text-xs text-muted-foreground mt-1">Prueba con el número del documento, el nombre o el NIF del cliente.</p>
                            </div>
                        )}

                        {resultados.length > 0 && (
                            <CommandPrimitive.Group heading="Encontrado">
                                {resultados.map(r => {
                                    const t = TIPO[r.type as keyof typeof TIPO] || TIPO.factura
                                    const Icono = t.icono
                                    return (
                                        <CommandPrimitive.Item key={`${r.type}-${r.id}`} value={`${r.type}-${r.id}`} className={fila}
                                            onSelect={() => ir({ id: `${r.type}-${r.id}`, texto: r.numero || r.client, extra: t.etiqueta, icono: Icono, href: r.url }, true)}>
                                            <span className={cn(icono, t.color)}><Icono className="h-4 w-4" /></span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block font-bold truncate">{r.type === ('cliente' as any) ? r.client : r.numero}</span>
                                                <span className="block text-xs text-muted-foreground truncate">{t.etiqueta}{r.type === ('cliente' as any) ? (r.reference ? ` · ${r.reference}` : '') : ` · ${r.client || ''}`}</span>
                                            </span>
                                            {r.type !== ('cliente' as any) && <span className="text-sm font-bold tabular-nums shrink-0">{formatCurrency(Number(r.total) || 0)}</span>}
                                        </CommandPrimitive.Item>
                                    )
                                })}
                            </CommandPrimitive.Group>
                        )}

                        {!q.trim() && recientes.length > 0 && (
                            <CommandPrimitive.Group heading="Abierto hace poco">
                                {recientes.map(r => (
                                    <CommandPrimitive.Item key={'r-' + r.id} value={'r-' + r.id} className={fila} onSelect={() => ir({ ...r, icono: History }, true)}>
                                        <span className={icono}><History className="h-4 w-4" /></span>
                                        <span className="flex-1 truncate font-semibold">{r.texto}</span>
                                        {r.extra && <span className="text-xs text-muted-foreground">{r.extra}</span>}
                                    </CommandPrimitive.Item>
                                ))}
                            </CommandPrimitive.Group>
                        )}

                        {crear.length > 0 && (
                            <CommandPrimitive.Group heading="Crear">
                                {crear.map(e => (
                                    <CommandPrimitive.Item key={e.id} value={e.id} className={fila} onSelect={() => ir(e)}>
                                        <span className={cn(icono, 'bg-primary/10 text-primary')}><Plus className="h-4 w-4" /></span>
                                        <span className="flex-1 font-semibold">{e.texto}</span>
                                    </CommandPrimitive.Item>
                                ))}
                            </CommandPrimitive.Group>
                        )}

                        {irA.length > 0 && (
                            <CommandPrimitive.Group heading="Ir a">
                                {irA.map(e => {
                                    const Icono = e.icono
                                    return (
                                        <CommandPrimitive.Item key={e.id} value={e.id} className={fila} onSelect={() => ir(e)}>
                                            <span className={icono}><Icono className="h-4 w-4" /></span>
                                            <span className="flex-1 font-semibold">{e.texto}</span>
                                        </CommandPrimitive.Item>
                                    )
                                })}
                            </CommandPrimitive.Group>
                        )}
                    </CommandPrimitive.List>
                    <div className="hidden sm:flex items-center justify-between border-t px-4 py-2 text-[11px] text-muted-foreground bg-muted/40">
                        <span className="flex items-center gap-1.5"><CornerDownLeft className="h-3 w-3" /> abrir · ↑↓ moverse</span>
                        <span>Ctrl + K para abrir desde cualquier pantalla</span>
                    </div>
                </CommandPrimitive>
            </DialogContent>
        </Dialog>
    )
}
