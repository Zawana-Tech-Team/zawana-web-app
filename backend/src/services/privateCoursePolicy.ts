export const PRIVATE_COURSE_STAGE_MS = 60 * 60 * 1000;

/** Each pending stage gets one hour from the action that starts it. */
export const privateCourseDeadline = (startedAt = new Date()) =>
  new Date(startedAt.getTime() + PRIVATE_COURSE_STAGE_MS);
