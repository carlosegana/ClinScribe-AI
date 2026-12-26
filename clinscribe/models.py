import datetime
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


# What the model returns. Field order matters: it writes them in this order.


class Quoted(BaseModel):
    text: str
    evidence: str


class Reported(Quoted):
    kind: Literal["symptom", "history", "allergy", "current_medication", "concern"]


class DraftMedication(BaseModel):
    name: str
    dose: str
    route: str
    frequency: str
    duration: str
    instructions: str
    evidence: str


class Draft(BaseModel):
    summary: str
    reported: list[Reported]
    findings: list[Quoted]
    diagnosis: Quoted
    medications: list[DraftMedication]
    tests: list[Quoted]
    instructions: list[Quoted]
    follow_up: Quoted
    warning_signs: list[Quoted]
    patient_message: str


# What the browser sends


class ConsultationInput(BaseModel):
    transcript: str = Field(default="", max_length=120_000)
    notes: str = Field(default="", max_length=8000)


class Prescriber(BaseModel):
    name: Short = Field(min_length=1)
    specialty: Short = ""
    license: Short = ""


class Patient(BaseModel):
    name: Short = Field(min_length=1)
    birth_date: Optional[datetime.date] = None
    document: Short = ""


class Medication(BaseModel):
    name: Short = Field(min_length=1)
    dose: Short = ""
    route: Short = ""
    frequency: Short = ""
    duration: Short = ""
    instructions: Text = ""


class Prescription(BaseModel):
    date: datetime.date
    valid_days: int = Field(default=7, ge=1, le=365)
    prescriber: Prescriber
    patient: Patient
    allergies: Text = ""
    diagnosis: Text = ""
    medications: list[Medication] = Field(default=[], max_length=30)
    tests: list[Text] = Field(default=[], max_length=30)
    instructions: list[Text] = Field(default=[], max_length=40)
    follow_up: Text = ""
    warning_signs: list[Text] = Field(default=[], max_length=30)

    @property
    def expires(self) -> datetime.date:
        return self.date + datetime.timedelta(days=self.valid_days)


class Email(BaseModel):
    to: str = Field(pattern=r"^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$", max_length=254)
    message: str = Field(default="", max_length=4000)
    prescription: Prescription


class SignedToken(BaseModel):
    token: str = Field(max_length=4000)
