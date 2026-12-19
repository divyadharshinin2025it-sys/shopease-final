import {
  createCheckoutOrder,
  ensureGuestUser,
  findGuestUserId,
  getGuestSessionHash,
  getOrdersForUser,
  OrderInputError,
  parseCheckoutInput,
} from "../../../src/orders";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const sessionHash = getGuestSessionHash(request);

  if (!sessionHash) {
    return Response.json(
      { error: "A valid guest session is required." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const userId = await findGuestUserId(sessionHash);
    const orders = userId === null ? [] : await getOrdersForUser(userId);
    return Response.json(orders, { headers: noStore });
  } catch (error) {
    console.error(
      "GET /api/orders failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to load your orders." },
      { status: 500, headers: noStore }
    );
  }
}

export async function POST(request: Request) {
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
      { error: "Checkout details are invalid." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const input = parseCheckoutInput(body);
    const userId = await ensureGuestUser(sessionHash);
    const order = await createCheckoutOrder(userId, input);
    return Response.json(order, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof OrderInputError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error(
      "POST /api/orders failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to place your order." },
      { status: 500, headers: noStore }
    );
  }
}
