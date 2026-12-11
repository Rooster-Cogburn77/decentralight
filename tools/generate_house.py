#!/usr/bin/env python3
"""Generate portable Home Assistant config files for Decentralight v2.0 from house.yaml.

Usage:
  python tools/generate_house.py --config house.yaml --out generated
  python tools/generate_house.py --config house.yaml --out generated --check
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
from typing import Any

import yaml

SLUG_RE = re.compile(r"^[a-z][a-z0-9_]*$")
LIGHT_RE = re.compile(r"^light\.[a-z0-9_]+$")

DEFAULT_SCENES = [
    {"name": "Relax", "scene_id": "relax"},
    {"name": "Chill", "scene_id": "chill"},
    {"name": "Energize", "scene_id": "energize"},
    {"name": "Savanna sunset", "scene_id": "savanna sunset"},
    {"name": "Tropical twilight", "scene_id": "tropical twilight"},
    {"name": "Galaxy", "scene_id": "galaxy"},
]
DEFAULT_EFFECTS = ["candle", "fireplace", "cosmos", "enchant", "underwater", "sunbeam"]

WAKE_SEQUENCE_YAML = """    - variables:
        off_at_start: >-
          {% set ns = namespace(lamps=[]) %}
          {% for lamp in expand(room_group) if lamp.state == 'off' %}
            {% set ns.lamps = ns.lamps + [(lamp.entity_id, lamp.last_changed.isoformat())] %}
          {% endfor %}
          {{ ns.lamps }}
        started: []
    - repeat:
        for_each: "{{ off_at_start }}"
        sequence:
          - variables:
              lamp_id: "{{ repeat.item[0] }}"
              supports_ct: "{{ 'color_temp' in (state_attr(lamp_id, 'supported_color_modes') or []) }}"
              min_k: "{{ state_attr(lamp_id, 'min_color_temp_kelvin') | int(2000) }}"
              max_k: "{{ state_attr(lamp_id, 'max_color_temp_kelvin') | int(6500) }}"
              start_k: "{{ [[2200, min_k] | max, max_k] | min }}"
          - if:
              - condition: template
                value_template: >-
                  {{ lamp_id in (state_attr(room_group, 'entity_id') or [])
                     and is_state(lamp_id, 'off')
                     and states[lamp_id].last_changed.isoformat() == repeat.item[1] }}
            then:
              - if: "{{ supports_ct }}"
                then:
                  - action: light.turn_on
                    continue_on_error: true
                    target:
                      entity_id: "{{ lamp_id }}"
                    data:
                      brightness_pct: 1
                      color_temp_kelvin: "{{ start_k }}"
                      transition: 0
                else:
                  - action: light.turn_on
                    continue_on_error: true
                    target:
                      entity_id: "{{ lamp_id }}"
                    data:
                      brightness_pct: 1
                      transition: 0
              - wait_template: "{{ is_state(lamp_id, 'on') }}"
                timeout:
                  seconds: 5
              - if:
                  - condition: template
                    value_template: "{{ wait.completed and is_state(lamp_id, 'on') }}"
                then:
                  - variables:
                      started: "{{ started + [(lamp_id, states[lamp_id].last_changed.isoformat())] }}"
    - condition: template
      value_template: "{{ started | length > 0 }}"
    - repeat:
        count: 30
        sequence:
          - variables:
              step_index: "{{ repeat.index }}"
              step_pct: "{{ (1 + 99 * step_index / 30) | round | int }}"
              raw_k: "{{ 2200 + 60 * step_index }}"
              targets: >-
                {% set members = state_attr(room_group, 'entity_id') or [] %}
                {% set ns = namespace(lamps=[]) %}
                {% for lamp_id, on_since in started %}
                  {% if lamp_id in members and is_state(lamp_id, 'on')
                        and states[lamp_id].last_changed.isoformat() == on_since %}
                    {% set ns.lamps = ns.lamps + [lamp_id] %}
                  {% endif %}
                {% endfor %}
                {{ ns.lamps }}
          - if:
              - condition: template
                value_template: "{{ targets | length == 0 }}"
            then:
              - stop: "All waking lamps were released."
          - repeat:
              for_each: "{{ targets }}"
              sequence:
                - variables:
                    lamp_id: "{{ repeat.item }}"
                    supports_ct: "{{ 'color_temp' in (state_attr(lamp_id, 'supported_color_modes') or []) }}"
                    min_k: "{{ state_attr(lamp_id, 'min_color_temp_kelvin') | int(2000) }}"
                    max_k: "{{ state_attr(lamp_id, 'max_color_temp_kelvin') | int(6500) }}"
                    clamped_k: "{{ [[raw_k, min_k] | max, max_k] | min }}"
                - if: "{{ supports_ct }}"
                  then:
                    - action: light.turn_on
                      continue_on_error: true
                      target:
                        entity_id: "{{ lamp_id }}"
                      data:
                        brightness_pct: "{{ step_pct }}"
                        color_temp_kelvin: "{{ clamped_k }}"
                        transition: 60
                  else:
                    - action: light.turn_on
                      continue_on_error: true
                      target:
                        entity_id: "{{ lamp_id }}"
                      data:
                        brightness_pct: "{{ step_pct }}"
                        transition: 60
          - delay: "00:01:00"
