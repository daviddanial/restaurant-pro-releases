# Anonymised DICOM test fixtures

Release: <https://github.com/daviddanial/restaurant-pro-releases/releases/tag/dicom-fixtures-anon-2026-12-02>

These ZIPs are the TeleRad acceptance DICOM fixtures, repackaged with no
source-patient folder names. The DICOM headers use test identities
(`TEST^PATIENT^A` … / `ANON-A-0001` … and `TEST SITE …`); direct identifiers,
private tags and original source paths are removed.

## Assets

- `anon-A.zip` — portal A, full study
- `anon-B.zip` — PACS B, full study
- `anon-C.zip` — console C, full study
- `anon-D.zip` — console D, full study
- `anon-E.zip` — console E, full study
- `anon-F.zip` — full study F
- `anon-G.zip` — full study G
- `anon-H.zip` — full study H
- `anon-I.zip` — full study I
- `anon-P.zip` — prior study
- `anon-J.zip` — 24-image subset J
- `anon-S.zip` — 24-image subset S
- `anon-V-small-ct-head.zip`, `anon-V-mr-synthetic.zip` — small viewer fixtures
- `anon-JL-jpegls.zip` — JPEG-LS transfer-syntax fixture
- `anon-SR-unsupported.zip` — unsupported structured-report fixture
- `anon-smoke.zip` — small ingest smoke fixture
- `SHA256SUMS` — checksums for every asset

The original raw upload (`source/`) is **not** included.

Download assets from the release page. The large ZIPs are release assets because
GitHub rejects files over 100 MB in normal Git history.

## Verification

Each ZIP is readable and contains DICOM instances only; the matching
`A-deid.json`/`A-verify.json` (and equivalents) report no residual identifiers
for the full-study fixtures. Files are nested under an `ANON-*` root, not the
original patient-name folder.
