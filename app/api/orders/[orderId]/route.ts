import {
  cancelOrderForUser,
  findGuestUserId,
  getGuestSessionHash,
  getOrderForUser,
} from "../../../../src/orders";

const noStore = { "Cache-Control": "no-store" };

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const sessionHash = getGuestSessionHash(request);

  if (!sessionHash) {
    return Response.json(
      { error: "A valid guest session is required." },
      { status: 400, headers: noStore }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Order update is invalid." },
      { status: 400, headers: noStore }
    );
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    body.status !== "Cancelled"
  ) {
    return Response.json(
      { error: "Customers may only cancel eligible orders." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const { orderId } = await params;
    const userId = await findGuestUserId(sessionHash);

    if (userId === null) {
      return Response.json(
        { error: "Order not found." },
        { status: 404, headers: noStore }
      );
    }

    const result = await cancelOrderForUser(orderId, userId);

    if (result === "not-found") {
      return Response.json(
        { error: "Order not found." },
        { status: 404, headers: noStore }
      );
    }

    if (result === "not-cancellable") {
      return Response.json(
        { error: "Delivered or cancelled orders cannot be cancelled." },
        { status: 409, headers: noStore }
      );
    }

    const order = await getOrderForUser(orderId, userId);

    if (!order) {
      throw new Error("The updated order could not be loaded.");
    }

    return Response.json(order, { headers: noStore });
  } catch (error) {
    console.error(
      "PATCH /api/orders/[orderId] failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to cancel this order." },
      { status: 500, headers: noStore }
    );
  }
}
