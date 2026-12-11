# Decentralight Agent Setup

Hand this file to your AI coding agent (Gemini, Claude, Codex, OpenCode, or similar). It gives
the complete single-pass intake, full `house.yaml` schema, deterministic workflow, safe HA
merge rules, and non-negotiable guardrails so the agent can configure Decentralight cleanly
without guessing or inspecting generator source files.

## Step 1 — Ask the homeowner ONCE (single-pass intake)

Ask for any missing items below in **one** message, then proceed without re-asking:

1. **HA environment & access mode:** HAOS (`/config`) vs. Docker (`<ha-config-dir>`), whether
   `configuration.yaml` already has `homeassistant:` / `packages:` / `lovelace:` blocks, and
   whether the agent uses read-only access or operator-relayed commands. Never invent credentials.
2. **Radio stack & brands:** Zigbee2MQTT (Path A; note `mqtt.base_topic` if not `zigbee2mqtt`),
   ZHA (Path B), Matter / Thread / Wi-Fi / existing Philips Hue Bridge (Path C), or mixed.
3. **Real `light.*` inventory (NEVER guess):** If the user has not provided real entity IDs,
   have them paste this snippet once into **Home Assistant -> Developer Tools -> Template** and
   return the output:

       {%- for s in states.light | sort(attribute='entity_id') %}
       - entity_id: {{ s.entity_id }}
         name: {{ s.name }}
         area: {{ area_name(s.entity_id) or 'none' }}
         area_id: {{ area_id(s.entity_id) or 'none' }}
         modes: {{ s.attributes.supported_color_modes | default([]) }}
         effects: {{ s.attributes.effect_list | default([]) }}
       {%- endfor %}

4. **Rooms & gradient strips:** How to group those real `light.*` IDs into rooms, and which
   lights (Path A Zigbee2MQTT only) are 3-color gradient lightstrips.
5. **Zones (optional):** Any multi-room zones (e.g. `Downstairs`, `Upstairs`, `All Lights`) and
   which room IDs belong to each zone.
6. **Schedules, remotes & extra automations (optional):**
   - Rooms wanting a weekday (`Mon-Fri`) sunrise `wake_schedule` (start time) or solar `sunset_schedule` (offset).
   - Physical remotes (room ID, `z2m` MQTT topic or `zha_event` colon-separated `device_ieee`, button actions).
   - Extra requests like sleep/countdown timers, weekend wake schedules, motion triggers, or presence simulation (handled in a separate standard HA package — see boundary below).
7. **Location & timezone:** Remind the homeowner to verify HA home coordinates & timezone
   (**Settings -> System -> General**) if using `sunset_schedule`.

## Complete `house.yaml` schema reference

Follow this exact schema (validated fail-closed by `tools/generate_house.py`):

    dashboard:
      path: decentralight-lights      # REQUIRED hyphen (-); e.g. my-lights
      title: Lights                   # Sidebar title (any string)
      resource_url: /local/decentralight/decentralight-room-card.js?v=2.0.0  # Comment in snippet; HA Resources controls live token

    transport:
      z2m_base_topic: zigbee2mqtt     # Optional; defaults to zigbee2mqtt (Path A only)

    rooms:                            # Required non-empty list
      - id: living_room               # Required slug: ^[a-z][a-z0-9_]*$ (NEVER "home")
        name: Living Room
        icon: mdi:sofa                # Optional; default mdi:lightbulb
        area_id: living_room          # Optional; default = id
        path: living-room             # Optional URL slug; NEVER "home" or duplicate
        lights:                       # Required non-empty list of real light.* entities
          - light.living_room_ceiling
          - light.living_room_strip
        gradient_strips:              # Optional subset of lights (Path A only)
          - light.living_room_strip
        command_entity: light.decentralight_living_room_lights  # Optional Z2M group override
        base_preset:                  # Optional; default Base / 100% / 4000K
          name: Base
          brightness_pct: 100
          color_temp_kelvin: 4000
        default_scenes: [relax, chill, energize, savanna sunset, tropical twilight, galaxy]
        default_effects: [candle, fireplace, cosmos, enchant, underwater, sunbeam]
        wake_schedule:                # Optional; enabled:true emits controls (card toggle starts off); label/meta optional
          enabled: true
          default_time: "07:00:00"    # HH:MM:SS; weekday Mon-Fri 30-min sunrise ramp
          label: Weekday sunrise
          meta: 30 min to 100%
        sunset_schedule:              # Optional; enabled:true emits controls (card toggle starts off); label/meta optional
          enabled: true
          offset: "-00:30:00"         # HH:MM:SS solar sunset offset
          label: Living Room sunset
          meta: On 30 min before sunset

    zones:                            # Optional list grouping existing room ids
      - id: downstairs                # Unique slug across rooms + zones (NEVER "home")
        name: Downstairs
        icon: mdi:home-floor-1        # Optional; default mdi:lightbulb-group
        rooms: [living_room, kitchen] # Required non-empty list of room ids defined above
        command_entity: light.decentralight_downstairs_lights  # Optional Z2M group override
        base_preset:
          name: Base
          brightness_pct: 100
          color_temp_kelvin: 4000

    remotes:                          # Optional list (binds to a room id, not a zone)
      - id: living_remote
        name: Living Room Remote
        room: living_room             # Must match a room id defined above
        transport: z2m                # "z2m" (requires topic) OR "zha_event" (requires device_ieee)
        topic: zigbee2mqtt/living_remote/action
        # device_ieee: "00:00:00:00:00:00:00:01"
        actions:                      # Matches zha_event command or z2m action; ALWAYS quote YAML 1.1 "on"/"off"
          toggle: on_press
          brighten: up_press
          dim: down_press

