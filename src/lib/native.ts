export const isNative = import.meta.env.MODE === 'native';
/** the installed desktop app (Windows or macOS), not Android */
export const isNativeDesktop = isNative && !/Android/i.test(navigator.userAgent);
export const isNativeMac = isNativeDesktop && /Macintosh/i.test(navigator.userAgent);
