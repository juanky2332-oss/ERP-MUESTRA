'use client'

import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { Search, Menu, LogOut, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { AvisoCobros } from '@/components/cobros/aviso-cobros'
import { useEmpresa, useColorEmpresa } from '@/hooks/use-empresa'
import { createClient } from '@/lib/supabase/client'
import { useEffect, useState } from 'react'
import { Sidebar, SidebarContent } from '@/components/layout/sidebar'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav'
import { QuickCreateMenu } from '@/components/layout/quick-create-menu'
import { Paleta, abrirPaleta } from '@/components/layout/paleta'
import { BarraCarga } from '@/components/layout/barra-carga'
import { Campana } from '@/components/layout/campana'
import { BannerPrueba } from '@/components/layout/banner-prueba'

export function AppShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const router = useRouter()
    const { theme, setTheme, resolvedTheme } = useTheme()
    const { data: empresa } = useEmpresa()
    useColorEmpresa(empresa?.color_principal, resolvedTheme === 'dark')
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
    const [mac, setMac] = useState(false)
    const [scroll, setScroll] = useState(false)

    useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) }, [])
    // La cabecera se marca un poco más (sombra) cuando se baja por la página
    useEffect(() => {
        const f = () => setScroll(window.scrollY > 8)
        f()
        window.addEventListener('scroll', f, { passive: true })
        return () => window.removeEventListener('scroll', f)
    }, [])

    const nombre = empresa?.nombre_comercial || empresa?.nombre || 'Empresa X'

    return (
        <div className="flex min-h-screen bg-background">
            <BarraCarga />
            <Paleta />

            {/* Menú lateral (ordenador y tablet en horizontal) */}
            <div className="hidden md:flex">
                <Sidebar />
            </div>

            <div className="flex-1 flex flex-col min-w-0">
                <header className={`h-14 md:h-16 glass sticky top-0 z-30 flex items-center justify-between gap-3 px-3 md:px-8 border-b border-border transition-shadow duration-300 ${scroll ? 'shadow-[0_6px_24px_-12px_rgba(27,16,41,.25)]' : ''}`}>
                    {/* Móvil: menú + nombre de la empresa */}
                    <div className="md:hidden flex items-center gap-2 min-w-0">
                        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                            <SheetTrigger asChild>
                                <Button variant="ghost" size="icon" className="rounded-xl toque" aria-label="Abrir el menú">
                                    <Menu className="h-5 w-5" />
                                </Button>
                            </SheetTrigger>
                            <SheetContent side="left" className="p-0 w-72 bg-sidebar border-none text-white">
                                <SheetTitle className="sr-only">Menú</SheetTitle>
                                <SidebarContent collapsed={false} pathname={pathname} onNavigate={() => setMobileMenuOpen(false)} />
                            </SheetContent>
                        </Sheet>
                        <Link href="/" className="flex items-center gap-2 min-w-0">
                            {empresa?.logo_app_url
                                ? <img src={empresa.logo_app_url} alt="" className="h-7 w-7 rounded-lg object-contain shrink-0" />
                                : <span className="h-7 w-7 rounded-lg degradado text-white text-xs font-black flex items-center justify-center shrink-0">{nombre.charAt(0)}</span>}
                            <span className="font-extrabold text-sm tracking-tight truncate">{nombre}</span>
                        </Link>
                    </div>

                    {/* Ordenador: la búsqueda rápida (abre la ventana de Ctrl+K) */}
                    <button
                        type="button"
                        onClick={abrirPaleta}
                        className="hidden md:flex flex-1 max-w-xl mx-auto items-center gap-3 h-11 pl-4 pr-2 rounded-2xl border border-border bg-muted/60 text-sm text-muted-foreground hover:bg-background hover:border-primary/40 hover:shadow-sm transition-all duration-200 group"
                    >
                        <Search className="h-4 w-4 group-hover:text-primary transition-colors" />
                        <span className="flex-1 text-left font-medium truncate">Busca un cliente, una factura o una pantalla…</span>
                        <kbd className="inline-flex h-6 items-center gap-0.5 rounded-lg border bg-background px-2 text-[11px] font-bold text-muted-foreground">{mac ? '⌘' : 'Ctrl'} K</kbd>
                    </button>

                    <div className="flex items-center gap-0.5 md:gap-2 shrink-0">
                        <Button variant="ghost" size="icon" className="md:hidden rounded-xl text-muted-foreground toque" aria-label="Buscar" onClick={abrirPaleta}>
                            <Search className="h-[18px] w-[18px]" />
                        </Button>

                        <div className="hidden md:block">
                            <QuickCreateMenu />
                        </div>


                        <Button variant="ghost" size="icon" className="rounded-xl text-muted-foreground toque" title="Cambiar tema claro/oscuro" aria-label="Cambiar tema claro/oscuro"
                            onClick={() => setTheme((theme === 'system' ? resolvedTheme : theme) === 'dark' ? 'light' : 'dark')}>
                            <Sun className="h-4 w-4 hidden dark:block" />
                            <Moon className="h-4 w-4 dark:hidden" />
                        </Button>

                        <Campana />

                        <Button
                            variant="ghost"
                            size="sm"
                            className="gap-2 text-muted-foreground hover:text-foreground rounded-xl toque"
                            aria-label="Cerrar sesión"
                            onClick={async () => {
                                const supabase = createClient()
                                await supabase.auth.signOut()
                                router.push('/login')
                                router.refresh()
                            }}
                        >
                            <LogOut className="h-4 w-4" />
                            <span className="hidden lg:inline text-sm font-medium">Cerrar sesión</span>
                        </Button>
                    </div>
                </header>
                <BannerPrueba />

                <main className="flex-1 min-w-0 overflow-x-clip p-4 md:p-8 lg:p-10 pb-28 md:pb-12">
                    <div className="max-w-7xl mx-auto">
                        {children}
                    </div>
                </main>
            </div>

            <MobileBottomNav />
            <AvisoCobros />
        </div>
    )
}
