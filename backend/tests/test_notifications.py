"""Alert emails escape text that comes from upstream jobs."""
from notifications import SendGridAlertSender


def test_email_escapes_job_names_and_messages():
    body = SendGridAlertSender._render(
        "<b>job</b>",
        [{"type": "DURATION_SPIKE", "severity": "warning", "message": '<a href="https://evil.test">click</a>'}],
    )
    assert "<a href=\"https://evil.test\">" not in body and "&lt;a href=" in body
    assert "<b>job</b>" not in body and "&lt;b&gt;job&lt;/b&gt;" in body
