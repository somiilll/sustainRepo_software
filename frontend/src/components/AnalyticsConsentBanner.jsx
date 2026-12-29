import React, { useEffect, useState } from 'react';

const KEY = 'analytics_consent';

const applyConsent = (value) => {
  const ph = window.posthog;
  if (!ph) return;
  if (value === 'granted') ph.opt_in_capturing?.();
  else ph.opt_out_capturing?.();
};

export const AnalyticsConsentBanner = () => {
  const [choice, setChoice] = useState(() => localStorage.getItem(KEY));

  useEffect(() => {
    if (choice) applyConsent(choice);
  }, [choice]);

  if (choice) return null;

  const decide = (value) => {
    localStorage.setItem(KEY, value);
    setChoice(value);
  };

  return (
    <div
      data-testid="analytics-consent-banner"
      className="fixed bottom-4 left-4 z-[100] max-w-sm rounded-lg border border-slate-200 bg-white p-4 shadow-lg"
    >
      <p className="text-sm text-slate-700">
        We use analytics cookies to understand how SustainRepo is used and improve it. You can accept or decline.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          data-testid="analytics-consent-accept-button"
          onClick={() => decide('granted')}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700"
        >
          Accept
        </button>
        <button
          type="button"
          data-testid="analytics-consent-decline-button"
          onClick={() => decide('denied')}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          Decline
        </button>
      </div>
    </div>
  );
};
