const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const converters = require("zigbee-herdsman-converters");
const { Zcl } = require("zigbee-herdsman");
const root = path.dirname(require.resolve("zigbee-herdsman-converters"));
const philips = require(path.join(root, "lib/philips.js"));
const zhRoot = path.dirname(require.resolve("zigbee-herdsman"));
const EMod = require(path.join(zhRoot, "controller/model/endpoint.js"));
const Endpoint = EMod.default || EMod.Endpoint || EMod;
const { definitions } = require(path.join(root, "devices/philips.js"));
const ikeaMod = require(path.join(root, "devices/ikea.js"));
const ikeaDefs = ikeaMod.definitions || ikeaMod;
const NON_PHILIPS = ["LED1924G9"];

converters.setLogger({ debug() {}, info() {}, warning: console.warn, error: console.error });

const BULBS = ["9290024687", "929002471601", "9290022268", "929001953101"];
const STRIPS = ["929002994901", "929002422702", "929002422801"];

class FakeEndpoint {
  constructor(dev) { this.dev = dev; this.ID = 11; this.cmds = []; }
  getDevice() { return this.dev; }
  getClusterAttributeValue(c, a) {
    if (c !== "lightingColorCtrl") return undefined;
    if (a === "colorTempPhysicalMin") return 153;
    if (a === "colorTempPhysicalMax") return 500;
    if (a === "colorCapabilities") return 0x1f;
    return undefined;
  }
  supportsInputCluster() { return true; }
  async command(cluster, command, payload) { this.cmds.push({ cluster, command, payload }); }
  async read() { return {}; }
}

async function checkModel(modelId, msgs) {
  const def = definitions.find((d) => d.model === modelId || d.model.startsWith(modelId));
  assert.ok(def, `Missing Z2M definition for ${modelId}`);
  const dev = { ieeeAddr: "0x0000000000000001", modelID: def.zigbeeModel[0], manufacturerID: 4107, endpoints: [] };
  const clusters = {};
  dev.addCustomCluster = (n, c) => { clusters[n] = c; };
  for (const cfg of philips.m.addManuSpecificPhilips2Cluster().configure) await cfg(dev);
  const ep = new FakeEndpoint(dev);
  dev.endpoints.push(ep);
  dev.getEndpoint = () => ep;
  const mapped = await converters.findByDevice(dev);
  let count = 0;
  const exposes = typeof mapped.exposes === "function" ? mapped.exposes(dev, {}) : (mapped.exposes || []);
  const supportsColor = exposes.some((e) => e.type === "light" && (e.features || []).some((f) => f.name === "color_xy" || f.name === "color_hs"));
  for (const m of msgs) {
    if (m.color && !supportsColor) continue;
    ep.cmds = [];
    const key = m.command ? "command" : "color";
    const conv = mapped.toZigbee.find((c) => c.key?.includes(key) && c.convertSet);
    assert.ok(conv, `No converter for ${key}`);
    const cleanMsg = Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith("_")));
    await conv.convertSet(ep, key, m[key], {
      message: cleanMsg, options: {}, state: { state: "ON", brightness: 180 }, mapped, device: dev, publish() {},
    });
    const sent = ep.cmds[0];
    assert.ok(sent, `Converter emitted no command for ${JSON.stringify(m)}`);
    if (m.command && sent.cluster === "manuSpecificPhilips2") {
      const data = Buffer.from(sent.payload.data);
      const dec = philips.DecodeManuSpecificPhilips2(data);
      assert.equal(dec.onOff, undefined, "Power bit must stay unset");
      if (m._kind === "strip") {
        assert.equal(dec.fadeSpeed, m._expect === "entry" ? 6 : m._expect === "steady30" ? 30 : 60);
        assert.equal(dec.gradientColors?.style, 0);
        assert.equal(dec.gradientColors?.colors?.length, 3);
        assert.deepEqual(dec.gradientParams, { scale: 3, offset: 0 });
      }
      const frame = Zcl.Frame.create(
        Zcl.FrameType.SPECIFIC, Zcl.Direction.CLIENT_TO_SERVER, true,
        clusters[sent.cluster].manufacturerCode, 1, sent.command, sent.cluster, sent.payload, clusters,
      );
      assert.deepEqual([...frame.toBuffer().subarray(frame.header.length)], [...data]);
    } else if (m.command && sent.command === "moveToColor") {
      assert.equal(sent.payload.transtime, 60);
    } else if (m.color) {
      assert.equal(sent.cluster, "lightingColorCtrl");
      assert.ok([6, 30, 42, 60].includes(sent.payload.transtime), `Unexpected transtime ${sent.payload.transtime}`);
    }
    count += 1;
  }
  return count;
}

(async () => {
  const cap = JSON.parse(fs.readFileSync("/capture.json", "utf8"));
  let total = 0;
  for (const m of BULBS) total += await checkModel(m, cap.bulbMessages);
  for (const m of STRIPS) total += await checkModel(m, cap.stripMessages);
  for (const m of NON_PHILIPS) {
    const def = ikeaDefs.find((d) => d.model === m); assert.ok(def, `Missing ${m}`);
    const dev = { ieeeAddr: "0x0000000000000003", modelID: def.zigbeeModel[0], manufacturerID: 0, endpoints: [] };
    const ep = Object.create(Endpoint.prototype);
    Object.assign(ep, { ID: 1, cmds: [], getDevice: () => dev, getClusterAttributeValue: () => undefined,
      supportsInputCluster: () => true, command: async (cluster, command, payload) => ep.cmds.push({ cluster, command, payload }), read: async () => ({}) });
    dev.endpoints.push(ep); dev.getEndpoint = () => ep;
    const mapped = await converters.findByDevice(dev);
    for (const msg of (cap.ikeaMessages || [])) {
      assert.equal(msg.command, undefined, "Non-Philips bulb must never get Philips2 command");
      ep.cmds = []; const key = msg.color ? "color" : "brightness";
      const conv = mapped.toZigbee.find((c) => c.key?.includes(key) && c.convertSet); assert.ok(conv);
      const clean = Object.fromEntries(Object.entries(msg).filter(([k]) => !k.startsWith("_")));
      await conv.convertSet(ep, key, msg[key], { message: clean, options: {}, state: { state: "ON", brightness: 180 }, mapped, device: dev, publish() {} });
      assert.ok(ep.cmds.length > 0, `No cmd for ${JSON.stringify(msg)}`);
      assert.ok(!ep.cmds.some((c) => c.cluster === "manuSpecificPhilips2"), "Non-Philips bulb emitted Philips2 ZCL");
      if (msg.color) {
        const cc = ep.cmds.find((c) => c.cluster === "lightingColorCtrl");
        assert.ok(cc, `Missing lightingColorCtrl for ${JSON.stringify(msg)} -> ${JSON.stringify(ep.cmds)}`);
        assert.ok([6, 30, 42, 60].includes(cc.payload.transtime), `Unexpected transtime ${cc.payload.transtime}`);
      } else {
        const lc = ep.cmds.find((c) => c.cluster === "genLevelCtrl" && c.command === "moveToLevel");
        assert.ok(lc, `Expected power-safe moveToLevel for ${JSON.stringify(msg)} -> ${JSON.stringify(ep.cmds)}`);
        assert.ok(!ep.cmds.some((c) => c.command === "moveToLevelWithOnOff"), `Unexpected power-on moveToLevelWithOnOff: ${JSON.stringify(ep.cmds)}`);
      }
      total += 1;
    }
  }
  console.log(JSON.stringify({ ok: true, total, models: BULBS.length + STRIPS.length + NON_PHILIPS.length }));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
