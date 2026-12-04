import base64
from hashlib import sha256
from itertools import product
import json
from pathlib import Path
import re
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
config = json.loads((root / "scripts/voyage.config.json").read_text())
assets = root / config["assets"]
font = (assets / "fonts/JetBrainsMono.woff2").read_bytes()
if sha256(font).hexdigest() != "2c32b9b3ee358c119e210f6f5195f9bd34894d78a785ff2e95d60e718e400af4":
    raise SystemExit("Verify the replacement font and its license before updating the font digest")

# Check the distributed SIL OFL text, including JetBrains' copyright notice.
license_digest = sha256((assets / "fonts/OFL.txt").read_bytes()).hexdigest()
if license_digest != "a76abf002c49097d146e86740a3105a5d00450b1592e820a1109a8c5680cd697":
    raise SystemExit("Check the JetBrains Mono license and copyright notice")

for layout, theme in product(("narrow", "wide"), ("dark", "light")):
    drawing = assets / f"voyage-{layout}-{theme}.svg"
    style_nodes = ElementTree.parse(drawing).findall(".//{http://www.w3.org/2000/svg}style")
    css = re.sub(r"/\*.*?\*/", "", "\n".join(node.text or "" for node in style_nodes), flags=re.S)
    faces = re.findall(r"@font-face\s*\{([^}]+)\}", css)
    matched = False
    for face in faces:
        if not re.search(r"(?:^|;)\s*font-family\s*:\s*['\"]?JBM['\"]?\s*(?:;|$)", face):
            continue
        uri = re.search(r"(?:^|;)\s*src\s*:\s*url\(\s*['\"]?data:font/woff2;base64,([A-Za-z0-9+/=]+)['\"]?\s*\)", face)
        if uri and base64.b64decode(uri[1], validate=True) == font:
            matched = True
    if not matched:
        raise SystemExit(f"{drawing.name} does not embed the checked-in JBM font")
