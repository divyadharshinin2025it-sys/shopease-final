import { db } from "../../../src/prisma/db";
import type { ShopProduct } from "../../products";

export async function GET() {
  try {
    const products = await db.orm.public.Product
      .select("id", "name", "price", "image")
      .include("categories", (productCategories) =>
        productCategories
          .select("categoryId")
          .orderBy((productCategory) => productCategory.categoryId.asc())
          .include("category", (category) => category.select("name"))
      )
      .orderBy((product) => product.id.asc())
      .all();

    const responseProducts: ShopProduct[] = products.map((product) => {
      const category = product.categories[0]?.category?.name;

      if (!category || !product.image) {
        throw new Error(`Product ${product.id} is missing its category or image.`);
      }

      return {
        id: product.id,
        name: product.name,
        category,
        price: product.price,
        image: product.image,
      };
    });

    return Response.json(responseProducts, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/products failed.",
      error instanceof Error ? error.name : "Unknown error"
    );

    return Response.json(
      { error: "Unable to load products from the database." },
      { status: 500 }
    );
  }
}
