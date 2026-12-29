# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.9.12] - 2026-12-29

### Added

- Import EnBW mobility+ PDF invoices from Settings → Data Import.
- Match EnBW invoice items to charging sessions, with manual assignment for ambiguous cases.
- Monthly overview of Tesla and EnBW PDF invoices from the charging page.
- Include EnBW invoice metadata and original PDFs in full ZIP exports.

### Changed

- Add provider marks to Tesla and EnBW invoice import and detail views.
- Replace the charging page analysis shortcut with a direct invoice import link.
- Extend transactional import rollback to EnBW invoice costs and records.

### Migration

- Add provider PDF invoice and invoice item tables.
- Database migration is required before deploying the new web and worker containers.
- Existing charging sessions and TeslaMate data are preserved.

### Validation

- EnBW parser checked against four local original PDFs; originals remain outside the repository.
- Isolated test database migration and invoice import validated.
- PDF export checksums, rollback protections, TypeScript, build and lint validated.


## [0.9.11] - 2026-12-27

### Added

- Import original Tesla Supercharger PDF invoices directly
  from individual charging sessions.
- Batch import of up to 50 PDF invoices.
- Automatic matching by vehicle VIN, charging date,
  station location and billed energy.
- Explicit confirmation for partial billing, including
  charging sessions covered partly by free charging credits.
- Tesla Supercharger identification using TeslaMate
  fast-charger manufacturer information.
- Charging-list filters and PDF invoice status indicators.
- Local PDF storage, invoice preview and download.
- PDF invoice metadata in JSON and CSV exports.
- Original PDF documents and SHA-256 checksums in
  full data export format version 2.
- Import history and transactional invoice rollback.

### Changed

- Protect invoice-derived charging costs against automatic
  recalculation and conflicting data imports.
- Protect manually entered charging costs during invoice import.
- Detect conflicting PDF and CSV invoice assignments.
- Restore original charging-cost values during invoice rollback.
- Include Poppler PDF tools in the web container runtime.

### Migration

- Add charging-station manufacturer information.
- Add a dedicated database table for original PDF invoices
  and their structured metadata.
- Database migration required before starting the new web
  and worker containers.
- Existing charging sessions and TeslaMate data are preserved.
- PostgreSQL backups include stored PDF documents.

### Validation

- Local database migration and Docker build.
- Successful import of original Tesla PDF invoices.
- Full and partial invoice matching.
- Full ZIP export with verified PDF checksums.
- Invoice rollback and successful batch re-import.
- German and English user interfaces.


## [0.9.10] - 2026-12-27

### Added

- Adaptive route consumption prediction based on
  comparable historical drives of the selected vehicle.
- Comparison by distance, average driving speed and
  outside temperature.
- Distance-weighted historical consumption estimates.
- Robust outlier handling when sufficient data is available.
- Relative elevation correction using historical
  elevation profiles.
- Weighted physics-based fallback for routes without
  sufficient comparable drives.
- Transparent display of comparison drives, historical
  consumption ranges and prediction data quality.

### Changed

- Use adaptive consumption estimates for initial route
  planning and charging-stop recalculation.
- Avoid applying speed corrections twice when suitable
  historical driving data already reflects the expected speed.
- Improve fallback consumption estimates using weighted
  historical data and a physics-based speed correction.
- Distinguish estimated energy values from measured values.

### Preserved

- Existing charging strategies and personal charging curves.
- Legacy consumption fallback for insufficient vehicle history.
- Original driving and charging records.
- Existing database schema and synchronization behavior.
- German and English user interfaces.

### Validation

- Added regression tests for historical consumption,
  adaptive prediction and weighted fallback behavior.
- Validated predictions using historical drives.
- Verified route planning in an isolated local test environment.
- Predictions remain experimental and require an
  appropriate battery reserve.

## [0.9.9] - 2026-12-26

### Added

- Combined sleep and offline share in the vehicle
  status overview.
- Separate offline duration and confirmed sleep
  duration indicators.
- German and English explanations of the distinction
  between offline and confirmed sleep states.

### Changed

- Display vehicle status percentages with two decimal places.
- Present six summary indicators in a responsive layout.
- Keep offline and confirmed sleep states separate.

### Fixed

- Exclude future hours of the current calendar day
  from vehicle state durations and data coverage.
- Prevent open vehicle state intervals from extending
  beyond the actual observation time.

### Preserved

