'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
    LayoutDashboard,
    FileText,
    Box,
    FileInput,
    Receipt,
    Users,
    Calculator,
    Mail,
    ChevronLeft,
    ChevronRight,
    Settings,
    Truck,
    Package,
    Wallet,
    CalendarDays,
    BarChart3,
    FileSignature,
    Landmark,
    ScanLine,
    FolderArchive,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'
import { useEmpresa } from '@/hooks/use-empresa'
import { MODULOS, moduloActivo, RUTA_FUNCION } from '@/lib/modulos'

interface NavItem {
    href: string
    label: string
    icon: React.ElementType
    badge?: string
}

const navItems: NavItem[] = [
    { href: '/', label: 'Inicio', icon: LayoutDashboard },
    { href: '/contactos', label: 'Clientes', icon: Users },
    { href: '/proveedores', label: 'Proveedores', icon: Truck },
    { href: '/catalogo', label: 'Catálogo', icon: Package },
    { href: '/presupuestos', label: 'Presupuestos', icon: FileText },
    { href: '/albaranes', label: 'Albaranes', icon: Box },
    { href: '/facturas', label: 'Facturas', icon: FileInput },
    { href: '/gastos', label: 'Gastos', icon: Receipt },
    { href: '/cobros', label: 'Cobros y vencimientos', icon: Wallet },
    { href: '/agenda', label: 'Agenda', icon: CalendarDays },
    { href: '/informes', label: 'Informes', icon: BarChart3 },
    { href: '/fiscal', label: 'Fiscal y asesor', icon: Landmark },
]

const secondaryItems: NavItem[] = [
    { href: '/albaranes-firmados', label: 'Albaranes y partes firmados', icon: FileSignature },
    { href: '/emails', label: 'Correos', icon: Mail },
    { href: '/ajustes', label: 'Ajustes', icon: Settings },
]

const ICONOS_MODULO: Record<string, React.ElementType> = { calculadora_mecanizado: Calculator, presupuesto_plano: ScanLine, documentos: FolderArchive }

// 1. EXTRAEMOS LA INTERFAZ AQUÍ ARRIBA
interface SidebarContentProps {
    collapsed: boolean
    pathname: string
    onNavigate?: () => void
}

