import { z } from "zod";

/**
 * The public booking form contract — the one shape a customer actually fills
 * in, shared verbatim between the REST endpoint that accepts it (apps/api)
 * and the Trigger.dev workflow it kicks off (trigger/booking.workflow.ts),
 * so there is exactly one definition of "what a booking request looks like."
 */
export const bookingFormSchema = z.object({
  tenantId: z.string().min(1),
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email(),
  address: z.string().min(1),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "preferredDate must be YYYY-MM-DD"),
  preferredTime: z.string().min(1),
  petName: z.string().min(1),
  petType: z.string().min(1),
  breed: z.string().optional(),
  petSize: z.enum(["small", "medium", "large", "xlarge"]).optional(),
  packageId: z.string().min(1),
  notes: z.string().optional(),
});

export type BookingFormInput = z.infer<typeof bookingFormSchema>;
