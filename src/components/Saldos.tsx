import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Info, Loader2 } from 'lucide-react'
import { BotonPdf, EncabezadoImpresion } from '@/components/Exportar'
import { BotonExcel, encabezadoLibro, hoy } from '@/components/ExportarExcel'
import { BarraFiltros, EstadoBadge, urlEmitido } from '@/components/Comun'
import { cn } from '@/lib/utils'
import { inputCls } from '@/lib/ui'
import { PAGOS_URL, screenUrl } from '@/lib/api'
import {
  clientesDe, COLS_SALDOS, desgloseCfdi, COLS_SALDOS_COMPLEMENTOS, complementosDeSaldos, describirFiltro, facturasCfdi, fechaCfdi, filtrarCfdis, filtrarSaldos, formatFecha, formatMoney,
  getCfdis, getPagos, monedasDe, saldosCfdi, serieFolio, SITUACION_LABEL, totalesSaldos,
  type Cfdi, type FiltroCfdi, type FiltroSaldo, type Pago, type SaldoCfdi, type SituacionSaldo,
} from '@/lib/cfdi'

// Saldos de CFDI: cada CFDI de ingreso con sus complementos de pago y sus saldos.
//   Total · Pagado con complemento (complementos vigentes o en cancelación) · Saldo insoluto (total − pagado)
//   · Cobrado sin complemento (pagos de Books que esperan complemento) · Por cobrar (insoluto − cobrado sin complemento).
// Un CFDI PUE se paga en una exhibición: no lleva complementos y su saldo insoluto es 0.
const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left align-bottom'
const num = 'tabular-nums text-right whitespace-nowrap'
// Desglose honorarios / gastos (sale de las líneas de cada factura del CFDI; "—" si el CFDI no las trae).
const DESGLOSE = [['honorarios', 'Honorarios'], ['iva_honorarios', 'IVA honorarios'], ['gastos', 'Gastos'], ['iva_gastos', 'IVA gastos']] as const
const SIT_CLS: Record<SituacionSaldo, string> = {
  pue: 'border-slate-200 bg-slate-50 text-slate-700', liquidado: 'border-emerald-200 bg-emerald-50 text-emerald-800', parcial: 'border-amber-200 bg-amber-50 text-amber-800',
  sin_pagos: 'border-sky-200 bg-sky-50 text-sky-800', cancelado: 'border-red-200 bg-red-50 text-red-700',
}
const SITUACIONES: { v: FiltroSaldo; l: string }[] = [
  { v: '', l: 'Todas las situaciones' }, { v: 'con_saldo', l: 'Con saldo insoluto' }, { v: 'sin_complemento', l: 'Con cobros sin complemento' },
  { v: 'liquidado', l: 'Liquidados (PPD)' }, { v: 'pue', l: 'PUE' }, { v: 'cancelado', l: 'Cancelados' },
]