// 2. EXTRAEMOS EL COMPONENTE SidebarContent PARA QUE ESTÉ FUERA DE Sidebar()
export function SidebarContent({ collapsed, pathname, onNavigate }: SidebarContentProps) {
    const { data: empresa } = useEmpresa()
    const nombre = empresa?.nombre_comercial || empresa?.nombre || 'Empresa X'
    // Módulos opcionales activos para esta empresa (p. ej. calculadora de mecanizado)
    const visible = (i: NavItem) => !RUTA_FUNCION[i.href] || moduloActivo(empresa?.modulos, RUTA_FUNCION[i.href])
    const modulos: NavItem[] = MODULOS.filter(m => moduloActivo(empresa?.modulos, m.id)).map(m => ({ href: m.href, label: m.menu, icon: ICONOS_MODULO[m.id] || Calculator }))
    return (
        <div className="flex flex-col h-full">
            {/* Logo Area (Modernized) */}
            <div className="h-20 flex items-center px-6 shrink-0">
                <Link href="/" onClick={onNavigate} className="flex items-center gap-3 min-w-0">
                    {empresa?.logo_app_url ? (
                        <img src={empresa.logo_app_url} alt={nombre} className="h-10 w-10 rounded-xl object-contain bg-white/95 p-1 shrink-0" />
                    ) : (
                        <div className="h-10 w-10 rounded-xl degradado text-white flex items-center justify-center font-black shrink-0 shadow-[0_6px_18px_-6px_rgba(224,92,255,.7)]">{nombre.slice(0, 1)}</div>
                    )}
                    {!collapsed && (
                        <h1 className="text-[13px] font-black text-white leading-tight tracking-tight uppercase opacity-90 line-clamp-2 animate-in fade-in slide-in-from-left-2 duration-300">
                            {nombre}
                        </h1>
                    )}
                </Link>
            </div>

            {/* Navigation (Linear Style) */}
            <nav className="flex-1 px-4 py-4 space-y-8 overflow-y-auto overflow-x-hidden custom-scrollbar">
                {/* Main Modules */}
                <div className="space-y-1.5">
                    {!collapsed && <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 opacity-70">Gestión</p>}
                    {navItems.filter(visible).map((item) => {
                        const isActive = item.href === '/' ? pathname === '/' : (pathname === item.href || pathname.startsWith(item.href + '/'))
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={collapsed ? item.label : undefined}
                                onClick={onNavigate}
                                className={cn(
                                    cn("flex items-center gap-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 group relative overflow-hidden", collapsed ? "justify-center px-0" : "px-3.5"),
                                    isActive
                                        ? "bg-sidebar-primary/10 text-sidebar-primary-foreground shadow-[0_1px_18px_rgba(210,123,255,0.18)] ring-1 ring-sidebar-primary/20"
                                        : "text-sidebar-foreground hover:text-white hover:bg-white/5"
                                )}
                            >
                                <div className={cn(
                                    "absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                                )} />
                                <item.icon className={cn(
                                    "h-4.5 w-4.5 shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:drop-shadow-[0_0_8px_rgba(255,255,255,0.5)]",
                                    isActive ? "text-sidebar-primary" : "text-sidebar-foreground/70 group-hover:text-white"
                                )} />
                                {!collapsed && <span className="tracking-tight z-10 transition-transform duration-300 group-hover:translate-x-1">{item.label}</span>}
                                {!collapsed && item.badge && !isActive && (
                                    <span className="ml-auto z-10 text-[9px] font-black uppercase tracking-wide bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded-full">
                                        {item.badge}
                                    </span>
                                )}
                                {isActive && !collapsed && (
                                    <div className="absolute right-3 w-1.5 h-1.5 rounded-full bg-sidebar-primary animate-pulse z-10" />
                                )}
                            </Link>
                        )
                    })}
                </div>

                {/* Módulos opcionales */}
                {modulos.length > 0 && (
                    <div className="space-y-1.5">
                        {!collapsed && <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 opacity-70">Módulos extra</p>}
                        {modulos.map((item) => {
                            const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
                            return (
                                <Link key={item.href} href={item.href} title={collapsed ? item.label : undefined} onClick={onNavigate}
                                    className={cn(
                                        cn("flex items-center gap-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-200 group relative", collapsed ? "justify-center px-0" : "px-3.5"),
                                        isActive ? "bg-sidebar-primary/10 text-sidebar-primary-foreground ring-1 ring-sidebar-primary/20" : "text-sidebar-foreground/80 hover:text-white hover:bg-white/5"
                                    )}>
                                    <item.icon className={cn("h-4.5 w-4.5 shrink-0 transition-colors", isActive ? "text-sidebar-primary" : "text-sidebar-foreground/60 group-hover:text-white")} />
                                    {!collapsed && <span className="tracking-tight">{item.label}</span>}
                                </Link>
                            )
                        })}
                    </div>
                )}

                {/* Tools */}
                <div className="space-y-1.5">
                    {!collapsed && <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3 opacity-70">Más</p>}
                    {secondaryItems.filter(visible).map((item) => {
                        const isActive = item.href === '/' ? pathname === '/' : (pathname === item.href || pathname.startsWith(item.href + '/'))
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={collapsed ? item.label : undefined}
                                onClick={onNavigate}
                                className={cn(
                                    cn("flex items-center gap-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-200 group relative", collapsed ? "justify-center px-0" : "px-3.5"),
                                    isActive
                                        ? "bg-sidebar-primary/10 text-sidebar-primary-foreground ring-1 ring-sidebar-primary/20"
                                        : "text-sidebar-foreground/80 hover:text-white hover:bg-white/5"
                                )}
                            >
                                <item.icon className={cn("h-4.5 w-4.5 shrink-0 transition-colors", isActive ? "text-sidebar-primary" : "text-sidebar-foreground/60 group-hover:text-white")} />
                                {!collapsed && <span className="tracking-tight">{item.label}</span>}
                            </Link>
                        )
                    })}
                </div>
            </nav>

            {/* Firma del producto (30-11-2026): la marca de la web y de Instagram */}
            <div className="px-4 py-3 border-t border-sidebar-border">
                <div className={cn('flex items-center gap-2.5', collapsed && 'justify-center')}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/tuerqui/saluda.webp" alt="Tuerqui" width={34} height={34} className="h-8 w-8 object-contain shrink-0" />
                    {!collapsed && (
                        <p className="text-[11px] leading-tight text-sidebar-foreground">
                            <span className="font-bold texto-degradado">IndunexIA Gestión</span><br />de Transforma con IA
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

// 3. DEJAMOS UNA ÚNICA FUNCIÓN Sidebar() FINAL Y LIMPIA
export function Sidebar() {
    const pathname = usePathname()
    const [collapsed, setCollapsed] = useState(false)
    // Tablet o pantalla estrecha: el menú empieza recogido (solo iconos) para dejar sitio. Se recuerda lo que elija cada uno.
    useEffect(() => {
        let guardado: string | null = null
        try { guardado = localStorage.getItem('erp-menu-recogido') } catch { /* sin almacenamiento */ }
        setCollapsed(guardado != null ? guardado === '1' : window.innerWidth < 1180)
    }, [])
    const cambiar = () => setCollapsed(c => { try { localStorage.setItem('erp-menu-recogido', c ? '0' : '1') } catch { /* nada */ } return !c })

    return (
        <aside className={cn(
            "h-screen sticky top-0 bg-sidebar border-r border-sidebar-border flex flex-col transition-all duration-300 z-40 shadow-[1px_0_10px_rgba(0,0,0,0.02)]",
            collapsed ? "w-20" : "w-64"
        )}>
            <SidebarContent collapsed={collapsed} pathname={pathname} />

            <button
                onClick={cambiar}
                aria-label={collapsed ? 'Abrir el menú' : 'Recoger el menú'}
                className="absolute -right-3 top-24 bg-card border border-border rounded-full p-1.5 shadow-xl hover:bg-muted text-muted-foreground hover:text-primary transition-all active:scale-90"
            >
                {collapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
            </button>
        </aside>
    )
}
