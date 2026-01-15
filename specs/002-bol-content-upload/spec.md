# Feature Specification: Bol.com Product Content Upload Pipeline

**Feature Branch**: `002-bol-content-upload`
**Created**: 2026-01-16
**Status**: Draft
**Input**: User description: "Bidirectionele sync voor productcontent van CSV naar Supabase naar Bol.com Retailer API"

## Clarifications

### Session 2026-01-16

- Q: Welke CSV-kolommen zijn verplicht versus optioneel voor import? → A: Strikte validatie - alle Bol.com vereiste velden (EAN, naam, beschrijving, minimaal 1 afbeelding) moeten aanwezig zijn bij import

## User Scenarios & Testing *(mandatory)*

### User Story 1 - CSV Product Import (Priority: P1)

Als retailer wil ik productdata uit een CSV-bestand kunnen importeren naar mijn centrale database zodat ik productinformatie in bulk kan beheren zonder handmatige invoer per product.

De CSV bevat productattributen (EAN, naam, beschrijving, gewicht, etc.) en lokale paden naar asset-bestanden (afbeeldingen, PDFs, video's).

**Why this priority**: Dit is de basis van de hele pipeline. Zonder data-import is er niets om te publiceren naar Bol.com. Dit levert direct waarde doordat retailers hun productcatalogus centraal kunnen beheren.

**Independent Test**: Kan volledig getest worden door een CSV-bestand te importeren en te verifiëren dat alle producten correct in de database staan met hun attributen en asset-referenties.

**Acceptance Scenarios**:

1. **Given** een geldig CSV-bestand met 10 producten, **When** de retailer het importcommando uitvoert, **Then** worden alle 10 producten opgeslagen in de database met status "PENDING"
2. **Given** een CSV-bestand met een product dat al bestaat (zelfde EAN), **When** de retailer importeert, **Then** wordt het bestaande product bijgewerkt (upsert) in plaats van gedupliceerd
3. **Given** een CSV-bestand met een ongeldig EAN (verkeerd formaat), **When** de retailer importeert, **Then** wordt dat product overgeslagen met een duidelijke foutmelding en worden de overige producten wel geïmporteerd

---

### User Story 2 - Asset Upload (Priority: P1)

Als retailer wil ik dat bij het importeren van producten de bijbehorende asset-bestanden (afbeeldingen, handleidingen, video's) automatisch worden geüpload naar cloud storage zodat ze via publieke URLs beschikbaar zijn voor externe systemen.

**Why this priority**: Assets zijn essentieel voor productcontent op Bol.com. Zonder publieke URLs kunnen producten niet compleet worden gepubliceerd. Deze story is gelijk aan P1 omdat het onlosmakelijk verbonden is met de import.

**Independent Test**: Kan getest worden door een CSV met asset-paden te importeren en te verifiëren dat de bestanden in storage staan en publieke URLs zijn gegenereerd.

**Acceptance Scenarios**:

1. **Given** een CSV met lokale paden naar afbeeldingen, **When** de retailer importeert, **Then** worden de afbeeldingen geüpload en krijgt elk product publieke URLs voor zijn assets
2. **Given** een CSV met een pad naar een niet-bestaand bestand, **When** de retailer importeert, **Then** faalt de import voor dat specifieke product met een duidelijke foutmelding over het ontbrekende bestand
3. **Given** een product met meerdere assets (front image, side image, manual PDF), **When** de retailer importeert, **Then** worden alle assets geüpload en correct gekoppeld aan het product

---

### User Story 3 - Content Publicatie naar Bol.com (Priority: P2)

Als retailer wil ik met één commando alle producten met status "PENDING" kunnen publiceren naar Bol.com zodat ik controle heb over het moment waarop mijn productcontent live gaat.

**Why this priority**: Dit is de kernfunctionaliteit voor de Bol.com integratie, maar vereist eerst dat US1 en US2 werken. Zonder geïmporteerde data en assets is er niets om te publiceren.

**Independent Test**: Kan getest worden door producten met PENDING status te publiceren en te verifiëren dat de Bol.com API correct wordt aangeroepen en de status wordt bijgewerkt.

**Acceptance Scenarios**:

1. **Given** 5 producten met status "PENDING" in de database, **When** de retailer het publicatiecommando uitvoert, **Then** worden alle 5 producten naar Bol.com verzonden en krijgt elk product een tracking-ID voor de upload
2. **Given** een product dat succesvol naar Bol.com is verzonden, **When** de verwerking compleet is, **Then** wordt de status bijgewerkt naar "UPLOADED"
3. **Given** een product met alleen status "UPLOADED" of "FAILED", **When** de retailer het publicatiecommando uitvoert, **Then** worden deze producten overgeslagen (alleen PENDING wordt verwerkt)

---

### User Story 4 - Status Overzicht (Priority: P2)

Als retailer wil ik per product kunnen zien wat de upload-status is (PENDING, UPLOADING, UPLOADED, FAILED) inclusief eventuele foutmeldingen zodat ik weet welke producten aandacht nodig hebben.

**Why this priority**: Zonder status-inzicht weet de retailer niet of de publicatie succesvol was. Dit is essentieel voor troubleshooting maar kan pas waarde leveren nadat US3 werkt.

**Independent Test**: Kan getest worden door producten in verschillende statussen te hebben en te verifiëren dat de juiste status en foutmeldingen worden getoond.

**Acceptance Scenarios**:

1. **Given** producten in verschillende statussen (2x PENDING, 1x UPLOADED, 1x FAILED), **When** de retailer het statuscommando uitvoert, **Then** ziet hij een overzicht met alle producten gegroepeerd per status
2. **Given** een product met status "FAILED", **When** de retailer de details bekijkt, **Then** ziet hij de specifieke foutmelding van Bol.com (bijv. "Invalid EAN format")

---

### User Story 5 - Automatische Retry bij Fouten (Priority: P3)

Als retailer wil ik dat gefaalde uploads automatisch worden herhaald (maximaal 3 pogingen) zodat tijdelijke fouten (netwerkproblemen, rate limits) geen handmatige interventie vereisen.

**Why this priority**: Dit is een optimalisatie die de gebruikerservaring verbetert maar niet essentieel is voor de basisfunctionaliteit. Handmatig opnieuw proberen is een valide workaround.

**Independent Test**: Kan getest worden door een tijdelijke fout te simuleren en te verifiëren dat het systeem automatisch opnieuw probeert tot het maximum aantal pogingen.

**Acceptance Scenarios**:

1. **Given** een product dat faalt door een tijdelijke fout (rate limit), **When** het systeem automatisch opnieuw probeert, **Then** wordt de upload succesvol na de retry en status wordt "UPLOADED"
2. **Given** een product dat 3 keer heeft gefaald, **When** de maximale retries zijn bereikt, **Then** wordt de status "FAILED" met de melding "Max retries exceeded" en de laatste foutmelding
3. **Given** een product met een permanente fout (invalid data), **When** de API een validatiefout teruggeeft, **Then** wordt direct gestopt met retries en status wordt "FAILED" met de validatiefout

---

### Edge Cases

- **Lege CSV**: Systeem geeft duidelijke melding "No products found in CSV" en stopt gracefully
- **CSV met alleen headers**: Systeem geeft melding "CSV contains no data rows"
- **Ontbrekende verplichte kolom**: Product wordt geweigerd met specifieke foutmelding welk veld ontbreekt (bijv. "Missing required field: description")
- **Dubbele EAN in dezelfde CSV**: Laatste regel overschrijft eerdere (upsert gedrag)
- **Asset bestand te groot**: Foutmelding met bestandsgrootte en maximum limiet
- **Netwerk timeout tijdens upload**: Wordt behandeld als tijdelijke fout, triggert retry
- **Bol.com API onbereikbaar**: Alle producten blijven op PENDING met foutmelding "API unavailable"
- **Gedeeltelijk succesvolle batch**: Succesvol gepubliceerde producten worden UPLOADED, gefaalde worden FAILED, onverwerkte blijven PENDING

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Systeem MOET CSV-bestanden kunnen importeren met productattributen en asset-paden. Verplichte kolommen: EAN, naam, beschrijving, minimaal 1 afbeelding (image_front). Optionele kolommen: gewicht, gewicht_unit, extra afbeeldingen (image_side, etc.), manual_pdf, video_url
- **FR-002**: Systeem MOET bij import valideren dat alle Bol.com vereiste velden aanwezig en niet-leeg zijn; producten met ontbrekende verplichte velden worden geweigerd met specifieke foutmelding
- **FR-003**: Systeem MOET EAN valideren als 13-cijferig nummer (of 8-cijferig voor bepaalde producten)
- **FR-004**: Systeem MOET asset-bestanden uploaden naar cloud storage en publieke URLs genereren
- **FR-005**: Systeem MOET bestaande producten bijwerken (upsert) wanneer dezelfde EAN wordt geïmporteerd
- **FR-006**: Systeem MOET productcontent kunnen publiceren naar de Bol.com Retailer API (demo omgeving)
- **FR-007**: Systeem MOET per product een status bijhouden: PENDING, UPLOADING, UPLOADED, FAILED
- **FR-008**: Systeem MOET foutmeldingen van Bol.com opslaan bij gefaalde uploads
- **FR-009**: Systeem MOET een upload tracking-ID opslaan voor gepubliceerde producten
- **FR-010**: Systeem MOET automatisch tot 3 keer opnieuw proberen bij tijdelijke fouten
- **FR-011**: Systeem MOET rate limiting respecteren met exponential backoff
- **FR-012**: Systeem MOET een CLI-commando bieden voor import (`import:content`)
- **FR-013**: Systeem MOET een CLI-commando bieden voor publicatie (`push:content`)
- **FR-014**: Systeem MOET een CLI-commando bieden voor statusoverzicht (`status:content`)

### Key Entities

- **ProductContent**: Representeert een product met zijn attributen (EAN, naam, beschrijving, gewicht, etc.), gekoppelde assets, publicatiestatus, en Bol.com tracking informatie
- **ProductAsset**: Representeert een media-bestand (afbeelding, PDF, video) gekoppeld aan een product, met het originele pad, de publieke URL na upload, en een label (FRONT, SIDE, MANUAL, etc.)
- **UploadStatus**: Enumwaarde die de huidige staat van een product in de publicatie-pipeline aangeeft (PENDING, UPLOADING, UPLOADED, FAILED)
- **UploadAttempt**: Houdt bij hoeveel keer een product is geprobeerd te uploaden, wanneer, en wat de foutmelding was

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Retailers kunnen een CSV met 100 producten importeren in minder dan 2 minuten
- **SC-002**: 95% van de assets wordt succesvol geüpload bij eerste poging (exclusief ontbrekende bestanden)
- **SC-003**: Retailers kunnen de status van alle producten opvragen in minder dan 5 seconden
- **SC-004**: Het systeem herstelt automatisch van 90% van de tijdelijke fouten via retry-mechanisme
- **SC-005**: Foutmeldingen zijn specifiek genoeg dat retailers zelf kunnen troubleshooten (geen generieke "Error occurred")
- **SC-006**: Een complete import-naar-publicatie cyclus kan worden voltooid met maximaal 3 CLI-commando's

## Assumptions

- CSV-bestanden zijn UTF-8 encoded
- Asset-bestanden bevinden zich op het lokale bestandssysteem (geen remote URLs in CSV)
- De Bol.com Demo API gedraagt zich consistent met de documentatie
- Retailers hebben toegang tot geldige Bol.com API credentials
- Supabase Storage is geconfigureerd met een publieke bucket voor assets
- Maximale bestandsgrootte voor assets volgt Bol.com limieten (niet expliciet gespecificeerd, aanname: 10MB per bestand)

## Out of Scope

- Automatische synchronisatie via database triggers of webhooks
- Productie Bol.com API integratie (alleen demo omgeving)
- GPC Code / categorie management (moet handmatig in CSV worden opgegeven)
- Web-based gebruikersinterface voor content management
- Bulk operations via Bol.com Content API (alleen single product endpoint)
- Real-time notificaties bij statuswijzigingen
