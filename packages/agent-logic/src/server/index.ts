/**
 * `./server` entry: the conversion handler, its stores, the guards that confine it to local requests, and the types of
 * the conversion protocol.
 */
export type {
  ConversionResult,
  ConversionState,
  EndedConversionState,
  StartConversionRequest,
} from '../conversion-protocol/conversion-schemas.ts';
export type { ConversionStore } from './conversion-store.ts';
export { type ConversionHandlerOptions, createConversionHandler } from './create-conversion-handler.ts';
export { createMemoryConversionStore, type MemoryConversionStoreOptions } from './create-memory-conversion-store.ts';
export { isLocalRequest, isLoopbackAddress } from './local-request.ts';
