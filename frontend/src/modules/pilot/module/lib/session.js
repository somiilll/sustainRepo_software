/**
 * What Repo-Pilot remembers while you move to another section and come back: the open conversation, what you were
 * searching in, and the question you had half typed. It lives in memory, so a reload, a new tab or a restart starts fresh,
 * and "New question" clears it. The host calls clearPilotSession() on sign-out.
 */
import { useCallback, useState } from "react";
const fresh = () => ({ thread: [], picked: null, question: "", chosen: null, docIds: [], appData: true, sessionId: null });
let session = fresh();
export function clearPilotSession() {
    session = fresh();
}
/** The half-typed question is kept without re-rendering the page on every key. */
export function rememberQuestion(text) {
    session.question = text;
}
export function savedQuestion() {
    return session.question ?? "";
}
/** useState that also keeps the value in the session, so it survives leaving and returning to the page. */
export function useSessionState(key) {
    const [value, setValue] = useState(session[key]);
    const set = useCallback((next) => {
        // The session is updated first, so an answer that arrives after you have left the page still lands in the conversation.
        const v = typeof next === "function" ? next(session[key]) : next;
        session[key] = v;
        setValue(v);
    }, [key]);
    return [value, set];
}
