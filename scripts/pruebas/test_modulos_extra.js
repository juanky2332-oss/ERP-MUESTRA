// Módulos extra por Telegram (30-11-2026): «Presupuesto desde plano» y «Documentos», contra la app local
// con un Telegram SIMULADO (puerto 3200), igual que test_telegram.js. Arrancar la app así:
//   TELEGRAM_API_BASE=http://localhost:3200 TELEGRAM_BOT_TOKEN=TEST TELEGRAM_WEBHOOK_SECRET=secret-test CRON_SECRET=cron-test npx next start -p 3100
// Gasta IA de verdad: 1 plano (la segunda vez se reutiliza) y 1 documento. Borra todo lo que crea.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const fs = require('fs')
const path = require('path')
const http = require('http')
const { createClient } = require('@supabase/supabase-js')
const EMAIL_PRUEBA = process.env.TEST_USER_EMAIL || (() => { throw new Error('Define TEST_USER_EMAIL en .env.local') })()
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const APP = process.env.BASE || 'http://localhost:3100'
const SECRET = 'secret-test'

const salida = []
const archivos = {}
let msgId = 5000
const mock = http.createServer((req, res) => {
    const body = []
    req.on('data', (c) => body.push(c))
    req.on('end', () => {
        const raw = Buffer.concat(body)
        if (req.url.startsWith('/file/')) {
            const f = Object.values(archivos).find((a) => req.url.endsWith(a.path))
            res.writeHead(f ? 200 : 404); return res.end(f ? f.buffer : '')
        }
        const metodo = req.url.match(/\/bot[^/]+\/(\w+)/)?.[1]
        let json = {}
        try { json = JSON.parse(raw.toString() || '{}') } catch { json = { multipart: true } }
        if (metodo === 'getFile') {
            const a = archivos[json.file_id]
            res.writeHead(200, { 'Content-Type': 'application/json' })
            return res.end(JSON.stringify({ ok: true, result: { file_id: json.file_id, file_path: a.path, file_size: a.buffer.length } }))
        }
        salida.push({ metodo, ...json })
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, result: { message_id: ++msgId } }))
    })
})

