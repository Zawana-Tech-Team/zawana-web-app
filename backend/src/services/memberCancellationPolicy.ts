/** Member cancellation is retired; refunds, reschedules and staff operations remain separate. */
export function assertMemberCancellationPermission(actor: { role: string }, kind: string) {
  if (actor.role === 'member' && ['court', 'private_course'].includes(kind)) {
    throw Object.assign(new Error('Member cancellation is not available. Use the rescheduling or refund options for this booking.'), {
      statusCode: 403, code: 'MEMBER_CANCELLATION_DISABLED',
    });
  }
}