- Original TeslaMate vehicle states and historical records.
- Driving and charging priority in the status timeline.
- Existing database schema and synchronization behavior.

### Tests

- Added seven vehicle status regression tests.
- Verified sleep and offline reporting using synthetic
  vehicle state intervals in an isolated test environment.


## [0.9.8] - 2026-12-21

### Added

- Configurable short-drive display filter with minimum
  distances of 50, 100, 200 or 500 metres.
- Persistent filter setting, disabled by default.
- Show or hide short drives in the daily timeline and
  desktop dashboard.
- German and English translations.

### Changed

- Replace hidden recent short drives with older visible
  drives in the dashboard and its route map.
- Restrict bulk selection in the daily timeline to
  currently visible drives.

### Preserved

- Original drive records, classifications and odometer data.
- Complete daily and weekly statistics, reports and exports.
- TeslaMate data and existing database schema.

### Tests

- Added 10 short-drive filter regression tests.
- Verified the filter locally using synthetic short drives.


## [0.9.7] - 2026-12-20

### Added

- Three charging strategies: fastest journey, fewest charging
  stops, and custom departure SoC limit from 50 to 100 percent.
- Vehicle-specific charging profiles derived from historical
  DC charging sessions.
- Charging curve estimation with fallback values for missing
  measurement data.
- Route-wide charging stop optimization considering charging
  duration, station power, detours and stop overhead.
- Charging profile information in the route planner.

### Changed

- Replaced fixed 80 and 90 percent charging targets with
  strategy-based charging targets up to 100 percent.
- Included five minutes of overhead per charging stop in
  estimated total journey time.
- Updated PDF journey time calculations.
- Recalculate charging targets using actual routed leg distances.
- Updated German and English planner translations.

### Tests

- Added 37 charging curve, profile, optimizer and route
  integration regression tests.
- Verified different charging strategies in the local web planner.


## [0.9.4] - 2026-11-17

### Fixed

- Filtered stationary TeslaMate drive artifacts that can be created when a vehicle wakes without actually moving.
- Added conservative artifact detection using duration, distance, maximum speed and GPS movement so genuine short manoeuvres remain intact.
- Added cleanup of previously imported stationary artifact drives, including route points, drive tags and journey memberships.
- Added worker logging and regression tests for stationary TeslaMate drive artifacts.


## [0.9.3] - 2026-10-13

### Added
- Added a redesigned desktop dashboard with a Tesla-inspired vehicle presentation.
- Added dedicated desktop navigation and a responsive desktop application shell.
- Added VIN-aware vehicle artwork for Model 3 Classic, Model 3 Highland, Model Y Classic and Model Y Juniper.
- Added separate Model Y Juniper Standard and Premium vehicle artwork.
- Added seven selectable vehicle exterior colors with 35 vehicle images.
- Added vehicle appearance settings with persistent variant and exterior-color selection.
- Added database fields for vehicle variant overrides and exterior colors.

### Changed
- Refined desktop dashboard cards, vehicle status information and tire-pressure presentation.
- Standardized desktop card styling and navigation controls.
- Preserved existing mobile layouts and workflows.

### Fixed
- Prevented ambiguous Model Y Juniper trims from being displayed as an incorrect vehicle variant.



## [0.9.2] - 2026-10-11

### Added
- Added multi-stop charging plans with route-aware SoC calculations.
- Added road-based reachability checks for the first charger at low battery levels.
- Added charging-leg validation using actual OSRM distances.
- Added driving-distance validation for routes with ferry crossings.
- Added persistent caching for German public charging station data.

### Fixed
- Fixed charging plans with very low starting SoC.
- Fixed charging continuation through manual waypoints.
- Fixed unstable charger selection after route recalculation.
- Fixed charging waypoint ordering around virtual ferry ports.
- Fixed ferry distances incorrectly affecting charging-leg validation.

### Changed
- Recalculate charging SoC, energy and charging duration using the final routed stops.
- Reject incomplete or inconsistent charging routes instead of reporting them as complete.


## [0.9.1] - 2026-10-10

### Added

- Added direct handoff of complete planned routes from DriveChronik to drivechronik-dash via Android deep links.
- Added support for transferring manual waypoints, recommended charging stops, charging target SoC and the final destination to Dash.
- Added a Dash-focused QR-code handoff for routes planned on desktop or laptop while keeping the existing Google Maps QR option.
- Added a dedicated "Im Dash öffnen" action for direct route transfer on Android devices.

