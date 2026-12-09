/** Reasoning depth the person chose: Standard (faster, cheaper) or Deep (more careful). One choice for the whole add-on, remembered in this browser. */
import { useCallback, useEffect, useState } from "react";
const KEY = "sustainrepo.pilot.mode";
const read = () => {
    try {
        return localStorage.getItem(KEY) === "deep" ? "deep" : "standard";
    }
    catch {
        return "standard";
    }
};
let current = read();
const listeners = new Set();
export function useMode() {
    const [mode, setLocal] = useState(current);
    const set = useCallback((m) => {
        current = m;
        try {
            localStorage.setItem(KEY, m);
        }
        catch { /* private window: the choice lasts until reload */ }
        listeners.forEach((l) => l(m));
    }, []);
    // keep every picker on the page in step
    useEffect(() => { listeners.add(setLocal); return () => { listeners.delete(setLocal); }; }, []);
    return [mode, set];
}
export const getMode = () => current;
