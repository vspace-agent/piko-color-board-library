# Piko Color Standard 1.0.0

JSON Schema Draft 2020-12.

Each document is independently consumable and contains its own color registry.
Color IDs are deterministic: color_ followed by six uppercase HEX digits.
All color references resolve within the same document.

RGB: integer sRGB channels, 0–255.
OKLCh L: normalized perceptual lightness, 0–1.
OKLCh C: unscaled chroma.
OKLCh H: degrees, 0–360; null for effectively neutral colors.
Proportions: fractions, 0–1, not percentages.
Gradient positions: normalized, ordered from 0 to 1.
Gradient endpoints reference measured or semantic colors; intermediate
colors carry explicit origin information.
Source identity: SHA-256 of original image bytes.

Schema version describes the data contract, not the extraction algorithm.
Unknown properties are rejected in v1.0.

Additional semantic validation must check unique color IDs, reference
integrity, source identity consistency, HEX/RGB consistency, proportion
totals and strictly ordered gradient positions.
