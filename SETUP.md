# Decentralight Setup Guide

Decentralight is a Home Assistant Lovelace lighting dashboard plus a server-side script engine
and a declarative house generator. Home Assistant is the platform: Decentralight controls any
`light.*` entity already exposed in Home Assistant across Zigbee, Matter, Thread, Wi-Fi, or
mixed brands.

If you want your own AI agent (Gemini, Claude, Codex, OpenCode, etc.) to configure and verify
your house, hand it `AGENT_SETUP.md` instead.

## Starting from zero (Home Assistant prerequisite)

Decentralight requires Home Assistant `2024.10+` (tested on `2026.6.1`) with your lights paired into it first.
Two common setups:

- **Home Assistant OS (easiest for most homes):** install HAOS on a Raspberry Pi, mini-PC, or
  Home Assistant Green. Config files live at `/config` (editable via Studio Code Server, File
  Editor, or the SSH add-on). Install the official **Mosquitto broker** and **Zigbee2MQTT**
  add-ons for Path A, or use the built-in **ZHA** integration for Path B.
- **Docker / Linux host:** run Home Assistant (`ghcr.io/home-assistant/home-assistant`) alongside
  Mosquitto and Zigbee2MQTT (`koenkk/zigbee2mqtt`) with a USB or PoE Zigbee coordinator. Config
  files live in your mounted `<ha-config-dir>` volume.

Set your home coordinates and timezone (**Settings -> System -> General**) before using sunset
schedules.

## Choose your radio / transport path (mix freely inside any room)

| Capability | Path A: Z2M Philips/Signify | Path A: Z2M Other (IKEA, Aqara, Innr, Sengled) | Path B: ZHA | Path C: Matter / Thread / Wi-Fi | Path C: Existing Hue Bridge |
| --- | --- | --- | --- | --- | --- |
| Rooms, zones, sliders, dark-lamp safety | Yes | Yes | Yes | Yes | Yes |
| Color scenes (`Relax`, `Galaxy`, `Savanna sunset`, etc.) | Yes (atomic 0.6 s entry) | Yes (standard Z2M color) | Yes (`light.turn_on`) | Yes (CT/dimmer auto-fallback) | Yes (`light.turn_on`) |
| 3-color cyclic gradient strips | Yes | No | No | No | No |
| `Cosmos` & `Enchant` animated effects | Yes | Yes (color bulbs) | Yes (color bulbs) | Yes (color bulbs) | Yes (color bulbs) |
| Hardware `Candle` / `Fireplace` & Flame Editor | Yes | Only if bulb exposes effect | Only if exposed | Only if exposed | Only if exposed (hidden when unsupported) |
| Weekday wake ramp & Sunset schedule | Yes | Yes | Yes | Yes (CT-clamped / dimmer-safe) | Yes |
| Physical remotes (`house.yaml` `remotes`) | Yes (`z2m`) | Yes (`z2m`) | Yes (`zha_event`) | Standard HA automation | Standard HA automation |
| Countdown / sleep timers & presence | Standard HA automation | Standard HA automation | Standard HA automation | Standard HA automation | Standard HA automation |

### Keeping an existing Philips Hue Bridge vs. switching to a Zigbee dongle

- **Keep your Hue Bridge (Path C):** Connect Home Assistant's official Hue integration. Every
  bulb appears as a standard `light.*` entity and works immediately with rooms, zones, color
  scenes, sliders, wake ramps, and sunset schedules with zero Zigbee dongle required. Only the
  three Zigbee2MQTT-only extras (3-color cyclic gradient strip control, atomic Philips2 entry
  frames, and custom flame color previews) are unavailable.
- **Replace the Bridge with a Zigbee dongle (Path A or B):** Pair bulbs directly to a local
  Zigbee coordinator running Zigbee2MQTT (Path A, recommended for Hue bulbs and strips) or ZHA
  (Path B). This removes the bridge dependency and unlocks all Path A features.

### Path A — Zigbee2MQTT (recommended for Philips/Signify & mixed Zigbee)

Unlocks Philips/Signify gradient strips, atomic 0.6 s entries, and flame color previews while
seamlessly driving non-Hue Zigbee bulbs (IKEA, Aqara, Innr, Sengled, etc.) over standard Z2M
commands without Philips-only frames.

- **Coordinators:** SMLIGHT SLZB-06 / SLZB-07 (USB or PoE), Sonoff ZBDongle-E / ZBDongle-P, or
  Home Assistant Connect ZBT-1. Keep USB dongles away from USB 3.0 ports using a shielded USB
  2.0 extension cable.
- **Channel planning & pairing:** Zigbee shares 2.4 GHz with Wi-Fi; pick a non-overlapping
  channel before pairing (for example Wi-Fi 1/6/11 -> Zigbee channel 25, or 20/15/11), because
  changing channels later requires re-pairing. Pair devices via **Permit join** and record each
  HA `light.*` entity ID.
