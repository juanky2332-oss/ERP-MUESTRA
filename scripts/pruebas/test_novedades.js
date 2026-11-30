// Novedades 08/11/2026: firma del cliente en pantalla, calculadora de costes de
// cualquier trabajo, exportar todos los datos, planes Básico/Profesional/Pro y
// nombre del asistente. En Chrome real contra BASE. Deja la demo como estaba.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const puppeteer = require('puppeteer-core')
const { createClient } = require('@supabase/supabase-js')
const { unzipSync, strFromU8 } = require('fflate')
const cookieDe = require('./cookie')
const APP = process.env.BASE || 'http://localhost:3100'
const EMAIL = process.env.TEST_USER_EMAIL
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const esperar = ms => new Promise(r => setTimeout(r, ms))
let ok = 0, fallos = 0
const check = (t, c, extra = '') => { if (c) { ok++; console.log('✅', t, extra) } else { fallos++; console.log('❌', t, extra) } }

;(async () => {
    const { data: u } = await admin.auth.admin.listUsers({ perPage: 200 })
    const yo = u.users.find(x => x.email === EMAIL)
    const { data: perfil } = await admin.from('perfiles').select('empresa_id').eq('user_id', yo.id).single()
    const empresaId = perfil.empresa_id
    const { data: empAntes } = await admin.from('empresas').select('modulos, asistente_nombre').eq('id', empresaId).single()
    const limpiar = { firmados: [], calculos: [], archivos: [], gastos: [] }

    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] })
    const cookie = await cookieDe(EMAIL)
    const host = new URL(APP).hostname
    await browser.setCookie(...cookie.split('; ').map(c => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), domain: host, path: '/' } }))
    const page = await browser.newPage()
    await page.setViewport({ width: 1366, height: 900 })
    const errores = []
    page.on('pageerror', e => errores.push(e.message))
    let aceptarDialogo = false, ultimoDialogo = ''
    page.on('dialog', d => { ultimoDialogo = d.message(); aceptarDialogo ? d.accept() : d.dismiss() })
    const texto = () => page.evaluate(() => document.body.innerText)
    const cerrarAvisos = async () => { await page.keyboard.press('Escape'); await esperar(300) }

    try {
        // ───────── 1. Firma del cliente en pantalla ─────────
        const { data: alb } = await admin.from('albaranes').select('id, numero, factura_id').eq('empresa_id', empresaId).order('fecha', { ascending: false }).limit(1).single()
        await page.goto(APP + '/albaranes', { waitUntil: 'networkidle2' }); await esperar(1500); await cerrarAvisos()
        check('Albaranes: botón «Firmar en pantalla»', !!(await page.$(`button[aria-label="Firmar en pantalla"]`)))
        // Firmar un albarán que todavía no esté firmado
        const numeroFila = await page.evaluate(() => {
            const b = [...document.querySelectorAll('button[aria-label="Firmar en pantalla"]')].find(x => !/FIRMADO/.test(x.closest('tr')?.innerText || ''))
            if (!b) return null
            b.setAttribute('data-t', 'firmar'); return b.closest('tr')?.innerText.match(/ALB-[\w-]+/)?.[0] || null
        })
        await page.evaluate(() => document.querySelector('[data-t="firmar"]').click()); await page.waitForSelector('[data-testid="lienzo-firma"]', { timeout: 8000 }).catch(() => { }); await esperar(400)
        const lienzo = await page.$('[data-testid="lienzo-firma"]')
        check('Se abre el lienzo de firma', !!lienzo)
        // Guardar sin firma → avisa
        await page.type('#firmante', 'Prueba Automática')
        await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find(b => /Guardar firma/.test(b.innerText)).click())
        await esperar(700)
        check('Sin firma no deja guardar', /Falta la firma/.test(await texto()))
        const box = await lienzo.boundingBox()
        await page.mouse.move(box.x + 30, box.y + 120); await page.mouse.down()
        for (let i = 0; i < 30; i++) await page.mouse.move(box.x + 30 + i * 12, box.y + 120 - Math.sin(i / 3) * 50, { steps: 2 })
        await page.mouse.up()
        await page.type('#dni', '12345678Z')
        await page.type('#incidencias', 'Entrega parcial de prueba')
        await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find(b => /Guardar firma/.test(b.innerText)).click())
        await page.waitForFunction(() => /firmado y guardado/.test(document.body.innerText), { timeout: 60000 }).catch(() => { })
        check('Toast «firmado y guardado en su expediente»', /firmado y guardado/.test(await texto()))
        const { data: firm } = await admin.from('albaranes_firmados').select('*').eq('empresa_id', empresaId).eq('origen', 'pantalla').order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (firm) limpiar.firmados.push(firm)
        check('Queda registrado: origen pantalla, firmante, DNI e incidencias', firm && firm.firmante_nombre === 'Prueba Automática' && firm.firmante_dni === '12345678Z' && firm.con_incidencias && firm.firmado === true, firm ? `${firm.numero_documento}` : '')
        check('Unido al albarán de esa fila', firm && (!numeroFila || firm.numero_documento === numeroFila), `${numeroFila} → ${firm?.numero_documento}`)
        const { data: albF } = await admin.from('albaranes').select('firmado_at, firmado_por').eq('id', firm?.albaran_id).maybeSingle()
        check('Albarán marcado como FIRMADO por esa persona', albF?.firmado_at && albF.firmado_por === 'Prueba Automática')
        // PDF guardado: albarán + hoja de conformidad
        const r = firm ? await page.evaluate(async u => { const x = await fetch(u); const b = new Uint8Array(await x.arrayBuffer()); return { st: x.status, ct: x.headers.get('content-type'), n: b.length, ini: String.fromCharCode(...b.slice(0, 5)) } }, firm.archivo_url) : null
        check('PDF firmado descargable y privado de la empresa', r && r.st === 200 && r.ini === '%PDF-', JSON.stringify(r))
        const anon = await fetch(APP + (firm?.archivo_url || '/api/archivos/x/y'), { redirect: 'manual' })
        check('Sin sesión no se puede descargar', anon.status !== 200, `HTTP ${anon.status}`)
        await page.goto(APP + '/albaranes-firmados', { waitUntil: 'networkidle2' }); await esperar(1500)
        check('Aparece en «Albaranes y partes firmados» con la marca «Firmado en pantalla»', /Firmado en pantalla/.test(await texto()))
        const auditoria = await admin.from('auditoria').select('accion').eq('empresa_id', empresaId).eq('entidad_id', firm?.id).limit(5)
        check('Trazabilidad: queda en la auditoría', (auditoria.data || []).some(a => a.accion === 'documento_firmado_registrado'))

        // ───────── 2. Calculadora de costes de un trabajo ─────────
        await page.goto(APP + '/calculadora', { waitUntil: 'networkidle2' }); await esperar(2000); await cerrarAvisos()
        const t2 = await texto()
        check('Calculadora se llama «Calculadora de costes» y abre en «Coste de un trabajo»', /Calculadora de costes/.test(t2) && /Qué vas a hacer/.test(t2))
        // Nombre, material 2×40, horas oficial 3 h a la tarifa por defecto, margen 25
        const setVal = async (sel, v) => { await page.click(sel); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace'); await page.type(sel, v) }
        await page.evaluate(() => { const i = [...document.querySelectorAll('input')].find(x => x.placeholder?.startsWith('Reparación de bomba')); i.setAttribute('data-t', 'nombre') })
        await setVal('[data-t="nombre"]', 'Prueba trabajo automática')
        await page.evaluate(() => { const i = [...document.querySelectorAll('input')].find(x => x.placeholder === 'Kit de juntas'); i.setAttribute('data-t', 'mat'); const fila = i.closest('.grid'); const nums = fila.querySelectorAll('input'); nums[1].setAttribute('data-t', 'matc'); nums[2].setAttribute('data-t', 'matp') })
        await setVal('[data-t="mat"]', 'Kit juntas'); await setVal('[data-t="matc"]', '2'); await setVal('[data-t="matp"]', '40')
        await page.evaluate(() => { const h = [...document.querySelectorAll('h2')].find(x => /Horas de taller/.test(x.innerText)).closest('section'); const ins = h.querySelectorAll('.grid input'); ins[1].setAttribute('data-t', 'h'); ins[2].setAttribute('data-t', 'ht') })
        await setVal('[data-t="h"]', '2,5'); await setVal('[data-t="ht"]', '48')
        await setVal('[data-testid="margen-trabajo"]', '25')
        await esperar(400)
        const precio = await page.$eval('[data-testid="precio-trabajo"]', e => e.innerText)
        check('Precio con decimales con coma = (2×40 + 2,5×48) × 1,25 = 250,00 €', /250,00/.test(precio), precio)
        const desc = await page.evaluate(() => [...document.querySelectorAll('textarea')].map(t => t.value).find(v => /Prueba trabajo/.test(v)) || '')
        check('Texto del presupuesto sin costes ni margen', /Kit juntas/.test(desc) && !/40|€/.test(desc), desc.replace(/\n/g, ' | '))
        await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Guardar').click())
        await esperar(2500)
        const { data: calc } = await admin.from('calculos_piezas').select('*').eq('empresa_id', empresaId).eq('nombre', 'Prueba trabajo automática').order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (calc) limpiar.calculos.push(calc.id)
        check('Guardado en el historial (modo trabajo, 250 €)', calc && calc.entrada?.modo === 'trabajo' && Number(calc.precio_unidad) === 250)
        // Cargar desde el historial vuelve a la pestaña del trabajo
        await page.goto(APP + '/calculadora', { waitUntil: 'networkidle2' }); await esperar(1500); await cerrarAvisos()
        await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].find(t => /Historial/.test(t.innerText)).dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
        await esperar(300)
        await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].find(t => /Historial/.test(t.innerText)).click())
        await esperar(600)
        await page.evaluate(() => { const fila = [...document.querySelectorAll('p')].find(p => p.innerText === 'Prueba trabajo automática')?.closest('div.p-3'); fila?.querySelector('button')?.click() })
        await esperar(800)
        const p2 = await page.$eval('[data-testid="precio-trabajo"]', e => e.innerText).catch(() => '')
        check('«Cargar» del historial recupera el trabajo', /250,00/.test(p2), p2)
        // La pestaña de pieza mecanizada sigue funcionando
        await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].find(t => /Pieza mecanizada/.test(t.innerText)).setAttribute('data-t', 'pieza'))
        await page.click('[data-t="pieza"]'); await esperar(1200)
        const tp = await texto(); check('Pestaña «Pieza mecanizada» intacta (peso y mercado)', /precio por pieza/i.test(tp) && /Nombre de la pieza/i.test(tp))

        // ───────── 3. Exportar todos los datos ─────────
        const zipR = await page.evaluate(async () => { const x = await fetch('/api/exportar'); const b = new Uint8Array(await x.arrayBuffer()); return { st: x.status, cd: x.headers.get('content-disposition'), b: Array.from(b) } })
        check('Exportar: descarga un ZIP', zipR.st === 200 && /\.zip/.test(zipR.cd || ''), zipR.cd)
        let archivos = {}
        try { archivos = unzipSync(new Uint8Array(zipR.b)) } catch { }
        const nombres = Object.keys(archivos)
        check('ZIP con clientes, facturas, gastos, cobros, firmados, auditoría y copia JSON', ['clientes.csv', 'facturas.csv', 'gastos.csv', 'cobros.csv', 'albaranes_y_partes_firmados.csv', 'auditoria.csv', 'copia_completa.json', 'LEEME.txt'].every(n => nombres.includes(n)), nombres.join(', '))
        const clientesCsv = archivos['clientes.csv'] ? strFromU8(archivos['clientes.csv']) : ''
        const { count: nClientes } = await admin.from('contactos').select('id', { count: 'exact', head: true }).eq('empresa_id', empresaId)
        check('clientes.csv cuadra con la base de datos', clientesCsv.split('\r\n').filter(Boolean).length - 1 === nClientes, `${nClientes} clientes`)
        const json = archivos['copia_completa.json'] ? JSON.parse(strFromU8(archivos['copia_completa.json'])) : null
        check('Solo datos de SU empresa', json && json.datos.facturas.every(f => f.empresa_id === empresaId))
        const anonZip = await fetch(APP + '/api/exportar', { redirect: 'manual' })
        check('Exportar sin sesión: denegado', anonZip.status !== 200, `HTTP ${anonZip.status}`)

        // ───────── 3b. Gastos: numeración, auditoría y aviso de repetidos ─────────
        const altaManual = async () => {
            await page.goto(APP + '/gastos', { waitUntil: 'networkidle2' }); await esperar(1500); await cerrarAvisos()
            await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Manual').click()); await esperar(700)
            await page.type('#number', 'F-DUP-1'); await page.type('#provider', 'PROVEEDOR PRUEBA DUP, S.L.'); await page.type('#total', '121')
            await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find(b => /Guardar Gasto/i.test(b.innerText)).click())
            await esperar(3500)
        }
        const gastosPrueba = async () => (await admin.from('gastos').select('*').eq('empresa_id', empresaId).eq('proveedor', 'PROVEEDOR PRUEBA DUP, S.L.')).data || []
        await altaManual()
        let gs = await gastosPrueba(); limpiar.gastos.push(...gs.map(g => g.id))
        check('Gasto manual: numerado G-xx y con el nº del proveedor', gs.length === 1 && /^G-\d+-\d{4} \/ F-DUP-1$/.test(gs[0].numero), gs[0]?.numero)
        check('Gasto manual: proveedor dado de alta y enlazado', !!gs[0]?.proveedor_id)
        const audG = await admin.from('auditoria').select('accion').eq('entidad_id', gs[0]?.id)
        check('Gasto manual: queda en la auditoría', (audG.data || []).some(a => a.accion === 'gasto_registrado'))
        ultimoDialogo = ''; aceptarDialogo = false
        await altaManual()
        gs = await gastosPrueba(); limpiar.gastos.push(...gs.map(g => g.id))
        check('Mismo gasto otra vez: avisa «Parece repetido» antes de guardar', /Parece repetido/.test(ultimoDialogo), ultimoDialogo.split(String.fromCharCode(10))[0])
        check('Si dices que no, no se guarda', gs.length === 1)
        aceptarDialogo = true
        await altaManual()
        gs = await gastosPrueba(); limpiar.gastos.push(...gs.map(g => g.id)); aceptarDialogo = false
        check('Si dices «guardar igualmente», se guarda', gs.length === 2)

        // ───────── 4. Planes ─────────
        const BASICO = { gastos_ia: false, firmados: false, informes: false, fiscal: false, telegram: false, asistente: false, calculadora_mecanizado: false, presupuesto_plano: false }
        await admin.from('empresas').update({ modulos: BASICO }).eq('id', empresaId)
        await page.goto(APP + '/', { waitUntil: 'networkidle2' }); await esperar(2000); await cerrarAvisos()
        const menu = await page.evaluate(() => document.querySelector('aside')?.innerText || document.body.innerText)
        check('Básico: el menú no muestra Informes, Fiscal, Firmados ni Calculadora', !/Informes|Fiscal y asesor|partes firmados|Calculadora/.test(menu))
        check('Básico: sin botón del asistente', !(await page.$('svg[aria-label="El Maikel"]')))
        await page.goto(APP + '/informes', { waitUntil: 'networkidle2' }); await esperar(1200)
        check('Básico: /informes dice «no incluido en tu plan»', /no incluido en tu plan/.test(await texto()))
        await page.goto(APP + '/fiscal', { waitUntil: 'networkidle2' }); await esperar(1200)
        check('Básico: /fiscal bloqueado', /no incluido en tu plan/.test(await texto()))
        const chat = await page.evaluate(async () => { const x = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hola' }] }) }); return { st: x.status, j: await x.json() } })
        check('Básico: el servidor rechaza el asistente', chat.st === 403, chat.j.content)
        await page.goto(APP + '/gastos', { waitUntil: 'networkidle2' }); await esperar(1500); await cerrarAvisos()
        check('Básico: gastos sin «Subir foto o PDF (IA)» pero con alta manual', !/Subir foto o PDF/.test(await texto()))
        await page.goto(APP + '/ajustes', { waitUntil: 'networkidle2' }); await esperar(1500)
        await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].find(t => t.innerText.trim() === 'Módulos').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
        await esperar(600)
        check('Ajustes → Módulos reconoce «Plan actual: Básico»', /Plan (actual|contratado): Básico/.test(await texto()))

        await admin.from('empresas').update({ modulos: { ...BASICO, gastos_ia: true, firmados: true, informes: true, fiscal: true, telegram: true, calculadora_mecanizado: true } }).eq('id', empresaId)
        await page.goto(APP + '/informes', { waitUntil: 'networkidle2' }); await esperar(1500)
        check('Profesional: Informes funciona', !/no incluido en tu plan/.test(await texto()) && /Informes/.test(await texto()))
        check('Profesional: sigue sin asistente', !(await page.$('svg[aria-label="El Maikel"]')))

        // ───────── 5. Nombre del asistente (Pro) ─────────
        await admin.from('empresas').update({ modulos: empAntes.modulos, asistente_nombre: 'Asistente Prueba' }).eq('id', empresaId)
        await page.goto(APP + '/', { waitUntil: 'networkidle2' }); await esperar(2000); await cerrarAvisos()
        const btnChat = await page.$('svg[aria-label="Asistente Prueba"]')
        check('Pro: el botón del asistente lleva el nombre elegido', !!btnChat)
        const quien = await page.evaluate(async () => { const x = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: '¿Cómo te llamas? Responde solo con tu nombre.' }] }) }); return (await x.json()).content })
        check('Pro: el asistente se presenta con ese nombre', /Asistente Prueba/i.test(quien || ''), quien)

        check('Sin excepciones de página', errores.length === 0, errores.slice(0, 3).join(' | '))
    } catch (e) {
        fallos++; console.log('❌ Error en la prueba:', e.message)
    } finally {
        // Dejar la demo como estaba
        await admin.from('empresas').update({ modulos: empAntes.modulos, asistente_nombre: empAntes.asistente_nombre }).eq('id', empresaId)
        for (const f of limpiar.firmados) {
            await admin.from('albaranes_firmados').delete().eq('id', f.id)
            const quedan = await admin.from('albaranes_firmados').select('id', { count: 'exact', head: true }).eq('albaran_id', f.albaran_id)
            if (!quedan.count) await admin.from('albaranes').update({ firmado_at: null, firmado_por: null }).eq('id', f.albaran_id)
            const ruta = decodeURIComponent(f.archivo_url.replace(/^\/api\/archivos\/albaranes-firmados\//, ''))
            await admin.storage.from('albaranes-firmados').remove([ruta])
            if (f.factura_id) {
                // Mismo texto que calcula la app (refrescarMarcas) con lo que queda
                const { data: resto } = await admin.from('albaranes_firmados').select('tipo, numero_documento, fecha_documento, created_at, albaranes(numero)').eq('factura_id', f.factura_id).order('created_at', { ascending: true })
                const fecha = d => new Date(d).toLocaleDateString('es-ES')
                const txt = (resto || []).map(x => `${x.albaranes?.numero || x.numero_documento || 'Documento'} firmado ${fecha(x.fecha_documento || x.created_at)}`).join(' · ')
                await admin.from('facturas').update({ soportes_firmados: txt || null }).eq('id', f.factura_id)
            }
        }
        for (const id of limpiar.calculos) await admin.from('calculos_piezas').delete().eq('id', id)
        for (const id of new Set(limpiar.gastos)) await admin.from('gastos').delete().eq('id', id)
        await admin.from('proveedores').delete().eq('empresa_id', empresaId).eq('razon_social', 'PROVEEDOR PRUEBA DUP, S.L.')
        await browser.close()
        console.log(`\n${ok} OK · ${fallos} fallos`)
        process.exit(fallos ? 1 : 0)
    }
})()