**Boundary — do NOT invent unsupported keys inside `house.yaml`:** `house.yaml` has no native
keys for countdown/sleep timers, weekend/custom-day wake days, zone schedules, zone remotes,
motion triggers, or mimic-presence. When the homeowner asks for any of those, keep `house.yaml`
strictly within the schema above and emit a **separate** standard HA package file (for example
`packages/decentralight_timers.yaml`) targeting the generated entities:

- `light.decentralight_<id>_lights` (room or zone light group)
- `script.decentralight_play_<id>` (stop active scene playback via `script.turn_off` before turning lights off if needed)
- `script.decentralight_wake_<id>` / `script.decentralight_sunset_<id>` (room schedule scripts)

## Step 2 — Deterministic workflow (follow in exact order)

1. Write `house.yaml` in the repo root (`.gitignore` keeps root `/house.yaml` and `/generated/`
   untracked) using only real `light.*` IDs from the homeowner's dump.
2. Confirm Python 3.10+ and PyYAML (`pip install -r requirements.txt`), then generate & verify:

       python tools/generate_house.py --config house.yaml --out generated
       python tools/generate_house.py --config house.yaml --out generated --check

   Both commands must exit 0 (Python 3.10+ and PyYAML only; `scripts/validate_export.py` is for public repo sharing and additionally requires Node.js).
3. Inspect `generated/packages/decentralight.yaml`, `generated/decentralight_dashboard.yaml`,
   and `generated/configuration_snippet.yaml` to verify all entity IDs match the homeowner dump.
4. Provide **safe merge** install steps without clobbering existing config (`<config>` = `/config`
   on HAOS or the mounted Docker config directory):
   - Create folders if needed (`mkdir -p <config>/www/decentralight <config>/packages`).
   - Card -> `<config>/www/decentralight/decentralight-room-card.js`
   - Package -> `<config>/packages/decentralight.yaml`
   - Dashboard -> `<config>/decentralight_dashboard.yaml`
   - Merge `generated/configuration_snippet.yaml` into `<config>/configuration.yaml` (`packages: !include_dir_named packages` inside existing `homeassistant:`; append only `<dashboard.path>:` with `mode: yaml`, `title`, `icon: mdi:lightbulb-group`, `show_in_sidebar: true`, `filename: decentralight_dashboard.yaml` under existing `lovelace.dashboards`).
   - Register Lovelace resource `/local/decentralight/decentralight-room-card.js?v=2.0.0` (`JavaScript Module`; or under `lovelace: resources:` if global `lovelace: mode: yaml`).
5. Hand the homeowner copy-paste verification steps (HA `2024.10+`): `ha core check` / `check_config` before restart, `curl -fsSL ... | sha256sum` against local `src/decentralight-room-card.js`, and a single-room smoke test at `/<dashboard.path>/home` (power, slider, one scene, Pause).

## Non-negotiable safety guardrails

- **Never guess entity IDs, topics, or IEEE addresses.** Ask once if missing.
- **Never mutate live Home Assistant without explicit confirmation.**
- **Never leak private data** (IPs, tokens, paths, real device IDs); run `scripts/validate_export.py`.
- **Always separate proven vs. unproven** (generator/validator/`check_config`/served SHA-256 vs. physical RF timing & mobile touch behavior).
- **Path A Z2M checks:** recommend `availability.enabled: true` (`active: {timeout: 10, backoff: true, pause_on_backoff_gt: 4}`, `passive: {timeout: 1500}`) to prevent unplugged-lamp coordinator lockups. In Zigbee2MQTT 2.x, keep `homeassistant.enabled: true` and the default `advanced.output: json` in Zigbee2MQTT's own `configuration.yaml` (on HAOS, the Z2M add-on config, not HA `/config/configuration.yaml`): Z2M's Home Assistant integration unconditionally republishes button actions to `<z2m_base_topic>/<friendly_name>/action` for HA device triggers even with `homeassistant.legacy_action_sensor: false`. Verify exact action strings in Z2M Logs or MQTT Explorer.
- **Respect HA hyphen and `home` rules:** `dashboard.path` must contain a hyphen (`-`); never use `id: home` or `path: home`.

## Public release (explicit git approval only)

Run `python scripts/validate_export.py` (requires Node.js; run without untracked local `house.yaml`/`generated/`), review every `light.*` reference, and push only with
explicit git authorization. `2.0.0` is the public release version, separate from private HA tokens.
