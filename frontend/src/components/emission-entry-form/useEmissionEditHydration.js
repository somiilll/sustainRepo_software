import { useEffect } from 'react';









// Import Step components for modular form rendering













import { resolveEmissionQuantity } from '../../modules/ghg/emissions/shared/utils/emissionQuantity';




const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const createC6TripId = () => `c6-trip-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const EMPTY_SPEND_CURRENCY_MAP = {};


// Helper to check if unit is volume-based (from centralized units)


// Density dimension-mismatch helpers (canonical source: shared/utils/unitHelpers.js)
// isDensityRequiredForQtyBasis moved with the field derivation into modules/ghg/config.
import { normalizeCustomFuelCalorificValueUnit, normalizeCustomFuelCompoundUnit, normalizeCustomFuelDensityUnit, normalizeCustomFuelQuantityUnit } from '../../modules/ghg/emissions/shared/utils/unitHelpers';


// Shared GHG configuration layer: resolved config + explicit context -> fields






export function useEmissionEditHydration(ctx) {
  const {
    editingEmission,
    fuelDatabase,
    scope3EFData,
    fugitiveEmissionsData,
    setFacilityId,
    setScope,
    setCategory,
    setFuelId,
    setFrequencyType,
    assignedReportingPeriod,
    setReportingYear,
    setReportingYearType,
    setNotes,
    setResponsiblePerson,
    setResponsiblePersonDesignation,
    setResponsiblePersonContact,
    setBiogenicScopeSelection,
    setScope3Method,
    setSpendCurrencyConversionMethod,
    setScope3ActivityType,
    setScope3Subcategory,
    setTypeOfProduct,
    setScope3ActivityId,
    setScope3CustomActivity,
    setUseCustomActivity,
    setEmployees,
    setEmployeeMonthlyTotals,
    setEmployeeYearlyTotal,
    setDecisionFieldValues,
    setMonthlyData,
    setYearlyData,
  } = ctx;

  useEffect(() => {
      if (!editingEmission) return;
      
      // Import the hydration utility dynamically to avoid circular deps
      import('../../pages/emissions/utils/hydrateEmissionForm').then(({ hydrateEmissionForm }) => {
        const hydrated = hydrateEmissionForm(editingEmission, {
          fuelDatabase,
          scope3EFData,
          fugitiveEmissionsData,
        });
        
        // Hydrate basic selection fields (Step 1)
        if (editingEmission.facility_id) {
          setFacilityId(editingEmission.facility_id);
        }
        if (editingEmission.scope) {
          setScope(editingEmission.scope);
        }
        if (editingEmission.category) {
          setCategory(editingEmission.category);
        }
        if (editingEmission.fuel_database_id) {
          setFuelId(editingEmission.fuel_database_id);
        } else if (editingEmission.fuel_type) {
          // Try to find matching fuel by name
          const matchingFuel = fuelDatabase.find(f => 
            f.fuel_name === editingEmission.fuel_type || 
            f.name === editingEmission.fuel_type
          );
          if (matchingFuel) {
            setFuelId(matchingFuel.id);
          }
        }
        
        // Hydrate frequency type
        if (hydrated.frequencyType) {
          setFrequencyType(hydrated.frequencyType);
        }
        
        // Hydrate reporting period
        if (assignedReportingPeriod?.reporting_year) {
          setReportingYear(assignedReportingPeriod.reporting_year);
          setReportingYearType(assignedReportingPeriod.reporting_year_type);
        } else if (editingEmission.reporting_period) {
          const rp = editingEmission.reporting_period;
          // Extract year from reporting period (e.g., "2024-01" or "FY2024")
          const yearMatch = rp.match(/(\d{4})/);
          if (yearMatch) {
            setReportingYear(yearMatch[1]);
          }
        }
        
        // Hydrate notes
        if (editingEmission.notes) {
          setNotes(editingEmission.notes);
        }
        
        // Hydrate responsible person info
        if (editingEmission.responsible_person) {
          setResponsiblePerson(editingEmission.responsible_person);
        }
        if (editingEmission.responsible_person_designation) {
          setResponsiblePersonDesignation(editingEmission.responsible_person_designation);
        }
        if (editingEmission.responsible_person_contact) {
          setResponsiblePersonContact(editingEmission.responsible_person_contact);
        }
        
        // Hydrate biogenic scope selection using hydrated values
        if (editingEmission.scope === 'biogenic') {
          setBiogenicScopeSelection(hydrated.biogenicScopeSelection);
        }
        
        // Hydrate Scope 3 fields using hydrated values
        if (editingEmission.scope === 'scope3' || 
            (editingEmission.scope === 'biogenic' && hydrated.biogenicScopeSelection === 'scope3')) {
          setScope3Method(hydrated.scope3Method);
          setSpendCurrencyConversionMethod(hydrated.spendCurrencyConversionMethod || 'standard');
          setScope3ActivityType(hydrated.scope3ActivityType);
          setScope3Subcategory(hydrated.scope3Subcategory);
          setTypeOfProduct(hydrated.typeOfProduct);
          setScope3ActivityId(hydrated.scope3ActivityId);
          setScope3CustomActivity(hydrated.scope3CustomActivity);
          setUseCustomActivity(hydrated.useCustomActivity);
          
          // Hydrate employee data for C7
          if (hydrated.employees?.length > 0) {
            setEmployees(hydrated.employees);
            setEmployeeMonthlyTotals(hydrated.employeeMonthlyTotals);
            setEmployeeYearlyTotal(hydrated.employeeYearlyTotal);
          }
        }
        
        // Hydrate calculation methodology from dynamic_field_values
        // If record has carbon_content/composition_of_carbon, it was carbon composition method
        // If record has ef_quantity, it was qty basis method
        const savedDynamicValues = editingEmission.dynamic_field_values || {};
        const savedCalculationMethodology = editingEmission.calculation_methodology
          || savedDynamicValues.calculation_methodology;
        const calculationMethodology = typeof savedCalculationMethodology === 'object'
          ? savedCalculationMethodology?.value
          : savedCalculationMethodology;
        const dfvKeys = Object.keys(savedDynamicValues);
        if (calculationMethodology) {
          setDecisionFieldValues(prev => ({ ...prev, calculation_methodology: calculationMethodology }));
        } else if (dfvKeys.includes('carbon_content') || dfvKeys.includes('composition_of_carbon')) {
          setDecisionFieldValues(prev => ({ ...prev, calculation_methodology: 'using_carbon_composition' }));
        } else if (dfvKeys.includes('ef_quantity')) {
          setDecisionFieldValues(prev => ({ ...prev, calculation_methodology: 'using_qty_basis_ef' }));
        }
        
        // Hydrate monthly data for monthly frequency
        if (editingEmission.frequency_type === 'monthly' || !editingEmission.frequency_type) {
          const dfv = editingEmission.dynamic_field_values || editingEmission.inputs || {};
          const monthKey = editingEmission.reporting_period?.split('-')[1]; // e.g., "01" from "2024-01"
          
          if (monthKey) {
            const monthData = {};
            Object.entries(dfv).forEach(([key, val]) => {
              if (val && typeof val === 'object' && 'value' in val) {
                monthData[key] = val.value;
                if (val.unit) {
                  monthData[`${key}_unit`] = val.unit;
                }
              } else {
                monthData[key] = val;
              }
            });
            if (editingEmission.is_custom_fuel) {
              const savedQty = dfv.qty;
              const savedQtyUnit = typeof savedQty === 'object' ? savedQty.unit : '';
              monthData.custom_qty_unit = normalizeCustomFuelQuantityUnit(savedQtyUnit
                || resolveEmissionQuantity(editingEmission).unit
                || 'kg');
              if (monthData.density_unit) {
                monthData.density_unit = normalizeCustomFuelDensityUnit(monthData.density_unit);
              }
              if (monthData.custom_ef_unit) {
                monthData.custom_ef_unit = normalizeCustomFuelCompoundUnit(monthData.custom_ef_unit);
              }
              if (monthData.custom_cv_unit) {
                monthData.custom_cv_unit = normalizeCustomFuelCalorificValueUnit(monthData.custom_cv_unit);
              }
            }
            
            // Also include calculated values if they exist
            if (editingEmission.co2e_emissions !== undefined) {
              monthData.calculatedCO2e = editingEmission.co2e_emissions;
            }
            if (editingEmission.co2_emissions !== undefined) {
              monthData.calculatedCO2 = editingEmission.co2_emissions;
            }
            
            // Hydrate flight/airport data if present
            if (editingEmission.from_airport) {
              monthData.from_airport = editingEmission.from_airport;
            }
            if (editingEmission.to_airport) {
              monthData.to_airport = editingEmission.to_airport;
            }
            if (editingEmission.flight_distance) {
              const fd = editingEmission.flight_distance;
              monthData.km_travelled = typeof fd === 'object' ? fd.value : fd;
              monthData.flight_distance_method = typeof fd === 'object' ? fd.method : null;
              monthData.flight_distance_overridden = typeof fd === 'object' ? fd.overridden : false;
              monthData.flight_distance_manual = typeof fd === 'object' ? fd.method === 'MANUAL' : false;
            }
            
            setMonthlyData(prev => ({
              ...prev,
              [monthKey]: monthData
            }));
          }
        }
        
        // Hydrate yearly data for yearly frequency
        if (editingEmission.frequency_type === 'yearly') {
          const dfv = editingEmission.dynamic_field_values || editingEmission.inputs || {};
          const yearData = {};
          Object.entries(dfv).forEach(([key, val]) => {
            if (val && typeof val === 'object' && 'value' in val) {
              yearData[key] = val.value;
              if (val.unit) {
                yearData[`${key}_unit`] = val.unit;
              }
            } else {
              yearData[key] = val;
            }
          });
          if (editingEmission.is_custom_fuel) {
            const savedQty = dfv.qty;
            const savedQtyUnit = typeof savedQty === 'object' ? savedQty.unit : '';
            yearData.custom_qty_unit = normalizeCustomFuelQuantityUnit(savedQtyUnit
              || resolveEmissionQuantity(editingEmission).unit
              || 'kg');
            if (yearData.density_unit) {
              yearData.density_unit = normalizeCustomFuelDensityUnit(yearData.density_unit);
            }
            if (yearData.custom_ef_unit) {
              yearData.custom_ef_unit = normalizeCustomFuelCompoundUnit(yearData.custom_ef_unit);
            }
            if (yearData.custom_cv_unit) {
              yearData.custom_cv_unit = normalizeCustomFuelCalorificValueUnit(yearData.custom_cv_unit);
            }
          }
          
          // Also include calculated values
          if (editingEmission.co2e_emissions !== undefined) {
            yearData.calculatedCO2e = editingEmission.co2e_emissions;
          }
          if (editingEmission.co2_emissions !== undefined) {
            yearData.calculatedCO2 = editingEmission.co2_emissions;
          }
          
          // Hydrate flight/airport data if present
          if (editingEmission.from_airport) {
            yearData.from_airport = editingEmission.from_airport;
          }
          if (editingEmission.to_airport) {
            yearData.to_airport = editingEmission.to_airport;
          }
          if (editingEmission.flight_distance) {
            const fd = editingEmission.flight_distance;
            yearData.km_travelled = typeof fd === 'object' ? fd.value : fd;
            yearData.flight_distance_method = typeof fd === 'object' ? fd.method : null;
            yearData.flight_distance_overridden = typeof fd === 'object' ? fd.overridden : false;
            yearData.flight_distance_manual = typeof fd === 'object' ? fd.method === 'MANUAL' : false;
          }
          
          setYearlyData(prev => ({
            ...prev,
            ...yearData
          }));
        }
      }).catch(err => {
        console.error('Failed to load hydration utility:', err);
        // Fall back to basic hydration
        if (editingEmission.facility_id) setFacilityId(editingEmission.facility_id);
        if (editingEmission.scope) setScope(editingEmission.scope);
        if (editingEmission.category) setCategory(editingEmission.category);
      });
      
    }, [editingEmission?.id, fuelDatabase]);

  return {  };
}
