import { createHash, randomBytes } from "node:crypto";
import { ORDER_STATUSES } from "../app/order-types";
import type { OrderConfirmation, OrderStatus } from "../app/order-types";
import { db } from "./prisma/db";

type OrderRow = {
  id: number;
  orderNumber: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  total: number;
  status: string;
  deliveryAddress: string;
  city: string;
  pincode: string;
  createdAt: Date;
  user: {
    name: string;
    email: string;
    phone: string | null;
  } | null;
  items: Array<{
    productId: number;
    productName: string | null;
    quantity: number;
    price: number;
    product: { name: string } | null;
  }>;
};

export type CheckoutInput = {
  orderId: string;
  customer: OrderConfirmation["customer"];
  items: Array<{ productId: number; quantity: number }>;
};

export class OrderInputError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

export const isOrderStatus = (value: unknown): value is OrderStatus =>
  typeof value === "string" &&
  ORDER_STATUSES.some((status) => status === value);

export function getGuestSessionHash(request: Request): string | null {
  const sessionId = request.headers.get("x-shopease-session-id");

  if (
    !sessionId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      sessionId
    )
  ) {
    return null;
  }

  return createHash("sha256").update(sessionId).digest("hex");
}

export async function ensureGuestUser(sessionHash: string): Promise<number> {
  const guest = await db.orm.public.User
    .where({ guestSessionHash: sessionHash })
    .select("id")
    .upsert({
      create: {
        name: "ShopEase Guest",
        email: `guest-${sessionHash}@guest.invalid`,
        password: createHash("sha256")
          .update(randomBytes(32))
          .digest("hex"),
        guestSessionHash: sessionHash,
      },
      update: { guestSessionHash: sessionHash },
      conflictOn: { guestSessionHash: sessionHash },
    });

  return guest.id;
}

export async function findGuestUserId(
  sessionHash: string
): Promise<number | null> {
  const guest = await db.orm.public.User
    .where({ guestSessionHash: sessionHash })
    .select("id")
    .first();

  return guest?.id ?? null;
}

export function parseCheckoutInput(value: unknown): CheckoutInput {
  if (!isRecord(value) || !isRecord(value.customer) || !Array.isArray(value.items)) {
    throw new OrderInputError("Checkout details are invalid.");
  }

  const { customer } = value;
  const fullName = readString(customer.fullName);
  const email = readString(customer.email).toLowerCase();
  const phone = readString(customer.phone);
  const address = readString(customer.address);
  const city = readString(customer.city);
  const pincode = readString(customer.pincode);
  const orderId = readString(value.orderId);

  if (!fullName || !email || !phone || !address || !city || !pincode) {
    throw new OrderInputError("Please complete all required fields.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new OrderInputError("Please enter a valid email address.");
  }

  if (!/^(?:91)?[6-9]\d{9}$/.test(phone.replace(/\D/g, ""))) {
    throw new OrderInputError("Enter a valid 10-digit Indian phone number.");
  }

  if (!/^\d{6}$/.test(pincode)) {
    throw new OrderInputError("Enter a valid 6-digit pincode.");
  }

  if (!/^SE-[0-9A-F-]{36}$/i.test(orderId)) {
    throw new OrderInputError("Order ID is invalid.");
  }

  if (value.items.length === 0 || value.items.length > 50) {
    throw new OrderInputError("The cart must contain between 1 and 50 products.");
  }

  const seenProductIds = new Set<number>();
  const items = value.items.map((item) => {
    if (!isRecord(item)) {
      throw new OrderInputError("A product or quantity is invalid.");
    }

    const productId = item.productId;
    const quantity = item.quantity;

    if (
      typeof productId !== "number" ||
      !Number.isSafeInteger(productId) ||
      productId < 1 ||
      typeof quantity !== "number" ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      throw new OrderInputError("A product or quantity is invalid.");
    }

    if (seenProductIds.has(productId)) {
      throw new OrderInputError("Each product may only appear once in the cart.");
    }

    seenProductIds.add(productId);
    return { productId, quantity };
  });

  return {
    orderId,
    customer: { fullName, email, phone, address, city, pincode },
    items,
  };
}

export function parseLegacyOrders(value: unknown): OrderConfirmation[] {
  if (!isRecord(value) || !Array.isArray(value.orders) || value.orders.length > 200) {
    throw new OrderInputError("Legacy order history is invalid.");
  }

  return value.orders.map((order) => {
    if (
      !isRecord(order) ||
      !isRecord(order.customer) ||
      !Array.isArray(order.items) ||
      order.items.length === 0 ||
      order.items.length > 50
    ) {
      throw new OrderInputError("A saved order is invalid.");
    }

    const customer = {
      fullName: readString(order.customer.fullName),
      email: readString(order.customer.email).toLowerCase(),
      phone: readString(order.customer.phone),
      address: readString(order.customer.address),
      city: readString(order.customer.city),
      pincode: readString(order.customer.pincode),
    };
    const orderId = readString(order.orderId);
    const total = order.total;
    const orderDate = readString(order.orderDate);

    if (
      !orderId ||
      orderId.length > 120 ||
      Object.values(customer).some((field) => !field) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email) ||
      !/^(?:91)?[6-9]\d{9}$/.test(customer.phone.replace(/\D/g, "")) ||
      !/^\d{6}$/.test(customer.pincode) ||
      typeof total !== "number" ||
      !Number.isFinite(total) ||
      total < 0 ||
      !isOrderStatus(order.status) ||
      !orderDate
    ) {
      throw new OrderInputError("A saved order contains invalid details.");
    }

    const items = order.items.map((item) => {
      if (!isRecord(item)) {
        throw new OrderInputError("A saved order product is invalid.");
      }

      const productId = item.productId;
      const quantity = item.quantity;
      const unitPrice = item.unitPrice;
      const name = item.name;

      if (
        typeof productId !== "number" ||
        !Number.isSafeInteger(productId) ||
        productId < 1 ||
        typeof quantity !== "number" ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        quantity > 99 ||
        typeof name !== "string" ||
        !name.trim() ||
        typeof unitPrice !== "number" ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0
      ) {
        throw new OrderInputError("A saved order product is invalid.");
      }

      const subtotal = unitPrice * quantity;

      if (
        typeof item.subtotal !== "number" ||
        !Number.isFinite(item.subtotal) ||
        Math.abs(item.subtotal - subtotal) > 0.01
      ) {
        throw new OrderInputError("A saved order subtotal is invalid.");
      }

      return {
        productId,
        name: name.trim(),
        quantity,
        unitPrice,
        subtotal,
      };
    });

    const itemsTotal = items.reduce((sum, item) => sum + item.subtotal, 0);

    if (Math.abs(itemsTotal - total) > 0.01) {
      throw new OrderInputError("A saved order total does not match its products.");
    }

    return {
      orderId,
      customer,
      items,
      total,
      orderDate,
      status: order.status,
    };
  });
}

