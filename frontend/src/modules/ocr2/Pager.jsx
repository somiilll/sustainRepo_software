import React from 'react';
import { Button } from '../../components/ui/button';

const AROUND = 2;

/** 1 … 4 5 [6] 7 8 … 89: the first page, the last page and the pages around the current one. */
const pageList = (current, pages) => {
  const wanted = [...new Set([0, pages - 1, ...Array.from({ length: AROUND * 2 + 1 }, (_, i) => current - AROUND + i)])]
    .filter((n) => n >= 0 && n < pages)
    .sort((a, b) => a - b);
  return wanted.flatMap((n, i) => (i && n - wanted[i - 1] > 1 ? [`gap-${n}`, n] : [n]));
};

export const Pager = ({ current, pages, onPage }) => {
  const step = (label, target, disabled, id) => (
    <Button size="sm" variant="outline" disabled={disabled} onClick={() => onPage(target)} data-testid={`ocr-page-${id}`}>{label}</Button>
  );
  return (
    <nav className="flex flex-wrap items-center gap-1" aria-label="Pages" data-testid="ocr-pager">
      {step('First', 0, current === 0, 'first')}
      {step('Previous', current - 1, current === 0, 'prev')}
      {pageList(current, pages).map((n) => (typeof n === 'string'
        ? <span key={n} className="px-1 text-stone-400">…</span>
        : <Button key={n} size="sm" variant={n === current ? 'default' : 'ghost'} aria-current={n === current ? 'page' : undefined}
            onClick={() => n !== current && onPage(n)} data-testid={`ocr-page-number-${n + 1}`}>{n + 1}</Button>))}
      {step('Next', current + 1, current >= pages - 1, 'next')}
      {step('Last', pages - 1, current >= pages - 1, 'last')}
    </nav>
  );
};
