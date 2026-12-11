#!/usr/bin/env python3
"""End-to-end synthetic multi-brand verification gate for Decentralight v2.0.

Exercises:
  1. Card syntax (`node --check`) and strict privacy / brand scrub checks.
  2. `tools/generate_house.py` generation, `--check` determinism, drift rejection, and remote automation schema.
  3. Real disposable Home Assistant 2026.6.1 `check_config` + live boot with generated `packages/decentralight.yaml`.
  4. Real headless Microsoft Edge (390x844 mobile viewport) rendering `/decentralight-lights/home`, `/decentralight-lights/den`, `/decentralight-lights/patio`.
  5. Live dual-transport execution across 6 mixed lights:
     - Z2M Signify/Philips RGB+CT bulb (atomic Philips2 entry + moveToColor + XY)
     - Z2M Signify/Philips 3-color gradient strip (atomic 0.6s entry + 3s/6s steady gradients)
     - Z2M IKEA non-Philips RGB+CT bulb (standard Z2M JSON color, NEVER Philips2)
     - Non-MQTT Wi-Fi/ZHA RGB+CT bulb (standard HA `light.turn_on`, dark-lamp safety, manual override release)
     - Non-MQTT CT-only patio bulb (`color_temp_kelvin` fallback)
     - Non-MQTT brightness-only patio dimmer (cleanly ignored by color scenes, obeys brightness slider)
  6. Pinned Zigbee2MQTT 2.11 ZCL wire encoding/decoding validation (`tests/z2m_wire_check.cjs`).
"""

from __future__ import annotations

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

import websocket
import yaml

EXPORT_ROOT = Path(__file__).resolve().parents[1]
HA_IMAGE = (
    "ghcr.io/home-assistant/home-assistant:2026.6.1"
    "@sha256:59aa8824955c9db491b75d2eebe42bd68494f80c2ec69ec0d66d9dae37d37514"
)
Z2M_IMAGE = (
    "koenkk/zigbee2mqtt:2.11"
    "@sha256:f1f5195076d771727e9ff3db638de0f54d37969a66f317cd34624a7af5faf364"
)
EDGE_EXE = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft/Edge/Application/msedge.exe"

SYNTHETIC_HOUSE_YAML = """dashboard:
  path: decentralight-lights
  title: Lights
  resource_url: /local/decentralight/decentralight-room-card.js?v=2.0.0
transport:
  z2m_base_topic: zigbee2mqtt
rooms:
  - id: den
    name: Den
    icon: mdi:sofa
    area_id: den
    lights:
      - light.den_philips_bulb
      - light.den_gradient_strip
      - light.den_ikea_bulb
      - light.den_wifi_bulb
    gradient_strips:
      - light.den_gradient_strip
    wake_schedule:
      enabled: true
      default_time: "07:15:00"
  - id: patio
    name: Patio
    icon: mdi:patio-heater
    area_id: patio
    lights:
      - light.patio_ct_bulb
      - light.patio_dimmer
    sunset_schedule:
      enabled: true
      offset: "-00:30:00"
zones:
  - id: whole_home
    name: All lights
    icon: mdi:lightbulb-group
    rooms:
      - den
      - patio
"""

REMOTES_CHECK_YAML = SYNTHETIC_HOUSE_YAML + """remotes:
  - id: den_dimmer
    name: Den Dimmer
    room: den
    transport: z2m
    topic: "zigbee2mqtt/Den Dimmer/action"
  - id: patio_switch
    name: Patio Switch
    room: patio
    transport: zha_event
    device_ieee: "aa:bb:cc:dd:ee:ff:00:11"
"""

FIXTURE_INIT_PY = """# Synthetic mixed-transport fixture for Decentralight v2.0 verification.# 
import json
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import discovery

DOMAIN = "test_house_fixture"


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    async def handle_mqtt_publish(call: ServiceCall) -> None:
        raw_payload = call.data.get("payload")
        payload_str = raw_payload if isinstance(raw_payload, str) else json.dumps(raw_payload)
        hass.bus.async_fire("test_house_mqtt", {
            "topic": call.data.get("topic"),
            "payload": payload_str,
            "retain": call.data.get("retain", False),
        })

    hass.services.async_register("mqtt", "publish", handle_mqtt_publish)
    hass.async_create_task(
        hass.config_entries.flow.async_init(DOMAIN, context={"source": "import"}, data={})
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await hass.config_entries.async_forward_entry_setups(entry, ["light"])
    return True
"""

FIXTURE_FLOW_PY = """from homeassistant.config_entries import ConfigFlow


class TestHouseFlow(ConfigFlow, domain="test_house_fixture"):
    VERSION = 1

    async def async_step_import(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="already_configured")
        return self.async_create_entry(title="Synthetic House Fixture", data={})
"""

