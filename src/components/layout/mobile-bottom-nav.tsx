'use client'

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, CalendarDays, Wallet, Menu, Plus } from "lucide-react"
import { cn } from "@/lib/utils"
import { QuickCreateMenu } from "@/components/layout/quick-create-menu"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { SidebarContent } from "@/components/layout/sidebar"
import { useState } from "react"

/** Barra inferior fija para móvil: Inicio · Agenda · Crear · Cobros · Más. */
export function MobileBottomNav() {
    const pathname = usePathname()
    const [moreOpen, setMoreOpen] = useState(false)

    const isActive = (href: string) => href === "/" ? pathname === "/" : (pathname === href || pathname.startsWith(href + "/"))
    const item = (href: string, label: string, Icon: any) => {
        const activo = isActive(href)
        return (
            <Link
                href={href}
                aria-current={activo ? 'page' : undefined}
                className={cn(
                    "toque flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-bold transition-colors duration-200",
                    activo ? "text-primary" : "text-muted-foreground"
                )}
            >
                <span className={cn(
                    "flex items-center justify-center h-7 w-12 rounded-full transition-all duration-300 ease-[cubic-bezier(.2,.8,.2,1)]",
                    activo ? "bg-primary/12 scale-100" : "bg-transparent scale-90"
                )}>
                    <Icon className={cn("h-5 w-5 transition-transform duration-300", activo && "-translate-y-px")} strokeWidth={activo ? 2.4 : 2} />
                </span>
                {label}
            </Link>
        )
    }

    return (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card/90 backdrop-blur-xl border-t border-border shadow-[0_-8px_30px_-18px_rgba(27,16,41,.35)] pb-[env(safe-area-inset-bottom)]">
            <div className="grid grid-cols-5 items-center h-16">
                {item("/", "Inicio", LayoutDashboard)}
                {item("/agenda", "Agenda", CalendarDays)}

                <div className="flex items-center justify-center">
                    <QuickCreateMenu
                        trigger={
                            <button aria-label="Crear" className="h-14 w-14 rounded-2xl degradado text-white shadow-lg shadow-primary/40 flex items-center justify-center -translate-y-3 active:scale-90 transition-transform duration-200 ring-4 ring-background">
                                <Plus className="h-6 w-6" />
                            </button>
                        }
                    />
                </div>

                {item("/cobros", "Cobros", Wallet)}

                <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                    <SheetTrigger asChild>
                        <button className="toque flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-bold text-muted-foreground">
                            <span className="flex items-center justify-center h-7 w-12"><Menu className="h-5 w-5" /></span>
                            Más
                        </button>
                    </SheetTrigger>
                    <SheetContent side="left" className="p-0 w-72 bg-sidebar border-none text-white">
                        <SheetTitle className="sr-only">Menú</SheetTitle>
                        <SidebarContent collapsed={false} pathname={pathname} onNavigate={() => setMoreOpen(false)} />
                    </SheetContent>
                </Sheet>
            </div>
        </nav>
    )
}
