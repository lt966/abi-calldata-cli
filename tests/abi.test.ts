import test from "node:test";
import assert from "node:assert/strict";
import { AbiError, encodeCalldata, encodeParameters, isDynamic, parseType } from "../src/abi.ts";

test("parses nested array types", () => {
  const type = parseType("uint256[2][]");
  assert.equal(type.kind, "array");
  assert.equal(isDynamic(type), true);
});

test("encodes a transfer call", () => {
  const calldata = encodeCalldata("0xa9059cbb", ["address", "uint256"], [
    "0x000000000000000000000000000000000000dEaD",
    "100",
  ]);
  assert.equal(calldata.slice(0, 10), "0xa9059cbb");
  assert.equal(calldata.slice(10, 74), "0".repeat(24) + "000000000000000000000000000000000000dead");
  assert.equal(calldata.slice(74), "0".repeat(62) + "64");
});

test("sign extends negative integers", () => {
  assert.equal(encodeParameters(["int256"], ["-1"]), "f".repeat(64));
  assert.equal(encodeParameters(["int8"], ["-128"]), "f".repeat(62) + "80");
});

test("encodes strings with an offset", () => {
  const encoded = encodeParameters(["uint256", "string"], ["7", "hi"]);
  assert.equal(encoded.length, 64 * 4);
  assert.equal(encoded.slice(64, 128), "0".repeat(62) + "40");
  assert.equal(encoded.slice(128, 192), "0".repeat(63) + "2");
  assert.equal(encoded.slice(192), "6869" + "0".repeat(60));
});

test("encodes dynamic arrays", () => {
  const encoded = encodeParameters(["uint256[]"], ["[1,2]"]);
  assert.equal(encoded.length, 64 * 4);
  assert.equal(encoded.slice(0, 64), "0".repeat(62) + "20");
  assert.equal(encoded.slice(192), "0".repeat(63) + "2");
});

test("rejects out of range values", () => {
  assert.throws(() => encodeParameters(["uint8"], ["256"]), AbiError);
  assert.throws(() => encodeParameters(["address"], ["0x1234"]), AbiError);
});
