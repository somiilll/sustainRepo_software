import { Settings2 } from "lucide-react";
import { FormSection, PageHeader } from "../../ui";
const P = ({ children, className = "" }) => <p className={`text-sm leading-relaxed text-ink ${className}`}>{children}</p>;
export default function Methodology() {
    return (<div>
      <PageHeader icon={<Settings2 size={22}/>} title="Methodology" subtitle="How scores become material topics - and material topics become KPIs"/>
      <div className="max-w-4xl space-y-5 p-6">
        <FormSection title="Traditional materiality (classic matrix)">
          <div className="space-y-2">
            <P>Each topic gets two scores on a 1–5 scale. <b>Y - stakeholder importance</b> is the weighted mean across stakeholder groups of each group's mean score. <b>X - business importance</b> is the weighted mean of four criteria: financial, regulatory, reputational and strategic.</P>
            <P>Priority is <b>High</b> when both axes reach their cut-offs, <b>Medium</b> when one does and <b>Low</b> otherwise. By default only High topics are material (configurable: either axis). Cut-offs default to 3.0 and can be moved in the Results step to see the effect.</P>
          </div>
        </FormSection>
        <FormSection title="Topic lists and scoring scales (double materiality)">
          <div className="space-y-2">
            <P>A double assessment uses either the <b>GRI topics</b> or the <b>ESRS topics</b> (E1 to G1), chosen when it is created. Each ESRS topic is linked to the GRI topic standards that cover the same ground, so the GRI disclosures and KPIs still switch on. These links are SustainRepo's own judgement: check them against the published GRI and ESRS material before an EU filing.</P>
            <P>Every level from 1 to 5 has a written description (edit them in Setup), shown in the scoring form and printed in the report, so that two scorers read "scale 4" the same way. Each topic also offers <b>starter ideas</b>: typical impacts, risks and opportunities for its sector, with nothing pre-scored. Respondents can propose topics we missed; you decide whether to add them.</P>
          </div>
        </FormSection>
        <FormSection title="Business reviewers (optional, traditional)">
          <div className="space-y-2">
            <P>Instead of, or as well as, your team scoring importance to the business, leaders and department heads can score it through their own survey link. They rate each topic on the four lenses (financial, regulatory, reputational, strategic); each lens is averaged across all scores for the topic and combined with the lens weights as usual.</P>
          </div>
        </FormSection>
        <FormSection title="Double materiality (GRI topics, ESRS-style scoring)">
          <div className="space-y-2">
            <P><b>Impacts</b> (positive and negative) are scored on severity - scale, scope and, for negative impacts only, irremediability (mean of the three, or the highest). Actual impacts use severity alone. Potential impacts are scaled by likelihood (severity × likelihood ÷ 5); for a <b>potential negative human-rights impact severity takes precedence over likelihood</b>.</P>
            <P><b>Risks and opportunities</b> are scored as magnitude × likelihood ÷ 5. A topic's impact and financial scores are the highest (or mean) of its IROs - or typed directly at topic level in top-down mode.</P>
            <P>A topic is material if its impact score <i>or</i> its financial score reaches the cut-off. Expert judgement can override the result, but only with a written justification that is shown in the report.</P>
            <P className="text-ink-soft">The simplified ESRS were adopted by the European Commission in July 2026 and apply to financial years starting on or after 1 January 2027. Secondary sources give different regulation numbers - check EUR-Lex before citing one in a published report.</P>
          </div>
        </FormSection>
        <FormSection title="Financial materiality">
          <div className="space-y-2">
            <P>Your team scores each topic on the <b>magnitude</b> of its possible financial effect (cash flows, performance, cost of capital) and its <b>likelihood</b>, both from 1 to 5 (decimals allowed). <b>Score = magnitude × likelihood ÷ 5</b>; a topic is material when the score reaches the cut-off (default 3.0).</P>
            <P>The matrix has likelihood on the horizontal axis and magnitude on the vertical axis; the dashed curve marks where the score equals the cut-off. Stakeholders are not surveyed in this type. Topics come from the GRI topic standards.</P>
          </div>
        </FormSection>
        <FormSection title="From materiality to KPIs">
          <div className="space-y-2">
            <P>On approval, the assessment publishes a <b>reporting scope</b> for its financial year: every disclosure of each material topic, GRI 3-3 per material topic, plus always-required items (GRI 2, GRI 3-1/3-2 and any always-on KPIs you configure). SustainRepo's KPI and reporting screens show only these. Admin overrides add a KPI with a recorded reason; mandatory items cannot be removed.</P>
            <P>Until an assessment is approved for a year, nothing is hidden.</P>
            <P>The GRI standard in force when the financial year's report is published decides the KPI ids. The older ids stay in scope so existing KPIs keep matching.</P>
          </div>
        </FormSection>
        <FormSection title="How topics are suggested (no AI)">
          <div className="space-y-2">
            <P>The <b>Suggested</b> tab uses fixed rules, not AI. Every suggestion shows why the topic matters in your sector and where that comes from:</P>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li><b>Sector standards (strongest):</b> for oil &amp; gas (GRI 11), coal (GRI 12), agriculture, aquaculture and fishing (GRI 13) and mining (GRI 14) the topics come from those standards' own list of <i>likely material topics</i>, read from the PDFs and mapped to GRI topic standards.</li>
              <li><b>Iron &amp; steel and metals &amp; mining:</b> also checked against the disclosure topics of the SASB industry standards (as listed in an ISSB staff paper, September 2024).</li>
              <li><b>Other sectors:</b> SustainRepo's own indicative profile for the sector, with one plain sentence per core topic on why it matters there. This is a judgement call, not published guidance, and the screen and the report say so.</li>
              <li><b>Your data:</b> a large Scope 1 or Scope 2 share raises emissions or energy; 500+ employees add employment topics; 10+ suppliers add supplier assessment and procurement; industrial facilities add health &amp; safety and waste; operations in 3+ countries add tax and communities.</li>
              <li>A baseline of topics relevant to almost every organisation (economic performance, anti-corruption, energy, emissions, employment, health &amp; safety, diversity) always gets a point.</li>
            </ul>
            <P>Scores add up to a high / medium / low level. It is a starting list to validate with stakeholders, not a conclusion.</P>
          </div>
        </FormSection>
        <FormSection title="Cut-offs, the sector cross-check and the scoring panel">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li><b>Cut-offs are set in Setup, with the reasoning written down.</b> The suggested values are SustainRepo's guidance: no standard sets a cut-off for an industry. Once scoring has started, a cut-off can only be changed with a written reason, which is kept in the history and printed in the report.</li>
            <li><b>Sector cross-check (Approval step).</b> Topics that are core for the sector but are left out or not material are listed, and the team can record why. It is comply-or-explain: it informs the approver and the reader, it does not block approval.</li>
            <li><b>Scoring panel (double materiality).</b> Several people can score the same impacts, risks and opportunities through personal links. The median of the complete scores is used for each input; a spread of two points or more is flagged. If the team changes a score by hand, the team's value stands until it switches back to the panel median.</li>
            <li><b>Evidence.</b> Each impact, risk or opportunity can carry a note on the evidence and up to five files (5 MB each).</li>
            <li><b>UN Sustainable Development Goals.</b> The SDG numbers shown beside topics come from GRI's own document "Linking the SDGs and the GRI Standards" (March 2020).</li>
            <li><b>ESRS topics.</b> The links between ESRS topics and GRI standards were checked against the GRI-ESRS Interoperability Index (GRI and EFRAG, November 2024). GRI 206 and 207 are not ESRS matters and are kept under G1 as the organisation's own topics.</li>
            <li><b>BRSR table (Excel).</b> The column headings are those of SEBI's BRSR format (Annexure I, May 2021) for the entity's material responsible business conduct issues.</li>
          </ul>
        </FormSection>
        <FormSection title="Limits to be aware of">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Sector and signal-based topic suggestions are rules, not advice - validate with stakeholders.</li>
            <li>Only four sectors (GRI 11 to 14) and two SASB industries have a published basis for their typical topics. For every other sector the list is SustainRepo's own.</li>
            <li>Scoring-panel links are not emailed: copy each person's link and send it yourself.</li>
            <li>The ESRS topic list follows the 2023 standards. Revised ESRS were adopted by the European Commission in July 2026; check the list against them before an EU filing.</li>
            <li>The BRSR Core mapping to GRI is indicative.</li>
            <li>Survey invitation emails need SMTP settings on the server; until then they are only logged to the outbox and the shared link can be copied.</li>
            <li>Facilities, sector and GHG totals are mock data until the SustainRepo adapter is wired.</li>
          </ul>
        </FormSection>
      </div>
    </div>);
}
