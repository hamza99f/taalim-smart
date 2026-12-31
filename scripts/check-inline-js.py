from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import re
import subprocess
import tempfile

FILES = [
    "index.html", "Taalim_Smart_AI_Connected.html", "Taalim_Smart_AI_Public.html",
    "site/index.html", "site/Taalim_Smart_AI_Connected.html", "site/Taalim_Smart_AI_Public.html",
]

class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside_script = False
        self.external_script = False
        self.current_script = []
        self.scripts = []
        self.ids = set()
        self.links = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag.lower() == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        if tag.lower() == "script":
            self.inside_script = True
            self.external_script = bool(attrs.get("src"))
            self.current_script = []
    def handle_data(self, data):
        if self.inside_script and not self.external_script:
            self.current_script.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.inside_script:
            source = "".join(self.current_script)
            if not self.external_script and source.strip():
                self.scripts.append(source)
            self.inside_script = False
            self.current_script = []

documents = {}
for filename in FILES:
    path = Path(filename)
    if not path.exists():
        raise SystemExit(f"Missing required file: {filename}")
    source = path.read_text(encoding="utf-8")
    if re.search(r"\\bservice_role\\b|sb_secret_[A-Za-z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY", source, re.I):
        raise SystemExit(f"Possible server secret found in client file: {filename}")
    parser = Document()
    parser.feed(source)
    documents[filename] = parser

    for index, js in enumerate(parser.scripts, 1):
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as temp:
            temp.write(js)
            temp.flush()
            result = subprocess.run(["node", "--check", temp.name], capture_output=True, text=True)
            if result.returncode:
                print(result.stderr)
                raise SystemExit(f"JavaScript syntax error in {filename}, inline script {index}")

    for href in parser.links:
        parsed = urlsplit(href)
        if parsed.scheme or parsed.netloc or href.startswith(("mailto:", "tel:", "javascript:")):
            continue
        target_path = parsed.path
        if target_path:
            target = (path.parent / target_path).resolve()
            if not target.exists():
                raise SystemExit(f"Broken local link in {filename}: {href}")
        if parsed.fragment and parsed.path in ("",):
            if parsed.fragment not in parser.ids:
                raise SystemExit(f"Broken in-page anchor in {filename}: {href}")
    print(f"OK: {filename} ({len(parser.scripts)} inline script(s))")

connected = documents["site/Taalim_Smart_AI_Connected.html"]
for element_id in ("loginBtn", "signupBtn", "createOrgBtn", "addCourseBtn", "addLeadBtn", "logoutBtn", "authMsg"):
    if element_id not in connected.ids:
        raise SystemExit(f"Missing dashboard control: {element_id}")

public = documents["site/Taalim_Smart_AI_Public.html"]
if "leadForm" not in public.ids or "sendBtn" not in public.ids:
    raise SystemExit("Public registration form is incomplete")

home = documents["site/index.html"]
if not any("./Taalim_Smart_AI_Connected.html" in href for href in home.links):
    raise SystemExit("Home page is missing the organization login link")
if not any("Taalim_Smart_AI_Public.html" in href for href in home.links):
    raise SystemExit("Home page is missing the public registration preview link")

print("Static smoke checks passed.")
