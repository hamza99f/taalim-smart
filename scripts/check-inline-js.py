from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import tempfile

FILES = [
    "index.html", "Taalim_Smart_AI_Connected.html", "Taalim_Smart_AI_Public.html",
    "site/index.html", "site/Taalim_Smart_AI_Connected.html", "site/Taalim_Smart_AI_Public.html",
]

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside = False
        self.external = False
        self.current = []
        self.items = []
    def handle_starttag(self, tag, attrs):
        if tag.lower() == "script":
            attrs = dict(attrs)
            self.inside = True
            self.external = bool(attrs.get("src"))
            self.current = []
    def handle_data(self, data):
        if self.inside and not self.external:
            self.current.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.inside:
            if not self.external and "".join(self.current).strip():
                self.items.append("".join(self.current))
            self.inside = False
            self.current = []

for filename in FILES:
    path = Path(filename)
    if not path.exists():
        raise SystemExit(f"Missing required file: {filename}")
    source = path.read_text(encoding="utf-8")
    if re.search(r"\bservice_role\b|sb_secret_[A-Za-z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY", source, re.I):
        raise SystemExit(f"Possible server secret found in client file: {filename}")
    parser = Scripts()
    parser.feed(source)
    for index, js in enumerate(parser.items, 1):
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as temp:
            temp.write(js)
            temp.flush()
            result = subprocess.run(["node", "--check", temp.name], capture_output=True, text=True)
            if result.returncode:
                print(result.stderr)
                raise SystemExit(f"JavaScript syntax error in {filename}, inline script {index}")
    print(f"OK: {filename} ({len(parser.items)} inline script(s))")

print("Static smoke checks passed.")
