/** The app's --ease-in-out, cubic-bezier(0.65, 0, 0.35, 1): starts and ends gently. */
export const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
