"""Manufacturer labels and RSI text normalization."""
import re
import unicodedata

MANUFACTURERS = {
    "Roberts Space Industries": "RSI", "Origin Jumpworks": "Origin",
    "Origin Jumpworks GmbH": "Origin", "Aegis Dynamics": "Aegis",
    "Anvil Aerospace": "Anvil", "ARGO Astronautics": "Argo",
    "Argo Astronautics": "Argo", "Kruger Intergalactic": "Kruger",
    "Musashi Industrial and Starflight Concern": "MISC",
    "Drake Interplanetary": "Drake", "Crusader Industries": "Crusader",
    "Gatac Manufacture": "Gatac", "Tumbril Land Systems": "Tumbril",
    "Consolidated Outland": "Consolidated Outland", "Mirai": "Mirai",
    "MISC": "MISC", "RSI": "RSI", "Origin": "Origin", "Argo": "Argo",
    "Aegis": "Aegis", "Anvil": "Anvil", "Kruger": "Kruger",
    "Gatac": "Gatac", "Tumbril": "Tumbril", "Drake": "Drake",
    "Crusader": "Crusader",
}


def key(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold().strip()
    for prefix in sorted(MANUFACTURERS, key=len, reverse=True):
        if value.startswith(prefix.casefold() + " "):
            value = value[len(prefix):].strip()
            break
    return re.sub(r"[^a-z0-9]+", "", value)

