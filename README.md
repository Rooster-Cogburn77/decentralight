# Decentralight

Decentralight is a custom Home Assistant Lovelace lighting dashboard with a portable
server-side engine and a declarative house generator. It provides locally operated,
open-source home lighting effects for anyone wishing to run them at home. It works inside
the Home Assistant UI and supports various automated bulb manufacturers.

This v2.0.0 export was extracted from a working local Home Assistant deployment,
generalized for arbitrary houses, and repackaged with a generic example house and
validation tooling.

## What's new in v2.0.0 vs v1.0.0

- **Server-backed dual-transport engine** — playback runs inside Home Assistant scripts,
  not the browser. A Zigbee2MQTT MQTT path drives gradient strips and atomic color fades;
  a universal power-safe `light.turn_on` path drives any standard HA `light.*` entity
  (ZHA, Matter, Thread, Wi-Fi, mixed brands).
- **Declarative house generator** — one `house.yaml` produces light groups, template
  composite lights, helper entities, wake/sunset/remote automations, the script engine, and
  a Lovelace dashboard. `--check` proves determinism and rejects drift.
- **CIE `xy` scene playback + 3-color gradient strips**, mixed `MY SCENES` reorder,
  stay-open try/pin scene library, and custom flame variations.
- **Generic example + validator** — `examples/house.yaml` generates `examples/generated/`
  with zero hand drift, and `scripts/validate_export.py` validates and privacy-scans the
  whole export.

## What Is Included

- `src/decentralight-room-card.js` — custom Lovelace card module.
- `templates/decentralight_engine.yaml` — dual-transport HA script engine.
- `tools/generate_house.py` — `house.yaml` -> HA package + dashboard generator.
- `examples/house.yaml` + `examples/generated/` — generic example house and its output.
- `scripts/validate_export.py` — standalone export validator + privacy scanner.
- `SETUP.md` — human multi-setup install & commissioning guide.
- `AGENT_SETUP.md` — AI-agent playbook to configure and verify your own house.
- `tests/` — synthetic-house end-to-end proof + Zigbee wire check.

No screenshots, private runbooks, deployment logs, or real device inventories are included.

## Requirements

Decentralight runs inside Home Assistant as a Lovelace custom card plus HA scripts. It does
not include bulb firmware, a radio stack, or a lighting bridge; it controls `light.*`
entities that already exist in your Home Assistant instance.

Required:

- Home Assistant with Lovelace (YAML-mode dashboards and custom cards enabled).
- Smart lights exposed to Home Assistant as `light.*` entities.
- Lights that support brightness control.
- For color scenes/effects, lights that support RGB/XY/HS color control.
- A modern browser or the Home Assistant mobile app.
- Python 3.10+ with `PyYAML` (`pip install -r requirements.txt` or `pip install pyyaml`) to run `tools/generate_house.py`.

Radio / transport (any one path):

- **Path A — Zigbee2MQTT (recommended):** unlocks 3-color gradient strips, atomic
  zero-blackout fades, and custom flame previews. See `SETUP.md`.
- **Path B — ZHA:** works out of the box through the universal `light.turn_on` path.
- **Path C — Matter / Thread / Wi-Fi / mixed brands:** CT-only and dimmer-only fallbacks
  are handled automatically.

## Install

Follow `SETUP.md` for the full guided install, or hand `AGENT_SETUP.md` to your own
Gemini / Claude / Codex / OpenCode agent. In short:

1. Write `house.yaml` describing your rooms, lights, gradient strips, and optional
   wake/sunset schedules and remotes.
2. Run `python tools/generate_house.py --config house.yaml --out generated`.
3. Copy `src/decentralight-room-card.js` into `config/www/decentralight/`.
4. Place `generated/packages/decentralight.yaml` and `generated/decentralight_dashboard.yaml`
   into your HA config and add the `generated/configuration_snippet.yaml` block to
   `configuration.yaml`.
5. Register the Lovelace resource `/local/decentralight/decentralight-room-card.js?v=2.0.0`
   (type: JavaScript Module).
6. Run `check_config`, verify HTTP 200 + SHA-256 on the served card, and test one room
   before whole-home.

## Privacy & protocol adapter scope

User-facing code (`src/decentralight-room-card.js`, `tools/generate_house.py`) and hand-written/dashboard/snippet examples contain zero vendor brand tokens. `templates/decentralight_engine.yaml` (its verbatim generated package embed, tests, and hardware-compatibility docs) intentionally scopes only protocol-level Zigbee2MQTT ZCL adapters (`manuSpecificPhilips2`, `stop_hue_effect`, and Philips/Signify manufacturer detection) so Z2M bulbs and 3-color gradient strips work out of the box with zero private device addresses or house data anywhere in the repository.

## Versioning note

`2.0.0` is the public release version of this export. It is independent of any private
Home Assistant cache/resource token. Home Assistant requires a hyphen (`-`) in a YAML
dashboard path — the example uses `decentralight-lights`.

## Local validation

    node --check src/decentralight-room-card.js
    python scripts/validate_export.py
    python tools/generate_house.py --config examples/house.yaml --out examples/generated --check

Before publishing or sharing a modified package, run `scripts/validate_export.py`
(privacy + trademark scan) and manually review every remaining Home Assistant entity
reference.

## License

MIT. See `LICENSE`.
