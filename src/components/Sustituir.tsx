import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Replace } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Mensajes, MonedaTc, SelectorReceptor } from '@/components/Comun'
import { ResultadoCfdis } from '@/components/Fase3'
import { cn } from '@/lib/utils'
import { gradientBtnCls } from '@/lib/ui'
import { esperarTrabajo, formatMoney, getSustituto, idsDeTrabajo, serieFolio, timbrarSustituto, type Cfdi, type OpcionesMoneda, type Sustituto } from '@/lib/cfdi'

// Sustituto de un CFDI (relación 04): un CFDI nuevo, con otro folio, que puede ir a otra razón social del
// mismo cliente o en otra moneda. Cuando el nuevo queda vigente, el anterior se cancela con motivo 01.
export function DialogoSustituir({ org, c, open, onOpenChange, onListo, avisar }: {
  org: string; c: Cfdi; open: boolean; onOpenChange: (v: boolean) => void; onListo: () => void
  avisar: (titulo: string, mensaje: string, tipo?: 'error' | 'warning') => void
}) {
  const [opts, setOpts] = useState<OpcionesMoneda>({})
  const [vista, setVista] = useState<{ data: Sustituto | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [confirmarTc, setConfirmarTc] = useState(false)
  const [entiendo, setEntiendo] = useState(false)
  const [timbrando, setTimbrando] = useState(false)
  const [resultado, setResultado] = useState<Cfdi[]>([])
  const vivo = useRef(0)
  useEffect(() => { if (open) { setOpts({}); setEntiendo(false); setResultado([]) } }, [open, c.id])
  useEffect(() => {
    if (!open) return
    const n = ++vivo.current
    setVista(v => ({ data: v.data, loading: true, error: '' })); setConfirmarTc(false)
    getSustituto(org, c.id, opts).then(d => { if (n === vivo.current) setVista({ data: d, loading: false, error: '' }) })
      .catch(e => { if (n === vivo.current) setVista({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo armar el sustituto.' }) })
  }, [open, c.id, opts.receptor_id, opts.moneda, opts.tc_fuente, opts.tipo_cambio]) // eslint-disable-line react-hooks/exhaustive-deps

  const s = vista.data
  const timbrar = async () => {
    if (!s || !s.puede_timbrar || !entiendo || timbrando || (s.requiere_confirmar_tipo_cambio && !confirmarTc)) return
    setTimbrando(true)
    try {
      const t = await timbrarSustituto(org, c.id, opts, confirmarTc)
      const ids = idsDeTrabajo(t)
      const res = await Promise.all(ids.map(id => esperarTrabajo(org, id, { onTick: x => setResultado([x]) })))
      setResultado(res)
      if (res.every(x => x.estado === 'vigente')) toast.success('Sustituto timbrado; se pide la cancelación del anterior (motivo 01).')
      else if (res.some(x => x.estado === 'timbrando')) avisar('Sigue timbrando', 'El servicio sigue trabajando. Revisa en unos minutos; no lo vuelvas a timbrar.', 'warning')
      else avisar('No se timbró el sustituto', res.map(x => x.error).filter(Boolean).join('\n') || 'El servicio no pudo timbrar.')
      onListo()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      avisar(incierto ? 'Resultado por verificar' : 'No se timbró el sustituto', e instanceof Error ? e.message : 'Error.')
    } finally { setTimbrando(false) }
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!timbrando) onOpenChange(v) }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Replace className="w-5 h-5 text-theme-text" />Sustituir {serieFolio(c)}</DialogTitle>
          <DialogDescription>Se timbra un CFDI nuevo relacionado (tipo 04) con otro folio. Cuando quede vigente se pide la cancelación del anterior con motivo 01.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3" inert={timbrando}>
          <SelectorReceptor org={org} clienteId={c.cliente?.id ?? c.cliente_id} value={opts.receptor_id ?? (s ? (s.receptor_id ?? 'principal') : undefined)} onCambio={v => setOpts(o => ({ ...o, receptor_id: v }))} disabled={timbrando} etiqueta="Receptor del sustituto" />
          <MonedaTc monedaFactura={c.moneda_factura ?? c.moneda} info={s?.tipo_cambio_info} opciones={opts} conMoneda onCambio={setOpts} disabled={vista.loading || timbrando} />
          {vista.loading && <p role="status" className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Armando el sustituto…</p>}
          {vista.error && <p role="alert" className="text-xs text-red-700">{vista.error}</p>}
          {s && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                <p className="text-slate-600">Folio nuevo <b className="font-mono">{s.folio}</b> · {s.receptor?.nombre} · {s.receptor?.rfc || <span className="text-red-600">sin RFC</span>} · método {s.metodo_pago} · forma {s.forma_pago}</p>
                <p className="text-right"><span className="block text-lg font-bold tabular-nums">{formatMoney(s.totales?.cfdi?.total, s.totales?.cfdi?.moneda ?? s.moneda_cfdi)}</span>
                  <span className="text-[11px] text-slate-500">antes {formatMoney(s.totales?.anterior?.total, s.totales?.anterior?.moneda)}{s.totales?.diferencia ? ` · diferencia ${formatMoney(s.totales.diferencia)}` : ''}</span></p>
              </div>
              {!!s.facturas?.length && <p className="text-xs text-slate-600">Facturas: {s.facturas.map(f => `${f.invoice_number} (${formatMoney(f.porcion?.total)})`).join(' · ')}</p>}
              <Mensajes bloqueantes={s.bloqueantes} avisos={s.avisos} titulo="No se puede sustituir todavía:" />
              {s.requiere_confirmar_tipo_cambio && (
                <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                  <input type="checkbox" className="mt-0.5" checked={confirmarTc} onChange={e => setConfirmarTc(e.target.checked)} />
                  Confirmo el tipo de cambio {s.tipo_cambio_info?.valor} aunque se aleja {s.tipo_cambio_info?.desviacion_vs_fix_pct}% del FIX de Banxico.
                </label>
              )}
              {!!s.referencias?.length && <p className="text-[10px] text-slate-500">PDF: {s.referencias.join(' · ')}</p>}
              <label className="flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" className="mt-0.5" checked={entiendo} onChange={e => setEntiendo(e.target.checked)} />
                Entiendo que se timbra un CFDI nuevo y que el anterior se cancela ({s.cancelacion_anterior?.cuando ?? 'al quedar vigente el sustituto'}).{c.prueba ? ' (Modo prueba: no llega al SAT.)' : ''}</label>
            </div>
          )}
          <ResultadoCfdis org={org} cfdis={resultado} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-10 border-slate-200" disabled={timbrando} onClick={() => onOpenChange(false)}>Cerrar</Button>
            <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!s?.puede_timbrar || !entiendo || timbrando || vista.loading || !!resultado.length || (!!s?.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}>
              {timbrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Replace className="w-4 h-4" />}Timbrar sustituto
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
