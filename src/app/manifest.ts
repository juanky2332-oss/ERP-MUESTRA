import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'IndunexIA Gestión',
        short_name: 'IndunexIA',
        description: 'IndunexIA Gestión, de Transforma con IA',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#120c1c',
        icons: [
            {
                src: '/icon.svg',
                sizes: 'any',
                type: 'image/svg+xml',
            },
            {
                src: '/icon-192.png',
                sizes: '192x192',
                type: 'image/png',
            },
            {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
            },
        ],
    }
}