export async function createCheckoutOrder(
  userId: number,
  input: CheckoutInput
): Promise<OrderConfirmation> {
  const existing = await db.orm.public.Order
    .where({ orderNumber: input.orderId })
    .select("id", "userId")
    .first();

  if (existing) {
    if (existing.userId !== userId) {
      throw new OrderInputError("This order ID is already in use.", 409);
    }

    const order = await getOrderForUser(input.orderId, userId);

    if (!order) {
      throw new Error("The existing order could not be loaded.");
    }

    return order;
  }

  const orderId = input.orderId;

  await db.transaction(async (transaction) => {
    const productIds = input.items.map((item) => item.productId);
    const products = await transaction.orm.public.Product
      .where((product) => product.id.in(productIds))
      .select("id", "name", "price")
      .all();

    if (products.length !== productIds.length) {
      throw new OrderInputError("One or more products are no longer available.");
    }

    const productsById = new Map(products.map((product) => [product.id, product]));
    const total = input.items.reduce((sum, item) => {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new OrderInputError("One or more products are no longer available.");
      }
      return sum + product.price * item.quantity;
    }, 0);

    const order = await transaction.orm.public.Order.create({
      userId,
      orderNumber: orderId,
      customerName: input.customer.fullName,
      customerEmail: input.customer.email,
      customerPhone: input.customer.phone,
      total,
      status: "Order Placed",
      deliveryAddress: input.customer.address,
      city: input.customer.city,
      pincode: input.customer.pincode,
    });

    for (const item of input.items) {
      const product = productsById.get(item.productId);
      if (!product) {
        throw new Error("A validated product was not found.");
      }

      await transaction.orm.public.OrderItem.create({
        orderId: order.id,
        productId: item.productId,
        productName: product.name,
        quantity: item.quantity,
        price: product.price,
      });
    }
  });

  const createdOrder = await getOrderForUser(orderId, userId);

  if (!createdOrder) {
    throw new Error("The newly created order could not be loaded.");
  }

  return createdOrder;
}

