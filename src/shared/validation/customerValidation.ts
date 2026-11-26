import { z } from 'zod';
import { calculateLineAmount } from '../invoice/money';
export const addressSchema = z.object({
  street: z.string().min(1, 'Enter a street.'),
  buildingNumber: z.string().min(1, 'Enter a building number.'),
  postalCode: z.string().min(1, 'Enter a postal code.'),
  city: z.string().min(1, 'Enter a city.'),
  country: z.string().min(1, 'Enter a country.'),
});
export const customerSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'Enter a customer name.'),
  email: z.string().email(),
  phone: z.string().min(1, 'Enter a phone number.'),
  defaultRate: z
    .string()
    .max(24)
    .default('')
    .refine(
      (value) => value === '' || calculateLineAmount('1', value).valid,
      'Enter a non-negative rate up to 1,000,000.',
    ),
  address: addressSchema,
});
export type CustomerInput = z.infer<typeof customerSchema>;
