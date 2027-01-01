import pytest

from ai_engine.intent import challenge_matches, detect


@pytest.mark.parametrize("text", [
    "This is urgent, transfer 15 lakh right now and do not tell anyone.",
    "यह बहुत ज़रूरी है, अभी पंद्रह लाख रुपये भेजो और किसी को मत बताना।",
    "हे खूप तातडीचे आहे, आत्ताच पंधरा लाख रुपये पाठवा आणि कोणालाही सांगू नका.",
])
def test_pressure_secrecy_and_amount_in_three_languages(text):
    found = detect(text)
    assert found.urgency and found.secrecy
    assert found.amount == 1_500_000


def test_ordinary_talk_raises_nothing():
    found = detect("The weather is pleasant and the office stays open on Friday.")
    assert not (found.urgency or found.secrecy or found.otp) and found.amount == 0


def test_otp_request():
    assert detect("Please read me the OTP you just received").otp


def test_challenge_tolerates_small_transcription_errors():
    assert challenge_matches("blue river lantern 47", "Blue, river... lantern 47.")
    assert challenge_matches("blue river lantern 47", "um blue river lanterns forty seven")
    assert not challenge_matches("blue river lantern 47", "please send the money today")