### Changed

- Reorganized the route handoff panel into clear sections for navigation, device handoff and sharing/export.
- Made Dash the primary navigation handoff while retaining Tesla destination sharing, Tesla handoff mode, Google Maps sharing and route copying.
- Updated the mobile/desktop QR handoff UI so users can explicitly choose between DriveChronik → Dash and Google Maps.

## [0.9.0] - 2026-10-02

### Added

- Added a redesigned mobile drive-detail experience with a map-first layout, compact drive status information and a 3+2 KPI grid for distance, duration, average speed, consumption and energy.
- Added speed-colored recorded-drive routes with a compact speed legend.
- Added synchronized interaction between the drive chart and route map so the active chart position is highlighted on the recorded route.
- Added current German Autobahn traffic information to recorded drive details, including roadworks, warnings and closures matched against the original stored GPS track.
- Added traffic-event markers directly to recorded-drive maps with type-specific styling and tooltips.
- Added interactive monthly details to the yearly Insights chart: tapping or clicking a month shows total distance, classification breakdown and drive count.
- Added tap and click details to the Insights monthly-trend chart showing distance, average consumption and drive count for the selected month.

### Changed

- Refined the mobile dashboard with clearer weekly KPIs, odometer placement, richer last-charge details including duration and relative completion time, direct tire-pressure navigation to the vehicle page and corrected mobile-menu stacking above the map-first vehicle hero.
- Standardized mobile charging KPIs with compact 3+2 metric layouts across charging-session cards, DC charging analysis and the Tesla charging overview.
- Refined the mobile yearly Insights view with compact 2x2 KPI, classification and year-summary layouts, consistent card styling and 13 px metric typography.
- Increased axis-label typography in the Insights temperature and average-speed consumption charts for improved readability.

- Compacted the mobile drive-detail hero, route map and metric cards to reduce vertical space usage.
- Reduced duplicate legacy content on mobile drive details while keeping the existing desktop detail layout intact.
- Clarified that traffic shown for an already recorded drive represents the current traffic situation along that route and is not historical traffic from the original drive time.

## [0.8.0] - 2026-09-29

### Added

- Added a map-first mobile dashboard with a vehicle-focused dark hero, compact status presentation and mobile-optimized range and recent-drive views.
- Added dedicated mobile page heroes with integrated vehicle switching across the main DriveChronik areas.
- Added compact mobile headers for drive and charging details, rule forms, import/export and charging subpages.
- Added current German Autobahn traffic events to the route planner, including roadworks, warnings and closures with route-direction filtering, duplicate suppression, route-distance ordering and map markers.

### Changed

- Redesigned the mobile day view with a denser timeline and compact daily KPIs.
- Redesigned the mobile charging overview, DC charging analysis and Tesla charging invoice views.
- Redesigned mobile search, navigation, vehicle, calendar, journeys, places and route-planner views.
- Redesigned mobile Insights and monthly/yearly reports with more compact filters, KPIs and chart presentation.
- Updated settings, rules and tags with consistent mobile page headers while keeping their existing content and workflows unchanged.
- Improved mobile forms for journeys, places and rules without changing their underlying behavior.
- Reduced vertical space usage throughout the mobile interface with compact cards, two-column KPI layouts and responsive controls.

### Fixed

- Fixed the legacy mobile application header briefly appearing before the custom day-view header.
- Fixed the remaining light-background flash when loading a mobile day page with its dark hero.


## [0.7.0] - 2026-09-27

### Added

- Added a dashboard range-map view alongside the recent-drive map.
- Added an on-demand road-based reachable-area calculation using the current vehicle position, Tesla rated remaining range and a 10% SoC reserve.
- Added OSRM Table-based range sampling with 24 directions and multiple distance rings to approximate the reachable road-network boundary without adding another routing service.
- Added protection against heavily snapped OSRM destinations so coastlines, water areas and remote points do not distort the displayed range polygon.
- Added failure-soft range loading with retry support so routing-service errors do not block the dashboard.


## [0.6.0] - 2026-09-26

### Added

