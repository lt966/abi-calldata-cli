import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findFunction, loadAbi, parseArgs, run, splitArgs, UsageError } from "../src/cli.ts";

const ABI_TEXT = JSON.stringify([
  {
    type: "function",
    name: "transfer",
    selector: "0xa9059cbb",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
  },
  { type: "event", name: "Transfer", inputs: [] },
]);

test("splits arguments at bracket depth zero", () => {
  assert.deepEqual(splitArgs("0xabc,100"), ["0xabc", "100"]);
  assert.deepEqual(splitArgs("[1,2],[3]"), ["[1,2]", "[3]"]);
});

test("parses positionals and flags", () => {
  const options = parseArgs(["erc20.json", "transfer", "--args", "0xabc,100", "--json"]);
  assert.equal(options.fnName, "transfer");
  assert.deepEqual(options.args, ["0xabc", "100"]);
  assert.equal(options.json, true);
});

test("rejects unknown flags", () => {
  assert.throws(() => parseArgs(["--nope", "erc20.json", "transfer"]), UsageError);
});

test("loads function entries only", () => {
  const abi = loadAbi(ABI_TEXT);
  assert.equal(abi.length, 1);
  assert.equal(findFunction(abi, "transfer").selector, "0xa9059cbb");
  assert.throws(() => findFunction(abi, "mint"), /function not found/);
});

test("encodes against a file on disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "abienc-"));
  try {
    const file = join(dir, "erc20.json");
    writeFileSync(file, ABI_TEXT, "utf8");
    const result = run({
      abiPath: file,
      fnName: "transfer",
      args: ["0x000000000000000000000000000000000000dEaD", "100"],
      selector: undefined,
      json: false,
    });
    assert.equal(result.signature, "transfer(address,uint256)");
    assert.equal(result.selector, "0xa9059cbb");
    assert.equal(result.calldata.slice(0, 10), "0xa9059cbb");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
