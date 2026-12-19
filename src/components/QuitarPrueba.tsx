import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Eraser, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { StatusModalType } from '@/components/StatusModal'
import { getQuitarPrueba, quitarPrueba, type Cfdi, type RevisionQuitarPrueba } from '@/lib/cfdi'

// Quitar un CFDI de PRUEBA que el SAT no tiene: primero se consulta al SAT y se muestra su respuesta; luego se confirma.
// No pide cancelación: el CFDI queda como "Quitado (prueba, sin cancelación)". El servidor revalida y responde 409 si no procede.
export function DialogoQuitarPrueba({ org, c, open, onOpenChange, onListo, avisar }: {
  org: string; c: Cfdi; open: boolean; onOpenChange: (v: boolean) => void; onListo: () => void
  avisar: (title: string, message: string, type?: StatusModalType) => void
}) {
  const [rev, setRev] = useState<{ data: RevisionQuitarPrueba | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [entiendo, setEntiendo] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    let vivo = true
    setEntiendo(false)
    setRev({ data: null, loading: true, error: '' })
    getQuitarPrueba(org, c.id)
      .then(d => { if (vivo) setRev({ data: d, loading: false, error: '' }) })
      .catch(e => { if (vivo) setRev({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo consultar al SAT.' }) })
    return () => { vivo = false }
  }, [open, org, c.id])

  const quitar = async () => {
    if (busy || !entiendo || !rev.data?.se_puede_quitar) return
    setBusy(true)
    try {
      await quitarPrueba(org, c.id)
      onOpenChange(false)
      toast.success('CFDI de prueba quitado (sin cancelación).')
      onListo()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      avisar(incierto ? 'Resultado por verificar' : 'No se quitó', e instanceof Error ? e.message : 'Error.')
    } finally { setBusy(false) }
  }

  const d = rev.data, sat = d?.sat, q = d?.consulta_sat
  const folio = [c.serie, c.folio].filter(Boolean).join('-') || `#${c.id}`
  return (
    <Dialog open={open} onOpenChange={v => { if (!busy) onOpenChange(v) }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Eraser className="w-5 h-5 text-amber-700" />Quitar {folio} (prueba)</DialogTitle>
          <DialogDescription>Solo para CFDI de prueba que el SAT no tiene. No se pide cancelación: el CFDI queda como quitado y su factura vuelve a quedar por timbrar.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          {rev.loading && <p role="status" className="text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Consultando al SAT…</p>}
          {rev.error && <p role="alert" className="text-red-700">{rev.error}</p>}
          {d && (
            <div data-sat className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-1">
              <p className="font-semibold text-slate-800">Respuesta del SAT</p>
              <p>{sat?.no_encontrado ? 'El SAT no tiene este CFDI.' : sat?.estado ? `Estado: ${sat.estado}` : 'Sin respuesta del SAT.'}
                {sat?.codigo ? ` · ${sat.codigo}` : ''}{sat?.es_cancelable ? ` · ${sat.es_cancelable}` : ''}{sat?.estatus_cancelacion ? ` · ${sat.estatus_cancelacion}` : ''}</p>
              {q && <p className="text-[11px] text-slate-500 break-all">Consulta: emisor {q.rfc_emisor ?? '—'} · receptor {q.rfc_receptor ?? '—'} · total {q.total ?? '—'} · UUID {q.uuid ?? '—'}</p>}
            </div>
          )}
          {!!d?.bloqueantes.length && <ul role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700 list-disc pl-5">{d.bloqueantes.map(b => <li key={b}>{b}</li>)}</ul>}
          {!!d?.avisos.length && <ul className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 list-disc pl-5">{d.avisos.map(a => <li key={a}>{a}</li>)}</ul>}
          {d?.se_puede_quitar && (
            <label className="flex items-start gap-2 text-slate-700"><input type="checkbox" className="mt-0.5" checked={entiendo} onChange={e => setEntiendo(e.target.checked)} />
              Entiendo que el CFDI {folio} se quita sin cancelación y no se puede deshacer.</label>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-10 border-slate-200" disabled={busy} onClick={() => onOpenChange(false)}>No quitar</Button>
            <Button className="h-10 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white" disabled={busy || !entiendo || !d?.se_puede_quitar} onClick={() => void quitar()}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eraser className="w-4 h-4" />}Quitar (prueba)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
