# Decentralight

Decentralight is a custom Home Assistant Lovelace light dashboard card. 

The intent of decentralight is to provide locally owned/operated open-source home lighting effects, for anyone wishing to run these at home. This system is compatible with HomeAssistant UI, and works with various automated bulb manufacturers. 

The card is shared as-is. Issues and pull requests are welcome, and any ideas, suggestions or improvements to the code are greatly appreciated! 

This v1 export was extracted from a working local Home Assistant deployment, scrubbed, and repackaged with generic examples.

## What Is Included

- `src/decentralight-room-card.js`: custom Lovelace card module.
- `examples/dashboard.yaml`: example dashboard card wiring.
- `examples/configuration.yaml`: resource and helper include snippet.
- `examples/helpers.yaml`: generic helper entities.
- `examples/automations.yaml`: optional generic automation examples.
- `scripts/validate_yaml.py`: lightweight example YAML parser.

No screenshots, private runbooks, private deployment logs, or real device inventories are included.

## Install

1. Copy `src/decentralight-room-card.js` into a Home Assistant `www/decentralight/` directory.
2. Add a Lovelace resource:

```yaml
url: /local/decentralight/decentralight-room-card.js
type: module
```

3. Add a dashboard card using `examples/dashboard.yaml` as a starting point.
4. Replace every `example_*` entity with entities from your own Home Assistant instance.
5. When browser caching gets in the way, bump your own cache query on the resource URL.

## Minimal Card

```yaml
type: custom:decentralight-room-card
name: example living
area_id: example_living
entity: group.example_living_lights
group_entity: group.example_living_lights
command_entity: group.example_living_lights
lights:
  - light.example_living_ceiling
  - light.example_living_lamp
scene_store_entity: input_text.decentralight_example_scene_state
effect_store_entity: input_text.decentralight_example_effect_state
light_order_entity: input_text.decentralight_example_light_order
```

## Local Validation

Run the JavaScript syntax check:

```powershell
node --check src\decentralight-room-card.js
```

Run the example YAML parser:

```powershell
python scripts\validate_yaml.py
```

Before publishing or sharing a modified package, run privacy scans over the full export and manually review every remaining Home Assistant entity reference.

## License

MIT. See `LICENSE`.
