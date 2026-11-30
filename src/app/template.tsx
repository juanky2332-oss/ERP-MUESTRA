/** Cada pantalla entra con un fundido corto (se vuelve a montar al cambiar de ruta). */
export default function Template({ children }: { children: React.ReactNode }) {
    return <div className="pagina-entra">{children}</div>
}
