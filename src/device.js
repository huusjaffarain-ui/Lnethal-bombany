export function detectDevice(
  navigatorObject = globalThis.navigator,
  mediaQuery = globalThis.matchMedia
) {
  if (typeof navigatorObject?.userAgentData?.mobile === 'boolean') {
    return navigatorObject.userAgentData.mobile ? 'mobile' : 'desktop';
  }

  const hasTouch = navigatorObject?.maxTouchPoints > 0 || 'ontouchstart' in globalThis;
  const hasCoarsePointer = typeof mediaQuery !== 'function'
    || mediaQuery('(pointer: coarse)').matches;
  return hasTouch && hasCoarsePointer ? 'mobile' : 'desktop';
}
