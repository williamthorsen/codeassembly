/** `./vite` entry: the Vite plugin that serves conversions on the dev server, and the defaults that it applies. */
export {
  CONVERSION_AGENT_META_NAME,
  DEFAULT_CONVERSION_TIMEOUT_MS,
  DEFAULT_CONVERSIONS_PATH,
} from '../conversion-protocol/conversion-agent.ts';
export {
  type ConversionAgent,
  type ConversionPluginOptions,
  createConversionPlugin,
} from './create-conversion-plugin.ts';
