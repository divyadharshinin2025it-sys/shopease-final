import {
  ensureGuestUser,
  getGuestSessionHash,
  importLegacyOrders,
  OrderInputError,
  parseLegacyOrders,
} from "../../../../src/orders";

const noStore = { "Cache-Control": "no-store" };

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
      { error: "Legacy order history is invalid." },
      { status: 400, headers: noStore }
    );
  }

  try {
    const orders = parseLegacyOrders(body);

    if (orders.length === 0) {
      return Response.json({ imported: 0 }, { headers: noStore });
    }

    const userId = await ensureGuestUser(sessionHash);
    const imported = await importLegacyOrders(userId, orders);
    return Response.json({ imported }, { headers: noStore });
  } catch (error) {
    if (error instanceof OrderInputError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: noStore }
      );
    }

    console.error(
      "POST /api/orders/import failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to import saved orders." },
      { status: 500, headers: noStore }
    );
  }
}
