# Changelog

## v2.0.0

- Portable dual-transport Home Assistant script engine: Zigbee2MQTT MQTT publish for
  gradient-strip and atomic color control, plus a universal power-safe `light.turn_on`
  path for any standard HA `light.*` entity (ZHA, Matter, Thread, Wi-Fi, mixed brands).
- Declarative house generator (`tools/generate_house.py`): one `house.yaml` produces light
  groups, template composite lights, helper entities, wake/sunset/remote automations, the
  script engine, and a Lovelace dashboard, with `--check` determinism and a fail-closed
  hyphen check on `dashboard.path`.
- CIE `xy` scene playback, 3-color gradient strips, mixed `MY SCENES` reorder, stay-open
  try/pin scene library, and custom flame variations.
- Generic examples generated from `examples/house.yaml` (zero hand drift) and a standalone
  export validator + privacy scanner (`scripts/validate_export.py`).
- Human setup guide (`SETUP.md`) and agent setup playbook (`AGENT_SETUP.md`).
- Explicit v2.0.0 protocol-adapter scope vs v1.0.0: user-facing card, generator, and hand-written/dashboard/snippet examples remain 100% brand-clean; functional Zigbee2MQTT ZCL adapters (`manuSpecificPhilips2`, `stop_hue_effect`, Philips/Signify manufacturer detection) are scoped to `templates/decentralight_engine.yaml`, tests, and hardware docs, verified by a zero-exemption privacy validator (`scripts/validate_export.py`).
- Coordinator backpressure hardening: rooms/zones with 6+ lamps pace server-loop commands (`75 ms` spacing) instead of bursting simultaneously, and `SETUP.md` / `AGENT_SETUP.md` document Zigbee2MQTT `availability` dead-lamp protection.
- **Upgrading from v1.0.0:** manual example YAML files (`examples/{automations,configuration,dashboard,helpers}.yaml`) and `scripts/validate_yaml.py` are replaced by declarative `house.yaml` + `tools/generate_house.py` + `scripts/validate_export.py` (requires Python 3.10+ and `PyYAML`, listed in `requirements.txt`). Custom element tags (`custom:decentralight-room-card`, `custom:decentralight-section-label`) remain backward-compatible (`custom:decentralight-default-dashboard` added).

## v1.0.0

- Initial public-facing Decentralight export.
- Includes the accepted v1 Lovelace light card module.
- Adds generic dashboard, helper, configuration, and automation examples.
- Removes private deployment data, real device inventory, screenshots, and local runbook context.
