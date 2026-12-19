import { ORDER_STATUSES } from "./order-types";
import type { OrderConfirmation, OrderStatus } from "./order-types";

const LEGACY_ORDERS_KEY = "shopease-orders";
const GUEST_SESSION_KEY = "shopease-guest-session";

export function getGuestSessionId(): string {
  let sessionId = localStorage.getItem(GUEST_SESSION_KEY);

  if (
    !sessionId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      sessionId
    )
  ) {
    sessionId = crypto.randomUUID();
    localStorage.setItem(GUEST_SESSION_KEY, sessionId);
  }

  return sessionId;
}

export async function loadCustomerOrders(): Promise<OrderConfirmation[]> {
  const headers = { "x-shopease-session-id": getGuestSessionId() };
  const savedOrders = localStorage.getItem(LEGACY_ORDERS_KEY);

  if (savedOrders !== null) {
    let legacyOrders: unknown;

    try {
      legacyOrders = JSON.parse(savedOrders);
    } catch {
      throw new Error(
        "Saved order history could not be read. Your browser copy has been kept."
      );
    }

    if (!Array.isArray(legacyOrders)) {
      throw new Error(
        "Saved order history is invalid. Your browser copy has been kept."
      );
    }

    const importResponse = await fetch("/api/orders/import", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ orders: legacyOrders }),
    });

    if (!importResponse.ok) {
      throw new Error(await readApiError(importResponse, "Unable to import saved orders."));
    }
  }

  const response = await fetch("/api/orders", { headers, cache: "no-store" });

  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to load your orders."));
  }

  const orders: unknown = await response.json();

  if (!Array.isArray(orders) || !orders.every(isOrderConfirmation)) {
    throw new Error("The orders API returned invalid order data.");
  }

  if (savedOrders !== null) {
    localStorage.removeItem(LEGACY_ORDERS_KEY);
  }

  return orders;
}

export async function submitCustomerOrder(
  order: Pick<OrderConfirmation, "orderId" | "customer"> & {
    items: Array<{ productId: number; quantity: number }>;
  }
): Promise<OrderConfirmation> {
  const response = await fetch("/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-shopease-session-id": getGuestSessionId(),
    },
    body: JSON.stringify(order),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to place your order."));
  }

  const result: unknown = await response.json();

  if (!isOrderConfirmation(result)) {
    throw new Error("The order API returned invalid order data.");
  }

  return result;
}

export async function cancelCustomerOrder(
  orderId: string
): Promise<OrderConfirmation> {
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-shopease-session-id": getGuestSessionId(),
    },
    body: JSON.stringify({ status: "Cancelled" }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to cancel this order."));
  }

  const result: unknown = await response.json();

  if (!isOrderConfirmation(result)) {
    throw new Error("The order API returned invalid order data.");
  }

  return result;
}

export async function loadAdminOrders(): Promise<OrderConfirmation[]> {
  const response = await fetch("/api/admin/orders", { cache: "no-store" });

  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to load customer orders."));
  }

  const orders: unknown = await response.json();

  if (!Array.isArray(orders) || !orders.every(isOrderConfirmation)) {
    throw new Error("The admin orders API returned invalid order data.");
  }

  return orders;
}

export async function setAdminOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<OrderConfirmation> {
  const response = await fetch(
    `/api/admin/orders/${encodeURIComponent(orderId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }
  );

  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to update order status."));
  }

  const result: unknown = await response.json();

  if (!isOrderConfirmation(result)) {
    throw new Error("The admin orders API returned invalid order data.");
  }

  return result;
}

function isOrderConfirmation(value: unknown): value is OrderConfirmation {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.orderId === "string" &&
    isCustomer(value.customer) &&
    Array.isArray(value.items) &&
    value.items.every(isOrderItem) &&
    typeof value.total === "number" &&
    Number.isFinite(value.total) &&
    typeof value.orderDate === "string" &&
    typeof value.status === "string" &&
    ORDER_STATUSES.some((status) => status === value.status)
  );
}

function isCustomer(
  value: unknown
): value is OrderConfirmation["customer"] {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.fullName === "string" &&
    typeof value.email === "string" &&
    typeof value.phone === "string" &&
    typeof value.address === "string" &&
    typeof value.city === "string" &&
    typeof value.pincode === "string"
  );
}

function isOrderItem(
  value: unknown
): value is OrderConfirmation["items"][number] {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.productId === "number" &&
    Number.isSafeInteger(value.productId) &&
    typeof value.name === "string" &&
    typeof value.quantity === "number" &&
    Number.isSafeInteger(value.quantity) &&
    typeof value.unitPrice === "number" &&
    Number.isFinite(value.unitPrice) &&
    typeof value.subtotal === "number" &&
    Number.isFinite(value.subtotal)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readApiError(
  response: Response,
  fallbackMessage: string
): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);

  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }

  return fallbackMessage;
}
