import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { errText } from './api';
import { fmtN } from './utils';

const Line = ({ line, checked, toggle }) => (
  <label className="flex items-start gap-2 border-b border-stone-100 py-1.5 text-sm" data-testid={`ocr-similar-line-${line.item_id}`}>
    <input type="checkbox" className="mt-1" checked={checked} onChange={toggle} data-testid={`ocr-similar-check-${line.item_id}`} />
    <span className="min-w-0 flex-1"><span className="block break-words">{line.item}</span><span className="text-xs text-stone-500">now: {line.current || 'not set'}</span></span>
    <span className="whitespace-nowrap text-xs text-stone-500">{line.quantity != null ? `${fmtN(line.quantity)} ${line.unit || ''}` : ''}</span>
  </label>
);

/** Offered after a reviewer confirms one line: the other open lines of the same product, to confirm together. */
export const SimilarDialog = ({ offer, api, onClose, onApplied }) => {
  const [skip, setSkip] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const count = offer.count - skip.size;
  const toggle = (id) => setSkip((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const apply = async () => {
    setBusy(true);
    try {
      const res = await api.applySimilar(offer.job, offer.itemId, [...skip]);
      toast.success(`${res.applied} line(s) updated`);
      if (res.skipped.length) toast.warning(`${res.skipped.length} line(s) left unchanged: ${res.skipped[0].reason}`);
      onApplied();
    } catch (e) { toast.error(`Could not apply: ${errText(e)}`); setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto" data-testid="ocr-similar-dialog">
        <DialogHeader>
          <DialogTitle>{offer.count} other line{offer.count === 1 ? ' is' : 's are'} the same product</DialogTitle>
          <DialogDescription>Use <b data-testid="ocr-similar-label">{offer.label}</b> for them too? Each line keeps its own quantity and amount.</DialogDescription>
        </DialogHeader>
        <div>{offer.lines.map((line) => <Line key={line.item_id} line={line} checked={!skip.has(line.item_id)} toggle={() => toggle(line.item_id)} />)}</div>
        {offer.count > offer.lines.length && <p className="text-xs text-stone-500">Showing {offer.lines.length} of {offer.count}. The rest are included.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid="ocr-similar-cancel">Only this line</Button>
          <Button onClick={apply} disabled={busy || count === 0} data-testid="ocr-similar-apply">{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Apply to {count} line{count === 1 ? '' : 's'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
