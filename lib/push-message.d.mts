export type OrderLine = { position: number; name: string; option_label: string; quantity: number };
export function itemsSummary(items: OrderLine[] | null | undefined): string;
export function orderPushMessage(order: {
  id: string; account_id: string; number: number; table_label: string; restaurant: string; venue?: string; items: OrderLine[];
}): { title: string; body: string; url: string; tag: string };
export function isPushEndpoint(value: unknown): boolean;
export function cleanSubscription(input: unknown): { endpoint: string; p256dh: string; auth: string } | null;
export function deviceName(userAgent: string | null | undefined): string;
export function subscriptionGone(status: number): boolean;
