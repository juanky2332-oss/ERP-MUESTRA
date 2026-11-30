// En Chrome real (30-11-2026): la imagen de marca (colores de la web, Tuerqui en el chat y en el acceso) y los módulos
// extra en pantalla: Documentos (subir una factura y un albarán de ejemplo, carpetas, repetidos, listado), el plano y
// los informes con el mejor y el peor mes. Abre cada página «en frío» (carga completa) para comprobar que se activa.
// Arrancar la app en BASE (por defecto http://localhost:3100). Gasta 2 lecturas baratas de Documentos y lo borra todo.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const puppeteer = require('puppeteer-core')
const { createClient } = require('@supabase/supabase-js')
const cookieDe = require('./cookie')
const EMAIL = process.env.TEST_USER_EMAIL
const APP = process.env.BASE || 'http://localhost:3100'
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const CAPTURAS = require('path').join(__dirname, 'capturas')

let ok = 0, fail = 0
const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(`${c ? '✅' : '❌'} ${n}${x ? ' — ' + String(x).slice(0, 180).replace(/\n/g, ' ⏎ ') : ''}`) }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
    const inicio = new Date().toISOString()
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] })
    let empresaId = null
    try {
        const page = await browser.newPage()
        await page.setViewport({ width: 1366, height: 860 })

        // Acceso con la marca (sin sesión)
        await page.goto(APP + '/login', { waitUntil: 'networkidle2' })
        check('Acceso con Tuerqui y la marca', await page.$eval('img[src*="tuerqui/saluda"]', () => true).catch(() => false) && /IndunexIA Gestión/.test(await page.evaluate(() => document.body.innerText)))
        await page.screenshot({ path: `${CAPTURAS}/marca-acceso.png` })

        // Sesión real
        const cookie = await cookieDe(EMAIL)
        await page.setCookie(...cookie.split('; ').map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: APP } }))
        const { data: perfil } = await admin.from('perfiles').select('empresa_id').eq('email', EMAIL).single()
        empresaId = perfil.empresa_id

        // Inicio: color de la marca y Tuerqui en el chat
        await page.goto(APP + '/', { waitUntil: 'networkidle2' })
        const primary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim())
        check('Color principal = morado de la marca', /^#9a1ae6$/i.test(primary), primary)
        check('Tuerqui en el botón del asistente', await page.$('.fixed img[src*="tuerqui"]').then(Boolean))
        check('Firma «IndunexIA Gestión» en el menú', /IndunexIA Gestión/.test(await page.evaluate(() => document.querySelector('aside')?.innerText || '')))
        await page.screenshot({ path: `${CAPTURAS}/marca-inicio.png` })

        // Documentos en frío: se activa, sube factura + albarán, carpetas y gasto
        await page.goto(APP + '/documentos', { waitUntil: 'networkidle2' })
        await esperar(1500)
        const activo = await page.evaluate(() => { const b = [...document.querySelectorAll('main button')].find((x) => /Cómo se archiva/.test(x.innerText)); b?.click(); return !!b })
        await esperar(800)
        check('Documentos se activa al abrirla en frío', activo && /Cómo se archiva cada documento/.test(await page.evaluate(() => document.body.innerText)))
        await page.evaluate(async () => {
            const inp = document.querySelector('input[type=file]')
            const dt = new DataTransfer()
            for (const n of ['factura', 'albaran']) { const b = await fetch('/documentos-ejemplo/' + n + '.svg').then((r) => r.blob()); dt.items.add(new File([b], n + '.svg', { type: 'image/svg+xml' })) }
            inp.files = dt.files
            inp.dispatchEvent(new Event('change', { bubbles: true }))
        })
        await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length >= 2, { timeout: 120000 }).catch(() => null)
        const tabla = await page.evaluate(() => document.querySelector('table')?.innerText || '')
        check('Factura leída y en su carpeta', /Facturas recibidas \/ 2026 \/ 4T/.test(tabla) && /532,40/.test(tabla), tabla)
        check('Albarán archivado aparte', /Albaranes \/ 2026/.test(tabla), tabla)
        check('La factura pasa a Gastos', /Gasto G-/.test(tabla), tabla)
        await page.screenshot({ path: `${CAPTURAS}/documentos.png`, fullPage: true })

        // Plano en frío: se activa (ajustes con el tope mensual)
        await page.goto(APP + '/planos', { waitUntil: 'networkidle2' })
        await page.waitForFunction(() => [...document.querySelectorAll('main button')].some((b) => /Mis precios y ajustes/.test(b.innerText)), { timeout: 20000 }).catch(() => null)
        await page.evaluate(() => [...document.querySelectorAll('main button')].find((b) => /Mis precios y ajustes/.test(b.innerText))?.click())
        await esperar(800)
        check('Plano se activa en frío y enseña el tope de planos al mes', /Planos al mes/.test(await page.evaluate(() => document.body.innerText)))

        // Informes: mejor y peor mes
        await page.goto(APP + '/informes?preset=ultimos_12', { waitUntil: 'networkidle2' })
        const mm = await page.$eval('[data-testid=mejor-peor-mes]', (e) => e.innerText).catch(() => '')
        check('Informes: mejor mes y mes más flojo', /Mejor mes/.test(mm) && /más flojo/.test(mm), mm)

        // Ajustes: módulos extra aparte
        await page.goto(APP + '/ajustes', { waitUntil: 'networkidle2' })
        await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((t) => /Módulos/.test(t.innerText))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
        await esperar(800)
        const aj = await page.evaluate(() => document.body.innerText)
        check('Ajustes: módulos extra (calculadora, plano y Documentos)', /Módulos extra · se contratan aparte/i.test(aj) && /Documentos \(IndunexIA Documentos\)/.test(aj))
    } catch (e) {
        console.error('ERROR EN TEST', e); fail++
    } finally {
        if (empresaId) {
            await admin.from('gastos').delete().eq('empresa_id', empresaId).eq('ocr_data->>fuente', 'documentos').gte('created_at', inicio)
            for (const carpeta of [`${empresaId}/archivo`, `${empresaId}/archivo/meta`]) {
                const { data: fs2 } = await admin.storage.from('documentos').list(carpeta, { limit: 1000 })
                const nuevos = (fs2 || []).filter((f) => f.id && f.name !== 'indice.json' && (f.created_at || '') >= inicio).map((f) => `${carpeta}/${f.name}`)
                if (nuevos.length) await admin.storage.from('documentos').remove(nuevos)
            }
            const { data: f } = await admin.storage.from('documentos').download(`${empresaId}/archivo/indice.json`)
            if (f) await admin.storage.from('documentos').upload(`${empresaId}/archivo/indice.json`, Buffer.from(JSON.stringify(JSON.parse(await f.text()).filter((d) => d.creado < inicio))), { contentType: 'application/json', upsert: true, cacheControl: '0' })
            await admin.from('proveedores').delete().eq('empresa_id', empresaId).gte('created_at', inicio)
        }
        await browser.close()
        console.log(`\n${ok} OK · ${fail} fallos`)
    }
})()
