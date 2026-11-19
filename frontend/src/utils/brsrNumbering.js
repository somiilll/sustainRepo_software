/** Question numbering shared by the BRSR reporting module and the tracker. */
export const LEADERSHIP_KEYS = new Set([
  'p1_value_chain_awareness', 'p1_conflict_management_process',
  'env_life_cycle_assessment', 'env_lca_concerns_actions', 'env_recycled_input_material',
  'env_reclaimed_products_packaging', 'p2_reclaimed_products_pct',
  'p3_life_insurance_package', 'p3_value_chain_statutory_dues', 'p3_rehabilitation_injured',
  'transition_assistance_programs', 'p3_value_chain_assessment', 'p3_value_chain_corrective',
  'p4_se_3', 'p4_se_4', 'p4_se_5',
  'p5_business_process_changes', 'p5_hr_due_diligence', 'p5_accessibility_differently_abled',
  'p5_value_chain_hr_assessment', 'p5_value_chain_corrective',
  'p6_water_stress_areas', 'env_assurance_water_stress', 'p6_scope3_emissions', 'env_assurance_ghg_scope3',
  'env_biodiversity_impact', 'env_resource_efficiency_initiatives', 'env_business_continuity_disaster',
  'env_value_chain_impacts', 'env_value_chain_assessment',
  'public_policy_positions',
  'p8_sia_corrective_actions', 'p8_csr_aspirational_districts', 'p8_preferential_procurement',
  'p8_marginalized_groups_procured', 'p8_marginalized_procurement_pct',
  'p8_intellectual_property_traditional', 'p8_ip_corrective_actions', 'p8_csr_beneficiaries',
  'p9_product_info_channels', 'p9_consumer_education', 'p9_service_disruption_mechanism',
  'p9_product_info_beyond_legal', 'p9_consumer_satisfaction_survey',
]);

export const ASSURANCE_NOTE_TEXT = 'Note: Indicate if any independent assessment/ evaluation/assurance has been carried out by an external agency? (Y/N) If yes, name of the external agency.';
export const isAssuranceNote = (config) => config.question_key.startsWith('env_assurance_');
const CONTINUATION_KEYS = new Set([
  'p3_wellbeing_workers', 'p3_wellbeing_spending', 'p3_hazard_identification', 'p3_worker_hazard_reporting', 'p3_non_occupational_healthcare',
  'p5_gross_wages_females', 'top_trade_associations', 'p8_marginalized_groups_procured', 'p8_marginalized_procurement_pct',
  'p9_data_breaches_pii_pct', 'p9_data_breaches_impact', 'p9_consumer_satisfaction_survey',
]);
export const isUnnumbered = (config) => isAssuranceNote(config) || CONTINUATION_KEYS.has(config.question_key);

/** Splits question keys (already in report order) into Essential/Leadership lists and numbers each list like the report. */
export const numberBrsrQuestions = (keys) => {
  const groups = [['Essential Indicators', keys.filter((k) => !LEADERSHIP_KEYS.has(k))], ['Leadership Indicators', keys.filter((k) => LEADERSHIP_KEYS.has(k))]];
  return groups.filter(([, list]) => list.length).map(([title, list]) => {
    let count = 0;
    return { title, items: list.map((key) => ({ key, number: isUnnumbered({ question_key: key }) ? null : ++count })) };
  });
};
