export type AbiType =
  | { kind: "uint"; bits: number }
  | { kind: "int"; bits: number }
  | { kind: "address" }
  | { kind: "bool" }
  | { kind: "fixedBytes"; size: number }
  | { kind: "bytes" }
  | { kind: "string" }
  | { kind: "array"; child: AbiType; length: number | null };

export class AbiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AbiError";
  }
}

const HEX = /^[0-9a-fA-F]*$/;

export function stripHex(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) return trimmed.slice(2);
  return trimmed;
}

function padLeft(hex: string): string {
  if (hex.length > 64) throw new AbiError(`word overflow: ${hex.length} hex chars`);
  return hex.padStart(64, "0");
}

function padRight(hex: string): string {
  if (hex.length === 0) return "0".repeat(64);
  const rem = hex.length % 64;
  return rem === 0 ? hex : hex + "0".repeat(64 - rem);
}

function toBigInt(value: string): bigint {
  const text = value.trim();
  if (text === "") throw new AbiError("empty integer value");
  if (text.startsWith("-")) return -toBigInt(text.slice(1));
  if (/^0x/i.test(text)) return BigInt(text);
  if (!/^[0-9]+$/.test(text)) throw new AbiError(`not an integer: ${value}`);
  return BigInt(text);
}

function bitsOf(raw: string, text: string): number {
  const bits = raw === "" ? 256 : Number(raw);
  if (bits < 8 || bits > 256 || bits % 8 !== 0) throw new AbiError(`bad integer width: ${text}`);
  return bits;
}

export function parseType(text: string): AbiType {
  const t = text.trim();
  if (t.endsWith("]")) {
    const open = t.lastIndexOf("[");
    if (open <= 0) throw new AbiError(`malformed array type: ${text}`);
    const child = parseType(t.slice(0, open));
    const size = t.slice(open + 1, -1);
    if (size === "") return { kind: "array", child, length: null };
    const n = Number(size);
    if (!Number.isInteger(n) || n <= 0) throw new AbiError(`bad array length: ${text}`);
    return { kind: "array", child, length: n };
  }
  if (t === "address") return { kind: "address" };
  if (t === "bool") return { kind: "bool" };
  if (t === "string") return { kind: "string" };
  if (t === "bytes") return { kind: "bytes" };
  const fixed = /^bytes([0-9]{1,2})$/.exec(t);
  if (fixed !== null) {
    const size = Number(fixed[1]);
    if (size < 1 || size > 32) throw new AbiError(`bytes size out of range: ${text}`);
    return { kind: "fixedBytes", size };
  }
  const unsigned = /^uint([0-9]{0,3})$/.exec(t);
  if (unsigned !== null) return { kind: "uint", bits: bitsOf(unsigned[1], text) };
  const signed = /^int([0-9]{0,3})$/.exec(t);
  if (signed !== null) return { kind: "int", bits: bitsOf(signed[1], text) };
  throw new AbiError(`unsupported type: ${text}`);
}

export function isDynamic(type: AbiType): boolean {
  if (type.kind === "bytes" || type.kind === "string") return true;
  if (type.kind === "array") return type.length === null || isDynamic(type.child);
  return false;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") return String(value);
  throw new AbiError(`expected a scalar value, got ${typeof value}`);
}

function asBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  const text = asString(value).trim().toLowerCase();
  if (text === "true" || text === "1") return true;
  if (text === "false" || text === "0") return false;
  throw new AbiError(`not a boolean: ${text}`);
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
  }
  throw new AbiError("expected an array value");
}

function repeat(type: AbiType, count: number): AbiType[] {
  return Array.from({ length: count }, () => type);
}

function encodeStatic(type: AbiType, value: unknown): string {
  switch (type.kind) {
    case "uint": {
      const v = toBigInt(asString(value));
      if (v < 0n || v >= 1n << BigInt(type.bits)) {
        throw new AbiError(`uint${type.bits} out of range: ${asString(value)}`);
      }
      return padLeft(v.toString(16));
    }
    case "int": {
      const v = toBigInt(asString(value));
      const limit = 1n << BigInt(type.bits - 1);
      if (v < -limit || v >= limit) throw new AbiError(`int${type.bits} out of range: ${asString(value)}`);
      return padLeft((v < 0n ? (1n << 256n) + v : v).toString(16));
    }
    case "address": {
      const hex = stripHex(asString(value)).toLowerCase();
      if (!/^[0-9a-f]{40}$/.test(hex)) throw new AbiError(`bad address: ${asString(value)}`);
      return padLeft(hex);
    }
    case "bool":
      return padLeft(asBool(value) ? "1" : "0");
    case "fixedBytes": {
      const hex = stripHex(asString(value)).toLowerCase();
      if (!HEX.test(hex)) throw new AbiError(`bytes${type.size} expects hex input`);
      if (hex.length > type.size * 2) throw new AbiError(`bytes${type.size} value is too long`);
      return padRight(hex);
    }
    case "array": {
      const items = asArray(value);
      if (type.length !== null && items.length !== type.length) {
        throw new AbiError(`expected ${type.length} items, got ${items.length}`);
      }
      return items.map((item) => encodeStatic(type.child, item)).join("");
    }
    default:
      throw new AbiError(`cannot encode ${type.kind} as a static word`);
  }
}

function encodeBytes(hex: string): string {
  if (!HEX.test(hex) || hex.length % 2 !== 0) throw new AbiError("bytes value must be even length hex");
  return padLeft((hex.length / 2).toString(16)) + padRight(hex);
}

function encodeValue(type: AbiType, value: unknown): string {
  if (type.kind === "bytes") return encodeBytes(stripHex(asString(value)).toLowerCase());
  if (type.kind === "string") return encodeBytes(Buffer.from(asString(value), "utf8").toString("hex"));
  if (type.kind === "array") {
    const items = asArray(value);
    if (type.length !== null && items.length !== type.length) {
      throw new AbiError(`expected ${type.length} items, got ${items.length}`);
    }
    const body = encodeSequence(repeat(type.child, items.length), items);
    return type.length === null ? padLeft(items.length.toString(16)) + body : body;
  }
  return encodeStatic(type, value);
}

export function encodeSequence(types: AbiType[], values: unknown[]): string {
  if (types.length !== values.length) {
    throw new AbiError(`expected ${types.length} values, got ${values.length}`);
  }
  const heads: string[] = [];
  const tails: string[] = [];
  const headBytes = types.length * 32;
  let tailBytes = 0;
  for (let i = 0; i < types.length; i += 1) {
    const encoded = encodeValue(types[i], values[i]);
    if (isDynamic(types[i])) {
      heads.push(padLeft((headBytes + tailBytes).toString(16)));
      tails.push(encoded);
      tailBytes += encoded.length / 2;
    } else {
      heads.push(encoded);
    }
  }
  return heads.join("") + tails.join("");
}

export function encodeParameters(types: string[], values: unknown[]): string {
  return encodeSequence(types.map(parseType), values);
}

export function encodeCalldata(selector: string, types: string[], values: unknown[]): string {
  const hex = stripHex(selector).toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(hex)) throw new AbiError(`selector must be four bytes: ${selector}`);
  return "0x" + hex + encodeParameters(types, values);
}