- Added TeslaFi CSV import with Dry Run preview, explicit timezone and metric/imperial unit selection.
- Added safe TeslaFi timestamp normalization with detection of invalid, ambiguous and non-existent local times around daylight-saving transitions.
- Added TeslaFi drive and charging episode detection from normalized CSV samples.
- Added conflict detection against existing DriveChronik drives and charging sessions so overlapping records are skipped instead of overwritten.
- Added insert-only TeslaFi persistence with vehicle-scoped source IDs, route points and charging points.
- Added TeslaFi imports to the import history with previewable, conflict-aware rollback support.
- Added regression coverage for TeslaFi parsing, timezone handling, unit conversion, segmentation, conflict detection, persistence planning and rollback behavior.

### Changed

- TeslaFi CSV parsing and normalization are shared between Dry Run preview and final persistence so both paths use the same interpretation of source data.
- TeslaFi imports are revalidated server-side immediately before persistence instead of relying on the browser preview.
- Import rollback ownership now distinguishes imported child records from later foreign additions.

### Fixed

- Automatic DriveChronik weather enrichment after a TeslaFi import no longer falsely prevents the imported drive from being rolled back.
- TeslaFi rollback continues to protect later manual or linked changes while allowing normal system-managed enrichment.

## [0.5.3] - 2026-09-26

### Fixed

- Fixed horizontal overflow in the mobile header when multiple vehicles are configured.
- Fixed the fifth mobile bottom-navigation item ("Menü") being pushed outside the visible viewport on narrow displays.
- Improved wrapping and shrinking behavior of the compact vehicle selector in the mobile header.


## [0.5.2] - 2026-09-25

### Fixed

- Fixed place usage statistics in multi-vehicle installations so drive starts, destinations, charging sessions, parking sessions, average dwell time and vampire loss follow the globally selected vehicle while place deletion protection continues to consider usage across all vehicles.

## [0.5.1] - 2026-09-25

### Added

- Added a Raspberry Pi appliance updater (`drivechronik-update`) with automatic DriveChronik database backup, image update, database migration and service health checks.
- Added support for updating an existing Raspberry Pi appliance installation without reflashing the SD card.
- Added multi-vehicle support with a persistent global active-vehicle selector used across dashboard, charging, planner, search, calendar, vehicle analytics, Insights and reports.
- Added vehicle-scoped journeys so each journey belongs to exactly one vehicle and only matching drives, charging sessions and parking periods can be assigned.
- Expanded the self-contained demo with a second synthetic vehicle and distinct driving, charging and timeline data for multi-vehicle testing.

### Changed

- Refined dashboard tire-pressure warnings: only the lower-pressure tire is highlighted when it differs by at least 0.2 bar from the tire on the same axle.
- Day, month and year views, reports and exports now consistently use the globally selected vehicle instead of page-local vehicle selectors.
- Journey CSV, PDF and GPX exports now use the journey's owning vehicle independently of the currently selected UI vehicle.
- Existing journeys are migrated to explicit vehicle ownership when their vehicle can be determined unambiguously. Single-vehicle installations are backfilled automatically; ambiguous or empty legacy journeys in an existing multi-vehicle installation must be resolved before the migration can complete.



### Fixed

- Fixed report driver identity in multi-vehicle installations: driver names are now stored and resolved per vehicle, with the previous global driver name retained as a compatibility fallback for existing installations.
- Fixed sealed monthly PDF reports dropping the vehicle model while parsing an otherwise valid immutable month snapshot.

## [0.5.0] - 2026-09-24

### Added

- Added a GPS-based route heatmap to Insights with 30-day, current-year and all-time ranges plus business, private and other classification filters.
- Added normalized, direction-independent route-segment aggregation with usage-based heat coloring and a summary of the most frequently driven routes.

- Added historical TPMS synchronization from TeslaMate vehicle metrics.

- Added 30- and 90-day tire-pressure history with individual tire charts, peer-median reference lines and a combined overview.

- Added cautious slow tire-pressure loss detection based on each tire's relative trend versus the other tires.

- Added consumption anomaly detection that compares each drive with similar historical drives using distance class, temperature and average speed, with the median as a robust reference.

- Added a 30-day vehicle sleep and status timeline based on historical TeslaMate states, combined with driving and charging periods.
- Added sleep share, recorded-state coverage and daily vehicle-status visualization for asleep, online, offline, driving and charging states.
- Added persistent synchronization of historical TeslaMate vehicle states with incremental updates for open and later-completed state periods.
- Expanded the self-contained demo with 30 days of synthetic TeslaMate vehicle-state history.

### Changed

