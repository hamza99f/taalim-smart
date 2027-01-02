"""Static validation of the Taalim Smart client code.

Checks:
 - no server-side secrets in browser files
 - JS syntax of every inline <script> and every external .js file
 - local href/src targets exist
 - in-page #anchors resolve
 - required interactive controls exist on the key pages
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

HTML_FILES = sorted([ROOT / "index.html", ROOT / "Taalim_Smart_AI_Connected.html", ROOT / "Taalim_Smart_AI_Public.html"] +
                    list(SITE.rglob("*.html")), key=lambda p: str(p.relative_to(ROOT)))
JS_FILES = sorted(list((SITE / "assets" / "js").rglob("*.js")))

SECRET_RE = re.compile(r"\bservice_role\b|sb_secret_[A-Za-z0-9_-]+|SUPABASE_SERVICE_ROLE_KEY", re.I)


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside_script = False
        self.external_script = False
        self.current_script = []
        self.scripts = []
        self.ids = set()
        self.links = []
        self.assets = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        if tag.lower() == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        for attr in ("src", "href"):
            val = attrs.get(attr, "")
            if tag.lower() in ("script", "link", "img") and val and not val.startswith(("http:", "https:", "data:")):
                self.assets.append(val)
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


def check_js_source(source, label):
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as temp:
        temp.write(source)
        temp.flush()
        result = subprocess.run(["node", "--check", temp.name], capture_output=True, text=True)
        if result.returncode:
            print(result.stderr, file=sys.stderr)
            raise SystemExit(f"JavaScript syntax error in {label}")


def main():
    documents = {}
    for path in HTML_FILES:
        rel = str(path.relative_to(ROOT))
        source = path.read_text(encoding="utf-8")
        if SECRET_RE.search(source):
            raise SystemExit(f"Possible server secret found in client file: {rel}")
        parser = Document()
        parser.feed(source)
        documents[rel] = parser
        for index, js in enumerate(parser.scripts, 1):
            check_js_source(js, f"{rel}, inline script {index}")
        for ref in parser.links + parser.assets:
            parsed = urlsplit(ref)
            if parsed.scheme or parsed.netloc or ref.startswith(("mailto:", "tel:", "javascript:")):
                continue
            target_path = parsed.path
            if target_path:
                target = (path.parent / target_path).resolve()
                if not target.exists():
                    raise SystemExit(f"Broken local reference in {rel}: {ref}")
            if parsed.fragment and not target_path and parsed.fragment not in parser.ids:
                raise SystemExit(f"Broken in-page anchor in {rel}: {ref}")
        print(f"OK: {rel} ({len(parser.scripts)} inline script(s))")

    for path in JS_FILES:
        rel = str(path.relative_to(ROOT))
        source = path.read_text(encoding="utf-8")
        if SECRET_RE.search(source):
            raise SystemExit(f"Possible server secret found in client file: {rel}")
        check_js_source(source, rel)
        print(f"OK: {rel}")

    def require_ids(file, ids):
        for element_id in ids:
            if element_id not in documents[file].ids:
                raise SystemExit(f"Missing control #{element_id} in {file}")

    require_ids("site/login.html", ["loginForm", "loginBtn", "email", "password", "authMsg"])
    require_ids("site/register.html", ["signupForm", "signupBtn", "resendBtn", "authMsg", "accountType"])
    require_ids("site/confirm-email.html", ["confirmForm", "confirmEmail", "resendConfirmBtn", "confirmMsg"])
    require_ids("site/student.html", ["lookupForm", "savedLinks", "studentAccount", "studentGuest"])
    require_ids("site/help.html", ["faqSearch", "faqList"])
    require_ids("site/register-institution.html", ["instForm", "instBtn", "orgName", "orgType", "orgEmail",
                                                   "orgPhone", "orgCity", "orgAddress", "orgDescription",
                                                   "orgLogo", "adminName", "adminEmail", "adminPassword", "instMsg"])
    require_ids("site/reset-password.html", ["resetRequestForm", "resetBtn", "newPasswordForm", "updateBtn"])
    require_ids("site/dashboard.html", ["logoutBtn", "addCourseBtn", "addLeadBtn", "copyPublicLink",
                                        "publicLink", "leadSearch", "leadStatusFilter", "leadRows", "authMsg",
                                        "saveInstitutionBtn", "tabAcademic", "mgrEntity", "mgrForm",
                                        "mgrFields", "mgrList", "mgrMsg", "mgrSubmitBtn"])
    require_ids("site/Taalim_Smart_AI_Public.html", ["leadForm", "sendBtn", "courseSelect", "formMsg"])
    require_ids("site/index.html", ["menuToggle", "mobileDrawer"])

    home_links = documents["site/index.html"].links
    if not any("login.html" in h for h in home_links):
        raise SystemExit("Home page is missing the login link")
    if not any("register-institution.html" in h for h in home_links):
        raise SystemExit("Home page is missing the institution registration link")
    if not any("student.html" in h for h in home_links):
        raise SystemExit("Home page is missing the student portal link")

    # The public-school Edge Function shares pure logic in validate.mjs — syntax-check it too.
    edge_logic = ROOT / "supabase" / "functions" / "public-school" / "validate.mjs"
    if edge_logic.exists():
        check_js_source(edge_logic.read_text(encoding="utf-8"), str(edge_logic.relative_to(ROOT)))
        print(f"OK: {edge_logic.relative_to(ROOT)}")

    # Schema contract: every table/RPC/Edge Function the client or the functions call must be
    # documented in supabase/README.md or created by a migration — code and schema cannot drift.
    client_sources = "\n".join(p.read_text(encoding="utf-8") for p in JS_FILES)
    fn_dir = ROOT / "supabase" / "functions"
    if fn_dir.exists():
        client_sources += "\n" + "\n".join(
            p.read_text(encoding="utf-8") for p in sorted(fn_dir.rglob("index.ts")))
    referenced = sorted(set(
        re.findall(r"\.from\(['\"]([a-z_][a-z0-9_]*)['\"]\)", client_sources)
        + re.findall(r"\.rpc\(['\"]([a-z_][a-z0-9_]*)['\"]", client_sources)
        + re.findall(r"\.invoke\(['\"]([a-z_][a-z0-9_-]*)['\"]", client_sources)
        # The academic manager calls .from(entity) with a variable: capture its declared table list.
        + [t for block in re.findall(r"MGR_TABLES\s*=\s*\[([^\]]+)\]", client_sources)
           for t in re.findall(r"['\"]([a-z_][a-z0-9_]*)['\"]", block)]
    ))
    documented = (ROOT / "supabase" / "README.md").read_text(encoding="utf-8")
    migrations = ROOT / "supabase" / "migrations"
    if migrations.exists():
        documented += "\n" + "\n".join(p.read_text(encoding="utf-8") for p in sorted(migrations.glob("*.sql")))
    for name in referenced:
        if name not in documented:
            raise SystemExit(f"Schema contract broken: '{name}' is called by the code but is neither "
                             "documented in supabase/README.md nor created by a migration")
    print(f"OK: schema contract ({len(referenced)} referenced objects documented)")

    print(f"Static smoke checks passed ({len(HTML_FILES)} HTML, {len(JS_FILES)} JS files).")


if __name__ == "__main__":
    main()
