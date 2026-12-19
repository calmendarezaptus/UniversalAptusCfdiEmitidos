import { useEffect, useMemo, useRef, useState } from 'react'
import 'animate.css'
import { Toaster, toast } from 'sonner'
import { Ban, Eraser, FileText, Info, Loader2, RefreshCw, Replace, ShieldCheck } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { BotonPdf, EncabezadoImpresion } from '@/components/Exportar'
import { BotonExcel, encabezadoLibro, hoy } from '@/components/ExportarExcel'
import { SaldosCfdi } from '@/components/Saldos'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusModal, type StatusModalType } from '@/components/StatusModal'
import { AdjuntosBooks, Archivos, AvisoProveedor, BarraFiltros, CancelacionInfo, Encabezado, EstadoBadge, Mensajes, NavCfdi, urlEmitido } from '@/components/Comun'
import { DialogoSustituir } from '@/components/Sustituir'
import { DialogoQuitarPrueba } from '@/components/QuitarPrueba'
import { cn } from '@/lib/utils'
import { inputCls, labelCls, useTheme } from '@/lib/ui'
import { desgloseCfdi, totalesPorMoneda, tieneCapacidad,
  cancelarCfdi, clientesDe, COLS_CFDI, COLS_DOCS_COMPLEMENTO, describirFiltro, docsComplementos, ESTADO_LABEL, filtrarCfdis, monedasDe, etiquetaParte, formatFecha, formatMoney, FUENTE_TC_LABEL, getCancelable, getCfdi, getCfdis, getEstatus, getProveedor, sePuedeOfrecerQuitar, MOTIVOS, serieFolio, TIPO_LABEL, UUID_RE, validarCancelacion,
  type Cancelable, type Cfdi, type Estado, type FiltroCfdi, type Proveedor,
} from '@/lib/cfdi'

type Modal = { isOpen: boolean; type: StatusModalType; title: string; message: string }
const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
// Desglose honorarios / gastos en la lista (sale de las líneas de cada factura del CFDI).
const DESGLOSE_COLS = [['honorarios', 'Honorarios'], ['iva_honorarios', 'IVA hon.'], ['gastos', 'Gastos'], ['iva_gastos', 'IVA gastos']] as const
const num = 'tabular-nums text-right whitespace-nowrap'
const selectCls = cn(inputCls, 'px-2 border')

