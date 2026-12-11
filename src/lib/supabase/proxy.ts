import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { leerPrueba, pruebaCaducada } from '@/lib/prueba/reglas'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data } = await supabase.auth.getClaims()
  const user = data?.claims

  const isLoginPage = request.nextUrl.pathname === '/login'
  const isAuthCallback = request.nextUrl.pathname.startsWith('/auth/')
  // Prueba gratis: el alta (/prueba) es pública y la pantalla de fin también.
  const esPaginaPrueba = request.nextUrl.pathname === '/prueba' || request.nextUrl.pathname.startsWith('/prueba/') || request.nextUrl.pathname === '/api/prueba'
  if (esPaginaPrueba) return supabaseResponse

  // Prueba terminada: fuera del ERP (la fecha va en el token y solo la escribe el servidor).
  const prueba = user ? leerPrueba((user as { app_metadata?: unknown }).app_metadata) : null
  if (prueba && pruebaCaducada(prueba)) {
    const url = request.nextUrl.clone()
    url.pathname = '/prueba/terminada'
    url.search = ''
    return NextResponse.redirect(url)
  }

  if (user && isLoginPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return NextResponse.redirect(url)
  }

  if (
    !user &&
    !isLoginPage &&
    !isAuthCallback
  ) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
