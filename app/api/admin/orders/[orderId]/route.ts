import {
  getAllOrders,
  isOrderStatus,
  OrderInputError,
  updateOrderStatus,
} from "../../../../../src/orders";

const noStore = { "Cache-Control": "no-store" };

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Order status update is invalid." },
      { status: 400, headers: noStore }
    );
  }

  const status =
    typeof body === "object" && body !== null && "status" in body
      ? body.status
      : null;

  if (!isOrderStatus(status)) {
    return Response.json(
      { error: "Select a supported order status." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const { orderId } = await params;
    const result = await updateOrderStatus(orderId, status);

    if (result === "not-found") {
      return Response.json(
        { error: "Order not found." },
        { status: 404, headers: noStore }
      );
    }

    const orders = await getAllOrders();
    const order = orders.find((item) => item.orderId === orderId);

    if (!order) {
      throw new Error("The updated order could not be loaded.");
    }

    return Response.json(order, { headers: noStore });
  } catch (error) {
    if (error instanceof OrderInputError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error(
      "PATCH /api/admin/orders/[orderId] failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to update order status." },
      { status: 500, headers: noStore }
    );
  }
}
