/**
 * SectionCard — premium card frame for dashboard chart sections.
 * Subtle border + soft shadow + optional gradient stripe.
 */
import React from 'react';

export default function SectionCard({ title, subtitle, action, children, className = '', accent = '#10B981', testId, contentClassName = '', header }) {
  return (
    <div
      className={`dash-card dash-rise relative overflow-hidden ${className}`}
      data-testid={testId}
    >
      <div className={`p-5 ${contentClassName}`}>
        {(title || action || header) && (
          <div className="mb-3">
            {header ? (
              header
            ) : (
              <div className="flex items-start justify-between">
                <div>
                  {title && (
                    <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold text-stone-900">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
                      {title}
                    </h3>
                  )}

                  {subtitle && (
                    <p className="mt-0.5 pl-4 text-xs text-stone-500">
                      {subtitle}
                    </p>
                  )}
                </div>

                {action}
              </div>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
