import { createContext, useContext } from "react";
import { PageHeader } from "../../shared";

/** Set when a page is shown as a tab of another page: its own big header turns into a slim line. */
export const Embedded = createContext(false);
export function Header(props) {
  const embedded = useContext(Embedded);
  if (!embedded) return <PageHeader {...props} />;
  if (!props.subtitle && !props.right) return null;
  return <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-500">{props.subtitle}</p>
      <div className="flex items-center gap-2">{props.right}</div>
    </div>;
}