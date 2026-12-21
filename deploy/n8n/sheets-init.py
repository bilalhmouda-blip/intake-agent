# deploy/n8n/sheets-init.py — run on vps1 as root.
# Checks the service account can open the sheet, and writes the header row.
# Signs the Google OAuth JWT with openssl, so no extra Python packages are needed.
import base64, json, subprocess, sys, time, urllib.parse, urllib.request

KEY_FILE, SHEET_ID = "/etc/n8n/google-sa.json", sys.argv[1]
HEADERS = ["Approved at", "Client", "Trade", "Location", "Monthly ad budget", "Setup days",
           "Critical access items", "High risks", "Approved by", "Plan link", "Intake ID"]

key = json.load(open(KEY_FILE))
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=")
now = int(time.time())
head = b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
claim = b64(json.dumps({"iss": key["client_email"], "scope": "https://www.googleapis.com/auth/spreadsheets",
                        "aud": "https://oauth2.googleapis.com/token", "iat": now, "exp": now + 600}).encode())
signing_input = head + b"." + claim
# openssl reads the data from stdin, so the key goes in a private temp file
import os, tempfile
fd, kp = tempfile.mkstemp(); os.write(fd, key["private_key"].encode()); os.close(fd); os.chmod(kp, 0o600)
try:
    sig = subprocess.run(["openssl", "dgst", "-sha256", "-sign", kp], input=signing_input,
                         capture_output=True, check=True).stdout
finally:
    os.remove(kp)
jwt = signing_input + b"." + b64(sig)

tok = json.load(urllib.request.urlopen(urllib.request.Request(
    "https://oauth2.googleapis.com/token",
    data=urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                 "assertion": jwt.decode()}).encode())))["access_token"]
auth = {"Authorization": "Bearer " + tok, "Content-Type": "application/json"}

def call(method, url, body=None):
    req = urllib.request.Request(url, method=method, headers=auth,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        sys.exit(f"Google API {e.code}: {json.loads(e.read()).get('error', {}).get('message')}")

base = f"https://sheets.googleapis.com/v4/spreadsheets/{SHEET_ID}"
meta = call("GET", base + "?fields=properties.title,sheets.properties")
tab = meta["sheets"][0]["properties"]["title"]
print("spreadsheet:", meta["properties"]["title"], "| first tab:", tab)
if len(sys.argv) > 2 and sys.argv[2] == "--read":   # check mode: show the rows, change nothing
    rows = call("GET", f"{base}/values/{urllib.parse.quote(chr(39) + tab + chr(39) + '!A1:K50')}").get("values", [])
    print(f"{len(rows) - 1} data rows")
    for r in rows[1:]:
        print(" | ".join(str(c) for c in r[:9]))
    sys.exit(0)
rng = urllib.parse.quote(f"'{tab}'!A1:K1")
call("PUT", f"{base}/values/{rng}?valueInputOption=RAW", {"values": [HEADERS]})
call("POST", f"{base}:batchUpdate", {"requests": [
    {"repeatCell": {"range": {"sheetId": meta["sheets"][0]["properties"]["sheetId"], "startRowIndex": 0, "endRowIndex": 1},
                    "cell": {"userEnteredFormat": {"textFormat": {"bold": True}}}, "fields": "userEnteredFormat.textFormat.bold"}},
    {"updateSheetProperties": {"properties": {"sheetId": meta["sheets"][0]["properties"]["sheetId"],
                                              "gridProperties": {"frozenRowCount": 1}}, "fields": "gridProperties.frozenRowCount"}}]})
print("header row written:", ", ".join(HEADERS))
print("TAB=" + tab)
