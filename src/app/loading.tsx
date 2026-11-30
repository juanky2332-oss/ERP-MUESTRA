/** Mientras llega la pantalla: un esqueleto con la forma de la página (en vez de pantalla en blanco). */
export default function Cargando() {
    return (
        <div className="space-y-6" aria-busy="true" aria-label="Cargando">
            <div className="space-y-2">
                <div className="esqueleto h-3 w-24" />
                <div className="esqueleto h-8 w-64 max-w-full" />
                <div className="esqueleto h-4 w-80 max-w-full" />
            </div>
            <div className="grid gap-3 md:gap-4 grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => <div key={i} className="esqueleto h-28 md:h-36 rounded-2xl" />)}
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 md:p-6 space-y-4">
                {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                        <div className="esqueleto h-10 w-10 rounded-xl shrink-0" />
                        <div className="flex-1 space-y-2"><div className="esqueleto h-3.5 w-1/2" /><div className="esqueleto h-3 w-1/3" /></div>
                        <div className="esqueleto h-4 w-16" />
                    </div>
                ))}
            </div>
        </div>
    )
}