- Reworked mobile navigation with a five-item bottom bar and a full navigation hub for vehicle, planner, calendar, journeys, places, reports, insights and settings.
- Improved the synthetic demo GPS data with shared offline route corridors so repeated trips visibly reuse common route sections instead of forming independent straight-line spokes.

- Refined the vehicle view with more compact driving, charging, long-term trend and software sections.

- Expanded the synthetic demo with a controlled gradual rear-left tire-pressure loss for TPMS trend validation.

- Improved synthetic demo drive consumption by preserving continuous SoC for rated-range calculation, avoiding artificial whole-percentage consumption jumps.

## [0.4.6] - 2026-09-23

### Added

- Added a unified Insights view with tabs for analysis and yearly review.
- Added yearly destination filtering for all trips, business trips and customer visits.

### Changed

- Redesigned monthly and yearly reports with a more compact layout and clearer KPI presentation.
- Added private and all-trip scopes to annual reporting while keeping mileage reimbursement limited to business distance.
- Redesigned the yearly Insights overview with compact KPI cards, monthly category visualization and a consolidated usage-by-category summary.
- Moved the yearly monthly-distance chart and category breakdown to the top of the yearly review.
- Integrated the former separate yearly Insights page into the main Insights area while preserving legacy links through a redirect.


## [0.4.5] - 2026-09-22

### Added

- Added live local time and current weather to the dashboard welcome header.
- Added current-week charts for daily driving distance and distance-weighted energy consumption.
- Added a color-coded overview of the five most recent drive routes with numbered route markers and start/destination indicators.

### Changed

- Redesigned the start dashboard with a more compact vehicle-focused layout.
- Replaced the dashboard quick-access panel with key metrics for today, this week, the latest charge and unclassified drives.
- Integrated the vehicle odometer directly into the vehicle status card.
- Refined the recent-drives overview with separate list and map cards and clearer route identification.

## [0.4.4] - 2026-09-20

### Changed

- Renamed the main navigation entry “More” to “Settings” and replaced the ellipsis icon with a settings icon.
- Redesigned the Settings navigation with grouped cards, descriptive icons, supporting text and color-coded section headers.
- Integrated auto-classification rules into the main Settings navigation.
- Updated German and English Settings navigation labels and related documentation.


## [0.4.3] - 2026-09-19

### Added

- Added a DC charging-curve comparison to the charging overview for the last 5 or 10 completed DC charging sessions.
- Added an interpolated median charging curve while preserving the actual recorded SoC range of each TeslaMate charging session.
- Added an optional `docker-compose.teslamate.yml` override for installations where TeslaMate runs on the same Docker host.
- Added `docker-compose.build.yml` for developers who want to build DriveChronik locally from source.

### Changed

- Moved the DC charging analysis and Tesla invoice actions into the charging overview month toolbar.
- The DC charging-curve comparison is intentionally independent of the selected month so recent DC sessions remain comparable across month boundaries.
- Simplified the standard production deployment to use the published GHCR images directly.
- Simplified installation and updates to the normal `docker compose pull` and `docker compose up -d` workflow.
- Made the default Compose stack independent of a pre-existing `teslamate_default` Docker network.

### Removed

- Removed the obsolete `docker-compose.release.yml` override.

## [0.4.2] - 2026-09-17

### Added

- Added a `VehicleDataSource` abstraction for vehicle-data providers.
- Added the TeslaMate data-source adapter behind the new abstraction.
- Added tests for TeslaMate data-source behavior and compatibility.

### Changed

- Decoupled worker synchronization from direct TeslaMate query/client access.
- Added worker lint, test and build checks to CI.

### Removed

- Removed an obsolete release-image workflow superseded by the current Docker image pipeline.

## [0.4.1] - 2026-09-16

### Added

- Expanded the self-contained demo to roughly one year of deterministic synthetic Model Y data with around 430 drives, 18,000 km, 120 charging sessions and 18 places, including business, private, commute and intentionally unclassified drives.
- Added demo bootstrap data for synthetic places and automatic classification rules used by the local and Synology demo stacks.

- Added route-planner PDF export for the current calculated route, including route summary, charging stops, ferry passages and a captured OpenStreetMap overview with schematic fallback.

- Added a vehicle usage overview with day, month, year and all-time filters, previous/next period navigation and combined driving and charging KPIs including distance, drive time, consumed energy, average consumption, charging sessions, DC sessions, charged energy, charging time and charging costs.

