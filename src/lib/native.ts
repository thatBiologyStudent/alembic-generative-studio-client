export const isNative = import.meta.env.MODE === 'native';
/** the installed Windows (desktop) app, not Android */
export const isNativeDesktop = isNative && !/Android/i.test(navigator.userAgent);
