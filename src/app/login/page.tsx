'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { safeNext } from '@/lib/safe-redirect'

export default function LoginPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = safeNext(searchParams.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [marca, setMarca] = useState<{ nombre: string; logo: string | null; color: string | null; bienvenida: string | null } | null>(null)

  useEffect(() => {
    fetch('/api/marca').then(r => r.json()).then(m => {
      setMarca(m)
      if (m?.color && /^#[0-9a-f]{6}$/i.test(m.color)) document.documentElement.style.setProperty('--primary', m.color)
    }).catch(() => { })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const supabase = createClient()
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        setError(signInError.message === 'Invalid login credentials'
          ? 'Correo o contraseña incorrectos.'
          : signInError.message)
        setLoading(false)
        return
      }
      router.push(next)
      router.refresh()
    } catch {
      setError('Error inesperado. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#0b0614] relative overflow-hidden">
      {/* Fondo de marca (la noche de la web e Instagram, con el brillo morado) */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(900px_500px_at_10%_-10%,rgba(224,92,255,.35),transparent_60%),radial-gradient(800px_500px_at_110%_10%,rgba(91,60,255,.30),transparent_60%)]" />
      <div className="w-full max-w-md relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/tuerqui/saluda.webp" alt="Tuerqui" width={120} height={120} className="mx-auto -mb-6 h-28 w-28 object-contain tuerqui-flota relative z-10 drop-shadow-[0_12px_24px_rgba(224,92,255,.45)]" />
        <div className="rounded-3xl border border-white/10 bg-white shadow-2xl shadow-black/40 p-8 md:p-10 pt-10">
          <div className="flex flex-col items-center text-center mb-8">
            {marca?.logo ? (
              <img src={marca.logo} alt={marca.nombre} className="h-20 max-w-[220px] object-contain mb-4" />
            ) : (
              <div className="h-12 w-12 rounded-2xl degradado flex items-center justify-center text-white shadow-lg mb-4">
                <span className="text-xl font-black">{(marca?.nombre || 'X').slice(0, 1)}</span>
              </div>
            )}
            <div className="h-6 w-1 bg-primary rounded-full mb-3" />
            <span className="text-[10px] font-extrabold text-primary uppercase tracking-[0.3em]">
              IndunexIA Gestión
            </span>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 mt-2">
              {marca?.nombre || <>Empresa <span className="text-primary">X</span></>}
            </h1>
            <p className="text-slate-500 font-medium text-sm mt-1">
              {marca?.bienvenida || 'Inicia sesión para continuar'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive font-medium">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-xs font-bold uppercase tracking-widest text-slate-500">
                Email
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="tu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className={cn(
                  "h-12 rounded-xl border-slate-200 bg-slate-50/50",
                  "focus:ring-primary/20 focus:border-primary"
                )}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-xs font-bold uppercase tracking-widest text-slate-500">
                Contraseña
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className={cn(
                  "h-12 rounded-xl border-slate-200 bg-slate-50/50",
                  "focus:ring-primary/20 focus:border-primary"
                )}
              />
            </div>
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl font-bold text-base mt-2 degradado text-white hover:brightness-110 shadow-[0_10px_26px_-8px_rgba(161,28,240,.7)]"
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </Button>
          </form>

          <p className="text-center text-[11px] text-slate-400 font-medium mt-6">
            IndunexIA Gestión, de <b className="text-slate-500">Transforma con IA</b>. ¿Sin usuario? Pídeselo al responsable de tu empresa.
          </p>
        </div>
      </div>
    </div>
  )
}