FIXTURE_LIGHT_PY = """# Mixed Z2M + non-MQTT LightEntity platform for synthetic house testing.# 
from homeassistant.components.light import (
    ATTR_BRIGHTNESS,
    ATTR_COLOR_TEMP_KELVIN,
    ATTR_EFFECT,
    ATTR_RGB_COLOR,
    ATTR_TRANSITION,
    ATTR_XY_COLOR,
    ColorMode,
    LightEntity,
    LightEntityFeature,
)
from homeassistant.helpers.device_registry import DeviceInfo

DOMAIN = "test_house_fixture"

SPECS = [
    ("den_philips_bulb", "Den Lamp", True, "0x0000000000000001", "Signify Netherlands B.V.", "LCA006",
     {ColorMode.XY, ColorMode.COLOR_TEMP}, ColorMode.XY, ["candle", "fireplace", "opal", "enchant", "colorloop", "stop_hue_effect"]),
    ("den_gradient_strip", "Den Strip", True, "0x0000000000000002", "Signify Netherlands B.V.", "929002994901",
     {ColorMode.XY, ColorMode.COLOR_TEMP}, ColorMode.XY, ["candle", "fireplace", "opal", "enchant", "colorloop", "stop_hue_effect"]),
    ("den_ikea_bulb", "Den Sconce", True, "0x0000000000000003", "IKEA of Sweden", "LED1924G9",
     {ColorMode.XY, ColorMode.COLOR_TEMP}, ColorMode.XY, ["colorloop"]),
    ("den_wifi_bulb", "Den Floor", False, None, "Generic WiFi", "WF-RGB-01",
     {ColorMode.XY, ColorMode.COLOR_TEMP}, ColorMode.XY, []),
    ("patio_ct_bulb", "Patio Warm", False, None, "Generic Matter", "MT-CT-01",
     {ColorMode.COLOR_TEMP}, ColorMode.COLOR_TEMP, []),
    ("patio_dimmer", "Patio String", False, None, "Generic Switch", "DM-01",
     {ColorMode.BRIGHTNESS}, ColorMode.BRIGHTNESS, []),
]


class SyntheticLight(LightEntity):
    _attr_should_poll = False
    _attr_min_color_temp_kelvin = 2000
    _attr_max_color_temp_kelvin = 6500

    def __init__(self, slug, name, is_z2m, ieee, manufacturer, model, modes, default_mode, effects):
        self.entity_id = f"light.{slug}"
        self._attr_unique_id = slug
        self._attr_name = name
        self._attr_is_on = True
        self._attr_brightness = 180
        self._attr_supported_color_modes = set(modes)
        self._attr_color_mode = default_mode
        self._attr_xy_color = (0.3127, 0.3290) if ColorMode.XY in modes else None
        self._attr_rgb_color = None
        self._attr_color_temp_kelvin = 3200 if ColorMode.COLOR_TEMP in modes else None
        self._attr_effect_list = list(effects) if effects else None
        self._attr_effect = None
        features = LightEntityFeature.TRANSITION
        if effects:
            features |= LightEntityFeature.EFFECT
        self._attr_supported_features = features
        identifiers = {("mqtt", f"zigbee2mqtt_{ieee}")} if is_z2m else {(DOMAIN, slug)}
        self._attr_device_info = DeviceInfo(
            identifiers=identifiers,
            manufacturer=manufacturer,
            model=model,
            name=name,
        )

    async def async_turn_on(self, **kwargs):
        self._attr_is_on = True
        if ATTR_BRIGHTNESS in kwargs:
            self._attr_brightness = int(kwargs[ATTR_BRIGHTNESS])
        if ATTR_XY_COLOR in kwargs:
            self._attr_color_mode = ColorMode.XY
            self._attr_xy_color = tuple(float(v) for v in kwargs[ATTR_XY_COLOR])
        if ATTR_RGB_COLOR in kwargs:
            self._attr_color_mode = ColorMode.XY
            self._attr_rgb_color = tuple(int(v) for v in kwargs[ATTR_RGB_COLOR])
        if ATTR_COLOR_TEMP_KELVIN in kwargs:
            self._attr_color_mode = ColorMode.COLOR_TEMP
            self._attr_color_temp_kelvin = int(kwargs[ATTR_COLOR_TEMP_KELVIN])
        if ATTR_EFFECT in kwargs:
            self._attr_effect = kwargs[ATTR_EFFECT]
        self.async_write_ha_state()
        safe = {}
        for k, v in kwargs.items():
            safe[k] = list(v) if isinstance(v, tuple) else v
        self.hass.bus.async_fire("test_house_light_cmd", {
            "entity_id": self.entity_id,
            "action": "turn_on",
            "data": safe,
        })

    async def async_turn_off(self, **kwargs):
        self._attr_is_on = False
        self._attr_effect = None
        self.async_write_ha_state()
        self.hass.bus.async_fire("test_house_light_cmd", {
            "entity_id": self.entity_id,
            "action": "turn_off",
            "data": {},
        })

    def set_simulated_state(self, is_on=None, brightness=None):
        if is_on is not None:
            self._attr_is_on = bool(is_on)
        if brightness is not None:
            self._attr_brightness = int(brightness)
        self.async_write_ha_state()


async def async_setup_entry(hass, entry, async_add_entities):
    entities = [SyntheticLight(*spec) for spec in SPECS]
    by_id = {ent.entity_id: ent for ent in entities}
    async_add_entities(entities)

    async def handle_set_light(call):
        ent = by_id[call.data["entity_id"]]
        ent.set_simulated_state(
            is_on=call.data.get("is_on"),
            brightness=call.data.get("brightness"),
        )

    hass.services.async_register(DOMAIN, "set_light", handle_set_light)
"""


def local_docker_cmd() -> list[str]:
    if os.environ.get("DOCKER_HOST") or os.environ.get("BUILDX_BUILDER"):
        raise RuntimeError("DOCKER_HOST / BUILDX_BUILDER must be unset")
    ctx = subprocess.check_output(["docker", "context", "show"], text=True).strip()
    meta = json.loads(subprocess.check_output(["docker", "context", "inspect", ctx], text=True))
    host = meta[0]["Endpoints"]["docker"]["Host"]
    if not (host.startswith("unix:///") or re.fullmatch(r"npipe:/+\./pipe/[\w.-]+", host)):
        raise RuntimeError(f"Non-local docker socket refused: {host}")
    return ["docker", "--context", ctx]


def http_req(base: str, method: str, path: str, token: str | None = None, data=None, form: bool = False):
    headers = {}
    body = None
    if data is not None:
        if form:
            body = urlencode(data).encode("utf-8")
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            body = json.dumps(data).encode("utf-8")
            headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = Request(base + path, data=body, headers=headers, method=method)
    try:
        with build_opener(ProxyHandler({})).open(req, timeout=30) as resp:
            return resp.status, resp.read()
    except HTTPError as exc:
        return exc.code, exc.read()


def wait_ha(base: str) -> None:
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        try:
            status, _ = http_req(base, "GET", "/api/onboarding")
            if status == 200:
                return
        except OSError:
            pass
        time.sleep(2)
    raise RuntimeError("Disposable Home Assistant failed to start within 150s")


def onboard(base: str) -> dict:
    client = base + "/"
    status, body = http_req(base, "POST", "/api/onboarding/users", data={
        "client_id": client,
        "name": "Tester",
        "username": "tester",
        "password": secrets.token_urlsafe(24),
        "language": "en",
    })
    assert status == 200, (status, body)
    user = json.loads(body)
    status, body = http_req(base, "POST", "/auth/token", data={
        "client_id": client,
        "grant_type": "authorization_code",
        "code": user["auth_code"],
    }, form=True)
    assert status == 200, (status, body)
    auth = json.loads(body)
    for step in ("core_config", "analytics", "integration"):
        st, steps = http_req(base, "GET", "/api/onboarding")
        if st == 404 or any(s["step"] == step and s["done"] for s in json.loads(steps)):
            continue
        payload = {"client_id": client, "redirect_uri": client} if step == "integration" else {}
        st, b = http_req(base, "POST", "/api/onboarding/" + step, token=auth["access_token"], data=payload)
        assert st == 200, (step, st, b)
    return dict(auth, hassUrl=base, clientId=client, expires=int(time.time() * 1000) + 1700000)


def eventually(fn, label: str, seconds: float = 40.0):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        val = fn()
        if val:
            return val
        time.sleep(0.15)
    raise AssertionError(f"Timed out waiting for: {label}")


