import re
import smtplib
import unicodedata
from email.message import EmailMessage
from email.utils import formataddr
from html import escape

from . import clinic, settings
from .models import Email, Medication, Prescription
from .pdf import LOGO, directions, format_date


class MailError(Exception):
    pass


def is_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.MAIL_FROM)


def filename(rx: Prescription) -> str:
    plain = unicodedata.normalize("NFKD", rx.patient.name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")
    return "-".join(p for p in ("prescription", slug, str(rx.date)) if p) + ".pdf"


def _sections(rx: Prescription) -> list[tuple[str, list[str]]]:
    sections = [
        ("What else to do", rx.instructions),
        ("Tests to get done", rx.tests),
        ("Your next visit", [rx.follow_up]),
    ]
    return [(title, [i for i in items if i]) for title, items in sections if any(items)]


def _intro(rx: Prescription) -> str:
    return f"Thank you for your visit on {format_date(rx.date)}. Here is a summary of your treatment."


def _validity(rx: Prescription) -> str:
    return (
        f"Your prescription is valid until {format_date(rx.expires)}. Show the attached PDF at the pharmacy, "
        "printed or on your phone. They can scan its QR code to verify it."
    )


CLOSING = "Don't change or stop your treatment without talking to your doctor first."
WARNING = "Get medical help right away if you notice"


def plain_text(rx: Prescription, message: str) -> str:
    def block(title: str, lines: list[str]) -> str:
        return "\n".join([title.upper(), *lines])

    parts = [f"Hello {rx.patient.name},", _intro(rx), message]
    if rx.diagnosis:
        parts.append(block("Your diagnosis", [rx.diagnosis]))
    if rx.medications:
        lines = []
        for number, med in enumerate(rx.medications, 1):
            lines.append(f"{number}. {' '.join(filter(None, (med.name, med.dose)))}")
            lines += [f"   {line}" for line in directions(med).splitlines()]
            if med.duration:
                lines.append(f"   For {_duration(med)}")
        parts.append(block("Your medicines", lines))
    parts += [block(title, [f"- {item}" for item in items]) for title, items in _sections(rx)]
    if any(rx.warning_signs):
        parts.append(block(WARNING, [f"- {item}" for item in rx.warning_signs if item]))
    parts += [
        _validity(rx),
        CLOSING,
        "\n".join(filter(None, (rx.prescriber.name, rx.prescriber.specialty))),
        "\n".join((clinic.NAME, clinic.ADDRESS, clinic.CITY, clinic.PHONE, "", clinic.NOTICE)),
    ]
    return "\n\n".join(p for p in parts if p)


def _duration(med: Medication) -> str:
    return re.sub(r"^for\s+", "", med.duration, flags=re.IGNORECASE)


# Mail apps ignore stylesheets, so every element carries its own style
FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"
TITLE = "margin:28px 0 10px;font-size:17px;line-height:1.3;color:#0a6e88;"
TEXT = "margin:0 0 12px;font-size:16px;line-height:1.55;color:#0b3a4c;"


def _lines(text: str) -> str:
    return escape(text).replace("\n", "<br>")


def _list(items: list[str], color="#0b3a4c") -> str:
    entries = "".join(f'<li style="margin:0 0 6px;">{_lines(item)}</li>' for item in items if item)
    return f'<ul style="margin:0;padding-left:20px;font-size:16px;line-height:1.55;color:{color};">{entries}</ul>'


def _medicine(med: Medication) -> str:
    name = escape(" ".join(filter(None, (med.name, med.dose))))
    rows = [
        ("When", med.frequency),
        ("For how long", med.duration),
        ("How", med.route),
        ("Remember", med.instructions),
    ]
    cells = "".join(
        f'<tr><td style="padding:3px 14px 3px 0;font-size:15px;color:#54717c;vertical-align:top;white-space:nowrap;">{label}</td>'
        f'<td style="padding:3px 0;font-size:15px;line-height:1.45;color:#0b3a4c;">{_lines(value[:1].upper() + value[1:])}</td></tr>'
        for label, value in rows
        if value
    )
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        'style="margin:0 0 10px;background:#e7f3f7;border-radius:10px;"><tr><td style="padding:14px 18px;">'
        f'<p style="margin:0 0 6px;font-size:17px;font-weight:700;color:#0a6e88;">{name}</p>'
        f'<table role="presentation" cellpadding="0" cellspacing="0">{cells}</table></td></tr></table>'
    )


