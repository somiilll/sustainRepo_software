"""SBTi Targets — Pydantic contracts."""
from typing import Optional, Dict, Any
from enum import Enum
from pydantic import BaseModel, field_validator


class TermType(str, Enum):
    SHORT_TERM = "short_term"
    LONG_TERM = "long_term"


class SBTiTargetType(str, Enum):
    PERCENTAGE = "percentage"
    INTENSITY_REVENUE = "intensity_revenue"
    INTENSITY_PRODUCTION = "intensity_production"


class NonNegativeSBTiInputs(BaseModel):
    """SBTi inputs are never negative and percentages never exceed 100."""

    @field_validator("growth_rate", "reduction_percentage", check_fields=False)
    @classmethod
    def _percentage_in_range(cls, v):
        if v is not None and not 0 <= v <= 100:
            raise ValueError("Percentage must be between 0 and 100")
        return v

    @field_validator("base_year_value", "base_year_intensity", "target_value", "target_intensity", check_fields=False)
    @classmethod
    def _value_not_negative(cls, v):
        if v is not None and v < 0:
            raise ValueError("Value cannot be negative")
        return v


class SBTiTargetCreate(NonNegativeSBTiInputs):
    term_type: TermType
    kpi_id: str
    kpi_name: Optional[str] = None
    target_name: str
    description: Optional[str] = None
    base_year: str  # e.g. "FY 2025-2026"
    target_year: str
    target_type: SBTiTargetType
    growth_rate: Optional[float] = None  # % for percentage targets
    reduction_percentage: Optional[float] = None  # % for percentage targets
    base_year_value: Optional[float] = None  # absolute for percentage
    base_year_intensity: Optional[float] = None  # for intensity
    target_value: Optional[float] = None  # computed for percentage
    target_intensity: Optional[float] = None  # manual for intensity
    unit: Optional[str] = None


class SBTiTargetUpdate(NonNegativeSBTiInputs):
    kpi_id: Optional[str] = None
    kpi_name: Optional[str] = None
    target_name: Optional[str] = None
    description: Optional[str] = None
    base_year: Optional[str] = None
    target_year: Optional[str] = None
    target_type: Optional[SBTiTargetType] = None
    growth_rate: Optional[float] = None
    reduction_percentage: Optional[float] = None
    base_year_value: Optional[float] = None
    base_year_intensity: Optional[float] = None
    target_value: Optional[float] = None
    target_intensity: Optional[float] = None
    unit: Optional[str] = None