export function SaldosCfdi({ org }: { org: string }) {
  const [data, setData] = useState<{ cfdis: Cfdi[]; pagos: Pago[]; errorPagos: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    setLoading(true); setError('')
    try {
      const [cfdis, pagos] = await Promise.all([getCfdis(org), getPagos(org).then(p => ({ l: p.pagos, e: '' }), e => ({ l: [] as Pago[], e: e instanceof Error ? e.message : 'No se pudieron leer los pagos.' }))])
      setData({ cfdis, pagos: pagos.l, errorPagos: pagos.e })
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar.') } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [org]) // eslint-disable-line react-hooks/exhaustive-deps

  const [f, setF] = useState<FiltroCfdi>({})
  const [situacion, setSituacion] = useState<FiltroSaldo>('')
  const [cancelados, setCancelados] = useState(false)
  const ingresos = useMemo(() => (data?.cfdis ?? []).filter(c => c.tipo === 'I'), [data])
  const clientes = useMemo(() => clientesDe(ingresos), [ingresos])
  const monedas = useMemo(() => monedasDe(ingresos), [ingresos])
  const filas = useMemo(() => {
    if (!data) return []
    const visibles = new Set(filtrarCfdis(ingresos, f).map(c => c.id))
    return filtrarSaldos(saldosCfdi(data.cfdis, data.pagos).filter(s => visibles.has(s.c.id)), situacion, cancelados)
      .sort((a, b) => fechaCfdi(b.c).localeCompare(fechaCfdi(a.c)) || b.c.id - a.c.id)
  }, [data, ingresos, f, situacion, cancelados])
  const totales = useMemo(() => totalesSaldos(filas), [filas])
  const filtroTexto = [describirFiltro(f, clientes), situacion && SITUACIONES.find(s => s.v === situacion)?.l, cancelados && situacion !== 'cancelado' && 'Incluye cancelados'].filter(Boolean).join(' · ')
  const titulo = `Saldos de CFDI ${hoy()}`

  return (
    <section className="relative z-10 border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0">
      <EncabezadoImpresion titulo="Saldos de CFDI" lineas={[filtroTexto || 'Sin filtros', `${filas.length} CFDI`]} />
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3 print:hidden">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Saldos de CFDI{data ? ` (${filas.length})` : ''}</h2>
          <p className="text-[11px] text-slate-500 max-w-3xl">Cada CFDI de ingreso con sus complementos de pago. <b>Saldo insoluto</b> = total − pagado con complementos vigentes.
            <b> Cobrado sin complemento</b> = pagos de Books que esperan su complemento. <b>Por cobrar</b> = insoluto − cobrado sin complemento. Un CFDI PUE se paga en una exhibición y no lleva complementos.</p>
        </div>
        <div className="flex gap-2">
          <BotonExcel nombre={titulo} disabled={!filas.length} className="h-9" hojas={() => [
            { nombre: 'Saldos', encabezado: encabezadoLibro('Saldos de CFDI', filtroTexto), columnas: COLS_SALDOS, filas },
            { nombre: 'Complementos', encabezado: encabezadoLibro('Complementos de pago de cada CFDI', filtroTexto), columnas: COLS_SALDOS_COMPLEMENTOS, filas: complementosDeSaldos(filas) },
          ]} />
          <BotonPdf titulo={titulo} disabled={!filas.length} className="h-9" />
        </div>
      </div>
      <div className="mb-3">
        <BarraFiltros f={f} set={setF} clientes={clientes} monedas={monedas} metodo placeholder="CFDI, factura, UUID, RFC o cliente">
          <select className={cn(inputCls, 'px-2 border h-9 text-xs')} value={situacion} onChange={e => setSituacion(e.target.value as FiltroSaldo)} aria-label="Situación">
            {SITUACIONES.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
          {situacion !== 'cancelado' && <label className="flex items-center gap-1.5 text-xs text-slate-600 h-9"><input type="checkbox" checked={cancelados} onChange={e => setCancelados(e.target.checked)} />Incluir cancelados</label>}
        </BarraFiltros>
      </div>
      {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
      {data?.errorPagos && <p role="alert" className="text-xs text-amber-800 mb-2 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />No se leyeron los pagos por complementar ({data.errorPagos}): la columna "Cobrado sin complemento" puede estar incompleta.</p>}

      {!!totales.length && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 mb-3">
          {totales.map(t => (
            <div key={t.moneda} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 text-xs">
              <p className="font-semibold text-slate-700 mb-1">{t.moneda} · {t.cfdi} CFDI{t.sin_desglose ? <span className="font-normal text-slate-500"> · {t.sin_desglose} sin desglose</span> : null}</p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                {([...DESGLOSE.map(([k, l]) => [l, t[k]] as const), ['Total', t.total], ['Pagado con complemento', t.complementado], ['Saldo insoluto', t.insoluto], ['Cobrado sin complemento', t.sinComplemento], ['Por cobrar', t.porCobrar]] as const).map(([l, v]) => (
                  <div key={l} className="contents"><dt className="text-slate-500">{l}</dt><dd className={cn(num, l === 'Por cobrar' && 'font-semibold')}>{formatMoney(v)}</dd></div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}

      {loading && !data ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Cargando CFDI y pagos…</p>
        : !filas.length ? <p className="text-sm text-slate-500 flex items-center gap-1.5"><Info className="w-4 h-4" />No hay CFDI de ingreso con estos filtros.</p> : (
          <div className="overflow-x-auto max-h-[720px] overflow-y-auto print:max-h-none print:overflow-visible">
            <table className="w-full min-w-[1440px] text-xs">
              <thead className="sticky top-0 bg-white print:static"><tr className="border-b border-slate-200">
                <th className={th}>CFDI</th><th className={th}>Cliente / receptor</th><th className={th}>Facturas</th>
                {DESGLOSE.map(([, l]) => <th key={l} className={cn(th, 'text-right')}>{l}</th>)}
                <th className={cn(th, 'text-right')}>Total</th><th className={cn(th, 'text-right')}>Pagado con complemento</th><th className={cn(th, 'text-right')}>Saldo insoluto</th>
                <th className={cn(th, 'text-right')}>Cobrado sin complemento</th><th className={cn(th, 'text-right')}>Por cobrar</th><th className={th}>Complementos de pago</th><th className={th}>Situación</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">{filas.map(s => <Fila key={s.c.id} s={s} />)}</tbody>
              {totales.length > 0 && (
                <tfoot className="border-t-2 border-slate-300 font-semibold">{totales.map(t => (
                  <tr key={t.moneda}>
                    <td className="py-1.5 pr-3" colSpan={3}>Total {t.moneda} ({t.cfdi} CFDI){t.sin_desglose ? <span className="block text-[10px] font-normal text-slate-500">{t.sin_desglose} sin desglose</span> : null}</td>
                    {DESGLOSE.map(([k, l]) => <td key={l} className={cn(num, 'pr-3')}>{formatMoney(t[k])}</td>)}
                    <td className={cn(num, 'pr-3')}>{formatMoney(t.total)}</td><td className={cn(num, 'pr-3')}>{formatMoney(t.complementado)}</td><td className={cn(num, 'pr-3')}>{formatMoney(t.insoluto)}</td>
                    <td className={cn(num, 'pr-3')}>{formatMoney(t.sinComplemento)}</td><td className={cn(num, 'pr-3')}>{formatMoney(t.porCobrar)}</td><td colSpan={2} />
                  </tr>
                ))}</tfoot>
              )}
            </table>
          </div>
        )}
      <p className="mt-2 text-[11px] text-slate-500">Los totales no suman los CFDI cancelados. Los importes están en la moneda de cada CFDI. Honorarios y gastos (con su IVA) salen de las líneas de cada factura del CFDI; "—" = sin desglose.</p>
    </section>
  )
}

function Fila({ s }: { s: SaldoCfdi }) {
  const c = s.c
  const ppd = s.situacion !== 'pue' && s.situacion !== 'cancelado'
  const vacio = <span className="text-slate-400">—</span>
  const d = desgloseCfdi(c)
  return (
    <tr className="align-top">
      <td className="py-2 pr-3 whitespace-nowrap">
        <a href={urlEmitido(c)} className="font-semibold text-slate-800 hover:underline">{serieFolio(c)}</a>
        <span className="block text-[10px] text-slate-500">{formatFecha(c.fecha_timbrado || c.fecha)} · {c.metodo_pago ?? '—'}</span>
        <EstadoBadge e={c.estado} prueba={c.prueba} />
      </td>
      <td className="py-2 pr-3 max-w-[220px]">{c.cliente?.nombre ?? '—'}<span className="block font-mono text-[10px] text-slate-500">{c.receptor_rfc}</span>
        {c.receptor && !c.receptor.principal && <span className="block text-[10px] text-slate-500">razón social hija</span>}</td>
      <td className="py-2 pr-3">{facturasCfdi(c).join(', ') || '—'}</td>
      {DESGLOSE.map(([k, l]) => <td key={l} className={cn(num, 'py-2 pr-3')} title={d ? undefined : 'Sin desglose: el CFDI no trae las líneas de la factura'}>{d ? (d[k] ? formatMoney(d[k]) : vacio) : vacio}</td>)}
      <td className={cn(num, 'py-2 pr-3')}>{formatMoney(s.total, c.moneda)}</td>
      <td className={cn(num, 'py-2 pr-3')}>{ppd ? formatMoney(s.complementado) : vacio}</td>
      <td className={cn(num, 'py-2 pr-3', s.insoluto > 0 && 'font-semibold')}>{ppd ? formatMoney(s.insoluto) : vacio}</td>
      <td className={cn(num, 'py-2 pr-3')}>{ppd ? (s.cobros.some(x => x.por_repartir) && !s.sinComplemento ? <span className="text-amber-700">por repartir</span> : formatMoney(s.sinComplemento)) : vacio}</td>
      <td className={cn(num, 'py-2 pr-3', s.porCobrar > 0 && 'font-semibold text-slate-900')}>{ppd ? formatMoney(s.porCobrar) : vacio}</td>
      <td className="py-2 pr-3 min-w-[220px]">
        {!s.complementos.length && !s.cobros.length ? <span className="text-slate-400">{s.situacion === 'pue' ? 'No lleva' : 'Ninguno'}</span> : (
          <ul className="space-y-0.5">
            {s.complementos.map(x => (
              <li key={x.cfdi_id} className={cn(!x.cuenta && 'line-through text-slate-400')}>
                <a href={urlEmitido({ id: x.cfdi_id })} className="font-medium hover:underline">{x.serie_folio}</a>
                <span className="text-[10px] text-slate-500"> · {x.parcialidad ? `parc. ${x.parcialidad} · ` : ''}{formatMoney(x.pagado)}{x.insoluto !== null ? ` · queda ${formatMoney(x.insoluto)}` : ''} · {formatFecha(x.fecha)}</span>
                {!x.cuenta && <span className="text-[10px] no-underline"> ({x.estado === 'cancelado' ? 'cancelado' : x.estado})</span>}
              </li>
            ))}
            {s.cobros.map(x => (
              <li key={x.payment_id} className="text-amber-800">
                <a href={screenUrl(PAGOS_URL, {})} className="font-medium hover:underline">Pago #{x.payment_number}</a>
                <span className="text-[10px]"> · {x.importe !== null ? formatMoney(x.importe) : 'por repartir'} · sin complemento{x.error ? ' · con error' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="py-2"><span className={cn('text-[10px] font-semibold rounded px-1.5 py-0.5 border whitespace-nowrap', SIT_CLS[s.situacion])}>{SITUACION_LABEL[s.situacion]}</span></td>
    </tr>
  )
}