- **HA MQTT & base topic:** Connect MQTT (**Settings -> Devices & Services -> MQTT**), keep
  `homeassistant.enabled: true` in Zigbee2MQTT, and set `transport.z2m_base_topic` in `house.yaml`
  to match Z2M's `mqtt.base_topic` (default `zigbee2mqtt`). Individual Z2M lights keep standard
  HA discovery identifiers even with custom base topics.
- **Z2M 2.x physical remotes:** In Zigbee2MQTT 2.x, keep `homeassistant.enabled: true` and the default `advanced.output: json` in Zigbee2MQTT's own `configuration.yaml` (on HAOS, the Z2M add-on config, not HA `/config/configuration.yaml`): Z2M's Home Assistant integration unconditionally republishes button actions to `<z2m_base_topic>/<friendly_name>/action` for HA device triggers even with `homeassistant.legacy_action_sensor: false`. Verify exact action strings in Z2M Logs or MQTT Explorer.

Recommended Zigbee2MQTT availability setting (prevents coordinator lockups from unplugged lamps):

If a bulb or strip is switched off at the wall or unplugged while a scene loop runs, Z2M without
availability enabled keeps reporting it as `on` in Home Assistant, stacking repeated 10-second
ZCL timeouts on the coordinator. Add this block to Zigbee2MQTT `configuration.yaml` and restart
Z2M so unreachable lamps flip to `unavailable` and scene loops skip them (Z2M groups stay
`online` as long as any member device is online):

    availability:
      enabled: true
      active:
        timeout: 10
        backoff: true
        pause_on_backoff_gt: 4
      passive:
        timeout: 1500

### Path B — ZHA (Home Assistant native Zigbee)