export async function importLegacyOrders(
  userId: number,
  orders: OrderConfirmation[]
): Promise<number> {
  let importedCount = 0;

  for (const legacyOrder of orders) {
    const existing = await db.orm.public.Order
      .where({ orderNumber: legacyOrder.orderId })
      .select("userId")
      .first();

    if (existing) {
      if (existing.userId !== userId) {
        throw new OrderInputError(
          "A saved order ID is already linked to another guest session.",
          409
        );
      }
      continue;
    }

    const createdAt = parseOrderDate(legacyOrder.orderDate);

    await db.transaction(async (transaction) => {
      const productIds = [...new Set(legacyOrder.items.map((item) => item.productId))];
      const products = await transaction.orm.public.Product
        .where((product) => product.id.in(productIds))
        .select("id")
        .all();

      if (products.length !== productIds.length) {
        throw new OrderInputError(
          `Order ${legacyOrder.orderId} references a product that is no longer available.`
        );
      }

      const order = await transaction.orm.public.Order.create({
        userId,
        orderNumber: legacyOrder.orderId,
        customerName: legacyOrder.customer.fullName,
        customerEmail: legacyOrder.customer.email,
        customerPhone: legacyOrder.customer.phone,
        total: legacyOrder.total,
        status: legacyOrder.status,
        deliveryAddress: legacyOrder.customer.address,
        city: legacyOrder.customer.city,
        pincode: legacyOrder.customer.pincode,
        createdAt,
      });

      for (const item of legacyOrder.items) {
        await transaction.orm.public.OrderItem.create({
          orderId: order.id,
          productId: item.productId,
          productName: item.name,
          quantity: item.quantity,
          price: item.unitPrice,
        });
      }
    });

    importedCount += 1;
  }

  return importedCount;
}

export async function getOrdersForUser(
  userId: number
): Promise<OrderConfirmation[]> {
  const orders = await db.orm.public.Order
    .where({ userId })
    .include("user", (user) => user.select("name", "email", "phone"))
    .include("items", (items) =>
      items
        .select("productId", "productName", "quantity", "price")
        .include("product", (product) => product.select("name"))
    )
    .orderBy((order) => order.createdAt.desc())
    .all();

  return orders.map(mapOrder);
}

export async function getAllOrders(): Promise<OrderConfirmation[]> {
  const orders = await db.orm.public.Order
    .include("user", (user) => user.select("name", "email", "phone"))
    .include("items", (items) =>
      items
        .select("productId", "productName", "quantity", "price")
        .include("product", (product) => product.select("name"))
    )
    .orderBy((order) => order.createdAt.desc())
    .all();

  return orders.map(mapOrder);
}

export async function getOrderForUser(
  orderNumber: string,
  userId: number
): Promise<OrderConfirmation | null> {
  const order = await db.orm.public.Order
    .where({ orderNumber, userId })
    .include("user", (user) => user.select("name", "email", "phone"))
    .include("items", (items) =>
      items
        .select("productId", "productName", "quantity", "price")
        .include("product", (product) => product.select("name"))
    )
    .first();

  return order ? mapOrder(order) : null;
}

export async function cancelOrderForUser(
  orderNumber: string,
  userId: number
): Promise<"cancelled" | "not-found" | "not-cancellable"> {
  return db.transaction(async (transaction) => {
    const order = await transaction.orm.public.Order
      .where({ orderNumber, userId })
      .forUpdate()
      .select("id", "status")
      .first();

    if (!order) {
      return "not-found";
    }

    if (order.status === "Delivered" || order.status === "Cancelled") {
      return "not-cancellable";
    }

    await transaction.orm.public.Order
      .where({ id: order.id })
      .updateFirst({ status: "Cancelled" });

    return "cancelled";
  });
}

export async function updateOrderStatus(
  orderNumber: string,
  status: OrderStatus
): Promise<"updated" | "not-found"> {
  return db.transaction(async (transaction) => {
    const order = await transaction.orm.public.Order
      .where({ orderNumber })
      .forUpdate()
      .select("id")
      .first();

    if (!order) {
      return "not-found";
    }

    await transaction.orm.public.Order
      .where({ id: order.id })
      .updateFirst({ status });

    return "updated";
  });
}

function mapOrder(order: OrderRow): OrderConfirmation {
  if (!isOrderStatus(order.status)) {
    throw new Error(`Order ${order.orderNumber ?? order.id} has an invalid status.`);
  }

  const fullName = order.customerName ?? order.user?.name;
  const email = order.customerEmail ?? order.user?.email;

  if (!fullName || !email) {
    throw new Error(
      `Order ${order.orderNumber ?? order.id} is missing customer details.`
    );
  }

  const items = order.items.map((item) => {
    const name = item.productName ?? item.product?.name;

    if (!name) {
      throw new Error(
        `Order ${order.orderNumber ?? order.id} is missing a product name.`
      );
    }

    return {
      productId: item.productId,
      name,
      quantity: item.quantity,
      unitPrice: item.price,
      subtotal: item.price * item.quantity,
    };
  });

  return {
    orderId: order.orderNumber ?? `SE-${order.id}`,
    customer: {
      fullName,
      email,
      phone: order.customerPhone ?? order.user?.phone ?? "",
      address: order.deliveryAddress,
      city: order.city,
      pincode: order.pincode,
    },
    items,
    total: order.total,
    orderDate: new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
    }).format(order.createdAt),
    status: order.status,
  };
}

function parseOrderDate(value: string): Date {
  const indianDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);

  if (indianDate) {
    const day = Number(indianDate[1]);
    const month = Number(indianDate[2]);
    const year = Number(indianDate[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return date;
    }
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new OrderInputError("A saved order date is invalid.");
  }

  return date;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
