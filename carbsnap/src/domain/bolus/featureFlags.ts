/**
 * The calculation is shown to an adult only (a parent, or an adult patient), who approves or changes it.
 * A child's screen shows an approved dose and never a calculated one.
 *
 * Software that recommends insulin doses is generally regulated as a medical device (AMAR in Israel, CE under
 * MDR, FDA). Turn this off for any build that goes to people outside the family testing it.
 */
export const DOSE_CALCULATION_FOR_ADULTS: boolean = true;
