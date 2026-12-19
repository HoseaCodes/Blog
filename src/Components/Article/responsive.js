// Shared breakpoints for the admin article editor (/admin/blog/new, /edit/:id).
//
// Built on the design-token breakpoints, but with width-based queries:
// `mediaQueries` in designTokens uses max-device-width, which is deprecated and
// ignores the actual viewport (split view, rotated phone, resized window).
import { breakpoints } from '../../Constants/designTokens';

const px = (value) => parseInt(value, 10);

export const PHONE_MAX = px(breakpoints.tablet); // 768
export const COMPACT_MAX = px(breakpoints.desktop); // 1024

export const media = {
  // Phones and small tablets in portrait.
  phone: `@media (max-width: ${PHONE_MAX}px)`,
  // Anything too narrow for the editor + 350px side panel.
  compact: `@media (max-width: ${COMPACT_MAX}px)`,
  // Devices with a real pointer: keep hover effects off touch screens, where
  // they "stick" after a tap.
  hover: '@media (hover: hover) and (pointer: fine)',
  // Touch devices: controls revealed on hover must be visible by default.
  touch: '@media (hover: none)',
};

export const isPhoneWidth = (width) => width !== undefined && width <= PHONE_MAX;
export const isCompactWidth = (width) => width !== undefined && width <= COMPACT_MAX;