ZHA works out of the box through the universal power-safe `light.turn_on` path for rooms, zones,
scenes, brightness sliders, wake/sunset schedules, and ZHA remotes (`transport: zha_event` with
each remote's colon-separated `device_ieee` from HA Device Info). Z2M-only extras are not
available on ZHA. `remotes[].actions` matches `zha_event`'s `command` field (quote YAML 1.1 values like `"on"`/`"off"` so PyYAML keeps them strings); inspect live button commands in **Developer Tools -> Events -> Listen to `zha_event`**.

### Path C — Matter / Thread / Wi-Fi / Hue Bridge / mixed brands

Any HA `light.*` entity works automatically:

- **CT-only lights:** color scenes fall back to color temperature; wake ramps clamp Kelvin to
  each bulb's `min_color_temp_kelvin`..`max_color_temp_kelvin`.
- **Dimmer-only & on/off lights:** color commands are skipped; sliders and composite room state
  work cleanly with zero template errors.
- **Non-Hue rooms:** unsupported hardware-only `Candle`/`Fireplace` tiles and flame `Edit`
  buttons are hidden automatically in `MY SCENES` and the Library. In mixed-brand rooms or zones, the engine detects Z2M vs. non-MQTT per lamp via HA MQTT device identifiers; unsupported native effects skip non-supporting lamps while supporting lamps run them.

## Configure `house.yaml` and generate your HA files

Prerequisite: Python 3.10+ with PyYAML (`pip install -r requirements.txt` or `pip install pyyaml`).

Copy `examples/house.yaml` to `house.yaml` in the repo root (gitignored) and edit:

- `dashboard`: `path` (MUST contain a hyphen, e.g. `decentralight-lights`), `title`, `resource_url` (echoed as a comment in `configuration_snippet.yaml`; HA Resources UI controls the live cache token, so bumping `?v=2.0.1` in Resources does not require regenerating).
- `transport`: `z2m_base_topic` (default `zigbee2mqtt`, Path A only).
- `rooms` (required list):
  - `id` (`^[a-z][a-z0-9_]*$`, never `home`), `name`, optional `icon`, `area_id`, `path` (never `home` or duplicate)
  - `lights` (required list of real HA `light.*` entity IDs), optional `gradient_strips` (subset of `lights`, Path A)
  - Optional `command_entity`, `base_preset` (`{name, brightness_pct, color_temp_kelvin}`), `default_scenes`, `default_effects`
  - Optional `wake_schedule` (`{enabled: true, default_time: "07:00:00", label, meta}` — `enabled: true` emits the weekday Mon-Fri 30-min ramp controls; the card toggle starts `off` until enabled; `label`/`meta` optional)
  - Optional `sunset_schedule` (`{enabled: true, offset: "-00:30:00", label, meta}` — `enabled: true` emits the solar sunset controls; card toggle starts `off`; `offset` uses `HH:MM:SS`)
- `zones` (optional list grouping existing room IDs): `id`, `name`, optional `icon`, `rooms` (list of room IDs), optional `command_entity`, `base_preset`. Zones inherit lights/strips and run under room priority (narrowest scope wins).
- `remotes` (optional list bound to a room): `id`, `name`, `room`, `transport` (`z2m` with `topic`, or `zha_event` with `device_ieee`), optional `actions` (`toggle`, `brighten`, `dim` — 3 actions; quote `"on"`/`"off"`).

Generate and verify determinism:

    python tools/generate_house.py --config house.yaml --out generated
    python tools/generate_house.py --config house.yaml --out generated --check

This writes `generated/packages/decentralight.yaml`, `generated/decentralight_dashboard.yaml`,
and `generated/configuration_snippet.yaml`.

## Install into Home Assistant (safe merge, never clobber)

1. Create target folders if needed (`mkdir -p <config>/www/decentralight <config>/packages`) and copy the card (`<config>` is `/config` on HAOS or your Docker config mount):

        src/decentralight-room-card.js  ->  <config>/www/decentralight/decentralight-room-card.js

2. Copy generated files without overwriting unrelated files:
   - `generated/packages/decentralight.yaml` -> `<config>/packages/decentralight.yaml`
   - `generated/decentralight_dashboard.yaml` -> `<config>/decentralight_dashboard.yaml`
3. **Merge** `generated/configuration_snippet.yaml` into `<config>/configuration.yaml` (never overwrite the whole file):
   - If `homeassistant:` already exists, add `packages: !include_dir_named packages` **inside** your existing `homeassistant:` block (do not add a second top-level `homeassistant:` key).
   - If `lovelace:` -> `dashboards:` already exists, append only the `<dashboard.path>:` entry underneath `dashboards:` (`configuration_snippet.yaml` emits `mode: yaml`, `title`, `icon: mdi:lightbulb-group`, `show_in_sidebar: true`, `filename: decentralight_dashboard.yaml`).
4. Register the Lovelace resource (**Settings -> Dashboards -> Resources -> Add Resource**; if your HA uses global `lovelace: mode: yaml`, add it under `lovelace: resources:` instead):
   - URL: `/local/decentralight/decentralight-room-card.js?v=2.0.0`
   - Type: `JavaScript Module`
5. Run **Developer Tools -> YAML -> Check configuration** (or `ha core check` on HAOS), confirm zero errors, then restart Home Assistant (`ha core restart`).
6. Verify HTTP 200 and served SHA-256 against local `src/decentralight-room-card.js`:

        curl -fsSL "http://<your-ha-host>:8123/local/decentralight/decentralight-room-card.js?v=2.0.0" | sha256sum
        sha256sum src/decentralight-room-card.js

7. Open `/<dashboard.path>/home` (default `/decentralight-lights/home`) and smoke-test **one room** (power, brightness slider, one scene, Pause) before whole-home use.

## Timers, custom schedules, and other automations

`house.yaml` natively generates weekday (`Mon-Fri`) sunrise wake ramps and solar sunset triggers.
Countdown/sleep timers, weekend/custom-day schedules, motion triggers, and away/mimic-presence
routines are not built into `house.yaml` — instead, attach standard Home Assistant automations
and helpers to the entities Decentralight generates for every room and zone:

- Room/zone light group: `light.decentralight_<id>_lights`
- Room/zone scene playback loop: `script.decentralight_play_<id>`
- Room wake / sunset scripts: `script.decentralight_wake_<id>`, `script.decentralight_sunset_<id>`

Example: a 30-minute bedroom sleep auto-off timer in a separate package (`<config>/packages/bedroom_sleep_timer.yaml`):

    timer:
      bedroom_sleep:
        name: Bedroom Sleep Timer
        duration: "00:30:00"

    automation:
      - id: bedroom_sleep_timer_done
        alias: "Bedroom - Turn off when sleep timer finishes"
        triggers:
          - trigger: event
            event_type: timer.finished
            event_data:
              entity_id: timer.bedroom_sleep
        actions:
          - action: script.turn_off
            target:
              entity_id: script.decentralight_play_bedroom
          - action: light.turn_off
            target:
              entity_id: light.decentralight_bedroom_lights
            data:
              transition: 10

## Troubleshooting

- **Stale card / old behavior:** bump `?v=2.0.0` -> `?v=2.0.1` in Resources and hard-refresh / pull-to-refresh the HA app.
- **Dark-lamp safety:** scenes only drive lamps already on; playback never forces dark lamps on.
- **Mixed-brand color limits:** CT-only bulbs fall back to color temperature; dimmer-only bulbs ignore color; non-Hue rooms automatically hide unsupported hardware `Candle`/`Fireplace` tiles.
- **Sunset automation not firing:** confirm HA home location and timezone (**Settings -> System -> General**) and enable the room's sunset toggle in the card.
- **Z2M strips doing nothing (Path A):** confirm `transport.z2m_base_topic` matches Z2M and the strip is listed in both `lights` and `gradient_strips`.
- **Z2M remote buttons not firing:** confirm `homeassistant.enabled: true` in Z2M and verify your remote's exact action payload strings in Z2M Logs or MQTT Explorer.

## Validate before sharing

Before sharing a modified export publicly, run `python scripts/validate_export.py` (requires Node.js for `node --check` plus PyYAML; scans the export tree with zero exemptions — run before creating untracked local `house.yaml`/`generated/`, or move them out first). It must exit 0.
