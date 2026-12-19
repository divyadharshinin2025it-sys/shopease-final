export const ORDER_PROGRESS_STAGES = [
  "Order Placed",
  "Processing",
  "Shipped",
  "Out for Delivery",
  "Delivered",
] as const;

export const ORDER_STATUSES = [
  ...ORDER_PROGRESS_STAGES,
  "Cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderConfirmation = {
  orderId: string;
  customer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    pincode: string;
  };
  items: Array<{
    productId: number;
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  total: number;
  orderDate: string;
  status: OrderStatus;
};
