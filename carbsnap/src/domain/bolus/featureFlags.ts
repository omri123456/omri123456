/**
 * Whether the app works out an insulin dose. Off unless a build asks for it with EXPO_PUBLIC_DOSE_CALCULATION=pilot.
 *
 * Off (the public build): an adult types the amount, from the pump's calculator or the care team's plan, and the app
 * passes it to the child and logs it. On (a closed pilot with a care team): an adult sees a calculation and approves or
 * changes it. A child's screen shows only an approved amount in both.
 *
 * Software that recommends insulin doses is generally regulated as a medical device (AMAR in Israel, CE under MDR, FDA).
 */
export const DOSE_CALCULATION_FOR_ADULTS: boolean = process.env.EXPO_PUBLIC_DOSE_CALCULATION === 'pilot';
