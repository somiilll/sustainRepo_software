/** A question that was completed from the details form ends with "(Data: X; Item: Y)": show the words you typed and the choices as tags. */
const PHRASE = { dataset: "Data", source: "Item", measure: "Measure" };
const TAIL = /^([\s\S]*?)\s*\(((?:Data|Item|Measure): [^;()]+(?:; (?:Data|Item|Measure): [^;()]+)*)\)$/;
export function splitQuestion(question) {
    const m = TAIL.exec(question ?? "");
    return m ? { text: m[1], tags: m[2].split("; ") } : { text: question ?? "", tags: [] };
}
export function detailTags(details) {
    return (details ?? []).filter((d) => PHRASE[d.key] && String(d.value ?? "").trim()).map((d) => `${PHRASE[d.key]}: ${d.value}`);
}
export function QuestionBubble({ text, tags }) {
    return (<div className="flex justify-end">
      <div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[14.5px] text-white" data-testid="question-bubble">
        {text}
        {tags.length > 0 && (<div className="mt-1.5 flex flex-wrap justify-end gap-1.5">{tags.map((t) => <span key={t} className="rounded-full bg-white/20 px-2 py-0.5 text-[11.5px] font-medium">{t}</span>)}</div>)}
      </div>
    </div>);
}
