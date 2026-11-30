import { useCallback } from 'react';
import axios from 'axios';


import { toast } from 'sonner';





// Import Step components for modular form rendering


















const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const createC6TripId = () => `c6-trip-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const EMPTY_SPEND_CURRENCY_MAP = {};


// Helper to check if unit is volume-based (from centralized units)


// Density dimension-mismatch helpers (canonical source: shared/utils/unitHelpers.js)
// isDensityRequiredForQtyBasis moved with the field derivation into modules/ghg/config.



// Shared GHG configuration layer: resolved config + explicit context -> fields





export function useC7EmployeeCalculation(ctx) {
  const {
    setIsCalculatingEmployee,
    scope3Method,
    scope3ActivityType,
    useCustomActivity,
    scope3ActivityId,
    filteredScope3Activities,
    dynamicInputFields,
    reportingYearType,
    reportingYear,
    scope3CustomActivity,
    dynamicCategories,
    category,
    getAuthHeader,
    setC7FormulaId,
    setC7FormulaName,
    setEmployees,
    setEmployeeYearlyTotal,
    setEmployeeMonthlyTotals,
    employees,
    frequencyType,
  } = ctx;

  const handleCalculateEmployeeMonth = useCallback(async (employeeId, monthKey, employee) => {
      setIsCalculatingEmployee(true);
      try {
        // Check if this is yearly mode
        const isYearly = monthKey === 'yearly';
        
        // Get input data based on mode
        const inputData = isYearly ? employee.yearly_data : employee.monthly_data?.[monthKey];
        
        if (!inputData?.inputs || Object.keys(inputData.inputs).length === 0) {
          toast.error('Please enter input values first');
          setIsCalculatingEmployee(false);
          return;
        }
  
        // Check if all inputs have values
        const hasValidInputs = Object.values(inputData.inputs).some(v => v !== '' && v !== null && v !== undefined);
        if (!hasValidInputs) {
          toast.error('Please enter at least one input value');
          setIsCalculatingEmployee(false);
          return;
        }
  
        // Validate required fields
        if (!scope3Method) {
          toast.error('Please select a calculation method first');
          setIsCalculatingEmployee(false);
          return;
        }
  
        if (!scope3ActivityType) {
          toast.error('Please select an activity type first');
          setIsCalculatingEmployee(false);
          return;
        }
  
        // Find the matched activity from scope3 EF data - MUST use scope3ActivityId
        const activityType = scope3ActivityType;
        
        // For supplier_basis with custom activity (including "others"), skip activity ID requirement
        // Otherwise require specific activity selection - no fallback to avoid picking wrong EF
        if (!useCustomActivity && !scope3ActivityId) {
          toast.error('Please select a specific activity from the dropdown');
          setIsCalculatingEmployee(false);
          return;
        }
        
        // For custom activity, we don't need a matched activity from the dropdown
        let matchedActivity = null;
        if (!useCustomActivity) {
          matchedActivity = filteredScope3Activities.find(a => a.id === scope3ActivityId);
  
          if (!matchedActivity) {
            toast.error(`Activity not found. Please select a valid activity from the dropdown.`);
            setIsCalculatingEmployee(false);
            return;
          }
        }
        
        // Use the matched activity's emission factor (or null for custom activity - EF comes from user input)
        const efFromActivity = matchedActivity?.emission_factor || null;
        const efUnitFromActivity = matchedActivity?.ef_unit || null;
  
        // Build decision_inputs for decision tree traversal
        const decisionInputs = {
          calculation_method_scope3: scope3Method,
          activity_type: activityType,
        };
  
        // Build inputs for formula execution - format: { variable: { value, unit } }
        const formulaInputs = {};
        Object.entries(inputData.inputs).forEach(([key, value]) => {
          if (!key.endsWith('_unit') && value !== '' && value !== null && value !== undefined) {
            // Find the field config to get the unit
            const fieldConfig = dynamicInputFields.find(f => f.variable === key);
            formulaInputs[key] = {
              value: parseFloat(value),
              unit: inputData.inputs[`${key}_unit`] || fieldConfig?.expectedUnit || fieldConfig?.unit || ''
            };
          }
        });
  
        // Build reporting period for currency conversion lookup (C7 Employee Commuting)
        let c7ReportingPeriod;
        if (isYearly) {
          c7ReportingPeriod = reportingYearType === 'financial' 
            ? `FY ${reportingYear}-${(parseInt(reportingYear) + 1).toString().slice(-2)}`
            : `CY${reportingYear}`;
        } else {
          const monthNumber = {
            jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
            jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
          }[monthKey] || monthKey;
          const actualYear = reportingYearType === 'financial' && Number(monthNumber) <= 3
            ? Number(reportingYear) + 1
            : Number(reportingYear);
          c7ReportingPeriod = `${actualYear}-${monthNumber}`;
        }
  
        // Build context for additional data
        const calcContext = {
          calculation_method_scope3: scope3Method,
          activity_type: activityType,
          reporting_period: c7ReportingPeriod, // For currency conversion year lookup
          reporting_year_type: reportingYearType,
          activity: matchedActivity?.activity || scope3CustomActivity || 'Custom Activity', // For emission factor lookup
          fuel_name: matchedActivity?.activity || scope3CustomActivity || 'Custom Activity', // Alias for property source mapping
          scope3_ef_id: matchedActivity?.id || null,
          use_custom_activity: useCustomActivity,
        };
  
        // Get category ID
        const categoryObj = dynamicCategories.find(c => 
          c.name === category && c.scope_code === 'scope3'
        );
  
        if (!categoryObj) {
          toast.error('Category not found');
          setIsCalculatingEmployee(false);
          return;
        }
  
        const payload = {
          category_id: categoryObj.id,
          decision_inputs: decisionInputs,
          inputs: formulaInputs,
          context: calcContext,
          scope3_ef_id: matchedActivity?.id || null,
        };
  
        // Call calc engine
        const response = await axios.post(
          `${API}/calc-engine/execute-by-category`,
          payload,
          { headers: getAuthHeader() }
        );
  
        if (response.data?.outputs) {
          const co2e = response.data.outputs.co2e?.value || 0;
          
          // Capture formula_id from calculation response
          if (response.data.resolved_formula?.id) {
            setC7FormulaId(response.data.resolved_formula.id);
            setC7FormulaName(response.data.resolved_formula.name || '');
          }
          
          // Store audit log for calculation ledger display
          const auditLog = response.data.audit_log || [];
          const appliedFactors = response.data.applied_factors || {};
          
          // Update employee with calculated emissions and audit data
          setEmployees(prevEmployees => {
            const updatedEmployees = prevEmployees.map(emp => {
              if (emp.id === employeeId) {
                if (isYearly) {
                  // YEARLY MODE: Update yearly_data
                  return {
                    ...emp,
                    yearly_data: {
                      ...emp.yearly_data,
                      emissions: {
                        co2: response.data.outputs.co2?.value || 0,
                        ch4: response.data.outputs.ch4?.value || 0,
                        n2o: response.data.outputs.n2o?.value || 0,
                        co2e: co2e,
                      },
                      calculation_details: {
                        audit_log: auditLog,
                        applied_factors: appliedFactors,
                        formula_id: response.data.resolved_formula?.id || null,
                        formula_version_id: response.data.resolved_formula?.version_id || null,
                        decision_tree_version_id: response.data.resolved_decision_tree?.version_id || null,
                        formula_name: response.data.resolved_formula?.name || '',
                        emission_factor: `${efFromActivity} ${efUnitFromActivity}`,
                        outputs: response.data.outputs,
                      },
                    },
                  };
                } else {
                  // MONTHLY MODE: Update monthly_data
                  return {
                    ...emp,
                    monthly_data: {
                      ...emp.monthly_data,
                      [monthKey]: {
                        ...emp.monthly_data[monthKey],
                        emissions: {
                          co2: response.data.outputs.co2?.value || 0,
                          ch4: response.data.outputs.ch4?.value || 0,
                          n2o: response.data.outputs.n2o?.value || 0,
                          co2e: co2e,
                        },
                        // Store calculation details for ledger display AND formula_id for save
                        calculation_details: {
                          audit_log: auditLog,
                          applied_factors: appliedFactors,
                          formula_id: response.data.resolved_formula?.id || null,
                          formula_version_id: response.data.resolved_formula?.version_id || null,
                          decision_tree_version_id: response.data.resolved_decision_tree?.version_id || null,
                          formula_name: response.data.resolved_formula?.name || '',
                          outputs: response.data.outputs,
                        },
                      },
                    },
                  };
                }
              }
              return emp;
            });
            
            if (isYearly) {
              // For yearly mode, calculate total from all employees' yearly_data
              let yearlyTotalValue = 0;
              updatedEmployees.forEach(emp => {
                yearlyTotalValue += emp.yearly_data?.emissions?.co2e || 0;
              });
              setEmployeeYearlyTotal({ co2e: yearlyTotalValue });
            } else {
              // Recalculate monthly totals
              const newMonthlyTotals = {};
              const monthKeys = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
              monthKeys.forEach(mk => {
                let total = 0;
                updatedEmployees.forEach(emp => {
                  total += emp.monthly_data?.[mk]?.emissions?.co2e || 0;
                });
                if (total > 0) {
                  newMonthlyTotals[mk] = { co2e: total };
                }
              });
              setEmployeeMonthlyTotals(newMonthlyTotals);
              
              // Calculate yearly total from monthly
              const yearlyTotalValue = Object.values(newMonthlyTotals).reduce((sum, m) => sum + (m.co2e || 0), 0);
              setEmployeeYearlyTotal({ co2e: yearlyTotalValue });
            }
            
            return updatedEmployees;
          });
          
          toast.success(`Calculated: ${co2e.toFixed(4)} tCO2e`);
        } else {
          toast.error('No calculation results returned');
        }
      } catch (error) {
        console.error('[MultiEmployee Calc] Error:', error);
        console.error('[MultiEmployee Calc] Error response:', error.response?.data);
        toast.error(error.response?.data?.detail || 'Failed to calculate emissions');
      } finally {
        setIsCalculatingEmployee(false);
      }
    }, [scope3Method, scope3ActivityType, scope3ActivityId, filteredScope3Activities, dynamicCategories, category, dynamicInputFields, getAuthHeader, useCustomActivity, scope3CustomActivity]);
  
  const calculateC7EmployeesForSave = useCallback(async () => {
      const monthNumbers = {
        jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
        jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
      };
      const fail = (message) => ({ error: message });
      if (!scope3Method) return fail('Please select a calculation method first');
      if (!scope3ActivityType) return fail('Please select an activity type first');
      if (!useCustomActivity && !scope3ActivityId) {
        return fail('Please select a specific activity from the dropdown');
      }
  
      const matchedActivity = useCustomActivity
        ? null
        : filteredScope3Activities.find((activity) => activity.id === scope3ActivityId);
      if (!useCustomActivity && !matchedActivity) {
        return fail('Activity not found. Please select a valid activity from the dropdown.');
      }
      const categoryObj = dynamicCategories.find((item) => (
        item.name === category && item.scope_code === 'scope3'
      ));
      if (!categoryObj) return fail('Category not found');
  
      setIsCalculatingEmployee(true);
      try {
        const calculatedEmployees = employees.map((employee) => ({ ...employee }));
        for (let employeeIndex = 0; employeeIndex < calculatedEmployees.length; employeeIndex += 1) {
          let employee = calculatedEmployees[employeeIndex];
          if (!employee.name?.trim()) return fail('Employee Name is required');
          const periods = frequencyType === 'yearly'
            ? ['yearly']
            : Object.entries(employee.monthly_data || {})
              .filter(([, monthData]) => dynamicInputFields.some((field) => {
                const value = monthData?.inputs?.[field.variable];
                return value !== '' && value !== null && value !== undefined;
              }))
              .map(([monthKey]) => monthKey);
  
          for (const periodKey of periods) {
            const isYearly = periodKey === 'yearly';
            const inputData = isYearly ? employee.yearly_data : employee.monthly_data?.[periodKey];
            const inputs = inputData?.inputs || {};
            for (const field of dynamicInputFields.filter((item) => item.required && !item.isOverride)) {
              const value = inputs[field.variable];
              if (value === '' || value === null || value === undefined) {
                return fail(`${employee.name}: ${field.label} is required`);
              }
            }
  
            const formulaInputs = {};
            for (const field of dynamicInputFields) {
              const value = inputs[field.variable];
              if (value === '' || value === null || value === undefined) continue;
              const unit = inputs[`${field.variable}_unit`] || field.expectedUnit || field.unit || '';
              if (scope3Method === 'supplier_basis' && field.unitSource !== 'none' && !String(unit).trim()) {
                return fail(`${employee.name}: Unit is required for ${field.label}`);
              }
              formulaInputs[field.variable] = { value: parseFloat(value), unit };
            }
  
            const reportingPeriod = isYearly
              ? (reportingYearType === 'financial'
                ? `FY ${reportingYear}-${String(Number(reportingYear) + 1).slice(-2)}`
                : `CY${reportingYear}`)
              : (() => {
                const monthNumber = monthNumbers[periodKey] || periodKey;
                const actualYear = reportingYearType === 'financial' && Number(monthNumber) <= 3
                  ? Number(reportingYear) + 1
                  : Number(reportingYear);
                return `${actualYear}-${monthNumber}`;
              })();
  
            let response;
            try {
              response = await axios.post(`${API}/calc-engine/execute-by-category`, {
                category_id: categoryObj.id,
                decision_inputs: {
                  calculation_method_scope3: scope3Method,
                  activity_type: scope3ActivityType,
                },
                inputs: formulaInputs,
                context: {
                  calculation_method_scope3: scope3Method,
                  activity_type: scope3ActivityType,
                  reporting_period: reportingPeriod,
                  reporting_year_type: reportingYearType,
                  activity: matchedActivity?.activity || scope3CustomActivity || 'Custom Activity',
                  fuel_name: matchedActivity?.activity || scope3CustomActivity || 'Custom Activity',
                  scope3_ef_id: matchedActivity?.id || null,
                  use_custom_activity: useCustomActivity,
                },
                scope3_ef_id: matchedActivity?.id || null,
              }, { headers: getAuthHeader() });
            } catch (error) {
              const detail = error.response?.data?.detail;
              return fail(`${employee.name}: ${typeof detail === 'string' ? detail : 'Failed to calculate emissions'}`);
            }
            if (!response.data?.outputs) return fail(`${employee.name}: No calculation results returned`);
  
            const emissions = {
              co2: response.data.outputs.co2?.value || 0,
              ch4: response.data.outputs.ch4?.value || 0,
              n2o: response.data.outputs.n2o?.value || 0,
              co2e: response.data.outputs.co2e?.value || 0,
            };
            const calculationDetails = {
              audit_log: response.data.audit_log || [],
              applied_factors: response.data.applied_factors || {},
              formula_id: response.data.resolved_formula?.id || null,
              formula_version_id: response.data.resolved_formula?.version_id || null,
              decision_tree_version_id: response.data.resolved_decision_tree?.version_id || null,
              formula_name: response.data.resolved_formula?.name || '',
              outputs: response.data.outputs,
            };
            if (isYearly) {
              employee = {
                ...employee,
                yearly_data: { ...employee.yearly_data, emissions, calculation_details: calculationDetails },
              };
            } else {
              employee = {
                ...employee,
                monthly_data: {
                  ...employee.monthly_data,
                  [periodKey]: {
                    ...employee.monthly_data[periodKey],
                    emissions,
                    calculation_details: calculationDetails,
                  },
                },
              };
            }
            calculatedEmployees[employeeIndex] = employee;
            if (response.data.resolved_formula?.id) {
              setC7FormulaId(response.data.resolved_formula.id);
              setC7FormulaName(response.data.resolved_formula.name || '');
            }
          }
        }
  
        setEmployees(calculatedEmployees);
        if (frequencyType === 'yearly') {
          setEmployeeYearlyTotal({
            co2e: calculatedEmployees.reduce((total, employee) => (
              total + (employee.yearly_data?.emissions?.co2e || 0)
            ), 0),
          });
        } else {
          const totals = {};
          calculatedEmployees.forEach((employee) => {
            Object.entries(employee.monthly_data || {}).forEach(([monthKey, monthData]) => {
              if (monthData?.emissions?.co2e === null || monthData?.emissions?.co2e === undefined) return;
              totals[monthKey] = {
                co2e: (totals[monthKey]?.co2e || 0) + monthData.emissions.co2e,
              };
            });
          });
          setEmployeeMonthlyTotals(totals);
          setEmployeeYearlyTotal({
            co2e: Object.values(totals).reduce((total, month) => total + (month.co2e || 0), 0),
          });
        }
        return { employees: calculatedEmployees };
      } finally {
        setIsCalculatingEmployee(false);
      }
    }, [category, dynamicCategories, dynamicInputFields, employees, filteredScope3Activities, frequencyType, getAuthHeader, reportingYear, reportingYearType, scope3ActivityId, scope3ActivityType, scope3CustomActivity, scope3Method, useCustomActivity]);

  return { handleCalculateEmployeeMonth, calculateC7EmployeesForSave };
}
