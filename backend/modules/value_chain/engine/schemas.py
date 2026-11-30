"""What a supplier enters for one item. Plain quantities only: no factors, no factor names."""
from typing import Literal

from pydantic import BaseModel, Field

MAX_LINES = 200
Money = Field(default=0.0, ge=0, le=1e9)


class Step(BaseModel):
    id: str = Field(max_length=40)
    name: str = Field(max_length=80)


class About(BaseModel):
    unit_mass_kg: float | None = Field(default=None, gt=0, le=1e6)       # weight of one declared unit
    site_name: str = Field(default="", max_length=120)
    site_country: str = Field(default="", max_length=60)
    sector: str = Field(default="Manufacturing", max_length=40)


class MaterialLine(BaseModel):
    id: str = Field(max_length=40)
    step_id: str = Field(default="", max_length=40)
    material_key: str = Field(max_length=80)
    name: str = Field(default="", max_length=160)
    mass_kg: float = Field(ge=0, le=1e6)                                   # in the finished piece
    scrap_pct: float = Field(default=0, ge=0, le=500)                      # extra material lost per kg used
    measured: bool = False


class EnergyLine(BaseModel):
    id: str = Field(max_length=40)
    step_id: str = Field(default="", max_length=40)
    kind: Literal["electricity", "fuel", "refrigerant"]
    fuel_key: str = Field(default="", max_length=80)                       # fuel or refrigerant key
    qty: float = Field(ge=0, le=1e12)
    unit: str = Field(max_length=10)
    basis: Literal["per_piece", "period"] = "per_piece"
    pieces_in_period: float | None = Field(default=None, gt=0, le=1e12)    # pieces made in that period
    share_pct: float = Field(default=100, ge=0, le=100)                    # part of the total that belongs to this item
    period_label: str = Field(default="", max_length=40)
    measured: bool = False
    estimated_by: Literal["", "rule", "ai"] = ""
    evidence_file_id: str = Field(default="", max_length=40)


class TransportLine(BaseModel):
    id: str = Field(max_length=40)
    mode: str = Field(max_length=40)
    distance_km: float = Field(ge=0, le=50000)
    mass_kg: float | None = Field(default=None, ge=0, le=1e6)              # None = all material in the piece
    measured: bool = False


class PackagingLine(BaseModel):
    id: str = Field(max_length=40)
    packaging_key: str = Field(max_length=80)
    mass_kg: float = Field(ge=0, le=1e6)


class WasteLine(BaseModel):
    id: str = Field(max_length=40)
    waste_key: str = Field(max_length=80)
    mass_kg: float = Field(ge=0, le=1e6)


class ElectricityContract(BaseModel):
    green: bool = False
    factor_kg_per_kwh: float | None = Field(default=None, ge=0, le=2)      # from the supplier's contract
    evidence_file_id: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=300)


class Inputs(BaseModel):
    about: About = About()
    steps: list[Step] = Field(default_factory=list, max_length=20)
    materials: list[MaterialLine] = Field(default_factory=list, max_length=MAX_LINES)
    energy: list[EnergyLine] = Field(default_factory=list, max_length=MAX_LINES)
    transport: list[TransportLine] = Field(default_factory=list, max_length=MAX_LINES)
    packaging: list[PackagingLine] = Field(default_factory=list, max_length=MAX_LINES)
    waste: list[WasteLine] = Field(default_factory=list, max_length=MAX_LINES)
    electricity_contract: ElectricityContract = ElectricityContract()
    notes: str = Field(default="", max_length=2000)