- Vehicle view now shows the stored Tesla model, license plate and VIN in a dedicated vehicle-details section.
- Expanded place types with site/branch, supplier, hotel and parking while keeping the existing home, work, customer, charger and other categories.

- TRONITY XLSX charging import with vehicle selection, preview, duplicate-safe matching and merging into existing charging sessions while protecting manual costs, notes and locked place assignments.
- Import history with safe rollback support for TRONITY and Tesla charging-history imports, including rollback preview, conflict protection for later manual changes, partial rollback handling, transaction locking and tamper-evident audit logging.
- Complete portable data export as a ZIP archive with JSON and CSV representations of DriveChronik application data, table metadata, row counts and SHA-256 checksums while excluding authentication, session, secret and temporary runtime data.

- Route planner handoff for Tesla without the Fleet API, including ordered manual and charging stops, Tesla handoff mode, automatic route splitting at a maximum of 9 intermediate points per handoff, Google Maps multi-stop routes, QR-code transfer to smartphones, route sharing/copying and visible success feedback.
- Improved route planner input layout with repositioned waypoint creation, clearer waypoint action styling, card-based start/destination selection and compact cards for SoC, outside temperature and battery capacity.

- Installable Progressive Web App (PWA) with offline fallback for the application shell.
- Tesla Supercharger CSV import with preview, duplicate-safe updates and automatic matching to charging sessions.
- Tesla invoice overview with monthly filters, payment status, assignment status, totals and links to matched charging sessions.

- Expanded yearly Insights / Wrapped with annual distance, drive count, driving time, classification rate, longest drive, busiest month, busiest day and top destination.
- Destination analytics with visit counts, distance, last visit and filters for all, business and customer destinations.
- Customer analytics with total customer visits, number of different customers, most-visited customer and business distance to customer places.
- Monthly yearly-distance chart split into business, private, commute and unclassified driving.
- Direct access from yearly Insights to the yearly business report and PDF export.
- Public HPC charger support in the route planner, including additional charger coverage in the Netherlands.
- Ferry-aware Sassnitz–Rønne routing.

### Changed

- Updated the demo to use Europe/Berlin, a more realistic cumulative parked-energy drain and locally generated synthetic GPS routes; removed the obsolete static demoRoutes fixture.

- Refined route-planner result presentation with more compact KPI values, a complete three-column summary grid and the PDF export action alongside the range-check action.

- Added contextual SVG artwork to Dashboard, Fahrten, yearly Wrapped and destination heatmap headers.

- Renamed remaining internal TripAtlas identifiers to DriveChronik across PostgreSQL, Docker images and volumes, container users, session cookie, demo/dev configuration, backup defaults, release workflow and documentation.
- Refined sidebar branding and navigation spacing.

- Yearly Insights now show business distance, configurable kilometre reimbursement, reimbursement amount and average distance per drive.
- Route planning preserves the selected route while charging stops are calculated and displays calculation progress.
- Dashboard overview modernized with vehicle metadata, localized vehicle label and dynamic vehicle artwork.

- Modernized the application UI across Insights, reports, journeys, calendar, planner, charging, places, rules, search, settings, tags and vehicle views using shared page headers, panels, metric cards, section headers and status badges.
- Modernized the data import page and import history using the shared PageHeader, Panel and StatusBadge components without changing import or rollback behavior.

- Yearly reports can now switch between business drives and all drives while preserving the selected scope across year navigation and CSV/PDF exports; kilometre reimbursement continues to use business distance only.

- Standardized vehicle identity across report PDFs with driver name, vehicle name, normalized Tesla model (`Tesla 3` / `Tesla Y`) and license plate; monthly and sealed-month PDFs continue to include the VIN.
- New monthly seal snapshots also preserve the vehicle model while remaining compatible with older revisions that do not contain this field.
- Yearly PDF reports now include the actual vehicle model and license plate when available.

- Refined Insights with more compact metric presentation, clearer panel styling and a dedicated annual-report action.

- Moved page-level actions out of decorative page headers across Insights, charging, places and journeys for a more consistent layout.

- Standardized compact metric typography in charging analysis, Tesla invoice statistics and journey details.

- Replaced the generic vehicle header drawing with a dedicated transparent Tesla-style vehicle illustration.

### Fixed

- Fixed route-planner charging plans being incorrectly marked incomplete when floating-point rounding placed the calculated destination SoC fractionally below the configured target reserve.

- Improved charging-stop handling on ferry routes.

