import pytest

from clinscribe.checks import normalize, quantities, review_medication

SAID = normalize(
    "Doctora, me duele la espalda hace dos días. Le indico paracetamol de quinientos miligramos "
    "cada ocho horas por cinco días. No tome ibuprofeno porque le irrita el estómago. "
    "Suspenda el diclofenaco. No, tome omeprazol 20 mg en ayunas."
)
NOTES = normalize("lumbalgia aguda. ibu 400 c/8h x5d, amoxicilina 1 g bid x 7 dias, tramadol 50 mg/6h")


def issues(med, notes="", transcript=SAID):
    return " ".join(review_medication(med, notes, transcript))


def test_accepts_what_was_said(med):
    quote = "paracetamol de quinientos miligramos cada ocho horas por cinco días"
    assert not issues(med(dose="500 mg", frequency="cada 8 horas", duration="5 días", evidence=quote))


@pytest.mark.parametrize(
    "field, value",
    [("dose", "5000 mg"), ("dose", "50 mg"), ("dose", "500 g"), ("frequency", "cada 6 horas"), ("duration", "5 semanas")],
)
def test_flags_changed_quantities(med, field, value):
    quote = "paracetamol de quinientos miligramos cada ocho horas por cinco días"
    assert f"The {field} doesn't match" in issues(med(**{field: value}, evidence=quote))


@pytest.mark.parametrize(
    "name, quote",
    [
        ("Ibuprofeno", "ibuprofeno"),
        ("Ibuprofeno", "No tome ibuprofeno porque le irrita el estómago"),
        ("Diclofenaco", "el diclofenaco"),
    ],
)
def test_flags_medicines_to_avoid(med, name, quote):
    assert "stop or avoid" in issues(med(name=name, evidence=quote))


def test_no_followed_by_an_order_is_not_a_negation(med):
    assert not issues(med(name="Omeprazol", dose="20 mg", evidence="tome omeprazol 20 mg en ayunas"))


def test_flags_invented_medicine(med):
    assert "Not found" in issues(med(name="Tramadol", dose="50 mg", evidence="le doy tramadol 50"))
    assert "Not found" in issues(med(name="Tramadol"))
    assert "drug name" in issues(med(name="Warfarina", evidence="paracetamol de quinientos miligramos"))


@pytest.mark.parametrize(
    "fields",
    [
        dict(name="Amoxicilina", dose="1 g", frequency="cada 12 horas", duration="7 días", evidence="amoxicilina 1 g bid x 7 dias"),
        dict(name="Amoxicilina", dose="1 g", frequency="2 veces al día", evidence="amoxicilina 1 g bid x 7 dias"),
        dict(name="Tramadol", dose="50 mg", frequency="cada 6 horas", evidence="tramadol 50 mg/6h"),
    ],
)
def test_reads_shorthand(med, fields):
    assert not issues(med(**fields), notes=NOTES)


@pytest.mark.parametrize(
    "name, written",
    [("Ibuprofeno", "ibu"), ("Prednisona", "prednisolona"), ("Metformina", "met")],
)
def test_asks_to_confirm_a_different_spelling(med, name, written):
    notes = f"{written} 400 c/8h x5d"
    found = issues(med(name=name, dose="400 mg", frequency="cada 8 horas", duration="5 días", evidence=notes), notes=notes)
    assert found == f"Appears as “{written}” in the source. Confirm the drug."


@pytest.mark.parametrize(
    "text, expected",
    [
        ("cuarenta y cinco miligramos", (45, "mg")),
        ("two hundred fifty mg", (250, "mg")),
        ("mil doscientos mg", (1200, "mg")),
        ("dos mil mg", (2000, "mg")),
        ("0,5 mg", (0.5, "mg")),
        ("1.000 mg", (1000, "mg")),
    ],
)
def test_quantities(text, expected):
    values, unit = quantities(text)[0]
    assert expected[0] in values and unit == expected[1]


def test_speaker_labels_are_not_part_of_what_was_said(med):
    said = normalize("Speaker 2: No.\nSpeaker 1: Tome paracetamol\nSpeaker 2: ¿Cuánto?\nSpeaker 1: 500 mg cada 8 horas")
    assert not issues(med(evidence="Tome paracetamol"), transcript=said)
    assert "dose" in issues(med(dose="1 g", evidence="Speaker 1: Tome paracetamol"), transcript=said)


@pytest.mark.parametrize(
    "name, written",
    [("Amoxicilina", "amoxicillin"), ("Amoxicillin", "amoxicilina"), ("Paracetamol", "acetaminophen"),
     ("Insulina glargina", "insulin glargine")],
)
def test_the_same_drug_in_the_other_language_is_accepted(med, name, written):
    notes = f"{written} 500 mg"
    assert not issues(med(name=name, dose="500 mg", evidence=notes), notes=notes)


@pytest.mark.parametrize("name, written", [("Prednisolona", "prednisone"), ("Insulina glargina", "insulin NPH")])
def test_a_similar_drug_in_the_other_language_is_not(med, name, written):
    notes = f"{written} 10 mg"
    assert issues(med(name=name, dose="10 mg", evidence=notes), notes=notes)


@pytest.mark.parametrize(
    "said, fields, wrong",
    [
        ("paracetamol 500 c/8h x5d", dict(dose="500 mg", frequency="every 8 hours", duration="5 days"), dict(duration="7 days")),
        ("paracetamol un gramo cada doce horas por una semana", dict(dose="1 g", frequency="every 12 hours", duration="1 week"),
         dict(frequency="every 8 hours")),
        ("paracetamol 500 dos veces al día", dict(dose="500 mg", frequency="twice a day"), dict(frequency="three times a day")),
        ("paracetamol 500 una vez al día en la noche por diez días",
         dict(dose="500 mg", frequency="once a day at night", duration="10 days"), dict(duration="2 days")),
        ("paracetamol 500 una tableta cada 6 horas", dict(dose="500 mg", frequency="1 tablet every 6 hours"),
         dict(frequency="2 tablets every 6 hours")),
    ],
)
def test_spanish_visit_with_an_english_record(med, said, fields, wrong):
    build = {"name": "Acetaminophen", "evidence": said}
    assert not issues(med(**build, **fields), notes=normalize(said))
    assert issues(med(**build, **{**fields, **wrong}), notes=normalize(said))
