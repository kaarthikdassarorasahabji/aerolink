// Client-side polyfills loaded before the app to ensure Node globals exist for some browser bundles
import process from "process";
import { Buffer } from "buffer";

// Ensure process exists early
// @ts-ignore
if (!(globalThis as any).process) (globalThis as any).process = process;
// Ensure Buffer exists early
// @ts-ignore
if (!(globalThis as any).Buffer) (globalThis as any).Buffer = Buffer;
// Ensure global alias
// @ts-ignore
if (!(globalThis as any).global) (globalThis as any).global = globalThis;

export {};