let updateId = Math.floor(Date.now() / 1000) * 10 + 7
async function enviarUpdate(update) {
    const desde = salida.length
    const r = await fetch(`${APP}/api/telegram/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET }, body: JSON.stringify({ update_id: ++updateId, ...update }) })
    if (r.status !== 200) console.log('webhook HTTP', r.status)
    return salida.slice(desde).filter((s) => s.metodo !== 'sendChatAction')
}
const CHAT = 999000777
const texto = (t) => enviarUpdate({ message: { message_id: ++msgId, chat: { id: CHAT, type: 'private' }, from: { id: CHAT, first_name: 'Test' }, text: t } })
const foto = (fileId, caption) => enviarUpdate({ message: { message_id: ++msgId, chat: { id: CHAT, type: 'private' }, from: { id: CHAT }, photo: [{ file_id: fileId, width: 1100, height: 800 }], caption } })
const textos = (out) => out.map((o) => o.text || '').join('\n---\n')
const urls = (out) => out.flatMap((o) => (o.reply_markup?.inline_keyboard || []).flat()).map((b) => b.url).filter(Boolean)

let ok = 0, fail = 0
const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(`${c ? '✅' : '❌'} ${n}${x ? ' — ' + String(x).slice(0, 200).replace(/\n/g, ' ⏎ ') : ''}`) }

;(async () => {
    await new Promise((r) => mock.listen(3200, r))
    const inicio = new Date().toISOString()
    let link = null, empresaId = null
    try {
        const { data: perfil } = await admin.from('perfiles').select('user_id, empresa_id').eq('email', EMAIL_PRUEBA).single()
        empresaId = perfil.empresa_id
        const { data: l } = await admin.from('telegram_links').insert({ chat_id: String(CHAT), linked: true, user_id: perfil.user_id, empresa_id: perfil.empresa_id, conversation: [] }).select().single()
        link = l
        archivos.plano = { path: 'fotos/plano-eje.png', buffer: fs.readFileSync(path.join(__dirname, 'archivos/plano-eje.png')) }
        archivos.factura = { path: 'fotos/factura-proveedor.png', buffer: fs.readFileSync(path.join(__dirname, 'archivos/factura-proveedor.png')) }

        // 1. /plano pide el plano y lo deja esperando
        let out = await texto('/plano')
        check('/plano pide el plano', /Mándame el <b>plano/.test(textos(out)), textos(out))
        const { data: est } = await admin.from('telegram_links').select('estado_conversacion').eq('id', link.id).single()
        check('Queda esperando el plano', est.estado_conversacion?.esperando === 'plano')

        // 2. La foto del plano → presupuesto con total y enlace al ERP
        let t0 = Date.now()
        out = await foto('plano', '25 unidades en C45')
        const t1 = Date.now() - t0
        const txt = textos(out)
        check('Plano por Telegram → presupuesto con total', /📐 <b>.+<\/b>\nTotal: <b>[\d.,]+\s€<\/b>/.test(txt), txt)
        check('Trae el botón para abrirlo en el ERP', urls(out).some((u) => /\/planos\/[0-9a-f-]{36}$/.test(u)), urls(out).join(' '))

        // 3. El mismo plano otra vez (con «plano» en el pie) → se reutiliza la lectura (rápido y sin IA)
        t0 = Date.now()
        out = await foto('plano', 'plano 25 unidades en C45')
        const t2 = Date.now() - t0
        const { count: lecturas } = await admin.from('ia_uso').select('id', { count: 'exact', head: true }).eq('accion', 'plano_ia').gte('created_at', inicio)
        check('Mismo plano: no se vuelve a pagar la IA', lecturas === 1 && /Total:/.test(textos(out)), `lecturas=${lecturas} · 1ª ${Math.round(t1 / 1000)} s · 2ª ${Math.round(t2 / 1000)} s`)

        // 4. /documentos explica cómo mandar los papeles de proveedor
        out = await texto('/documentos')
        check('/documentos explica el uso', /proveedor/.test(textos(out)) && urls(out).some((u) => u.endsWith('/documentos')), textos(out))

        // 5. Factura de proveedor con «proveedor» en el pie → leída, comprobada, archivada y pasada a Gastos
        out = await foto('factura', 'proveedor')
        const tf = textos(out)
        check('Factura de proveedor archivada', /🗂 <b>Factura<\/b>/.test(tf) && /📁 Facturas recibidas/.test(tf), tf)
        check('Pasa a Gastos sin revisar', /Pasado a Gastos como G-/.test(tf), tf)
        const { data: fichas } = await admin.storage.from('documentos').list(`${empresaId}/archivo/meta`, { limit: 1000 })
        const { data: u } = await admin.storage.from('documentos').createSignedUrl(`${empresaId}/archivo/indice.json`, 60)
        const indice = u ? await fetch(`${u.signedUrl}&t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()) : []
        check('Tiene su ficha propia', (fichas || []).length >= 1, `${(fichas || []).length} fichas`)
        check('Queda en el índice del archivo', indice.some((d) => d.creado >= inicio && d.origen === 'telegram'), `${indice.length} documentos`)

        // 6. La misma factura otra vez → «ya estaba archivado» (sin IA)
        out = await foto('factura', 'proveedor')
        check('Mismo archivo: ya estaba archivado', /ya estaba archivado/.test(textos(out)), textos(out))
    } catch (e) {
        console.error('ERROR EN TEST', e); fail++
    } finally {
        // Limpieza: planos, documentos (índice y archivos), gastos y proveedores creados en la prueba
        const { data: planos } = await admin.from('planos_presupuestos').select('id, archivos').gte('created_at', inicio)
        for (const p of planos || []) { const r = (p.archivos || []).map((a) => a.ruta); if (r.length) await admin.storage.from('documentos').remove(r); await admin.from('planos_presupuestos').delete().eq('id', p.id) }
        if (empresaId) {
            // gastos, archivos y fichas que ha creado la prueba (aunque el índice no los tenga)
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
        if (link) await admin.from('telegram_links').delete().eq('id', link.id)
        console.log(`\n${ok} OK · ${fail} fallos`)
        mock.close()
    }
})()
