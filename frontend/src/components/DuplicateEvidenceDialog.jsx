import React, { useCallback, useRef, useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { calculateFileSha256, findRecordedDuplicate } from '../lib/evidenceHash';

export function useDuplicateEvidenceCheck() {
  const [prompt, setPrompt] = useState(null);
  const resolverRef = useRef(null);

  const settle = useCallback((proceed) => {
    resolverRef.current?.(proceed);
    resolverRef.current = null;
    setPrompt(null);
  }, []);

  const check = useCallback(async (file, scope, stagedEvidence = [], knownSha256 = null) => {
    let sha256 = knownSha256;
    try { if (!sha256) sha256 = await calculateFileSha256(file); } catch (error) { console.warn('[Evidence] Hash failed', error); }
    if (!sha256) return { proceed: true, sha256 };
    const staged = stagedEvidence.find((item) => item?.sha256_hash === sha256);
    const recorded = staged ? null : await findRecordedDuplicate(sha256, scope);
    if (!staged && !recorded) return { proceed: true, sha256 };
    const where = staged ? 'the files you have already added in this form' : recorded.location;
    const proceed = await new Promise((resolve) => {
      resolverRef.current = resolve;
      setPrompt({ filename: file.name, where });
    });
    return { proceed, sha256 };
  }, []);

  const dialog = (
    <AlertDialog open={Boolean(prompt)} onOpenChange={(open) => { if (!open) settle(false); }}>
      <AlertDialogContent data-testid="duplicate-evidence-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle data-testid="duplicate-evidence-dialog-title">Duplicate evidence detected</AlertDialogTitle>
          <AlertDialogDescription data-testid="duplicate-evidence-dialog-description">
            “{prompt?.filename}” has the same content as a file already uploaded as evidence for {prompt?.where}. Do you want to upload it again?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle(false)} data-testid="duplicate-evidence-cancel-button">Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)} className="bg-emerald-700 hover:bg-emerald-800" data-testid="duplicate-evidence-confirm-button">Upload anyway</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return [check, dialog];
}