- Prevented route-planner delays and hangs when the Bundesnetzagentur charging-station feed times out or its data stream fails; provider refreshes now run non-blocking without preventing other charging providers from returning results.

## [0.4.0] - 2026-09-08

### Added
- Vehicle driving profiles for future completed drives, with explicit application to unclassified history and guarded undo.

### Changed
- Paper & Ink application styling, a clearer overview and faster drive classification.
- Continuous, distance-based journey and day recaps with shorter sections for short trips and distinct charging-stop cards.
- Locale-aware numeric and ongoing-session formatting on overview, day and drive views.

### Fixed
- Clearing a manual charging price immediately restores the available place tariff and updates the form.
- Rapid recap chapter selection retains every keyboard step.

## [0.3.2] - 2026-09-05

### Added

- Ed25519 signatures for new monthly logbook seal revisions.
- Signature status and signing-key fingerprint in sealed monthly PDF reports and revision history.
- Portable JSON proof export for sealed monthly revisions.
- Offline month-seal proof verifier for Content-Hash, Seal-Hash, signing-key fingerprint and Ed25519 signature.
- Runtime private-key configuration with read-only web-container mounting.

### Security

- Monthly seal signatures bind the existing Seal-Hash cryptographically to an Ed25519 signing key.
- Historical public keys are stored with each signed revision so signatures remain verifiable after later key rotation.
- Private month-seal signing keys are excluded from Git and are not stored in the database, audit log or proof snapshot.

## [0.3.1] - 2026-09-05

### Added

- Application version display in Settings.

### Changed

- Updated production deployment comment to use the DriveChronik name.

### Security

- Verified production backup integrity and isolated restore procedure.
- Rotated the DriveChronik PostgreSQL password.
- Rotated the TeslaMate read-only database password used by DriveChronik.

## [0.3.0] - 2026-09-05

### Added

- Tamper-evident audit chain with hash-linked change history.
- Seven-day logbook completion status and late-completion detection.
- Monthly logbook sealing with immutable snapshots, revision history and integrity hashes.
- Driver name and vehicle license plate in monthly reports and sealed revisions.
- Reproducible sealed monthly PDF reports with integrity verification.
- Vehicle analytics including battery health, projected range, odometer, charging efficiency and software history.
- Suggestions for recurring routes and time-of-day rule conditions.
- Tessie web import workflow.
- Automatic Supercharger stop planning with self-hosted SuperchargeCompass.
- Route alternatives, multi-stop charging and ferry-aware route planning.

### Changed

- Improved monthly PDF pagination and report layout.
- Improved Insights chart readability and scatter-chart legends.
- Updated README documentation for monthly logbook sealing and revision history.
- Updated demo documentation to reflect current DriveChronik features.
- Removed the obsolete CONTRIBUTING.md reference.
- Clarified project copyright and attribution for the DriveChronik continuation.

## [0.2.0] - 2026-08-27

### Added

- A mobile "More" hub keeps the five-item bottom navigation focused while
  exposing planning, analysis and configuration capabilities by intent.
- Saved roadtrip plans now show a leg-by-leg plan-versus-actual comparison and
  can refresh newly synchronized Journey items on demand.
- Explicit charging checkpoints support target SoC values and estimated charge
  times derived from the vehicle's own DC charging history.

### Fixed

- Vehicle-dependent pages now explain how to finish setup instead of showing an
  incorrect not-found state on fresh installations.

### Changed

- Start new `0.2.x` versions under FSL-1.1-ALv2. Previously published releases
  and branch commits remain available under AGPL-3.0 for copies received under
  those terms.
- Clarify separate terms for the marketing site, brand assets and external
  contributions.

## [0.1.1] - 2026-07-08

### Fixed

- Route planner: selecting a destination from the address search was
  immediately discarded, so "Check range" always asked to pick a destination.
  Selected addresses are now retained.

## [0.1.0] - 2026-07-08

### Added

- Trip archive with day view.
- Classification, tags, and audit log.
- Places with geofences and map picker.
- Calendar, search, and monthly reports with CSV/PDF export.
- Journeys with CSV/PDF/GPX export.
- Trip and charging analytics with maps, charging curves, and weather.
- Insights.
- Start dashboard.
- Tessie import.
- Automatic classification rules.
- Bulk editing.
- Automatic charging costs per place.
- Route planner (experimental).
- Dark mode.
- Mobile optimization.
- Internationalization in German and English.
