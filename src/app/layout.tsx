import type { Metadata, Viewport } from 'next'
import { Inter, Poppins } from 'next/font/google'
import './globals.css'
import { AuthLayout } from '@/components/layout/auth-layout'
import { Providers } from '@/components/providers'
import { AvisosGlobales } from '../lib/soporte-avisos-globales'

const inter = Inter({ subsets: ['latin'] })
const poppins = Poppins({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-poppins' })

export const metadata: Metadata = {
  title: 'IndunexIA Gestión · Empresa X',
  description: 'IndunexIA Gestión, de Transforma con IA: presupuestos, albaranes, facturas, cobros y gastos con IA.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Empresa X',
  },
  formatDetection: {
    telephone: false,
  },
}

export const viewport: Viewport = {
  themeColor: '#120c1c',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false, // Prevents zooming for app-like feel
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className={`${inter.className} ${poppins.variable}`}>
        <AvisosGlobales />
        <Providers>
          <AuthLayout>{children}</AuthLayout>
        </Providers>
      </body>
    </html>
  )
}
