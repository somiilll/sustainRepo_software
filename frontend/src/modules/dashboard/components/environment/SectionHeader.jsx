import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function SectionHeader({ icon: Icon, color, tint, title, subtitle, to, linkLabel, testId }) {
  return (
    <div className="flex items-center gap-3 pt-2" data-testid={testId}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ backgroundColor: tint || `${color}1a`, color }}><Icon className="h-4 w-4" /></span>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold leading-tight text-stone-900">{title}</h2>
        <p className="text-xs text-stone-500">{subtitle}</p>
      </div>
      <span className="ml-2 hidden h-px flex-1 bg-stone-200/70 sm:block" />
      <Link to={to} className="ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold hover:underline" style={{ color }} data-testid={`${testId}-link`}>
        {linkLabel} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