@contextmanager
def edge_browser(profile: Path, base: str, auth: dict):
    assert EDGE_EXE.exists(), f"Microsoft Edge not found at {EDGE_EXE}"
    proc = subprocess.Popen(
        [
            str(EDGE_EXE),
            "--headless=new",
            "--disable-background-networking",
            "--no-first-run",
            "--disable-sync",
            "--disable-extensions",
            "--disable-component-update",
            "--host-resolver-rules=MAP * 0.0.0.0, EXCLUDE 127.0.0.1",
            "--remote-debugging-port=0",
            "--window-size=390,844",
            "--user-data-dir=" + str(profile),
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    ws = None
    try:
        marker = profile / "DevToolsActivePort"
        eventually(marker.exists, "Edge DevToolsActivePort")
        port = marker.read_text(encoding="utf-8").splitlines()[0]
        with build_opener(ProxyHandler({})).open(f"http://127.0.0.1:{port}/json/list") as resp:
            target = next(item for item in json.load(resp) if item["type"] == "page")
        ws = websocket.create_connection(target["webSocketDebuggerUrl"], suppress_origin=True, timeout=30)
        seq = 0

        def send(method: str, **params):
            nonlocal seq
            seq += 1
            ws.send(json.dumps({"id": seq, "method": method, "params": params}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get("id") == seq:
                    assert "error" not in msg, (method, msg.get("error"))
                    return msg["result"]

        def evaluate(js: str):
            reply = send("Runtime.evaluate", expression=js, awaitPromise=True, returnByValue=True)
            assert "exceptionDetails" not in reply, reply.get("exceptionDetails")
            return reply["result"].get("value")

        send("Page.enable")
        send("Page.addScriptToEvaluateOnNewDocument", source=(
            f"if (location.origin === {json.dumps(base)}) {{"
            f"localStorage.setItem('hassTokens', {json.dumps(json.dumps(auth))});"
            "window.__pageErrors = [];"
            "window.addEventListener('error', (e) => window.__pageErrors.push({kind: 'error', message: String(e.message || e), filename: String(e.filename || ''), stack: String(e.error?.stack || '')}));"
            "window.addEventListener('unhandledrejection', (e) => { const r = e.reason; window.__pageErrors.push(r && typeof r === 'object' ? {kind: 'rejection', code: r.code || null, message: r.message || null, stack: r.stack || null, keys: Object.keys(r)} : {kind: 'rejection', raw: String(r)}); });"
            "window.deep = function deep(selector, root = document) {"
            "  const match = root.querySelector(selector); if (match) return match;"
            "  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) {"
            "    const nested = deep(selector, el.shadowRoot); if (nested) return nested;"
            "  }"
            "  return null;"
            "};"
            "window.deepAll = function deepAll(selector, root = document, out = []) {"
            "  out.push(...root.querySelectorAll(selector));"
            "  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) deepAll(selector, el.shadowRoot, out);"
            "  return out;"
            "};"
            "}"
        ))
        yield (lambda path: send("Page.navigate", url=base + path)), evaluate
        send("Browser.close")
    finally:
        if ws:
            ws.close()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait(timeout=10)


def check_static_and_privacy() -> None:
    card = EXPORT_ROOT / "src" / "decentralight-room-card.js"
    subprocess.run(["node", "--check", str(card)], check=True)
    card_text = card.read_text(encoding="utf-8")
    assert 'const DECENTRALIGHT_ROOM_CARD_VERSION = "2.0.0";' in card_text
    assert not re.search(r"hue|phil|signify", card_text, re.I), "Card brand scrub check failed"

    gen_text = (EXPORT_ROOT / "tools" / "generate_house.py").read_text(encoding="utf-8")
    assert not re.search(r"hue|phil|signify", gen_text, re.I), "Generator brand scrub check failed"

    engine_text = (EXPORT_ROOT / "templates" / "decentralight_engine.yaml").read_text(encoding="utf-8")
    assert not re.search(r"\b0x[0-9a-f]{6,16}\b", engine_text, re.I), "Hardcoded IEEE/OUI literal in engine template"
    assert not re.search(r"\b(?:script|light|input_text)\.hue_|\bhue-(?:room-card|lights)\b", engine_text, re.I), "Legacy entity prefix in engine template"
    assert not re.search(r"\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b", engine_text), "Private IPv4 literal in engine template"
    print("PASS static & privacy checks", flush=True)


def main() -> int:
    check_static_and_privacy()
    docker = local_docker_cmd()
    card_src = EXPORT_ROOT / "src" / "decentralight-room-card.js"
    card_sha = hashlib.sha256(card_src.read_bytes()).hexdigest()

    with tempfile.TemporaryDirectory(prefix="decentralight-v2-verify-") as raw:
        tmp = Path(raw)
        house_cfg = tmp / "synthetic_house.yaml"
        house_cfg.write_text(SYNTHETIC_HOUSE_YAML, encoding="utf-8")
        gen_out = tmp / "generated"

        # 1. Generator build + --check determinism + drift rejection + remotes YAML check.
        subprocess.run(
            [sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(house_cfg), "--out", str(gen_out)],
            check=True,
        )
        subprocess.run(
            [sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(house_cfg), "--out", str(gen_out), "--check"],
            check=True,
        )
        dash_file = gen_out / "decentralight_dashboard.yaml"
        orig_dash = dash_file.read_text(encoding="utf-8")
        dash_file.write_text(orig_dash + "\n# drift\n", encoding="utf-8")
        drift_res = subprocess.run(
            [sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(house_cfg), "--out", str(gen_out), "--check"],
            capture_output=True, text=True,
        )
        assert drift_res.returncode != 0, "Generator --check failed to detect drift"
        dash_file.write_text(orig_dash, encoding="utf-8")
        bad_cfg = tmp / "bad_hyphen.yaml"
        bad_cfg.write_text(SYNTHETIC_HOUSE_YAML.replace("path: decentralight-lights", "path: decentralight"), encoding="utf-8")
        bad_res = subprocess.run([sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(bad_cfg), "--out", str(tmp / "bad_out")], capture_output=True, text=True)
        assert bad_res.returncode != 0 and "hyphen" in (bad_res.stderr + bad_res.stdout).lower(), bad_res.stderr
        print("PASS hyphenless dashboard.path rejected fail-closed", flush=True)

        rem_cfg = tmp / "remotes_house.yaml"
        rem_cfg.write_text(REMOTES_CHECK_YAML, encoding="utf-8")
        rem_out = tmp / "rem_generated"
        subprocess.run(
            [sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(rem_cfg), "--out", str(rem_out)],
            check=True,
        )
        rem_pkg = yaml.safe_load((rem_out / "packages" / "decentralight.yaml").read_text(encoding="utf-8"))
        rem_ids = {a["id"] for a in rem_pkg["automation"]}
        assert {"decentralight_remote_den_dimmer_toggle", "decentralight_remote_patio_switch_toggle"}.issubset(rem_ids), rem_ids
        print("PASS generator determinism, drift check, and Z2M/ZHA remotes schema", flush=True)

        # 2. Stage isolated disposable HA 2026.6.1 config with generated files + synthetic fixture.
        cfg = tmp / "ha_config"
        (cfg / "packages").mkdir(parents=True)
        (cfg / "www" / "decentralight").mkdir(parents=True)
        (cfg / ".storage").mkdir(parents=True)
        shutil.copyfile(gen_out / "packages" / "decentralight.yaml", cfg / "packages" / "decentralight.yaml")
        shutil.copyfile(gen_out / "decentralight_dashboard.yaml", cfg / "decentralight_dashboard.yaml")
        shutil.copyfile(card_src, cfg / "www" / "decentralight" / "decentralight-room-card.js")

        comp = cfg / "custom_components" / "test_house_fixture"
        comp.mkdir(parents=True)
        (comp / "manifest.json").write_text(json.dumps({
            "domain": "test_house_fixture",
            "name": "Synthetic House Fixture",
            "version": "1.0.0",
            "config_flow": True,
            "integration_type": "hub",
            "codeowners": [],
        }), encoding="utf-8")
        (comp / "__init__.py").write_text(FIXTURE_INIT_PY, encoding="utf-8")
        (comp / "config_flow.py").write_text(FIXTURE_FLOW_PY, encoding="utf-8")
        (comp / "light.py").write_text(FIXTURE_LIGHT_PY, encoding="utf-8")

        (cfg / "configuration.yaml").write_text(
            "homeassistant:\n"
            "  name: Synthetic Decentralight Test\n"
            "  country: US\n"
            "  latitude: 39.7392\n"
            "  longitude: -104.9903\n"
            "  elevation: 1609\n"
            "  time_zone: America/Denver\n"
            "  packages: !include_dir_named packages\n"
            "frontend:\n"
            "config:\n"
            "api:\n"
            "http:\n"
            "group:\n"
            "sun:\n"
            "test_house_fixture: {}\n"
            "lovelace:\n"
            "  dashboards:\n"
            "    decentralight-lights:\n"
            "      mode: yaml\n"
            "      title: Lights\n"
            "      icon: mdi:lightbulb-group\n"
            "      show_in_sidebar: true\n"
            "      filename: decentralight_dashboard.yaml\n",
            encoding="utf-8",
        )
        (cfg / ".storage" / "lovelace_resources").write_text(json.dumps({
            "key": "lovelace_resources",
            "version": 1,
            "minor_version": 1,
            "data": {"items": [{
                "id": "decentralight_v2_test_row",
                "url": "/local/decentralight/decentralight-room-card.js?v=2.0.0",
                "type": "module",
            }]},
        }), encoding="utf-8")

        # 3. Run real HA 2026.6.1 check_config!
        cc = subprocess.run(
            [*docker, "run", "--rm", "--pull=never", "-v", f"{cfg}:/config",
             "--entrypoint", "python3", HA_IMAGE, "-m", "homeassistant", "--script", "check_config", "-c", "/config"],
            capture_output=True, text=True,
        )
        assert cc.returncode == 0, cc.stdout + "\n" + cc.stderr
        print("PASS HA 2026.6.1 check_config on generated package + dashboard", flush=True)

        # 4. Boot live disposable HA 2026.6.1 container on loopback.
        cid = subprocess.check_output(
            [*docker, "run", "-d", "--rm", "--pull=never", "-p", "127.0.0.1::8123",
             "-v", f"{cfg}:/config", "--entrypoint", "python3", HA_IMAGE,
             "-m", "homeassistant", "--config", "/config", "--skip-pip"],
            text=True,
        ).strip()
        bulb_msgs: list[dict] = []
        strip_msgs: list[dict] = []
        ikea_msgs: list[dict] = []
        try:
            port_line = subprocess.check_output([*docker, "port", cid, "8123/tcp"], text=True).strip().splitlines()[0]
            base = "http://" + port_line
            wait_ha(base)
            auth = onboard(base)
            st, served = http_req(base, "GET", "/local/decentralight/decentralight-room-card.js?v=2.0.0")
            assert st == 200 and hashlib.sha256(served).hexdigest() == card_sha, (st, len(served))
            print("PASS live HA 2026.6.1 served card hash verified", flush=True)

            HA = "document.querySelector('home-assistant')?.hass"
            with edge_browser(tmp / "edge_profile", base, auth) as (nav, ev):
                # 4a. Home overview render
                nav("/decentralight-lights/home")
                eventually(lambda: ev(f"Boolean({HA})"), "HA frontend ready")
                eventually(lambda: ev("window.deepAll('decentralight-room-card').length === 3"), "3 overview cards")
                eventually(lambda: ev("Boolean(window.deep('decentralight-default-dashboard'))"), "default dashboard card")
                names = ev("window.deepAll('decentralight-room-card').map(c => c.config?.name)")
                assert names == ["Den", "Patio", "All lights"], names
                def check_errors(label: str) -> None:
                    errs = ev("window.__pageErrors") or []
                    ignored, fatal = [], []
                    for item in errs:
                        if item.get("kind") == "rejection" and item.get("code") == "unknown_command" and "decentralight" not in json.dumps(item).lower():
                            ignored.append(item)
                        else:
                            fatal.append(item)
                    if ignored:
                        print(f"INFO {label} minimal-HA WS unknown_command ({len(ignored)}): {ignored}", flush=True)
                    assert not fatal, f"{label} browser errors: {fatal}"
                check_errors("Home")
                print("PASS Edge mobile /decentralight-lights/home rendered (Den, Patio, All lights, 0 errors)", flush=True)

                def goto(path: str) -> None:
                    nav(path)
                    eventually(lambda: ev(f"Boolean({HA}?.connection && {HA}?.states)"), f"HA ready on {path}")
                    ev(
                        f"(async()=>{{ window.__mqtt=[]; window.__lightCmds=[]; "
                        f"await {HA}.connection.subscribeEvents(e => window.__mqtt.push(e.data), 'test_house_mqtt'); "
                        f"await {HA}.connection.subscribeEvents(e => window.__lightCmds.push(e.data), 'test_house_light_cmd'); "
                        f"return true; }})()"
                    )

                # 4b. Den detail view + wake ramp UI + 4-color generic CIE xy across ALL 4 mixed light types
                goto("/decentralight-lights/den")
                eventually(lambda: ev(f"{HA}?.states?.['light.den_philips_bulb']?.state === 'on' && {HA}?.states?.['light.den_wifi_bulb']?.state === 'on' && {HA}?.states?.['light.decentralight_den_lights']?.state === 'on'"), "synthetic lights ready")
                eventually(lambda: ev("Boolean(window.deep('[data-selection-key=\"scene:galaxy\"]'))"), "Den detail tiles")
                eventually(lambda: ev("Boolean(window.deep('[data-run-wake=\"script.decentralight_wake_den\"]'))"), "Den wake ramp")
                eventually(lambda: ev("Boolean(window.deep('[data-scene-order-edit]'))"), "Den Reorder button")
                assert ev("Boolean(window.deep('[data-selection-key=\"effect:candle\"]')) && Boolean(window.deep('[data-flame-edit=\"candle\"]'))"), "Den Hue room missing Candle/Edit"

                def mqtt_for(ieee: str) -> list[dict]:
                    rows = ev("window.__mqtt")
                    topic = f"zigbee2mqtt/{ieee}/set"
                    return [json.loads(r["payload"]) for r in rows if r["topic"] == topic]

                def light_cmds_for(eid: str) -> list[dict]:
                    rows = ev("window.__lightCmds")
                    return [r for r in rows if r["entity_id"] == eid]

                r4 = {
                    "scene_id": "xy4_probe",
                    "name": "XY4",
                    "color_temp_kelvin": 2800,
                    "colors": ["#6432ff", "#ff3c96", "#1ec8ff", "#ffb432"],
                    "xy": [[0.1811, 0.0773], [0.4215, 0.2061], [0.1803, 0.1549], [0.5501, 0.3934]],
                }
                ev(f"window.__decentralightPresentationStoreV2.selectScene(window.deep('decentralight-room-card').config, {json.dumps(r4)})")
                try:
                    eventually(lambda: (
                        len([m for m in mqtt_for("0x0000000000000001") if "color" in m]) >= 2
                        and len([m for m in mqtt_for("0x0000000000000002") if "command" in m]) >= 2
                        and len([m for m in mqtt_for("0x0000000000000003") if "color" in m]) >= 2
                        and len([c for c in light_cmds_for("light.den_wifi_bulb") if c["action"] == "turn_on" and "xy_color" in c["data"]]) >= 2
                    ), "Den 4-lamp mixed-transport XY4 frames", seconds=20.0)
                except Exception:
                    print("DIAG mqtt:", json.dumps(ev("window.__mqtt")), flush=True)
                    print("DIAG lightCmds:", json.dumps(ev("window.__lightCmds")), flush=True)
                    print("DIAG pageErrors:", json.dumps(ev("window.__pageErrors")), flush=True)
                    print("DIAG haStates:", json.dumps(ev(f"Object.fromEntries(['script.decentralight_play_den','script.decentralight_playback_control','group.decentralight_den_palette','group.decentralight_den_members','light.den_philips_bulb','light.den_gradient_strip','light.den_ikea_bulb','light.den_wifi_bulb'].map(k=>[k,{HA}?.states?.[k]]))")), flush=True)
                    raise

                p_bulb = [m for m in mqtt_for("0x0000000000000001") if "color" in m]
                p_strip = [m for m in mqtt_for("0x0000000000000002") if "command" in m]
                ikea = [m for m in mqtt_for("0x0000000000000003") if "color" in m]
                wifi = [c for c in light_cmds_for("light.den_wifi_bulb") if c["action"] == "turn_on" and "xy_color" in c["data"]]
                assert p_bulb[0]["transition"] == 0.6 and p_bulb[1]["transition"] == 3, p_bulb[:2]
                assert p_strip[0]["command"]["payload"]["data"][:4] == [114, 1, 180, 6], p_strip[0]
                assert p_strip[1]["command"]["payload"]["data"][:4] == [80, 1, 30, 0], p_strip[1]
                assert not any("command" in m for m in mqtt_for("0x0000000000000003")), "IKEA bulb must never receive Philips2 ZCL"
                assert ikea[0]["transition"] == 0.6 and ikea[1]["transition"] == 3, ikea[:2]
                assert wifi[0]["data"]["transition"] == 0.6 and wifi[1]["data"]["transition"] == 3, wifi[:2]
                bulb_msgs.extend([{**p_bulb[0], "_kind": "bulb", "_expect": "entry"}, {**p_bulb[1], "_kind": "bulb", "_expect": "steady"}])
                strip_msgs.extend([{**p_strip[0], "_kind": "strip", "_expect": "entry"}, {**p_strip[1], "_kind": "strip", "_expect": "steady30"}])
                ikea_msgs.extend([{**ikea[0], "_kind": "ikea"}, {**ikea[1], "_kind": "ikea"}])
                print("PASS Den 4-color XY across Philips Z2M bulb + Philips gradient strip + IKEA Z2M + non-MQTT Wi-Fi bulb", flush=True)

                # 4c. Dark-lamp safety + Smooth Galaxy across Z2M & non-MQTT
                ev(f"{HA}.callService('script', 'decentralight_playback_control', {{scope: 'den', scene_key: 'light.decentralight_den_composite:scene:xy4 probe', pause: true}})")
                eventually(lambda: ev(f"{HA}?.states?.['script.decentralight_play_den']?.state === 'off'"), "XY4 stopped before Galaxy")
                ev(f"{HA}.callService('test_house_fixture', 'set_light', {{entity_id: 'light.den_wifi_bulb', is_on: false}})")
                eventually(lambda: ev(f"{HA}.states['light.den_wifi_bulb']?.state === 'off'"), "wifi bulb off")
                ev("window.__mqtt=[]; window.__lightCmds=[];")
                ev("window.deep('[data-selection-key=\"scene:galaxy\"] .scene-tile').click()")
                eventually(lambda: (
                    len(mqtt_for("0x0000000000000001")) >= 2
                    and len(mqtt_for("0x0000000000000002")) >= 2
                    and len(mqtt_for("0x0000000000000003")) >= 2
                ), "Galaxy smooth frames across Z2M")
                # Dark Wi-Fi bulb must receive ZERO commands!
                assert len(light_cmds_for("light.den_wifi_bulb")) == 0, f"Dark lamp turned on! {light_cmds_for('light.den_wifi_bulb')}"
                g_bulb = mqtt_for("0x0000000000000001")
                g_strip = mqtt_for("0x0000000000000002")
                g_ikea = mqtt_for("0x0000000000000003")
                assert g_bulb[0]["command"]["cluster"] == "manuSpecificPhilips2" and g_bulb[1]["command"]["command"] == "moveToColor", g_bulb[:2]
                assert g_strip[0]["command"]["payload"]["data"][:4] == [114, 1, 180, 6] and g_strip[1]["command"]["payload"]["data"][:4] == [80, 1, 60, 0], g_strip[:2]
                assert "color" in g_ikea[0] and g_ikea[0]["transition"] == 0.6 and g_ikea[1]["transition"] == 6, g_ikea[:2]
                bulb_msgs.extend([{**g_bulb[0], "_kind": "bulb", "_expect": "entry"}, {**g_bulb[1], "_kind": "bulb", "_expect": "steady"}])
                strip_msgs.extend([{**g_strip[0], "_kind": "strip", "_expect": "entry"}, {**g_strip[1], "_kind": "strip", "_expect": "steady60"}])

                # Turn Wi-Fi bulb back ON mid-run -> joins Galaxy cleanly via HA light.turn_on xy_color!
                ev(f"{HA}.callService('test_house_fixture', 'set_light', {{entity_id: 'light.den_wifi_bulb', is_on: true}})")
                eventually(lambda: len([c for c in light_cmds_for("light.den_wifi_bulb") if c["action"] == "turn_on" and "xy_color" in c["data"]]) >= 1, "Wi-Fi late join")
                print("PASS Smooth Galaxy + dark-lamp safety + non-MQTT late join + IKEA non-Philips path", flush=True)

                # 4d. Manual override exclusion on non-MQTT Wi-Fi bulb + Room slider + Pause
                ev("window.__mqtt=[]; window.__lightCmds=[];")
                ev(f"{HA}.callService('script', 'decentralight_scene_lamp_adjust', {{lamp: 'light.den_wifi_bulb', manual_color: true, look: {{rgb_color: [40, 220, 120]}}}})")
                eventually(lambda: any((c["data"].get("rgb_color") == [40, 220, 120] or (isinstance(c["data"].get("xy_color"), list) and len(c["data"]["xy_color"]) == 2 and 0.14 <= c["data"]["xy_color"][0] <= 0.31 and 0.45 <= c["data"]["xy_color"][1] <= 0.62)) for c in light_cmds_for("light.den_wifi_bulb")), "manual RGB on Wi-Fi")
                eventually(lambda: not ev(f"({HA}.states['group.decentralight_den_palette']?.attributes?.entity_id || []).includes('light.den_wifi_bulb')"), "Wi-Fi released from palette")

                ev("window.__mqtt=[]; window.__lightCmds=[];")
                ev(f"{HA}.callService('script', 'decentralight_room_slider_brightness', {{room_group: 'light.decentralight_den_lights', levels: [{{entity_id: 'light.den_philips_bulb', brightness: 120}}, {{entity_id: 'light.den_ikea_bulb', brightness: 130}}, {{entity_id: 'light.den_wifi_bulb', brightness: 140}}]}})")
                eventually(lambda: (
                    any(m.get("brightness") == 120 and m.get("state") is None for m in mqtt_for("0x0000000000000001"))
                    and any(m.get("brightness") == 130 and m.get("state") is None for m in mqtt_for("0x0000000000000003"))
                    and any(c["data"].get("brightness") == 140 for c in light_cmds_for("light.den_wifi_bulb"))
                ), "dual-transport room slider brightness")
                ikea_msgs.append(next(m for m in mqtt_for("0x0000000000000003") if m.get("brightness") == 130))

                ev("window.deep('[data-scene-play-key=\"galaxy\"]').click()")
                eventually(lambda: ev(f"{HA}.states['script.decentralight_play_den']?.state === 'off'"), "Pause Den playback")
                print("PASS manual color release + dual-transport room slider + Pause", flush=True)

                # 4e. Patio detail view (Sunset automation UI + CT-only + dimmer-only fallback)
                goto("/decentralight-lights/patio")
                eventually(lambda: ev(f"{HA}?.states?.['light.patio_ct_bulb']?.state === 'on' && {HA}?.states?.['light.patio_dimmer']?.state === 'on'"), "Patio lights ready")
                eventually(lambda: ev("Boolean(window.deep('[data-run-script=\"script.decentralight_sunset_patio\"]'))"), "Patio sunset automation UI")
                eventually(lambda: ev("!window.deep('[data-selection-key=\"effect:candle\"]') && !window.deep('[data-selection-key=\"effect:fireplace\"]') && !window.deep('[data-flame-edit]')"), "Patio hides unsupported Candle/Fireplace/Edit")
                ev("window.__lightCmds=[];")
                ev("window.deep('[data-selection-key=\"scene:relax\"] .scene-tile').click()")
                eventually(lambda: any(c["data"].get("color_temp_kelvin") == 2700 for c in light_cmds_for("light.patio_ct_bulb")), "Patio CT fallback")
                assert len(light_cmds_for("light.patio_dimmer")) == 0, f"Dimmer should not get color cmd: {light_cmds_for('light.patio_dimmer')}"
                ev("window.deep('[data-scene-play-key=\"relax\"]').click()")
                eventually(lambda: ev(f"{HA}.states['script.decentralight_play_patio']?.state === 'off'"), "Pause Patio playback")
                check_errors("Final")
                print("PASS Edge mobile /decentralight-lights/patio (Sunset UI + CT fallback + dimmer safety + 0 errors)", flush=True)
        except Exception:
            logs = subprocess.run([*docker, "logs", "--tail", "80", cid], capture_output=True, text=True, check=False)
            print("DIAG HA_LOGS:\n" + (logs.stdout + logs.stderr)[-4000:], flush=True)
            raise
        finally:
            subprocess.run([*docker, "rm", "-f", cid], capture_output=True, check=False)
        ha_log = cfg / "home-assistant.log"
        if ha_log.exists():
            bad_logs = [ln for ln in ha_log.read_text(encoding="utf-8", errors="replace").splitlines()
                        if re.search(r"\b(ERROR|CRITICAL)\b", ln) and re.search(r"decentralight|template|script|automation", ln, re.I)]
            assert not bad_logs, f"HA log errors in main synthetic run:\n" + "\n".join(bad_logs[:20])
        print("PASS main HA 2026.6.1 home-assistant.log has 0 decentralight/script/template/automation errors", flush=True)

        # 5. Pinned Zigbee2MQTT 2.11 ZCL wire verification on captured messages!
        cap_file = tmp / "z2m_capture.json"
        cap_file.write_text(json.dumps({"bulbMessages": bulb_msgs, "stripMessages": strip_msgs, "ikeaMessages": ikea_msgs}), encoding="utf-8")
        wire = subprocess.run(
            [*docker, "run", "--rm", "--pull=never", "-w", "/app",
             "-v", f"{EXPORT_ROOT / 'tests' / 'z2m_wire_check.cjs'}:/app/wire.cjs:ro",
             "-v", f"{cap_file}:/capture.json:ro",
             "--entrypoint", "node", Z2M_IMAGE, "/app/wire.cjs"],
            capture_output=True, text=True,
        )
        assert wire.returncode == 0, wire.stdout + "\n" + wire.stderr
        print("PASS Z2M 2.11 wire check:", wire.stdout.strip(), flush=True)


        # 6. Regression: quoted room names, colon dashboard title, id:home collision, DEFAULT_EFFECTS scrub
        q_cfg = tmp / "quoted_house.yaml"
        q_cfg.write_text(
            'dashboard:\n  path: my-house-lights\n  title: "My: House & Lights"\n'
            'rooms:\n  - id: moms_office\n    name: \'Mom\'\'s "Warm" Office & Den\'\n'
            '    lights:\n      - light.office_lamp\n    wake_schedule:\n      enabled: true\n'
            '    sunset_schedule:\n      enabled: true\n',
            encoding="utf-8",
        )
        q_out = tmp / "quoted_out"
        subprocess.run([sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(q_cfg), "--out", str(q_out)], check=True)
        class _HALoader(yaml.SafeLoader): pass
        _HALoader.add_constructor("!include_dir_named", lambda ld, nd: ld.construct_scalar(nd))
        for _fn in ("packages/decentralight.yaml", "decentralight_dashboard.yaml", "configuration_snippet.yaml"):
            parsed = yaml.load((q_out / _fn).read_text(encoding="utf-8"), Loader=_HALoader)
            if _fn == "decentralight_dashboard.yaml":
                for _v in parsed["views"]:
                    for _c in _v.get("cards", []):
                        assert "colorloop" not in (_c.get("effect_presets") or []), "Blocked colorloop in default effects"
        q_ha = tmp / "quoted_ha"
        (q_ha / "packages").mkdir(parents=True)
        shutil.copyfile(q_out / "packages" / "decentralight.yaml", q_ha / "packages" / "decentralight.yaml")
        shutil.copyfile(q_out / "decentralight_dashboard.yaml", q_ha / "decentralight_dashboard.yaml")
        (q_ha / "packages" / "existing_house.yaml").write_text("timer:\n  bedtime_sleep:\n    duration: \"00:30:00\"\n", encoding="utf-8")
        (q_ha / "existing_dash.yaml").write_text("title: Existing\nviews:\n  - title: Main\n    cards: []\n", encoding="utf-8")
        (q_ha / "configuration.yaml").write_text(
            "homeassistant:\n  name: Existing Home\n  time_zone: America/Denver\n  packages: !include_dir_named packages\nfrontend:\nconfig:\napi:\nhttp:\ngroup:\nsun:\n"
            "lovelace:\n  dashboards:\n    existing-home:\n      mode: yaml\n      title: Existing\n      filename: existing_dash.yaml\n"
            "    my-house-lights:\n      mode: yaml\n      title: \"My: House & Lights\"\n      filename: decentralight_dashboard.yaml\n",
            encoding="utf-8",
        )
        q_cc = subprocess.run([*docker, "run", "--rm", "--pull=never", "-v", f"{q_ha}:/config", "--entrypoint", "python3", HA_IMAGE, "-m", "homeassistant", "--script", "check_config", "-c", "/config"], capture_output=True, text=True)
        assert q_cc.returncode == 0, q_cc.stdout + "\n" + q_cc.stderr

        hc_cfg = tmp / "home_col.yaml"
        hc_cfg.write_text("rooms:\n  - id: home\n    name: Home Room\n    lights:\n      - light.home_lamp\n", encoding="utf-8")
        hc_res = subprocess.run([sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(hc_cfg), "--out", str(tmp / "hc_out")], capture_output=True, text=True)
        assert hc_res.returncode != 0 and "home" in (hc_res.stdout + hc_res.stderr).lower(), "Reserved home path not rejected"
        print("PASS regressions: quoted names + colon title check_config, id:home rejection, zero blocked default effects", flush=True)

        # 7. Regression: pure non-MQTT HA 2026.6.1 boot + CT/dimmer wake clamping + 0 HA log errors
        nm_cfg = tmp / "nomqtt_house.yaml"
        nm_cfg.write_text(
            "dashboard:\n  path: pure-lights\n  title: Pure Lights\nrooms:\n"
            "  - id: den\n    name: Den\n    lights:\n      - light.den_rgb\n      - light.den_ct_2700\n      - light.den_dimmer\n      - light.den_offline\n      - light.den_onoff\n"
            "    wake_schedule:\n      enabled: true\n",
            encoding="utf-8",
        )
        nm_out = tmp / "nomqtt_out"
        subprocess.run([sys.executable, "-B", str(EXPORT_ROOT / "tools" / "generate_house.py"), "--config", str(nm_cfg), "--out", str(nm_out)], check=True)
        nm_ha = tmp / "nomqtt_ha"
        (nm_ha / "packages").mkdir(parents=True)
        shutil.copyfile(nm_out / "packages" / "decentralight.yaml", nm_ha / "packages" / "decentralight.yaml")
        shutil.copyfile(nm_out / "decentralight_dashboard.yaml", nm_ha / "decentralight_dashboard.yaml")
        nm_comp = nm_ha / "custom_components" / "pure_house_fixture"
        nm_comp.mkdir(parents=True)
        (nm_comp / "manifest.json").write_text(json.dumps({"domain": "pure_house_fixture", "name": "Pure", "version": "1.0.0", "config_flow": True, "integration_type": "hub", "codeowners": []}), encoding="utf-8")
        (nm_comp / "__init__.py").write_text(
            "from homeassistant.core import HomeAssistant\nDOMAIN='pure_house_fixture'\n"
            "async def async_setup(hass,cfg):\n hass.async_create_task(hass.config_entries.flow.async_init(DOMAIN,context={'source':'import'},data={}))\n return True\n"
            "async def async_setup_entry(hass,e):\n await hass.config_entries.async_forward_entry_setups(e,['light'])\n return True\n", encoding="utf-8")
        (nm_comp / "config_flow.py").write_text(
            "from homeassistant.config_entries import ConfigFlow\nclass F(ConfigFlow,domain='pure_house_fixture'):\n VERSION=1\n async def async_step_import(self,user_input=None):\n  return self.async_abort(reason='already_configured') if self._async_current_entries() else self.async_create_entry(title='Pure',data={})\n", encoding="utf-8")
        (nm_comp / "light.py").write_text(
            "from homeassistant.components.light import ATTR_BRIGHTNESS,ATTR_COLOR_TEMP_KELVIN,ATTR_XY_COLOR,ColorMode,LightEntity,LightEntityFeature\n"
            "from homeassistant.helpers.device_registry import DeviceInfo\nDOMAIN='pure_house_fixture'\n"
            "SPECS=[('den_rgb',{ColorMode.XY,ColorMode.COLOR_TEMP},ColorMode.XY,True,True,2000,6500),('den_ct_2700',{ColorMode.COLOR_TEMP},ColorMode.COLOR_TEMP,False,True,2700,6500),('den_dimmer',{ColorMode.BRIGHTNESS},ColorMode.BRIGHTNESS,False,True,2000,6500),('den_offline',{ColorMode.XY},ColorMode.XY,False,False,2000,6500),('den_onoff',{ColorMode.ONOFF},ColorMode.ONOFF,True,True,2000,6500)]\n"
            "class PL(LightEntity):\n _attr_should_poll=False\n"
            " def __init__(self,s,ms,dm,on,av,mn,mx):\n  self.entity_id=f'light.{s}'; self._attr_unique_id=s; self._attr_name=s; self._attr_is_on=on; self._attr_available=av; self._attr_supported_color_modes=set(ms); self._attr_color_mode=dm; self._attr_min_color_temp_kelvin=mn; self._attr_max_color_temp_kelvin=mx; self._attr_brightness=180 if (on and ColorMode.ONOFF not in ms) else None; self._attr_xy_color=(0.3127,0.329) if (on and ColorMode.XY in ms) else None; self._attr_color_temp_kelvin=3200 if (on and ColorMode.COLOR_TEMP in ms) else None; self._attr_supported_features=LightEntityFeature.TRANSITION; self._attr_device_info=DeviceInfo(identifiers={(DOMAIN,s)},name=s,manufacturer='Generic',model=s)\n"
            " async def async_turn_on(self,**kw):\n  if not self._attr_available: return\n  self._attr_is_on=True\n  if ATTR_BRIGHTNESS in kw and kw[ATTR_BRIGHTNESS] is not None: self._attr_brightness=int(kw[ATTR_BRIGHTNESS])\n  elif self._attr_brightness is None: self._attr_brightness=180\n  if ATTR_XY_COLOR in kw: self._attr_xy_color=tuple(kw[ATTR_XY_COLOR]); self._attr_color_mode=ColorMode.XY\n  if ATTR_COLOR_TEMP_KELVIN in kw:\n   k=int(kw[ATTR_COLOR_TEMP_KELVIN])\n   assert ColorMode.COLOR_TEMP in self._attr_supported_color_modes, f'CT sent to non-CT {self.entity_id}'\n   assert self._attr_min_color_temp_kelvin <= k <= self._attr_max_color_temp_kelvin, f'Out of range kelvin {k} on {self.entity_id}'\n   self._attr_color_temp_kelvin=k; self._attr_color_mode=ColorMode.COLOR_TEMP\n  self.async_write_ha_state()\n"
            " async def async_turn_off(self,**kw): self._attr_is_on=False; self.async_write_ha_state()\n"
            "async def async_setup_entry(hass,e,add): add([PL(*s) for s in SPECS])\n", encoding="utf-8")
        (nm_ha / "configuration.yaml").write_text(
            "homeassistant:\n  packages: !include_dir_named packages\nfrontend:\nconfig:\napi:\nhttp:\ngroup:\nsun:\npure_house_fixture: {}\n"
            "lovelace:\n  dashboards:\n    pure-lights:\n      mode: yaml\n      title: Pure Lights\n      filename: decentralight_dashboard.yaml\n", encoding="utf-8")
        nm_cid = subprocess.check_output([*docker, "run", "-d", "--rm", "--pull=never", "-p", "127.0.0.1::8123", "-v", f"{nm_ha}:/config", "--entrypoint", "python3", HA_IMAGE, "-m", "homeassistant", "--config", "/config", "--skip-pip"], text=True).strip()
        try:
            nm_base = "http://" + subprocess.check_output([*docker, "port", nm_cid, "8123/tcp"], text=True).strip().splitlines()[0]
            wait_ha(nm_base)
            nm_auth = onboard(nm_base)
            tok = nm_auth["access_token"]
            def _ha_api(meth, ep, body=None):
                st, raw_b = http_req(nm_base, meth, ep, token=tok, data=body)
                return st, json.loads(raw_b.decode("utf-8") or "null")
            eventually(lambda: _ha_api("GET", "/api/states/light.den_rgb")[0] == 200, "pure non-MQTT lights ready")
            _, svcs = _ha_api("GET", "/api/services")
            assert not any(s.get("domain") == "mqtt" for s in svcs), "mqtt unexpectedly registered"
            eventually(lambda: _ha_api("GET", "/api/states/light.decentralight_den_composite")[1].get("state") == "on", "composite on with offline+dimmer")
            st_w, _ = _ha_api("POST", "/api/services/script/turn_on", {"entity_id": "script.decentralight_wake_den"})
            assert st_w == 200, st_w
            eventually(lambda: _ha_api("GET", "/api/states/light.den_ct_2700")[1].get("state") == "on" and _ha_api("GET", "/api/states/light.den_dimmer")[1].get("state") == "on", "wake turned on CT+dimmer")
            ct_st = _ha_api("GET", "/api/states/light.den_ct_2700")[1]
            dm_st = _ha_api("GET", "/api/states/light.den_dimmer")[1]
            off_st = _ha_api("GET", "/api/states/light.den_offline")[1]
            assert ct_st["attributes"].get("color_temp_kelvin") == 2700, ct_st
            assert dm_st["attributes"].get("color_temp_kelvin") is None and 1 <= (dm_st["attributes"].get("brightness") or 0) <= 15, dm_st
            assert off_st["state"] == "unavailable", off_st
            _ha_api("POST", "/api/services/script/turn_off", {"entity_id": "script.decentralight_wake_den"})
        finally:
            subprocess.run([*docker, "rm", "-f", nm_cid], capture_output=True, check=False)
        nm_log = (nm_ha / "home-assistant.log").read_text(encoding="utf-8", errors="replace").splitlines()
        nm_bad = [ln for ln in nm_log if re.search(r"\b(ERROR|CRITICAL)\b", ln) and re.search(r"decentralight|template|script|automation|pure_house", ln, re.I)]
        assert not nm_bad, "Pure non-MQTT HA log errors:\n" + "\n".join(nm_bad[:20])
        print("PASS pure non-MQTT HA 2026.6.1 boot + CT-2700/dimmer wake clamping + 0 HA log errors", flush=True)

    print("ALL DECENTRALIGHT V2.0 SYNTHETIC HOUSE GATES PASSED", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