def html(rx: Prescription, message: str) -> str:
    body = [f'<p style="{TEXT}">Hello {escape(rx.patient.name)},</p>', f'<p style="{TEXT}">{_intro(rx)}</p>']
    if message:
        body.append(f'<p style="{TEXT}">{_lines(message)}</p>')
    if rx.diagnosis:
        body.append(f'<h2 style="{TITLE}">Your diagnosis</h2><p style="{TEXT}">{_lines(rx.diagnosis)}</p>')
    if rx.medications:
        body.append(f'<h2 style="{TITLE}">Your medicines</h2>' + "".join(map(_medicine, rx.medications)))
    for title, items in _sections(rx):
        body.append(f'<h2 style="{TITLE}">{title}</h2>' + (_list(items) if len(items) > 1 else f'<p style="{TEXT}">{_lines(items[0])}</p>'))
    if any(rx.warning_signs):
        body.append(
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
            'style="margin:28px 0 0;background:#fdf3f3;border-radius:10px;"><tr><td style="padding:16px 18px;">'
            f'<h2 style="margin:0 0 8px;font-size:17px;line-height:1.3;color:#96202a;">{WARNING}</h2>'
            f'{_list(rx.warning_signs, "#96202a")}</td></tr></table>'
        )
    signature = "<br>".join(escape(p) for p in (rx.prescriber.name, rx.prescriber.specialty) if p)
    body.append(f'<h2 style="{TITLE}">At the pharmacy</h2><p style="{TEXT}">{_validity(rx)}</p>')
    body.append(f'<p style="{TEXT}">{CLOSING}</p><p style="{TEXT}margin-top:24px;font-weight:700;">{signature}</p>')
    address = "<br>".join((clinic.NAME, f"{clinic.ADDRESS}, {clinic.CITY}", clinic.PHONE, clinic.NOTICE))

    return f"""\
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
<title>Your treatment</title>
</head>
<body style="margin:0;padding:0;background:#f2f9fb;{FONT}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f9fb;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;{FONT}">
<tr><td style="padding:24px 28px 18px;border-bottom:3px solid #0a6e88;"><img src="cid:logo" width="170" alt="{clinic.NAME}" style="display:block;border:0;"></td></tr>
<tr><td style="padding:26px 28px 14px;">{"".join(body)}</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #c4dbe4;font-size:13px;line-height:1.6;color:#54717c;">{address}</td></tr>
</table>
</td></tr></table>
</body>
</html>
"""


def build(email: Email, pdf: bytes) -> EmailMessage:
    rx, note = email.prescription, email.message.strip()
    # Header values can't hold line breaks
    doctor = " ".join(rx.prescriber.name.split())

    message = EmailMessage()
    # No diagnosis here: subjects show up on locked screens
    message["Subject"] = f"Your prescription from {doctor}"
    message["From"] = formataddr((doctor, settings.MAIL_FROM))
    message["To"] = email.to
    message.set_content(plain_text(rx, note))
    message.add_alternative(html(rx, note), subtype="html")
    message.get_payload()[1].add_related(LOGO.read_bytes(), "image", "png", cid="<logo>", filename="logo.png", disposition="inline")
    message.add_attachment(pdf, maintype="application", subtype="pdf", filename=filename(rx))
    return message


def send(email: Email, pdf: bytes) -> None:
    message = build(email, pdf)
    try:
        if settings.SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20, context=settings.SSL_CONTEXT)
        else:
            server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
        with server:
            if settings.SMTP_PORT != 465:
                server.starttls(context=settings.SSL_CONTEXT)
            if settings.SMTP_USER:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
    except smtplib.SMTPAuthenticationError as error:
        raise MailError("The mail server rejected the username or password.") from error
    except smtplib.SMTPRecipientsRefused as error:
        raise MailError("The mail server rejected that address.") from error
    except (smtplib.SMTPException, OSError) as error:
        raise MailError("Could not reach the mail server.") from error
