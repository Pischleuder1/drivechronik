# DriveChronik

**Aktuelle Version: v0.9.11**

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL%203.0-blue.svg)](LICENSE)

> **Herkunft:** DriveChronik basiert auf **Tripatlas v0.1.1** von Jan Schultheiss,
> veröffentlicht unter der **GNU Affero General Public License v3.0**.
> DriveChronik ist eine unabhängige Weiterentwicklung und nicht das offizielle
> Tripatlas-/ODOVI-Projekt.
> Upstream: https://github.com/jsc2304/odovi/tree/v0.1.1


**Self-hosted Fahrtenarchiv & Analytics für Tesla.** Datum wählen, jede Fahrt des Tages sehen, klassifizieren, exportieren — deine Bewegungsdaten bleiben auf deinem Server.

DriveChronik liest die Datenbank einer bestehenden [TeslaMate](https://github.com/teslamate-org/teslamate)-Installation (read-only) und macht daraus ein durchsuchbares Fahrten-, Park- und Ladearchiv mit Tagesansicht, Orten, Tags, Auto-Klassifizierung und Business-Exporten (CSV/PDF/GPX). Mehrere in TeslaMate vorhandene Fahrzeuge können zentral umgeschaltet und getrennt ausgewertet werden. Kein Abo, keine Cloud, kein Tracking.

> *English: DriveChronik is a self-hosted trip archive and analytics UI on top of your existing TeslaMate database — day timeline, trip classification (logbook-style), tagging, charging analytics, journeys, exports (CSV/PDF/GPX), auto-classification rules, per-place charging costs, insights, dark mode, German/English UI. Read-only against TeslaMate, with a global vehicle selector for multiple TeslaMate vehicles; your data stays on your server.*

## Installation

**Für die meisten Nutzer empfohlen:** DriveChronik mit den fertigen Docker-Images installieren.

- Synology / Intel / AMD: `linux/amd64`
- Raspberry Pi 4/5 64-Bit: `linux/arm64`

➡️ [Zur Installation mit fertigen Docker-Images](#installation-mit-fertigen-docker-images)

### Raspberry Pi 4 Appliance

Für Raspberry Pi 4 steht ein fertig vorbereitetes SD-Karten-Image zur Verfügung.

➡️ [DriveChronik Raspberry Pi 4 Appliance v0.4.4](https://github.com/Pischleuder1/drivechronik/releases/tag/pi4-appliance-v0.4.4)

Enthalten:

- DriveChronik v0.4.4
- TeslaMate 4.2.0
- automatische Ersteinrichtung
- automatische Erweiterung des Dateisystems
- HDMI-Statusanzeige
- Zugriff über `drivechronik.local`
- TeslaMate-Token-Hinweise bei der Ersteinrichtung

Das Image kann direkt mit dem Raspberry Pi Imager auf eine SD-Karte geschrieben werden.

#### Raspberry-Pi-Appliance aktualisieren

Eine vorhandene Appliance muss für ein DriveChronik-Update nicht neu auf die
SD-Karte geschrieben werden. Neuere Appliance-Versionen enthalten dafür den
Befehl:

```bash
sudo drivechronik-update v0.9.12
```

Der Updater:

- erstellt vor dem Update automatisch ein Backup der DriveChronik-Datenbank,
- sichert die Appliance-Konfiguration,
- lädt nur die benötigten DriveChronik-Images,
- führt neue Datenbankmigrationen aus,
- prüft anschließend Web, Worker und SuperchargeCompass,
- verändert die separate TeslaMate-Version nicht.

##### Bestehendes Appliance-Image v0.4.4

Das bereits veröffentlichte Raspberry-Pi-Image v0.4.4 enthält den Updater noch
nicht. Dort muss er einmalig installiert werden:

```bash
curl -fsSL \
  https://raw.githubusercontent.com/Pischleuder1/drivechronik/v0.9.12/appliance/image/assets/drivechronik-update \
  -o /tmp/drivechronik-update

sudo install -m 0755 \
  /tmp/drivechronik-update \
  /usr/local/sbin/drivechronik-update

sudo drivechronik-update v0.9.12
```

Danach steht `drivechronik-update` auch für spätere DriveChronik-Updates
lokal auf dem Raspberry Pi zur Verfügung.


### Web-Demo

DriveChronik kann vor der Installation direkt im Browser ausprobiert werden:

➡️ [DriveChronik Web-Demo](http://owncloud.my-homeip.de:4333)

**Demo-Zugang:** `demo1234`

Weitere Möglichkeiten:

- [Installation aus dem Sourcecode](#installation-aus-dem-sourcecode)
- [Demo ohne Tesla/TeslaMate](#demo-ohne-auto)

## Warum?

Tessie & Co. sind gut, aber: Abo-Kosten, Feature-Überschneidung mit der Tesla-App und Bewegungsdaten bei einem Drittanbieter. TeslaMate loggt hervorragend, hat aber keinen Workflow zum **Wiederfinden und Nachweisen** einzelner Fahrten. DriveChronik ist die Produkt-Schicht darüber.

### Desktop-Dashboard und Fahrzeugdarstellung

DriveChronik v0.9.3 führt eine neu gestaltete Desktop-Oberfläche ein. Die bisherigen mobilen Ansichten und Abläufe bleiben erhalten.

- Tesla-inspiriertes Desktop-Dashboard mit eigener Navigation, Fahrzeugstatus, Fahrtenstatistiken und Informationen zum Reifendruck.
- VIN-abhängige Darstellungen für Tesla Model 3 Classic, Model 3 Highland, Model Y Classic und Model Y Juniper.
- Separate Abbildungen für Model Y Juniper Standard und Premium.
- Sieben auswählbare Außenfarben: Weiß, Schwarz, Grau, Stealth Grey, Blau, Rot und Silber.
- Einstellungen zur Fahrzeugdarstellung für die Außenfarbe und, falls erforderlich, die Juniper-Variante.
- Neutrale Fahrzeugdarstellung, wenn Fahrzeuggeneration oder Variante nicht zuverlässig erkannt werden können.

Die Einstellungen zur Fahrzeugdarstellung werden für jedes Fahrzeug separat gespeichert. Sie ändern die Abbildung in DriveChronik, nicht die Konfiguration des tatsächlichen Tesla.

### Schnellstart

Für eine bestehende TeslaMate-Installation:

1. DriveChronik klonen oder auf den Server kopieren.
2. Eine read-only-Rolle in der TeslaMate-Datenbank anlegen.
3. `.env.example` nach `.env` kopieren und mindestens `POSTGRES_PASSWORD` sowie `TESLAMATE_DATABASE_URL` setzen.
4. Mit `docker compose pull` die fertigen Images laden und anschließend mit `docker compose up -d` starten.
5. `http://<server>:<WEB_PORT>` öffnen und die Erstanmeldung durchführen.

Anschließend mit `docker compose ps -a` prüfen: `db`, `web` und `worker` sollten healthy sein; `migrate` muss erfolgreich mit `Exited (0)` beendet sein.

### Upgrade-Hinweis: bestehende Journeys bei mehreren Fahrzeugen

Mit der Multi-Vehicle-Unterstützung gehört jede Journey fest zu genau einem Fahrzeug.

- **Single-Vehicle-Installation:** bestehende Journeys werden automatisch dem einzigen Fahrzeug zugeordnet.
- **Multi-Vehicle mit eindeutigen Journey-Einträgen:** die Fahrzeugzuordnung wird automatisch übernommen.
- **Multi-Vehicle mit gemischten oder leeren Journeys:** die Migration stoppt absichtlich, damit keine falsche Fahrzeugzuordnung entsteht.

Falls die Migration deshalb fehlschlägt, wird sie vollständig zurückgerollt. Die betroffene Journey muss zunächst fachlich bereinigt und anschließend das Update erneut gestartet werden.

### Voraussetzungen

- Docker + Docker Compose (Plugin) auf dem Zielgerät (Raspberry Pi, NAS, Home Server)
- ≥ 4 GB RAM
- Eine laufende TeslaMate-Installation mit erreichbarer Postgres (LAN, VPN oder gleicher Docker-Host)

### 0. TeslaMate bereitstellen

DriveChronik benötigt eine laufende TeslaMate-Installation. Ist TeslaMate bereits vorhanden, kann dieser Schritt übersprungen werden.

Ein minimales TeslaMate-Compose (ohne Grafana) liegt unter [deploy/teslamate/](deploy/teslamate/docker-compose.yml). Danach auf `http://<host>:4000` das Tesla-Konto anmelden.

Für DriveChronik muss die TeslaMate-PostgreSQL-Datenbank erreichbar sein. Die Verbindung wird später ausschließlich über `TESLAMATE_DATABASE_URL` in der `.env` konfiguriert.

Dabei gibt es zwei Möglichkeiten:

- **Standard:** Verbindung über einen erreichbaren Hostnamen oder eine IP-Adresse.
- **Optional auf demselben Docker-Host:** DriveChronik kann zusätzlich an das bestehende TeslaMate-Docker-Netz angebunden werden. Dadurch muss PostgreSQL nicht nach außen veröffentlicht werden.

Die Docker-Netzwerk-Variante ist optional und keine Voraussetzung für DriveChronik.

### 1. Read-only-Rolle auf der TeslaMate-DB anlegen

DriveChronik liest die TeslaMate-DB nur — nie schreibend. Auf dem TeslaMate-Postgres ausführen:

```sql
CREATE ROLE drivechronik_ro WITH LOGIN PASSWORD 'ein-sicheres-passwort';
GRANT CONNECT ON DATABASE teslamate TO drivechronik_ro;
GRANT USAGE ON SCHEMA public TO drivechronik_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO drivechronik_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO drivechronik_ro;
```

### 2. `.env` einrichten

```bash
cp .env.example .env
```

Mindestens setzen:

- `POSTGRES_PASSWORD` — Passwort für die neue DriveChronik-eigene PostgreSQL-Datenbank (Pflicht, kein Default)
- `TESLAMATE_DATABASE_URL` — Connection-String der `drivechronik_ro`-Rolle zur bestehenden TeslaMate-Datenbank
- optional `WEB_PORT` (Default `3000`), `APP_TIMEZONE`, `SYNC_INTERVAL_SECONDS`, `OSRM_URL`

Beispiel: `TESLAMATE_DATABASE_URL=postgres://drivechronik_ro:read-only-passwort@192.168.1.50:5432/teslamate`

Der TeslaMate-PostgreSQL-Port muss vom DriveChronik-Host erreichbar sein. Auf demselben Docker-Host kann alternativ ein gemeinsames Docker-Netzwerk verwendet werden.

### Optional: TeslaMate auf demselben Docker-Host

Laufen TeslaMate und DriveChronik auf demselben Docker-Host, kann DriveChronik direkt an das bestehende TeslaMate-Docker-Netz angebunden werden. Dadurch muss der PostgreSQL-Port von TeslaMate nicht nach außen veröffentlicht werden.

Dafür liegt die Vorlage `docker-compose.teslamate.yml` bei. Einmalig kopieren:

```bash
cp docker-compose.teslamate.yml docker-compose.override.yml
```

Docker Compose lädt `docker-compose.override.yml` danach automatisch mit. Die normalen Befehle bleiben unverändert:

```bash
docker compose pull
docker compose up -d
```

Standardmäßig wird das Netzwerk `teslamate_default` verwendet. Falls die TeslaMate-Installation einen anderen Netzwerknamen verwendet, kann dieser in `.env` gesetzt werden:

```text
TESLAMATE_DOCKER_NETWORK=teslamate_default
```

Als `TESLAMATE_DATABASE_URL` kann anschließend der Datenbank-Service im TeslaMate-Netz verwendet werden, zum Beispiel:

`TESLAMATE_DATABASE_URL=postgres://drivechronik_ro:read-only-passwort@database:5432/teslamate`

### 3. Signaturschlüssel für Monatsabschlüsse

Neue Monatsabschluss-Revisionen benötigen einen lokalen Ed25519-Schlüssel. Der private Schlüssel bleibt ausschließlich auf dem DriveChronik-Host und darf nicht in Git eingecheckt werden.

Erzeugen:

`mkdir -p secrets && openssl genpkey -algorithm Ed25519 -out secrets/month-seal-ed25519-private.pem`

Danach die Datei nur für den vorgesehenen Container-Benutzer lesbar machen. Der Compose-Stack bindet den Schlüssel read-only als `/run/secrets/month-seal-ed25519-private.pem` ausschließlich in den Web-Container ein.

Vorhandene ältere, noch unsignierte Revisionen bleiben lesbar und exportierbar.

### 4. Stack starten

```bash
docker compose pull
docker compose up -d
```

Dabei werden die veröffentlichten DriveChronik-Images aus GHCR verwendet. Der `migrate`-Service spielt einmalig die Drizzle-Migrationen ein (`restart: "no"`, muss erfolgreich durchlaufen). Anschließend laufen `db`, `web`, `worker`, `supercharge-compass` und der automatische `backup`-Service dauerhaft (`restart: unless-stopped`).

`supercharge-compass` stellt DriveChronik die Tesla-Supercharger-Standorte für die automatische Ladestopp-Planung bereit. Der Dienst ist nur im internen Docker-Netz erreichbar und veröffentlicht keinen zusätzlichen Port. Beim ersten Start wird der Supercharger-Datensatz automatisch geladen und anschließend täglich aktualisiert. Die Daten werden im Docker-Volume `supercharge-compass-data` persistent gespeichert. Für diese Nutzung ist kein OpenRouteService-API-Key erforderlich; die eigentliche Routenberechnung übernimmt weiterhin der von DriveChronik konfigurierte OSRM-Dienst.

### 5. Erstanmeldung

Beim ersten Start wird ein Admin-Account bootstrapped. Optional vorab ein Passwort über `INITIAL_ADMIN_PASSWORD` in `.env` setzen — sonst wird beim ersten Login-Flow eines gesetzt (mit Passwort-Wiederholung).

Für vollständige Monats- und Fahrtenbuchberichte sollten anschließend in den Einstellungen der Fahrername und beim Fahrzeug das Kennzeichen gepflegt werden. Modell und VIN werden aus den vorhandenen Fahrzeugdaten übernommen. Fahrername, Kennzeichen, Fahrzeugname, Modell und VIN werden bei neuen Monatsabschlüssen in der jeweiligen Revision historisch mitgesichert; ältere Revisionen bleiben unverändert.

`INITIAL_ADMIN_PASSWORD` wird ausschließlich verwendet, solange noch kein Benutzer existiert. Nach erfolgreicher Erstanmeldung sollte der Wert aus `.env` entfernt und der Web-Container neu gestartet werden, damit das Initialpasswort nicht dauerhaft in der Container-Umgebung verbleibt.

### 6. HTTPS / Fernzugriff

Kein eigener Reverse Proxy im Compose-Stack. Empfehlung: [`tailscale serve`](https://tailscale.com/kb/1242/tailscale-serve) auf dem Zielgerät vor `${WEB_PORT}` schalten — TLS-Zertifikat und Zugriff nur im eigenen Tailnet, ohne offenen Port am Router.

### Update

Vor einem Update zuerst ein manuelles Backup der DriveChronik-Datenbank erstellen:

```bash
docker compose exec backup /scripts/backup.sh once
```

Danach die Konfiguration aktualisieren, die veröffentlichten Images laden und die Container aktualisieren:

```bash
git pull --ff-only
docker compose pull
docker compose up -d
```

Neue Datenbank-Migrationen werden automatisch über den einmaligen `migrate`-Service ausgeführt. Anschließend den Zustand des Stacks prüfen:

```bash
docker compose ps -a
```

`db`, `web`, `worker` und `supercharge-compass` sollten laufen bzw. `healthy` sein. Der `migrate`-Service muss nach erfolgreicher Migration mit `Exited (0)` beendet sein.

### Monatsberichte und Monatsabschluss

DriveChronik unterscheidet zwischen zwei Berichtstypen:

- **Normaler Monatsreport** — aktueller, filterbarer Bericht mit CSV-/PDF-Export und optionaler Kilometererstattung für geschäftliche Fahrten.
- **Abgeschlossener Monatsbericht** — historisch reproduzierbare Revision mit allen Fahrten des Monats, Fahrer- und Fahrzeugidentität einschließlich Fahrzeugmodell sowie Integritätsnachweis über Content-, Seal- und Audit-Hash. Neue Revisionen werden mit Ed25519 digital signiert. Der PDF-Bericht zeigt Fahrer, Fahrzeug, Modell, Kennzeichen und VIN sowie Signaturstatus und Schlüssel-ID; zusätzlich kann ein Proof-JSON mit Snapshot, Hashes, Signatur und öffentlichem Schlüssel exportiert werden. Änderungen nach einem Abschluss bleiben möglich, werden nachvollziehbar protokolliert und können durch einen neuen Abschluss als nächste Revision festgehalten werden.

Der Proof kann unabhängig von Webserver und Datenbank mit `node scripts/verify-month-seal-proof.mjs <proof.json>` geprüft werden. Der Verifier berechnet Content-Hash und Seal-Hash neu, prüft die Schlüssel-ID und validiert die Ed25519-Signatur. Der enthaltene Audit-Hash ist Bestandteil des signierten Seal-Payloads; die vollständige Audit-Kette wird durch diesen portablen Proof allein nicht erneut berechnet.

Der Abschluss ist ein manipulationserschwerender und nachvollziehbarer Anwendungsmechanismus, keine behördliche Zertifizierung oder Garantie einer steuerlichen Anerkennung.

### Backup & Restore

Der vollständige Datenexport unter **Einstellungen → Datenexport** ist eine portable,
menschenlesbare Sicherung der fachlichen DriveChronik-Daten in JSON und CSV.
Für eine vollständige 1:1-Wiederherstellung der Anwendung bleibt das
PostgreSQL-Backup im Custom-Format (`.dump`) der maßgebliche Sicherungsweg.

DriveChronik sichert seine eigene PostgreSQL-Datenbank automatisch über den
`backup`-Service. TeslaMate selbst ist nicht Bestandteil dieses Backups.

Standardmäßig gilt:

- Backup alle 24 Stunden
- Aufbewahrung 30 Tage
- Backup-Verzeichnis `./backups`
- PostgreSQL Custom Format (`.dump`)
- Prüfung jedes Archivs mit `pg_restore --list`
- SHA-256-Prüfsumme zu jedem Backup

Die Werte können in `.env` angepasst werden:

```env
BACKUP_DIR=./backups
BACKUP_INTERVAL_HOURS=24
BACKUP_RETENTION_DAYS=30
```

Beim Start des Backup-Containers wird sofort ein Backup erzeugt. Danach
läuft die Sicherung im konfigurierten Intervall.

Manuelles Backup:

```bash
docker compose exec backup /scripts/backup.sh once
```

Ein erfolgreiches Backup besteht aus zwei Dateien:

```text
drivechronik-20260901T120000Z.dump
drivechronik-20260901T120000Z.dump.sha256
```

Das Backup enthält die komplette DriveChronik-Datenbank. Das
Backup-Verzeichnis sollte daher vor unbefugtem Zugriff geschützt und
idealerweise zusätzlich auf ein anderes Speichermedium gesichert werden.

#### Restore

Ein Restore ist bewusst kein automatischer Vorgang.

Zuerst die schreibenden DriveChronik-Dienste und den Backup-Dienst stoppen:

```bash
docker compose stop backup web worker
```

Dann das gewünschte Backup ausdrücklich zur Wiederherstellung freigeben:

```bash
docker compose run --rm --no-deps \
  -e RESTORE_CONFIRM=RESTORE_DRIVECHRONIK \
  backup /scripts/restore.sh drivechronik-YYYYMMDDTHHMMSSZ.dump
```

Standardmäßig muss die zugehörige SHA-256-Prüfsummendatei vorhanden sein.
Fehlt sie, wird der Restore abgebrochen. Nur wenn ein nicht verifiziertes
Backup ausdrücklich wiederhergestellt werden soll, kann dies bewusst
übersteuert werden:

```bash
docker compose run --rm --no-deps \
  -e RESTORE_CONFIRM=RESTORE_DRIVECHRONIK \
  -e RESTORE_ALLOW_MISSING_CHECKSUM=1 \
  backup /scripts/restore.sh drivechronik-YYYYMMDDTHHMMSSZ.dump
```

Vor der eigentlichen Wiederherstellung erzeugt DriveChronik automatisch
noch ein Sicherheitsbackup des aktuellen Datenbankstands. Anschließend
wird die DriveChronik-Datenbank neu angelegt und das gewählte Archiv
eingespielt.

Danach die Migrationen des aktuell installierten DriveChronik-Stands
anwenden und die Dienste wieder starten:

```bash
docker compose run --rm migrate
docker compose up -d backup web worker
```

Die TeslaMate-Datenbank wird bei Backup und Restore nicht verändert.


### Historische Daten importieren

Unter **Einstellungen → Datenimport** stehen mehrere Importwege für vorhandene historische Lade- und Fahrdaten zur Verfügung.

**Tesla-Ladehistorie**

Der CSV-Export aus der Tesla-App kann zunächst geprüft und anschließend importiert werden. DriveChronik ordnet passende Einträge vorhandenen Ladevorgängen zu und führt Aktualisierungen dublettensicher aus.

**TRONITY-Ladungen**

TRONITY-Ladevorgänge können aus einem XLSX-Export mit dem Tabellenblatt `Ladungen` übernommen werden. Bei mehreren Fahrzeugen wird das Ziel-Fahrzeug ausgewählt; bei nur einem Fahrzeug erfolgt die Vorauswahl automatisch.

Vor dem Import zeigt DriveChronik eine Vorschau mit zugeordneten, neuen, zu ergänzenden, unveränderten und mehrdeutigen Ladevorgängen. Vorhandene TeslaMate- oder Tessie-Ladungen werden nicht dupliziert, sondern nur um fehlende TRONITY-Daten ergänzt.

**Import-Historie und Rückgängig-Funktion**

Ausgeführte TeslaFi-, TRONITY- und Tesla-Ladehistorienimporte werden unter **Einstellungen → Datenimport** in einer Import-Historie angezeigt. Vor einem Rollback prüft DriveChronik, welche Änderungen sicher zurückgenommen werden können. Nachträglich manuell geänderte Felder werden geschützt und als Konflikt ausgewiesen; bei TRONITY werden zusätzlich abhängige Ladepunkte, Tags und Tesla-Ladeverknüpfungen berücksichtigt. Ein Rollback kann deshalb vollständig oder teilweise erfolgen; das Ergebnis wird zusätzlich in der manipulationserschwerenden Audit-Kette protokolliert.

Die Rückgängig-Funktion gilt derzeit für TeslaFi-, TRONITY- und Tesla-Ladehistorienimporte sowie Tesla-PDF-Rechnungsimporte. Bei PDF-Rechnungen werden die ursprünglichen Ladekosten wiederhergestellt und das gespeicherte PDF entfernt, sofern keine Konflikte vorliegen. Tessie-Importe werden noch nicht über diese Funktion zurückgesetzt.

Tatsächliche TRONITY-Kosten dürfen automatische Kostenschätzungen ersetzen. Manuelle Kosten, vorhandene Notizen und gelockte Ortszuordnungen bleiben geschützt. Mehrdeutige Treffer werden nicht automatisch verändert.

**TeslaFi**

Ein TeslaFi-CSV-Export kann unter **Einstellungen → Datenimport** zunächst als Dry Run geprüft und anschließend importiert werden. Vor der Analyse werden die Zeitzone des Exports sowie metrische oder imperiale Einheiten explizit ausgewählt.

DriveChronik normalisiert die CSV-Daten, prüft lokale Zeitstempel einschließlich Sommerzeit-Wechseln und erkennt daraus Fahrten und Ladevorgänge. Vorhandene überlappende Fahrten oder Ladevorgänge werden als Konflikte angezeigt und nicht überschrieben.

Beim Import werden neue Fahrten einschließlich ihrer GPS-Routenpunkte sowie neue Ladevorgänge einschließlich Ladepunkten angelegt. Der Server führt die Sicherheitsprüfung unmittelbar vor dem Schreiben erneut aus.

TeslaFi-Importe erscheinen in der Import-Historie und können nach einer Rollback-Vorschau wieder entfernt werden. Spätere manuelle Änderungen oder fremde Verknüpfungen bleiben geschützt. Automatisch von DriveChronik ergänzte Wetterdaten gelten dagegen nicht als manuelle Änderung und verhindern einen ansonsten sicheren Rollback nicht.

**Tessie**

Ein vorhandener Tessie-Rohdatenexport kann unter **Einstellungen → Datenimport** über den Web-Import übernommen werden. DriveChronik erwartet die vier Dateien des Tessie-Rohdatenexports, prüft sie vor dem Start und zeigt den Importfortschritt im Browser an.

Der Tessie-Import rekonstruiert Fahrten und Ladevorgänge und schützt bereits vorhandene TeslaMate-Zeiträume. Die Rückgängig-Funktion der Import-Historie gilt derzeit noch nicht für Tessie-Importe.

## Grenzen (ehrlich)

- **Braucht TeslaMate** als Datenquelle — DriveChronik spricht nicht selbst mit der Tesla-API und weckt dein Auto nie
- **Zahlenformatierung** aktuell durchgehend de-DE (Dezimalkomma), auch in der englischen UI
- **Routenplaner** ist experimentell — automatische Ladeplanung mit Tesla-Superchargern und öffentlichen HPC-Ladern sowie aktuelle Autobahn-Verkehrsmeldungen entlang der Route sind vorhanden; die Ladezeit wird anhand persönlicher DC-Ladekurven beziehungsweise Ersatzladekurven geschätzt; tatsächliche Ladezeiten können abweichen; Standard-Routing über den öffentlichen OSRM-Demo-Server
- **Kein steuerrechtliches Gutachten**: Exporte sind fahrtenbuch-artig mit Audit-Log, aber die Anerkennung beim Finanzamt ist einzelfallabhängig

## Mitmachen & Sicherheit

- Issues gerne auf Deutsch oder Englisch
- Sicherheitslücken bitte privat melden: [SECURITY.md](SECURITY.md)
- Änderungen: [CHANGELOG.md](CHANGELOG.md)

## Lizenz

[AGPL-3.0](LICENSE)

Basiert auf Tripatlas v0.1.1 © 2026 Jan Schultheiss.  
DriveChronik Weiterentwicklung © 2026 Pischleuder1.

---

## Installation mit fertigen Docker-Images

DriveChronik kann auf Docker-fähigen Systemen wie einer Synology NAS, einem Linux-Server oder einem 64-Bit-Raspberry-Pi betrieben werden.

Für die Installation mit den fertigen Images müssen Node.js, pnpm oder andere Build-Werkzeuge nicht installiert werden.

### Voraussetzungen

- Docker
- Docker Compose
- Git
- 64-Bit-System mit `amd64` oder `arm64`

Die veröffentlichten DriveChronik-Images unterstützen:

- `linux/amd64` – z. B. Synology NAS, Intel-/AMD-Server
- `linux/arm64` – z. B. Raspberry Pi 4/5 mit 64-Bit-Betriebssystem

### 1. Repository herunterladen

```bash
git clone https://github.com/Pischleuder1/drivechronik.git
cd drivechronik
```

### 2. Konfiguration erstellen

```bash
cp .env.example .env
```

Danach die Datei `.env` bearbeiten und die erforderlichen Werte festlegen:

```bash
nano .env
```

Insbesondere müssen alle erforderlichen Zugangsdaten und Passwörter gesetzt werden, darunter das PostgreSQL-Passwort.

### 3. Fertige Docker-Images herunterladen

```bash
docker compose pull
```

Docker lädt automatisch die zum System passende Architektur.

Verwendet werden die DriveChronik-Images:

```text
ghcr.io/pischleuder1/drivechronik-web:latest
ghcr.io/pischleuder1/drivechronik-worker:latest
ghcr.io/pischleuder1/drivechronik-supercharge-compass:latest
```

PostgreSQL und weitere Basisdienste werden über ihre offiziellen Docker-Images bereitgestellt.

### 4. DriveChronik starten

```bash
docker compose up -d
```

Die normale `docker-compose.yml` verwendet ausschließlich die veröffentlichten DriveChronik-Images. DriveChronik muss auf dem Zielsystem nicht selbst kompiliert werden.

Standardmäßig wird über `DRIVECHRONIK_IMAGE_TAG=latest` die aktuelle Version verwendet. Wer bewusst auf einer bestimmten Version bleiben möchte, kann in `.env` beispielsweise `DRIVECHRONIK_IMAGE_TAG=v0.4.5` setzen.

### 5. Status prüfen

```bash
docker compose ps
```

### Aktualisierung

Eine vorhandene Installation kann später so aktualisiert werden:

```bash
cd drivechronik

git pull --ff-only

docker compose pull

docker compose up -d
```

Vorhandene Datenbanken und persistente Docker-Volumes werden dadurch nicht automatisch gelöscht.

## Installation aus dem Sourcecode

Entwickler können DriveChronik weiterhin direkt aus dem Sourcecode bauen. Dafür liegt `docker-compose.build.yml` bei:

```bash
git clone https://github.com/Pischleuder1/drivechronik.git
cd drivechronik

cp .env.example .env

docker compose -f docker-compose.yml -f docker-compose.build.yml build
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d
```

Dabei werden `web`, `worker`, `migrate` und `supercharge-compass` lokal aus dem Sourcecode erzeugt. Die normale Installation verwendet dagegen ausschließlich die veröffentlichten Images aus GHCR.
