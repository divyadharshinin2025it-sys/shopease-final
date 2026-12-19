import { getAllOrders } from "../../../../src/orders";

export async function GET() {
  try {
    const orders = await getAllOrders();
    return Response.json(orders, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/orders failed.",
      error instanceof Error ? error.name : "Unknown error"
    );
    return Response.json(
      { error: "Unable to load customer orders." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
