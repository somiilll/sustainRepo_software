import React, { useCallback, useRef, useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { calculateFileSha256, findRecordedDuplicate } from '../lib/evidenceHash';

export function useDuplicateEvidenceCheck() {
  const [prompt, setPrompt] = useState(null);
  const resolverRef = useRef(null);

  const settle = useCallback((choice) => {
    resolverRef.current?.(choice);
    resolverRef.current = null;
    setPrompt(null);
  }, []);

  const check = useCallback(async (file, scope, stagedEvidence = [], knownSha256 = null, { allowStagedReuse = false } = {}) => {
    let sha256 = knownSha256;
    try { if (!sha256) sha256 = await calculateFileSha256(file); } catch (error) { console.warn('[Evidence] Hash failed', error); }
    if (!sha256) return { proceed: true, sha256 };
    const staged = stagedEvidence.find((item) => item?.sha256_hash === sha256);
    const recorded = staged ? null : await findRecordedDuplicate(sha256, scope);
    if (!staged && !recorded) return { proceed: true, sha256 };
    const where = staged ? (staged.staged_label ? `${staged.staged_label} in this form` : 'this form') : recorded.location;
    const choice = await new Promise((resolve) => {
      resolverRef.current = resolve;
      setPrompt({ filename: file.name, where, canReuse: Boolean(recorded) || (Boolean(staged) && allowStagedReuse), staged: Boolean(staged) });
    });
    if (choice === 'reuse') return staged ? { proceed: false, sha256, reuseStaged: staged } : { proceed: false, sha256, reuse: recorded };
    return { proceed: choice === 'upload', sha256 };
  }, []);

  const dialog = (
    <AlertDialog open={Boolean(prompt)} onOpenChange={(open) => { if (!open) settle('cancel'); }}>
      <AlertDialogContent data-testid="duplicate-evidence-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle data-testid="duplicate-evidence-dialog-title">Duplicate evidence detected</AlertDialogTitle>
          <AlertDialogDescription data-testid="duplicate-evidence-dialog-description">
            “{prompt?.filename}” has the same content as {prompt?.staged ? 'a file you already added for' : 'a file already uploaded as evidence for'} {prompt?.where}{prompt?.staged ? ' (not saved yet)' : ''}. {prompt?.canReuse ? (prompt?.staged ? 'You can reuse the same file (it is stored once when you save) or add it again.' : 'You can reuse the existing file (no second copy is stored) or upload it again.') : 'Do you want to upload it again?'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle('cancel')} data-testid="duplicate-evidence-cancel-button">Cancel</AlertDialogCancel>
          {prompt?.canReuse && (
            <AlertDialogAction onClick={() => settle('reuse')} className="bg-emerald-700 hover:bg-emerald-800" data-testid="duplicate-evidence-reuse-button">{prompt?.staged ? 'Reuse the same file' : 'Reuse existing file'}</AlertDialogAction>
          )}
          <AlertDialogAction onClick={() => settle('upload')} className={prompt?.canReuse ? 'bg-stone-200 text-stone-900 hover:bg-stone-300' : 'bg-emerald-700 hover:bg-emerald-800'} data-testid="duplicate-evidence-confirm-button">Upload anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [check, dialog];
}