"""


def _yaml_dump(data: Any) -> str:
    return yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=120)


def _indent(block: str, spaces: int) -> str:
    pad = " " * spaces
    return "\n".join(pad + line if line else "" for line in block.splitlines())


def _unique(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def validate_house(raw: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("house.yaml root must be a mapping")
    dash = raw.get("dashboard") or {}
    dash_path = str(dash.get("path", "decentralight-lights")).strip().strip("/")
    if not re.fullmatch(r"[a-z0-9]+-[a-z0-9-]+", dash_path):
        raise ValueError(f"Invalid dashboard.path {dash_path!r}: Home Assistant requires a hyphen (-), e.g. decentralight-lights")
    dash_title = str(dash.get("title", "Lights")).strip() or "Lights"
    resource_url = str(dash.get("resource_url", "/local/decentralight/decentralight-room-card.js?v=2.0.0")).strip()

    transport = raw.get("transport") or {}
    z2m_base_topic = str(transport.get("z2m_base_topic", "zigbee2mqtt")).strip().strip("/")
    if not z2m_base_topic or any(c in z2m_base_topic for c in ('"', "'", "\n", "\r")):
        raise ValueError("Invalid transport.z2m_base_topic")

    rooms_raw = raw.get("rooms")
    if not isinstance(rooms_raw, list) or not rooms_raw:
        raise ValueError("rooms must be a non-empty list")

    rooms: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_paths: set[str] = {"home"}
    rooms_by_id: dict[str, dict[str, Any]] = {}
    all_strips: list[str] = []

    for entry in rooms_raw:
        if not isinstance(entry, dict):
            raise ValueError("Each room entry must be a mapping")
        rid = str(entry.get("id", "")).strip()
        if not SLUG_RE.fullmatch(rid):
            raise ValueError(f"Invalid room id {rid!r} (must match ^[a-z][a-z0-9_]*$)")
        if rid in seen_ids:
            raise ValueError(f"Duplicate scope id: {rid!r}")
        seen_ids.add(rid)
        lights = entry.get("lights") or []
        if not isinstance(lights, list) or not lights:
            raise ValueError(f"Room {rid!r} must list at least one light.* entity")
        clean_lights: list[str] = []
        for light in lights:
            lid = str(light).strip()
            if not LIGHT_RE.fullmatch(lid):
                raise ValueError(f"Room {rid!r} has invalid light entity {lid!r}")
            clean_lights.append(lid)
        clean_lights = _unique(clean_lights)

        strips: list[str] = []
        for strip in entry.get("gradient_strips") or []:
            sid = str(strip).strip()
            if sid not in clean_lights:
                raise ValueError(f"Room {rid!r} gradient_strip {sid!r} must also appear in lights")
            strips.append(sid)
        strips = _unique(strips)
        all_strips.extend(strips)

        cmd_entity = str(entry.get("command_entity") or f"light.decentralight_{rid}_lights").strip()
        if not LIGHT_RE.fullmatch(cmd_entity):
            raise ValueError(f"Room {rid!r} has invalid command_entity {cmd_entity!r}")

        wake_raw = entry.get("wake_schedule")
        wake_cfg = None
        if isinstance(wake_raw, dict) and wake_raw.get("enabled", True):
            wake_cfg = {
                "default_time": str(wake_raw.get("default_time", "07:00:00")),
                "label": str(wake_raw.get("label", "Weekday sunrise")),
                "meta": str(wake_raw.get("meta", "30 min to 100%")),
            }

        sunset_raw = entry.get("sunset_schedule")
        sunset_cfg = None
        if isinstance(sunset_raw, dict) and sunset_raw.get("enabled", True):
            sunset_cfg = {
                "offset": str(sunset_raw.get("offset", "-00:30:00")),
                "label": str(sunset_raw.get("label", f"{entry.get('name', rid)} sunset")),
                "meta": str(sunset_raw.get("meta", "On before sunset")),
            }

        scenes_raw = entry.get("default_scenes")
        if scenes_raw is None:
            scenes = list(DEFAULT_SCENES)
        else:
            scenes = [
                {"name": s.title(), "scene_id": s.lower()} if isinstance(s, str) else s
                for s in scenes_raw
            ]

        effects_raw = entry.get("default_effects")
        effects = list(DEFAULT_EFFECTS) if effects_raw is None else [str(e).strip().lower() for e in effects_raw]

        rpath = str(entry.get("path") or rid.replace("_", "-")).strip().strip("/")
        if not rpath or rpath == "home":
            raise ValueError(f"Room {rid!r} cannot use reserved dashboard view path {rpath!r}")
        if rpath in seen_paths:
            raise ValueError(f"Duplicate dashboard view path {rpath!r} on room {rid!r}")
        seen_paths.add(rpath)
        room = {
            "id": rid,
            "name": str(entry.get("name") or rid.replace("_", " ").title()).strip(),
            "icon": str(entry.get("icon") or "mdi:lightbulb").strip(),
            "area_id": str(entry.get("area_id") or rid).strip(),
            "path": rpath,
            "group_entity": f"light.decentralight_{rid}_lights",
            "composite_entity": f"light.decentralight_{rid}_composite",
            "command_entity": cmd_entity,
            "lights": clean_lights,
            "gradient_strips": strips,
            "wake_schedule": wake_cfg,
            "sunset_schedule": sunset_cfg,
            "scene_recipes": scenes,
            "effect_presets": effects,
            "base_preset": entry.get("base_preset", {"name": "Base", "brightness_pct": 100, "color_temp_kelvin": 4000}),
        }
        rooms.append(room)
        rooms_by_id[rid] = room

    zones_raw = raw.get("zones") or []
    if not isinstance(zones_raw, list):
        raise ValueError("zones must be a list if provided")
    zones: list[dict[str, Any]] = []
    for entry in zones_raw:
        if not isinstance(entry, dict):
            raise ValueError("Each zone entry must be a mapping")
        zid = str(entry.get("id", "")).strip()
        if not SLUG_RE.fullmatch(zid):
            raise ValueError(f"Invalid zone id {zid!r}")
        if zid in seen_ids:
            raise ValueError(f"Duplicate scope id: {zid!r}")
        seen_ids.add(zid)
        member_rooms = entry.get("rooms") or []
        if not isinstance(member_rooms, list) or not member_rooms:
            raise ValueError(f"Zone {zid!r} must reference at least one room id")
        zone_lights: list[str] = []
        zone_strips: list[str] = []
        zone_areas: list[str] = []
        for mr in member_rooms:
            if mr not in rooms_by_id:
                raise ValueError(f"Zone {zid!r} references unknown room {mr!r}")
            zone_lights.extend(rooms_by_id[mr]["lights"])
            zone_strips.extend(rooms_by_id[mr]["gradient_strips"])
            zone_areas.append(rooms_by_id[mr]["area_id"])
        zone_lights = _unique(zone_lights)
        zone_strips = _unique(zone_strips)
        cmd_entity = str(entry.get("command_entity") or f"light.decentralight_{zid}_lights").strip()
        if not LIGHT_RE.fullmatch(cmd_entity):
            raise ValueError(f"Zone {zid!r} has invalid command_entity {cmd_entity!r}")
        zpath = str(entry.get("path") or zid.replace("_", "-")).strip().strip("/")
        if not zpath or zpath == "home":
            raise ValueError(f"Zone {zid!r} cannot use reserved dashboard view path {zpath!r}")
        if zpath in seen_paths:
            raise ValueError(f"Duplicate dashboard view path {zpath!r} on zone {zid!r}")
        seen_paths.add(zpath)
        zones.append({
            "id": zid,
            "name": str(entry.get("name") or zid.replace("_", " ").title()).strip(),
            "icon": str(entry.get("icon") or "mdi:lightbulb-group").strip(),
            "area_id": _unique(zone_areas),
            "path": zpath,
            "group_entity": f"light.decentralight_{zid}_lights",
            "composite_entity": f"light.decentralight_{zid}_composite",
            "command_entity": cmd_entity,
            "lights": zone_lights,
            "gradient_strips": zone_strips,
            "scene_recipes": list(DEFAULT_SCENES),
            "effect_presets": list(DEFAULT_EFFECTS),
            "base_preset": entry.get("base_preset", {"name": "Base", "brightness_pct": 100, "color_temp_kelvin": 4000}),
        })

    # Order zones from narrowest (fewest lights) to widest so narrower scopes own lamps first.
    zones.sort(key=lambda z: len(z["lights"]))

    remotes_raw = raw.get("remotes") or []
    if not isinstance(remotes_raw, list):
        raise ValueError("remotes must be a list if provided")
    remotes: list[dict[str, Any]] = []
    for entry in remotes_raw:
        if not isinstance(entry, dict):
            raise ValueError("Each remote entry must be a mapping")
        rem_id = str(entry.get("id", "")).strip()
        if not SLUG_RE.fullmatch(rem_id):
            raise ValueError(f"Invalid remote id {rem_id!r}")
        room_ref = str(entry.get("room", "")).strip()
        if room_ref not in rooms_by_id:
            raise ValueError(f"Remote {rem_id!r} references unknown room {room_ref!r}")
        rem_transport = str(entry.get("transport", "z2m")).strip().lower()
        if rem_transport not in ("z2m", "zha_event"):
            raise ValueError(f"Remote {rem_id!r} transport must be 'z2m' or 'zha_event'")
        topic = str(entry.get("topic", "")).strip()
        device_ieee = str(entry.get("device_ieee", "")).strip()
        if rem_transport == "z2m" and not topic:
            raise ValueError(f"Z2M remote {rem_id!r} requires topic")
        if rem_transport == "zha_event" and not device_ieee:
            raise ValueError(f"ZHA remote {rem_id!r} requires device_ieee")
        actions = entry.get("actions") or {}
        remotes.append({
            "id": rem_id,
            "name": str(entry.get("name") or rem_id.replace("_", " ").title()).strip(),
            "room": room_ref,
            "room_group": rooms_by_id[room_ref]["group_entity"],
            "transport": rem_transport,
            "topic": topic,
            "device_ieee": device_ieee,
            "actions": {
                "toggle": str(actions.get("toggle", "on_press")),
                "brighten": str(actions.get("brighten", "up_press")),
                "dim": str(actions.get("dim", "down_press")),
            },
        })

    return {
        "dashboard": {"path": dash_path, "title": dash_title, "resource_url": resource_url},
        "transport": {"z2m_base_topic": z2m_base_topic},
        "rooms": rooms,
        "zones": zones,
        "all_scopes": rooms + zones,
        "all_strips": _unique(all_strips),
        "remotes": remotes,
    }


def render_composite_light(scope: dict[str, Any]) -> dict[str, Any]:
    group_id = scope["group_entity"]
    light_args = ",\n          ".join(f"'{lid}'" for lid in scope["lights"])
    return {
        "name": f"Decentralight {scope['name']} Composite",
        "unique_id": f"decentralight_{scope['id']}_composite",
        "default_entity_id": scope["composite_entity"],
        "state": f"{{{{ 'on' if is_state('{group_id}', 'on') else 'off' }}}}",
        "level": (
            "{% set lights = expand(\n"
            f"          {light_args}\n"
            "        ) | selectattr('state', 'eq', 'on') | selectattr('attributes.brightness', 'defined') | selectattr('attributes.brightness', 'number') | list %}\n"
            "{% if lights | count > 0 %}\n"
            "  {% set ns = namespace(total=0) %}\n"
            "  {% for light in lights %}\n"
            "    {% set ns.total = ns.total + (light.attributes.brightness | int) %}\n"
            "  {% endfor %}\n"
            "  {{ (ns.total / (lights | count)) | round(0) | int }}\n"
            "{% else %}\n"
            f"  {{{{ state_attr('{group_id}', 'brightness') | default(0, true) | int }}}}\n"
            "{% endif %}"
        ),
        "rgb": (
            "{% set lights = expand(\n"
            f"          {light_args}\n"
            "        ) | selectattr('state', 'eq', 'on') | selectattr('attributes.rgb_color', 'defined') | selectattr('attributes.rgb_color', 'sequence') | list %}\n"
            "{% if lights | count > 0 %}\n"
            "  {% set ns = namespace(r=0, g=0, b=0) %}\n"
            "  {% for light in lights %}\n"
            "    {% set rgb = light.attributes.rgb_color %}\n"
            "    {% set ns.r = ns.r + (rgb[0] | int) %}\n"
            "    {% set ns.g = ns.g + (rgb[1] | int) %}\n"
            "    {% set ns.b = ns.b + (rgb[2] | int) %}\n"
            "  {% endfor %}\n"
            "  [{{ (ns.r / (lights | count)) | round(0) | int }}, {{ (ns.g / (lights | count)) | round(0) | int }}, {{ (ns.b / (lights | count)) | round(0) | int }}]\n"
            "{% else %}\n"
            f"  {{{{ state_attr('{group_id}', 'rgb_color') | default([255, 255, 255], true) }}}}\n"
            "{% endif %}"
        ),
        "availability": f"{{{{ not is_state('{group_id}', 'unavailable') }}}}",
        "turn_on": {"action": "light.turn_on", "target": {"entity_id": group_id}},
        "turn_off": {"action": "light.turn_off", "target": {"entity_id": group_id}},
        "set_level": {
            "action": "light.turn_on",
            "target": {"entity_id": f"{{{{ expand('{group_id}') | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list }}}}"},
            "data": {"brightness": "{{ brightness }}"},
        },
        "set_rgb": {
            "action": "light.turn_on",
            "target": {"entity_id": f"{{{{ expand('{group_id}') | selectattr('state', 'eq', 'on') | map(attribute='entity_id') | list }}}}"},
            "data": {"rgb_color": ["{{ r }}", "{{ g }}", "{{ b }}"]},
        },
    }


def render_scripts_yaml(house: dict[str, Any], engine_template: str) -> str:
    scope_ids = [s["id"] for s in house["all_scopes"]]
    scopes_literal = "[" + ", ".join(scope_ids) + "]"
    strips_literal = "[" + ", ".join(f"'{s}'" for s in house["all_strips"]) + "]"
    body = (
        engine_template
        .replace("__SCOPES__", scopes_literal)
        .replace("__GRADIENT_STRIPS__", strips_literal)
        .replace("__Z2M_BASE_TOPIC__", house["transport"]["z2m_base_topic"])
    )
    extra_blocks: list[str] = []
    for scope in house["all_scopes"]:
        sid = scope["id"]
        extra_blocks.append(
            f"decentralight_play_{sid}:\n"
            f"  alias: {json.dumps('Decentralight - Play ' + scope['name'], ensure_ascii=False)}\n"
            f"  mode: restart\n"
            f"  variables:\n"
            f"    playback_scope: {sid}\n"
            f"  sequence: *decentralight_playback\n"
        )
    wake_anchor_emitted = False
    for room in house["rooms"]:
        if room["wake_schedule"]:
            rid = room["id"]
            if not wake_anchor_emitted:
                wake_anchor_emitted = True
                extra_blocks.append(
                    f"decentralight_wake_{rid}:\n"
                    f"  alias: {json.dumps('Decentralight - Wake Up ' + room['name'], ensure_ascii=False)}\n"
                    f"  mode: single\n"
                    f"  variables:\n"
                    f"    room_group: {room['group_entity']}\n"
                    f"  sequence: &decentralight_weekday_wake\n"
                    f"{WAKE_SEQUENCE_YAML}"
                )
            else:
                extra_blocks.append(
                    f"decentralight_wake_{rid}:\n"
                    f"  alias: {json.dumps('Decentralight - Wake Up ' + room['name'], ensure_ascii=False)}\n"
                    f"  mode: single\n"
                    f"  variables:\n"
                    f"    room_group: {room['group_entity']}\n"
                    f"  sequence: *decentralight_weekday_wake\n"
                )
        if room["sunset_schedule"]:
            rid = room["id"]
            extra_blocks.append(
                f"decentralight_sunset_{rid}:\n"
                f"  alias: {json.dumps('Decentralight - ' + room['name'] + ' Sunset On', ensure_ascii=False)}\n"
                f"  mode: restart\n"
                f"  sequence:\n"
                f"    - action: light.turn_on\n"
                f"      target:\n"
                f"        entity_id: {room['group_entity']}\n"
                f"      data:\n"
                f"        brightness_pct: 100\n"
                f"        transition: 60\n"
            )
    return body.rstrip() + "\n\n" + "\n".join(extra_blocks)


def render_dashboard(house: dict[str, Any]) -> dict[str, Any]:
    dash_path = house["dashboard"]["path"]
    home_cards: list[dict[str, Any]] = [
        {"type": "custom:decentralight-section-label", "label": "Rooms"},
        {
            "type": "grid",
            "columns": 1,
            "square": False,
            "cards": [
                {
                    "type": "custom:decentralight-room-card",
                    "entity": room["composite_entity"],
                    "group_entity": room["group_entity"],
                    "command_entity": room["command_entity"],
                    "playback_scope": room["id"],
                    "dashboard_path": dash_path,
                    "name": room["name"],
                    "icon": room["icon"],
                    "navigation_path": f"/{dash_path}/{room['path']}",
                    "show_color_control": False,
                }
                for room in house["rooms"]
            ],
        },
    ]
    if house["zones"]:
        home_cards.extend([
            {"type": "custom:decentralight-section-label", "label": "Zones"},
            {
                "type": "grid",
                "columns": 1,
                "square": False,
                "cards": [
                    {
                        "type": "custom:decentralight-room-card",
                        "entity": zone["composite_entity"],
                        "group_entity": zone["group_entity"],
                        "command_entity": zone["command_entity"],
                        "playback_scope": zone["id"],
                        "dashboard_path": dash_path,
                        "is_zone": True,
                        "name": zone["name"],
                        "icon": zone["icon"],
                        "navigation_path": f"/{dash_path}/{zone['path']}",
                        "show_color_control": False,
                    }
                    for zone in house["zones"]
                ],
            },
        ])
    home_cards.append({"type": "custom:decentralight-default-dashboard", "dashboard_path": dash_path})

    views: list[dict[str, Any]] = [
        {"title": "Home", "path": "home", "icon": "mdi:home", "cards": home_cards}
    ]
    for is_zone, collection in ((False, house["rooms"]), (True, house["zones"])):
        for scope in collection:
            sid = scope["id"]
            card: dict[str, Any] = {
                "type": "custom:decentralight-room-card",
                "entity": scope["composite_entity"],
                "group_entity": scope["group_entity"],
                "command_entity": scope["command_entity"],
                "playback_scope": sid,
                "dashboard_path": dash_path,
                "name": scope["name"],
                "icon": scope["icon"],
                "area_id": scope["area_id"],
                "lights": scope["lights"],
                "base_preset": scope["base_preset"],
                "scene_store_entity": f"input_text.decentralight_{sid}_scene_keys",
                "effect_store_entity": f"input_text.decentralight_{sid}_effect_keys",
                "light_order_entity": f"input_text.decentralight_{sid}_light_order",
                "tile_order_entity": f"input_text.decentralight_{sid}_tile_order",
                "scene_recipes": scope["scene_recipes"],
                "effect_presets": scope["effect_presets"],
            }
            if is_zone:
                card["is_zone"] = True
            if scope["gradient_strips"]:
                card["gradient_strips"] = scope["gradient_strips"]
            if not is_zone and scope["wake_schedule"]:
                card["wake_schedule"] = {
                    "time_entity": f"input_datetime.decentralight_{sid}_schedule_time",
                    "weekdays_entity": f"input_boolean.decentralight_{sid}_schedule_weekdays_enabled",
                    "script_entity": f"script.decentralight_wake_{sid}",
                    "label": scope["wake_schedule"]["label"],
                    "meta": scope["wake_schedule"]["meta"],
                }
            if not is_zone and scope["sunset_schedule"]:
                card["sunset_schedule"] = {
                    "enabled_entity": f"input_boolean.decentralight_{sid}_sunset_enabled",
                    "script_entity": f"script.decentralight_sunset_{sid}",
                    "label": scope["sunset_schedule"]["label"],
                    "meta": scope["sunset_schedule"]["meta"],
                }
            views.append({
                "title": scope["name"],
                "path": scope["path"],
                "icon": scope["icon"],
                "cards": [card],
            })

    return {"title": house["dashboard"]["title"], "views": views}


def render_helpers(house: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    input_text: dict[str, Any] = {}
    input_boolean: dict[str, Any] = {}
    input_datetime: dict[str, Any] = {}
    for scope in house["all_scopes"]:
        sid = scope["id"]
        name = scope["name"]
        input_text[f"decentralight_{sid}_scene_keys"] = {"name": f"{name} Scene Keys", "max": 255}
        input_text[f"decentralight_{sid}_effect_keys"] = {"name": f"{name} Effect Keys", "max": 255}
        input_text[f"decentralight_{sid}_light_order"] = {"name": f"{name} Light Order", "max": 255}
        input_text[f"decentralight_{sid}_tile_order"] = {"name": f"{name} Tile Order", "max": 255}
    for room in house["rooms"]:
        rid = room["id"]
        name = room["name"]
        if room["wake_schedule"]:
            input_boolean[f"decentralight_{rid}_schedule_weekdays_enabled"] = {
                "name": f"{name} Weekday Sunrise Enabled",
                "initial": False,
            }
            input_datetime[f"decentralight_{rid}_schedule_time"] = {
                "name": f"{name} Sunrise Start Time",
                "has_date": False,
                "has_time": True,
                "initial": room["wake_schedule"]["default_time"],
            }
        if room["sunset_schedule"]:
            input_boolean[f"decentralight_{rid}_sunset_enabled"] = {
                "name": f"{name} Sunset Enabled",
                "initial": False,
            }
    return input_text, input_boolean, input_datetime


def render_automations(house: dict[str, Any]) -> list[dict[str, Any]]:
    automations: list[dict[str, Any]] = []
    for room in house["rooms"]:
        rid = room["id"]
        name = room["name"]
        if room["wake_schedule"]:
            automations.append({
                "id": f"decentralight_schedule_{rid}_weekdays_on",
                "alias": f"Decentralight - {name} weekday sunrise",
                "mode": "single",
                "triggers": [{"trigger": "time", "at": f"input_datetime.decentralight_{rid}_schedule_time"}],
                "conditions": [
                    {"condition": "state", "entity_id": f"input_boolean.decentralight_{rid}_schedule_weekdays_enabled", "state": "on"},
                    {"condition": "template", "value_template": "{{ now().weekday() in [0, 1, 2, 3, 4] }}"},
                ],
                "actions": [{"action": f"script.decentralight_wake_{rid}"}],
            })
        if room["sunset_schedule"]:
            automations.append({
                "id": f"decentralight_{rid}_sunset_on",
                "alias": f"Decentralight - {name} on before sunset",
                "mode": "single",
                "triggers": [{"trigger": "sun", "event": "sunset", "offset": room["sunset_schedule"]["offset"]}],
                "conditions": [
                    {"condition": "state", "entity_id": f"input_boolean.decentralight_{rid}_sunset_enabled", "state": "on"},
                ],
                "actions": [{"action": f"script.decentralight_sunset_{rid}"}],
            })
    for rem in house["remotes"]:
        def _trigger(action_name: str) -> dict[str, Any]:
            if rem["transport"] == "z2m":
                return {"trigger": "mqtt", "topic": rem["topic"], "payload": action_name}
            return {"trigger": "event", "event_type": "zha_event", "event_data": {"device_ieee": rem["device_ieee"], "command": action_name}}

        automations.append({
            "id": f"decentralight_remote_{rem['id']}_toggle",
            "alias": f"Decentralight - {rem['name']} power toggle",
            "mode": "single",
            "triggers": [_trigger(rem["actions"]["toggle"])],
            "actions": [
                {
                    "if": [{"condition": "state", "entity_id": rem["room_group"], "state": "on"}],
                    "then": [{"action": "light.turn_off", "target": {"entity_id": rem["room_group"]}}],
                    "else": [{"action": "light.turn_on", "target": {"entity_id": rem["room_group"]}}],
                }
            ],
        })
        automations.append({
            "id": f"decentralight_remote_{rem['id']}_dim",
            "alias": f"Decentralight - {rem['name']} brightness step",
            "mode": "queued",
            "triggers": [
                {**_trigger(rem["actions"]["brighten"]), "id": "up"},
                {**_trigger(rem["actions"]["dim"]), "id": "down"},
            ],
            "actions": [
                {
                    "variables": {
                        "delta": "{{ 25 if trigger.id == 'up' else -25 }}",
                        "levels": (
                            "{% set ns = namespace(items=[]) %}"
                            f"{{% for lamp in expand('{rem['room_group']}') if lamp.state == 'on' and lamp.attributes.brightness is integer %}}"
                            "{% set next = [[lamp.attributes.brightness + delta, 1] | max, 255] | min %}"
                            "{% set ns.items = ns.items + [dict(entity_id=lamp.entity_id, brightness=next)] %}"
                            "{% endfor %}{{ ns.items }}"
                        ),
                    }
                },
                {
                    "if": "{{ levels | count > 0 }}",
                    "then": [
                        {
                            "action": "script.decentralight_room_slider_brightness",
                            "data": {"room_group": rem["room_group"], "levels": "{{ levels }}"},
                        }
                    ],
                },
            ],
        })
    return automations


def render_files(house: dict[str, Any], engine_template: str) -> dict[str, str]:
    light_groups = [
        {
            "platform": "group",
            "name": f"Decentralight {scope['name']} Lights",
            "unique_id": f"decentralight_{scope['id']}_lights",
            "entities": scope["lights"],
        }
        for scope in house["all_scopes"]
    ]
    composites = [{"light": [render_composite_light(scope) for scope in house["all_scopes"]]}]
    input_text, input_boolean, input_datetime = render_helpers(house)
    automations = render_automations(house)
    scripts_yaml = render_scripts_yaml(house, engine_template)
    dashboard_yaml = _yaml_dump(render_dashboard(house))

    # Build a single turnkey Home Assistant package (preserves YAML anchors in scripts!).
    pkg_parts = [
        "# Generated by Decentralight tools/generate_house.py — do not hand-edit.",
        "",
        "light:",
        _indent(_yaml_dump(light_groups).rstrip(), 2),
        "",
        "template:",
        _indent(_yaml_dump(composites).rstrip(), 2),
        "",
        "input_text:",
        _indent(_yaml_dump(input_text).rstrip(), 2),
    ]
    if input_boolean:
        pkg_parts.extend(["", "input_boolean:", _indent(_yaml_dump(input_boolean).rstrip(), 2)])
    if input_datetime:
        pkg_parts.extend(["", "input_datetime:", _indent(_yaml_dump(input_datetime).rstrip(), 2)])
    if automations:
        pkg_parts.extend(["", "automation:", _indent(_yaml_dump(automations).rstrip(), 2)])
    pkg_parts.extend(["", "script:", _indent(scripts_yaml.rstrip(), 2), ""])
    package_yaml = "\n".join(pkg_parts)

    dash_path = house["dashboard"]["path"]
    snippet = (
        "# Add to your Home Assistant configuration.yaml:\n"
        "homeassistant:\n"
        "  packages: !include_dir_named packages\n\n"
        "lovelace:\n"
        "  dashboards:\n"
        f"    {dash_path}:\n"
        "      mode: yaml\n"
        f"      title: {json.dumps(house['dashboard']['title'], ensure_ascii=False)}\n"
        "      icon: mdi:lightbulb-group\n"
        "      show_in_sidebar: true\n"
        "      filename: decentralight_dashboard.yaml\n\n"
        "# Lovelace Resource (Settings -> Dashboards -> Resources -> Add Resource):\n"
        f"#   URL: {house['dashboard']['resource_url']}\n"
        "#   Type: JavaScript Module\n"
    )
    return {
        "packages/decentralight.yaml": package_yaml,
        "decentralight_dashboard.yaml": dashboard_yaml,
        "configuration_snippet.yaml": snippet,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate Decentralight v2.0 HA config from house.yaml")
    parser.add_argument("--config", type=Path, required=True, help="Path to house.yaml")
    parser.add_argument("--out", type=Path, required=True, help="Output directory")
    parser.add_argument("--engine", type=Path, default=Path(__file__).resolve().parents[1] / "templates" / "decentralight_engine.yaml")
    parser.add_argument("--check", action="store_true", help="Fail if output files differ from generated bytes")
    args = parser.parse_args(argv)

    raw = yaml.safe_load(args.config.read_text(encoding="utf-8"))
    house = validate_house(raw)
    engine_template = args.engine.read_text(encoding="utf-8")
    rendered = render_files(house, engine_template)

    if args.check:
        mismatches = []
        for rel, expected in rendered.items():
            target = args.out / rel
            if not target.exists() or target.read_text(encoding="utf-8") != expected:
                mismatches.append(rel)
        if mismatches:
            print(f"DRIFT detected in: {', '.join(mismatches)}", file=sys.stderr)
            return 1
        print(f"OK: {len(rendered)} generated files match {args.config}")
        return 0

    for rel, content in rendered.items():
        target = args.out / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8", newline="\n")
    print(f"Generated {len(rendered)} files into {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
