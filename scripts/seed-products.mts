import { products } from "../app/products.ts";
import { db } from "../src/prisma/db.ts";

async function seedProducts() {
  const categoryIds = new Map<string, number>();

  await db.transaction(async (transaction) => {
    for (const product of products) {
      let categoryId = categoryIds.get(product.category);

      if (categoryId === undefined) {
        const existingCategory = await transaction.orm.public.Category
          .where({ name: product.category })
          .select("id")
          .first();

        if (existingCategory) {
          categoryId = existingCategory.id;
        } else {
          const createdCategory = await transaction.orm.public.Category.create({
            name: product.category,
          });
          categoryId = createdCategory.id;
        }
        categoryIds.set(product.category, categoryId);
      }

      const existingProduct = await transaction.orm.public.Product
        .where({ id: product.id })
        .select("id")
        .first();

      if (existingProduct) {
        await transaction.orm.public.Product
          .where({ id: product.id })
          .updateFirst({
            name: product.name,
            price: product.price,
            image: product.image,
          });
      } else {
        await transaction.orm.public.Product.create({
          id: product.id,
          name: product.name,
          price: product.price,
          image: product.image,
        });
      }

      await transaction.orm.public.ProductCategory
        .where({ productId: product.id })
        .where((productCategory) =>
          productCategory.categoryId.neq(categoryId)
        )
        .deleteAll();

      const existingProductCategory =
        await transaction.orm.public.ProductCategory
        .where({ productId: product.id, categoryId })
        .select("productId", "categoryId")
        .first();

      if (!existingProductCategory) {
        await transaction.orm.public.ProductCategory.create({
          productId: product.id,
          categoryId,
        });
      }
    }
  });

  console.log(
    `Seeded ${products.length} products across ${categoryIds.size} categories.`
  );
}

try {
  await seedProducts();
} catch (error) {
  const errorName = error instanceof Error ? error.name : "Unknown error";
  const errorMessage =
    error instanceof Error
      ? error.message.replace(
          /postgres(?:ql)?:\/\/[^\s"'`]+/gi,
          "[redacted database URL]"
        )
      : "Unknown database error.";
  console.error(`Product seeding failed (${errorName}): ${errorMessage}`);
  process.exitCode = 1;
} finally {
  await db.close();
}