function App() {
  const [theme, setTheme] = useTheme()
  const params = new URLSearchParams(window.location.search)
  const [org] = useState(() => params.get('organization_id'))
  const [recarga, setRecarga] = useState(0)
  const [vista] = useState<'lista' | 'saldos'>(() => params.get('vista') === 'saldos' ? 'saldos' : 'lista')
  const [inicial] = useState(() => { const v = Number(params.get('cfdi_id')); return Number.isInteger(v) && v > 0 ? v : null })
  const [modal, setModal] = useState<Modal>({ isOpen: !org, type: 'error', title: 'Error de Inicialización', message: 'No se detectó la organización relacionada. Es necesario incluir el parámetro "organization_id" en la URL.' })

  const [prov, setProv] = useState<{ p: Proveedor | null; error: string }>({ p: null, error: '' })
  useEffect(() => { if (org) getProveedor(org).then(p => setProv({ p, error: '' })).catch(e => setProv({ p: null, error: e instanceof Error ? e.message : 'No se pudo consultar el proveedor.' })) }, [org])
  const esAptus = prov.p?.proveedor === 'aptus'
  const esHibrido = prov.p?.proveedor === 'hibrido'

  // ── Lista ──
  const [f, setF] = useState({ tipo: '', estado: '', origen: '' })
  const [fx, setFx] = useState<FiltroCfdi>(() => ({ texto: params.get('invoice_number') || '' }))
  const [lista, setLista] = useState<Cfdi[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    if (!org) return
    setLoading(true); setError('')
    try { setLista(await getCfdis(org, f)) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la lista.') } finally { setLoading(false) }
  }
  useEffect(() => { if (vista === 'lista') void load() }, [org, f]) // eslint-disable-line react-hooks/exhaustive-deps
  const clientes = useMemo(() => clientesDe(lista ?? []), [lista])
  const monedas = useMemo(() => monedasDe(lista ?? []), [lista])
  const filas = useMemo(() => filtrarCfdis(lista ?? [], fx)
    .sort((a, b) => (b.fecha_timbrado || b.creado_en || '').localeCompare(a.fecha_timbrado || a.creado_en || '') || b.id - a.id), [lista, fx])
  const totales = useMemo(() => totalesPorMoneda(filas), [filas])
  const filtroTexto = [f.tipo ? TIPO_LABEL[f.tipo] : 'Todos los tipos', f.estado ? ESTADO_LABEL[f.estado as Estado] : 'Todos los estados',
    f.origen === 'aptus' ? 'Timbrados en Aptus' : f.origen === 'interno' ? 'Registro manual' : f.origen === 'creator' ? 'Importados de Creator' : 'Timbrados y registrados', describirFiltro(fx, clientes)].filter(Boolean).join(' · ')

  // ── Detalle ──
  const [selId, setSelId] = useState<number | null>(inicial)
  const [sel, setSel] = useState<{ c: Cfdi | null; loading: boolean; error: string }>({ c: null, loading: false, error: '' })
  const cargar = async (id: number) => {
    if (!org) return
    setSel(s => ({ c: s.c?.id === id ? s.c : null, loading: true, error: '' }))
    try { setSel({ c: await getCfdi(org, id), loading: false, error: '' }) } catch (e) { setSel({ c: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo cargar el CFDI.' }) }
  }
  useEffect(() => { if (selId) void cargar(selId) }, [selId]) // eslint-disable-line react-hooks/exhaustive-deps
  const detalleRef = useRef<HTMLDivElement>(null)
  const elegir = (c: Cfdi) => { setSelId(c.id); setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }

  const [busy, setBusy] = useState('')
  const consultarSat = async () => {
    if (!org || !sel.c) return
    setBusy('estatus')
    try {
      const r = await getEstatus(org, sel.c.id)
      if (r.registro) setSel(s => ({ ...s, c: r.registro! }))
      const nota = typeof r.api?.nota === 'string' ? ` ${r.api.nota}` : ''
      toast.success(`Estatus: ${ESTADO_LABEL[(r.registro?.estado ?? sel.c.estado) as Estado]}.${nota}`)
      void load()
    } catch (e) { setModal({ isOpen: true, type: 'error', title: 'No se consultó el estatus', message: e instanceof Error ? e.message : 'Error.' }) }
    finally { setBusy('') }
  }

  // ── Cancelar ──
  const [cancelOpen, setCancelOpen] = useState(false)
  const [motivo, setMotivo] = useState('02')
  const [sustituto, setSustituto] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const errorCancel = validarCancelacion(motivo, sustituto)
  const abrirCancelar = () => { setMotivo('02'); setSustituto(''); setEntiendo(false); setCancelOpen(true) }
  // Antes de cancelar se pregunta si se puede (p. ej. una PPD con complementos vigentes no).
  const [revision, setRevision] = useState<{ data: Cancelable | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const sustitutoValido = motivo === '01' && UUID_RE.test(sustituto.trim()) ? sustituto.trim() : ''
  useEffect(() => {
    if (!cancelOpen || !org || !sel.c) return
    let vivo = true
    setRevision({ data: null, loading: true, error: '' })
    getCancelable(org, sel.c.id, motivo, sustitutoValido)
      .then(d => { if (vivo) setRevision({ data: d, loading: false, error: '' }) })
      .catch(e => { if (vivo) setRevision({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo revisar la cancelación.' }) })
    return () => { vivo = false }
  }, [cancelOpen, motivo, sustitutoValido]) // eslint-disable-line react-hooks/exhaustive-deps
  const cancelar = async () => {
    if (!org || !sel.c || errorCancel || !entiendo || busy || !revision.data?.puede) return
    setBusy('cancelar')
    try {
      const r = await cancelarCfdi(org, sel.c.id, motivo, sustituto.trim())
      setCancelOpen(false)
      if (r.en_proceso) setModal({ isOpen: true, type: 'info', title: 'Cancelación en curso', message: r.mensaje || 'El servicio sigue procesando la cancelación. Consulta el estatus en unos minutos.' })
      else if ((r as { repetido?: boolean }).repetido) toast.info(r.mensaje || 'La cancelación ya estaba solicitada.')
      else toast.success('Cancelación solicitada.')
      await cargar(sel.c.id); void load()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      setModal({ isOpen: true, type: 'error', title: incierto ? 'Resultado por verificar' : 'No se canceló', message: e instanceof Error ? e.message : 'Error.' })
    } finally { setBusy('') }
  }

  // ── Sustituir (CFDI nuevo relacionado 04; el anterior se cancela con 01) ──
  const [sustOpen, setSustOpen] = useState(false)
  const [quitarOpen, setQuitarOpen] = useState(false)

  const c = sel.c
  const cancelable = !!c && esAptus && tieneCapacidad(prov.p, 'cancelar') && c.origen === 'aptus' && c.estado === 'vigente' && !!c.uuid
  const sustituible = cancelable && c?.tipo === 'I' && !c?.sustituido_por
  const sustituidoPor = c?.sustituido_por == null ? null : typeof c.sustituido_por === 'number' ? { cfdi_id: c.sustituido_por } : c.sustituido_por
  const facturasDe = (x: Cfdi) => (x.facturas?.length ? x.facturas.map(f => f.invoice_number) : [x.invoice_number]).filter(Boolean).join(', ')
  return (
    <div className="min-h-screen bg-slate-50/50 p-2 sm:p-4 lg:p-8 print:p-0 flex justify-center items-start font-sans w-full">
      <Toaster position="top-center" richColors />
      <Card className="w-full bg-gradient-to-b from-[#F3F9FD] to-white border border-slate-200 rounded-[20px] overflow-hidden p-3 sm:p-5 lg:p-8 print:p-0 print:border-0 print:shadow-none print:rounded-none print:bg-none print:bg-white relative animate__animated animate__fadeIn animate__faster">
        <div className="absolute top-0 left-0 right-0 h-15 bg-gradient-to-b from-theme-light to-transparent pointer-events-none z-0 print:hidden"></div>
        <Encabezado icon={FileText} titulo={vista === 'saldos' ? 'Saldos de CFDI' : 'CFDI emitidos'} subtitulo={vista === 'saldos' ? 'Cada CFDI con sus complementos de pago: total, pagado, saldo insoluto y lo que falta por complementar' : 'Facturas y complementos timbrados: archivos, estatus ante el SAT y cancelación'} theme={theme} setTheme={setTheme}
          acciones={<Button variant="outline" onClick={() => vista === 'saldos' ? setRecarga(n => n + 1) : void load()} disabled={loading} className="flex-1 lg:flex-none h-11 px-4 rounded-lg border-slate-200 text-slate-700 gap-2"><RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />Actualizar</Button>} />
        <NavCfdi actual={vista === 'saldos' ? 'saldos' : 'emitidos'} />
        <AvisoProveedor p={prov.p} error={prov.error} />

        {vista === 'saldos' ? (org && <SaldosCfdi key={recarga} org={org} />) : (
        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 items-start print:block">
          <section className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0">
            <EncabezadoImpresion titulo="CFDI emitidos" lineas={[filtroTexto, `${filas.length} CFDI`]} />
            <div className="flex flex-wrap items-center gap-2 mb-2 print:hidden">
              <select className={selectCls} value={f.tipo} onChange={e => setF(x => ({ ...x, tipo: e.target.value }))} aria-label="Tipo">
                <option value="">Todos los tipos</option><option value="I">Ingreso</option><option value="E">Egreso</option><option value="P">Complemento de pago</option>
              </select>
              <select className={selectCls} value={f.estado} onChange={e => setF(x => ({ ...x, estado: e.target.value }))} aria-label="Estado">
                <option value="">Todos los estados</option>{(Object.keys(ESTADO_LABEL) as Estado[]).map(e => <option key={e} value={e}>{ESTADO_LABEL[e]}</option>)}
              </select>
              <select className={selectCls} value={f.origen} onChange={e => setF(x => ({ ...x, origen: e.target.value }))} aria-label="Origen">
                <option value="">Timbrados y registrados</option><option value="aptus">Timbrados en Aptus</option><option value="interno">Registro manual</option>{(esHibrido || f.origen === 'creator') && <option value="creator">Importados de Creator</option>}
              </select>
              <div className="flex gap-2 ml-auto">
                <BotonExcel nombre={`CFDI emitidos ${hoy()}`} disabled={!filas.length} className="h-9" hojas={() => [
                  { nombre: 'CFDI', encabezado: encabezadoLibro('CFDI emitidos', filtroTexto), columnas: COLS_CFDI, filas },
                  ...(filas.some(c => c.tipo === 'P') ? [{ nombre: 'Documentos de complementos', encabezado: encabezadoLibro('Facturas pagadas en cada complemento', filtroTexto), columnas: COLS_DOCS_COMPLEMENTO, filas: docsComplementos(filas.filter(c => c.tipo === 'P')) }] : []),
                ]} />
                <BotonPdf titulo={`CFDI emitidos ${hoy()}`} disabled={!filas.length} className="h-9" />
              </div>
            </div>
            <div className="mb-3"><BarraFiltros f={fx} set={setFx} clientes={clientes} monedas={monedas} metodo placeholder="Factura, UUID, RFC, serie-folio o cliente" /></div>
            {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
            {loading && !lista ? <p className="text-xs text-slate-500">Cargando…</p> : !filas.length ? <p className="text-sm text-slate-500">No hay CFDI con estos filtros.</p> : (
              <div className="overflow-x-auto max-h-[640px] overflow-y-auto print:max-h-none print:overflow-visible">
                <table className="w-full min-w-[900px] text-xs">
                  <thead className="sticky top-0 bg-white print:static"><tr className="border-b border-slate-200"><th className={th}>Serie-folio</th><th className={th}>Factura / pago</th><th className={cn(th, 'hidden print:table-cell')}>Cliente</th><th className={th}>Receptor</th>{DESGLOSE_COLS.map(([, t]) => <th key={t} className={cn(th, 'text-right')}>{t}</th>)}<th className={cn(th, 'text-right')}>Total</th><th className={th}>Estado</th><th className={cn(th, 'hidden print:table-cell')}>UUID</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {filas.map(x => (
                      <tr key={x.id} onClick={() => elegir(x)} className={cn('cursor-pointer align-top hover:bg-theme-light/50', selId === x.id && 'bg-theme-light')}>
                        <td className="py-2 pr-3 whitespace-nowrap"><button type="button" className="font-semibold text-slate-800 hover:underline" onClick={e => { e.stopPropagation(); elegir(x) }}>{serieFolio(x)}</button>
                          <span className="block text-[10px] text-slate-500">{TIPO_LABEL[x.tipo] ?? x.tipo} · {formatFecha(x.fecha_timbrado || x.fecha)}</span></td>
                        <td className="py-2 pr-3">{facturasDe(x) || '—'}{etiquetaParte(x) && <span className="block text-[10px] text-slate-500">{etiquetaParte(x)}</span>}{x.tipo === 'P' && x.payment_id && <span className="block text-[10px] text-slate-500">Pago {x.payment_id.slice(-6)}</span>}</td>
                        <td className="py-2 pr-3 hidden print:table-cell">{x.cliente?.nombre ?? '—'}</td>
                        <td className="py-2 pr-3"><span className="font-mono text-[11px]">{x.receptor_rfc || '—'}</span>{x.receptor && !x.receptor.principal && <span className="block text-[10px] text-slate-500">razón social hija</span>}</td>
                        {(() => { const d = desgloseCfdi(x); return DESGLOSE_COLS.map(([k, t]) => <td key={t} className={cn(num, 'py-2 pr-3', !d && 'text-slate-300')}
                          title={!d && x.tipo !== 'P' ? 'Sin desglose: el CFDI no trae las líneas de la factura' : undefined}>{d ? (d[k] ? formatMoney(d[k], x.moneda) : '—') : '—'}</td>) })()}
                        <td className={cn(num, 'py-2 pr-3')}>{x.tipo === 'P' ? (x.documentos?.length ? <span className="text-slate-600" title="Pagado en el complemento">{formatMoney(x.documentos.reduce((t, d) => t + Number(d.importe_pagado ?? 0), 0), x.documentos[0]?.moneda_dr)}</span> : <span className="text-slate-400">—</span>) : formatMoney(x.total, x.moneda)}</td>
                        <td className="py-2"><EstadoBadge e={x.estado} prueba={x.prueba} />{x.origen === 'interno' && <span className="block text-[10px] text-slate-500">registro manual</span>}{x.origen === 'creator' && <span className="block text-[10px] text-slate-500">importado de Creator</span>}</td>
                        <td className="py-2 pl-3 hidden print:table-cell font-mono text-[9px]">{x.uuid ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  {totales.length > 0 && (
                    <tfoot data-totales className="sticky bottom-0 bg-slate-50 print:static">
                      {totales.map(t => (
                        <tr key={t.moneda} className="border-t border-slate-300 font-semibold">
                          <td className="py-2 pr-3" colSpan={2}>Totales {t.moneda}<span className="block text-[10px] font-normal text-slate-500">{t.cfdi} CFDI vigentes{t.sin_desglose ? ` · ${t.sin_desglose} sin desglose` : ''}</span></td>
                          <td className="py-2 pr-3 hidden print:table-cell" /><td className="py-2 pr-3" />
                          {DESGLOSE_COLS.map(([k, l]) => <td key={l} className={cn(num, 'py-2 pr-3')}>{formatMoney(t[k], t.moneda)}</td>)}
                          <td className={cn(num, 'py-2 pr-3')}>{formatMoney(t.total, t.moneda)}</td><td colSpan={2} />
                        </tr>
                      ))}
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </section>

          <section ref={detalleRef} className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0 print:hidden">
            {!selId ? <p className="text-sm text-slate-500 flex items-center gap-1.5"><Info className="w-4 h-4" />Elige un CFDI para ver su detalle.</p>
              : sel.loading && !c ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin text-theme-text" />Cargando…</p>
              : sel.error ? <p role="alert" className="text-sm text-red-700">{sel.error}</p>
              : c && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{serieFolio(c)} <span className="text-sm font-normal text-slate-500">{TIPO_LABEL[c.tipo] ?? c.tipo}{etiquetaParte(c) ? ` · ${etiquetaParte(c)}` : ''}</span></h2>
                      <p className="font-mono text-[11px] text-slate-600 break-all">{c.uuid || 'sin UUID'}</p>
                    </div>
                    <EstadoBadge e={c.estado} prueba={c.prueba} />
                  </div>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
                    {([['Factura', facturasDe(c)], ['Receptor', c.receptor ? `${c.receptor.nombre} · ${c.receptor.rfc}` : c.receptor_rfc], ['Cliente', c.cliente?.nombre ?? '—'], ['Total', c.tipo === 'P' ? '—' : formatMoney(c.total, c.moneda)], ['Método / forma', [c.metodo_pago, c.forma_pago].filter(Boolean).join(' · ') || '—'],
                      ['Timbrado', formatFecha(c.fecha_timbrado)], ['Emisor', c.emisor], ['Estatus SAT', c.status_sat || '—'], ['Última consulta', formatFecha(c.ultima_consulta)], ['Prebill', c.prebill_id ? `#${c.prebill_id}` : '—']] as const).map(([l, v]) => (
                      <div key={l} className="min-w-0"><dt className="text-[10px] text-slate-500">{l}</dt><dd className="truncate">{v || '—'}</dd></div>
                    ))}
                  </dl>
                  {c.receptor && !c.receptor.principal && <p className="text-xs text-slate-600">Expedido a una razón social hija de <b>{c.cliente?.nombre ?? 'el cliente'}</b>; sigue ligado a ese cliente.</p>}
                  {c.sustitucion && <p className="text-xs rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-900">Sustituye a <a className="underline" href={urlEmitido({ id: c.sustitucion.cfdi_id_anterior })}>{c.sustitucion.uuid_anterior}</a> · cancelación del anterior: {c.sustitucion.estado.replace(/_/g, ' ')}{c.sustitucion.error ? ` · ${c.sustitucion.error}` : ''}</p>}
                  {sustituidoPor && <p className="text-xs rounded-lg border border-sky-200 bg-sky-50 p-2 text-sky-900">Sustituido por <a className="underline" href={urlEmitido({ id: sustituidoPor.cfdi_id })}>{sustituidoPor.uuid ?? `CFDI #${sustituidoPor.cfdi_id}`}</a>{sustituidoPor.estado ? ` (${ESTADO_LABEL[sustituidoPor.estado] ?? sustituidoPor.estado})` : ''}</p>}
                  {c.cancelacion ? <CancelacionInfo c={c.cancelacion} /> : c.motivo_cancelacion && <p className="text-xs text-slate-600">Cancelación solicitada {formatFecha(c.cancelacion_solicitada_en)} · motivo {c.motivo_cancelacion}{c.sustituto ? ` · sustituto ${c.sustituto}` : ''}</p>}
                  {c.moneda_factura && (c.conversion || c.tipo_cambio_fuente) && (
                    <p className="text-xs text-slate-600">
                      {c.conversion ? <>Factura en Books: {formatMoney(c.total_factura, c.moneda_factura)}, timbrada en {c.moneda} </> : null}
                      Tipo de cambio {c.tipo_cambio ?? '—'}{c.tipo_cambio_fuente ? ` (${FUENTE_TC_LABEL[c.tipo_cambio_fuente] ?? c.tipo_cambio_fuente})` : ''}
                      {c.tipo_cambio_fix ? ` · FIX ${c.tipo_cambio_fix} (${formatFecha(c.tipo_cambio_fix_fecha)})` : ''}{c.tipo_cambio_confirmado ? ' · confirmado a mano' : ''}
                    </p>
                  )}
                  {c.origen === 'creator' && <p className="text-xs rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700">Importado de la app de CFDI en Creator{c.creator?.reporte ? ` (${c.creator.reporte})` : ''}: aquí solo se consulta; no se cancela ni se adjunta desde Aptus.</p>}
                  {!!c.advertencias?.length && <ul className="text-xs rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900 list-disc pl-6">{c.advertencias.map(a => <li key={a}>{a}</li>)}</ul>}
                  {c.error && !c.bloqueantes?.length && <p role="alert" className="text-xs text-red-700">{c.error}{c.error_api?.code ? ` (${c.error_api.code})` : ''}</p>}
                  <Mensajes bloqueantes={c.bloqueantes} titulo="La API rechazó el timbrado:" />
                  {!!c.facturas?.length && (c.facturas.length > 1 || c.modo !== 'completa') && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] text-xs">
                        <thead><tr className="border-b border-slate-200"><th className={th}>Factura</th><th className={cn(th, 'text-right')}>Total en Books</th><th className={cn(th, 'text-right')}>En este CFDI</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">{c.facturas.map(ff => (
                          <tr key={ff.invoice_id}><td className="py-1.5 pr-3">{ff.invoice_number}</td><td className={cn(num, 'pr-3')}>{formatMoney(ff.total, ff.moneda_factura)}</td><td className={num}>{formatMoney(ff.total_cfdi ?? ff.total, ff.moneda_cfdi ?? ff.moneda_factura)}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                  {!!c.hermanos?.length && <p className="text-xs text-slate-600">Otras partes de la factura: {c.hermanos.map(h => <a key={h.cfdi_id} href={urlEmitido({ id: h.cfdi_id })} className="underline mr-2">{[h.serie, h.folio].filter(Boolean).join('-') || `#${h.cfdi_id}`}{h.parte ? ` (parte ${h.parte} de ${h.partes})` : ''} · {formatMoney(h.total, h.moneda)} · {ESTADO_LABEL[h.estado] ?? h.estado}</a>)}</p>}
                  {!!c.impuestos?.length && <p className="text-xs text-slate-600">Impuestos: {c.impuestos.map(i => `IVA ${Math.round(i.tasa * 100)}% sobre ${formatMoney(i.base)} = ${formatMoney(i.importe)}`).join(' · ')}</p>}
                  {!!c.monto_excluido && <p className="text-xs text-slate-500">Fuera del CFDI (reembolsos): {formatMoney(c.monto_excluido, c.moneda)}</p>}
                  {c.tipo === 'P' && !!c.documentos?.length && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[460px] text-xs">
                        <thead><tr className="border-b border-slate-200"><th className={th}>Factura pagada</th><th className={cn(th, 'text-right')}>Parcialidad</th><th className={cn(th, 'text-right')}>Saldo anterior</th><th className={cn(th, 'text-right')}>Pagado</th><th className={cn(th, 'text-right')}>Saldo</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">{c.documentos.map(dd => (
                          <tr key={dd.invoice_id}><td className="py-1.5 pr-3">{dd.invoice_number}<span className="block font-mono text-[10px] text-slate-500">{dd.uuid}</span></td><td className={cn(num, 'pr-3')}>{dd.num_parcialidad}</td><td className={cn(num, 'pr-3')}>{formatMoney(dd.saldo_anterior)}</td><td className={cn(num, 'pr-3')}>{formatMoney(dd.importe_pagado)}</td><td className={num}>{formatMoney(dd.saldo_insoluto)}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                  {org && c.uuid && <Archivos org={org} c={c} />}
                  {org && <AdjuntosBooks org={org} c={c} puedeEscribir={esAptus && c.origen === 'aptus'} onCambio={() => cargar(c.id)} />}
                  <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    {c.origen === 'aptus' && c.uuid && esAptus && (
                      <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={!!busy} onClick={() => void consultarSat()}>
                        {busy === 'estatus' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}Consultar estatus SAT
                      </Button>
                    )}
                    {sustituible && <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={!!busy} onClick={() => setSustOpen(true)} title="CFDI nuevo (otra razón social, moneda o datos) que reemplaza a este"><Replace className="w-4 h-4" />Sustituir</Button>}
                    {cancelable && <Button variant="outline" className="h-10 gap-1.5 border-red-200 text-red-700 hover:bg-red-50" disabled={!!busy} onClick={abrirCancelar}><Ban className="w-4 h-4" />Cancelar CFDI</Button>}
                    {sePuedeOfrecerQuitar(c) && tieneCapacidad(prov.p, 'quitar_prueba') && <Button variant="outline" className="h-10 gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50" disabled={!!busy} onClick={() => setQuitarOpen(true)}
                      title="Solo CFDI de prueba que el SAT no tiene: se marca como quitado, sin pedir cancelación"><Eraser className="w-4 h-4" />Quitar (prueba)</Button>}
                  </div>
                </div>
              )}
          </section>
        </div>
        )}
        <p className="mt-4 text-[11px] text-slate-500 relative z-10">El estatus final de una cancelación lo da el SAT. El XML y el PDF de cada CFDI se guardan como adjuntos de la factura (o del pago) en Books.</p>
      </Card>

      <Dialog open={cancelOpen} onOpenChange={v => { if (!busy) setCancelOpen(v) }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Ban className="w-5 h-5 text-red-600" />Cancelar {c ? serieFolio(c) : ''}</DialogTitle>
            <DialogDescription>Se pide la cancelación al SAT. Si el receptor tiene que aceptarla, queda "en proceso" hasta que responda.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div role="radiogroup" aria-label="Motivo" className="grid gap-2">
              {MOTIVOS.map(m => (
                <button key={m.id} type="button" role="radio" aria-checked={motivo === m.id} onClick={() => setMotivo(m.id)}
                  className={cn('text-left rounded-lg border px-3 py-2', motivo === m.id ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:bg-slate-50')}>
                  <span className="block text-sm font-semibold text-slate-800">{m.label}</span><span className="block text-[11px] text-slate-500">{m.desc}</span>
                </button>
              ))}
            </div>
            {motivo === '01' && (
              <label className="block space-y-1"><span className={labelCls}>UUID del CFDI que lo sustituye</span>
                <Input className={cn(inputCls, 'font-mono text-xs')} placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" value={sustituto} onChange={e => setSustituto(e.target.value)} /></label>
            )}
            <label className="flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" className="mt-0.5" checked={entiendo} onChange={e => setEntiendo(e.target.checked)} />
              Entiendo que la cancelación no se puede deshacer.{c?.prueba ? ' (Modo prueba: no llega al SAT.)' : ''}</label>
            {errorCancel && motivo === '01' && sustituto && <p role="alert" className="text-xs text-red-700">{errorCancel}</p>}
            {revision.loading && <p role="status" className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Revisando si se puede cancelar…</p>}
            {revision.error && <p role="alert" className="text-xs text-red-700">{revision.error}</p>}
            {revision.data && !revision.data.puede && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700 space-y-1">
                <ul className="list-disc pl-5">{revision.data.bloqueantes.map(b => <li key={b}>{b}</li>)}</ul>
                {!!revision.data.complementos_vigentes.length && (
                  <p>Cancela primero: {revision.data.complementos_vigentes.map(x => <a key={x.cfdi_id} href={urlEmitido({ id: x.cfdi_id })} className="underline mr-2">{x.serie}-{x.folio} ({ESTADO_LABEL[x.estado] ?? x.estado})</a>)}</p>
                )}
              </div>
            )}
            {!!revision.data?.facturas_liberadas?.length && (
              <p className="text-xs text-slate-600">Al cancelarlo vuelve al saldo por timbrar: {revision.data.facturas_liberadas.map(fl => `${fl.invoice_number} ${formatMoney(fl.vuelve_al_saldo, fl.moneda)}${fl.otros_cfdi_vivos ? ` (la factura conserva ${fl.otros_cfdi_vivos} CFDI vigente${fl.otros_cfdi_vivos === 1 ? '' : 's'})` : ''}`).join(' · ')}</p>
            )}
            {!!revision.data?.avisos.length && <ul className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 list-disc pl-5">{revision.data.avisos.map(a => <li key={a}>{a}</li>)}</ul>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="h-10 border-slate-200" disabled={!!busy} onClick={() => setCancelOpen(false)}>No cancelar</Button>
              <Button className="h-10 gap-1.5 bg-red-600 hover:bg-red-700 text-white" disabled={!!errorCancel || !entiendo || !!busy || !revision.data?.puede} onClick={() => void cancelar()}>
                {busy === 'cancelar' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}Cancelar CFDI
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {org && c && <DialogoQuitarPrueba org={org} c={c} open={quitarOpen} onOpenChange={setQuitarOpen} onListo={() => { void cargar(c.id); void load() }}
        avisar={(title, message, type = 'error') => setModal({ isOpen: true, type, title, message })} />}
      {org && c && <DialogoSustituir org={org} c={c} open={sustOpen} onOpenChange={setSustOpen} onListo={() => { void cargar(c.id); void load() }}
        avisar={(title, message, type = 'error') => setModal({ isOpen: true, type, title, message })} />}
      <StatusModal isOpen={modal.isOpen} onClose={!org ? undefined : () => setModal(m => ({ ...m, isOpen: false }))} type={modal.type} title={modal.title} message={modal.message} />
    </div>
  )
}

export default App
