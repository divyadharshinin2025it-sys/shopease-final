"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import type { ShopProduct } from "./products";
import SearchBar from "./SearchBar";
import { ORDER_PROGRESS_STAGES } from "./order-types";
import type { OrderConfirmation } from "./order-types";
import {
  cancelCustomerOrder,
  loadCustomerOrders,
  submitCustomerOrder,
} from "./order-client";

const formatPrice = (amount: number) =>
  `₹${amount.toLocaleString("en-IN")}`;

const checkoutFieldClass =
  "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100";

const isShopProduct = (value: unknown): value is ShopProduct =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  typeof value.id === "number" &&
  "name" in value &&
  typeof value.name === "string" &&
  "category" in value &&
  typeof value.category === "string" &&
  "price" in value &&
  typeof value.price === "number" &&
  "image" in value &&
  typeof value.image === "string";

export default function Home() {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [cartItems, setCartItems] = useState<Record<number, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  const [orderConfirmation, setOrderConfirmation] =
    useState<OrderConfirmation | null>(null);

  const [orderHistory, setOrderHistory] =
    useState<OrderConfirmation[]>([]);

  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [orderActionError, setOrderActionError] = useState("");
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(
    null
  );

  const checkoutSectionRef = useRef<HTMLElement | null>(null);
  const pendingOrderIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadProducts = async () => {
      try {
        const response = await fetch("/api/products");

        if (!response.ok) {
          throw new Error(`Products API returned ${response.status}.`);
        }

        const payload: unknown = await response.json();

        if (!Array.isArray(payload)) {
          throw new Error("Products API returned an invalid response.");
        }

        const loadedProducts = payload.filter(isShopProduct);

        if (loadedProducts.length !== payload.length) {
          throw new Error("Products API returned invalid product data.");
        }

        if (active) {
          setProducts(loadedProducts);
          setProductsError(null);
        }
      } catch (error) {
        if (active) {
          console.error("Unable to load products from the database.", error);
          setProductsError(
            "We couldn't load products right now. Please try again later."
          );
        }
      } finally {
        if (active) {
          setProductsLoaded(true);
        }
      }
    };

    void loadProducts();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadOrders = async () => {
      try {
        const orders = await loadCustomerOrders();
        if (active) {
          setOrderHistory((current) => {
            const loadedIds = new Set(orders.map((order) => order.orderId));
            return [
              ...orders,
              ...current.filter((order) => !loadedIds.has(order.orderId)),
            ];
          });
          setHistoryError("");
        }
      } catch (error) {
        if (active) {
          console.error("Unable to load order history.", error);
          setHistoryError(
            error instanceof Error
              ? error.message
              : "Unable to load your orders."
          );
        }
      } finally {
        if (active) {
          setHistoryLoaded(true);
        }
      }
    };

    void loadOrders();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checkoutOpen) {
      checkoutSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [checkoutOpen]);

  const categories = [
    "All",
    ...new Set(products.map((product) => product.category)),
  ];

  const cartEntries = products.flatMap((product) => {
    const quantity = cartItems[product.id] ?? 0;

    return quantity > 0
      ? [{ product, quantity, subtotal: product.price * quantity }]
      : [];
  });

  const cartCount = Object.values(cartItems).reduce(
    (total, quantity) => total + quantity,
    0
  );

  const cartTotal = cartEntries.reduce(
    (total, entry) => total + entry.subtotal,
    0
  );

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
      (selectedCategory === "All" ||
        product.category === selectedCategory)
  );

  const addToCart = (productId: number) => {
    setCartItems((current) => ({
      ...current,
      [productId]: (current[productId] ?? 0) + 1,
    }));
  };

  const updateQuantity = (productId: number, change: number) => {
    setCartItems((current) => {
      const quantity = (current[productId] ?? 0) + change;

      if (quantity <= 0) {
        const updatedItems = { ...current };
        delete updatedItems[productId];
        return updatedItems;
      }

      return { ...current, [productId]: quantity };
    });
  };

  const removeFromCart = (productId: number) => {
    setCartItems((current) => {
      const updatedItems = { ...current };
      delete updatedItems[productId];
      return updatedItems;
    });
  };

  const placeOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (cartEntries.length === 0) {
      setCheckoutError("Your cart is empty.");
      return;
    }

    const formData = new FormData(event.currentTarget);

    const customer = {
      fullName: String(formData.get("fullName") ?? "").trim(),
      email: String(formData.get("email") ?? "").trim(),
      phone: String(formData.get("phone") ?? "").trim(),
      address: String(formData.get("address") ?? "").trim(),
      city: String(formData.get("city") ?? "").trim(),
      pincode: String(formData.get("pincode") ?? "").trim(),
    };

    if (
      !customer.fullName ||
      !customer.email ||
      !customer.phone ||
      !customer.address ||
      !customer.city ||
      !customer.pincode
    ) {
      setCheckoutError("Please complete all required fields.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      setCheckoutError("Please enter a valid email address.");
      return;
    }

    const phoneDigits = customer.phone.replace(/\D/g, "");

    if (!/^(?:91)?[6-9]\d{9}$/.test(phoneDigits)) {
      setCheckoutError("Enter a valid 10-digit Indian phone number.");
      return;
    }

    if (!/^\d{6}$/.test(customer.pincode)) {
      setCheckoutError("Enter a valid 6-digit pincode.");
      return;
    }

    const orderId =
      pendingOrderIdRef.current ??
      `SE-${crypto.randomUUID().toUpperCase()}`;
    pendingOrderIdRef.current = orderId;
    setIsPlacingOrder(true);

    try {
      const newOrder = await submitCustomerOrder({
        orderId,
        customer,
        items: cartEntries.map(({ product, quantity }) => ({
          productId: product.id,
          quantity,
        })),
      });

      setOrderConfirmation(newOrder);
      setOrderHistory((current) => [
        newOrder,
        ...current.filter((order) => order.orderId !== newOrder.orderId),
      ]);
      setHistoryError("");
      setCartItems({});
      setCheckoutOpen(false);
      setCheckoutError("");
      pendingOrderIdRef.current = null;
    } catch (error) {
      console.error("Unable to place order.", error);
      setCheckoutError(
        error instanceof Error ? error.message : "Unable to place your order."
      );
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const cancelOrder = async (orderId: string) => {
    const orderToCancel = orderHistory.find(
      (order) => order.orderId === orderId
    );

    if (
      !orderToCancel ||
      orderToCancel.status === "Cancelled" ||
      orderToCancel.status === "Delivered"
    ) {
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to cancel order ${orderId}?`
    );

    if (!confirmed) {
      return;
    }

    setCancellingOrderId(orderId);
    setOrderActionError("");

    try {
      const updatedOrder = await cancelCustomerOrder(orderId);
      setOrderHistory((current) =>
        current.map((order) =>
          order.orderId === updatedOrder.orderId ? updatedOrder : order
        )
      );
    } catch (error) {
      console.error("Unable to cancel order.", error);
      setOrderActionError(
        error instanceof Error ? error.message : "Unable to cancel this order."
      );
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <main
      id="home"
      className="min-h-screen bg-[#f7faf7] text-slate-900"
    >
      {/* HEADER */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[76px] max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">

          <a href="#home" className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-700 text-white">
              🛍️
            </span>

            <span className="text-xl font-extrabold">
              Shop<span className="text-emerald-700">Ease</span>
            </span>
          </a>

          <nav className="hidden items-center gap-6 md:flex">
            <a href="#home" className="text-sm font-semibold text-emerald-800">
              Home
            </a>

            <a href="#shop" className="text-sm text-slate-600 hover:text-emerald-700">
              Shop
            </a>

            <a href="#orders" className="text-sm text-slate-600 hover:text-emerald-700">
              My Orders
            </a>

            <a href="#why-shopease" className="text-sm text-slate-600 hover:text-emerald-700">
              Why ShopEase
            </a>

            <Link href="/admin" className="text-sm text-slate-600 hover:text-emerald-700">
              Admin Dashboard
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              className="rounded-full px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 md:hidden"
            >
              Admin
            </Link>
            <a
              href="#cart"
              className="flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900"
            >
              🛒 Cart
              <span className="rounded-full bg-emerald-700 px-2 py-1 text-xs text-white">
                {cartCount}
              </span>
            </a>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid items-center gap-8 overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-950 via-emerald-900 to-green-800 p-8 text-white shadow-xl lg:grid-cols-2 lg:p-14">

          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-emerald-200">
              Good finds, good feelings
            </p>

            <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-6xl">
              Welcome to
              <br />
              ShopEase.
            </h1>

            <p className="mt-5 max-w-lg leading-7 text-emerald-100">
              Discover everyday essentials and little upgrades that make life
              better. Your next favorite find is just a click away.
            </p>

            <a
              href="#shop"
              className="mt-8 inline-block rounded-full bg-lime-300 px-7 py-3.5 font-bold text-emerald-950 hover:bg-lime-200"
            >
              Shop Now →
            </a>
          </div>

          <div className="relative h-64 overflow-hidden rounded-3xl sm:h-80">
            <Image
              src="https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=85"
              alt="Featured headphones"
              fill
              unoptimized
              sizes="(min-width: 1024px) 42vw, 90vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      {/* PRODUCTS */}
      <section
        id="shop"
        className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-16 sm:px-6 lg:px-8"
      >
        <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-bold uppercase tracking-widest text-emerald-700">
              The ShopEase edit
            </p>

            <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">
              Find your next favorite
            </h2>

            <p className="mt-2 text-slate-600">
              Thoughtful picks for your everyday.
            </p>
          </div>

          <div className="w-full lg:max-w-md">
            <SearchBar onSearch={setSearchTerm} />
          </div>
        </div>

        {/* CATEGORY FILTER */}
        <div className="mt-6 flex flex-wrap gap-2">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              aria-pressed={selectedCategory === category}
              className={`rounded-full px-4 py-2.5 text-sm font-semibold transition ${
                selectedCategory === category
                  ? "bg-emerald-800 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50"
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {/* PRODUCT GRID */}
        {!productsLoaded ? (
          <div className="mt-8 rounded-3xl bg-white p-12 text-center text-slate-600">
            Loading products...
          </div>
        ) : productsError ? (
          <div
            role="alert"
            className="mt-8 rounded-3xl border border-rose-100 bg-rose-50 p-8 text-center text-rose-800"
          >
            {productsError}
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filteredProducts.map((product) => (
              <article
                key={product.id}
                className="group flex flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-emerald-50">
                  <Image
                    src={product.image}
                    alt={product.name}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />

                  <span className="absolute left-4 top-4 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900">
                    {product.category}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold">
                    {product.name}
                  </h3>

                  <p className="mt-2 text-lg font-extrabold text-emerald-800">
                    {formatPrice(product.price)}
                  </p>

                  <button
                    type="button"
                    onClick={() => addToCart(product.id)}
                    className="mt-5 w-full rounded-xl bg-emerald-800 px-4 py-3 font-bold text-white transition hover:bg-emerald-900"
                  >
                    + Add to Cart
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-3xl bg-white p-12 text-center">
            <p className="text-3xl">🔎</p>
            <p className="mt-3 font-semibold">No products found</p>
            <p className="mt-2 text-sm text-slate-500">
              Try another search or category.
            </p>
          </div>
        )}
      </section>

      {/* CART */}
      <section
        id="cart"
        className="scroll-mt-24 border-t border-emerald-100 bg-white"
      >
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">

          <h2 className="text-3xl font-extrabold">
            Shopping Cart
          </h2>

          <p className="mt-2 text-slate-600">
            {cartCount} {cartCount === 1 ? "item" : "items"} in your cart
          </p>

          {/* ORDER CONFIRMATION */}
          {orderConfirmation && (
            <div className="mt-7 rounded-3xl border border-emerald-200 bg-emerald-50 p-6">
              <h3 className="text-xl font-extrabold text-emerald-800">
                ✓ Order Confirmed!
              </h3>

              <p className="mt-2">
                Thank you, {orderConfirmation.customer.fullName}!
              </p>

              <p className="mt-3 text-sm">
                Order ID:{" "}
                <strong className="break-all">
                  {orderConfirmation.orderId}
                </strong>
              </p>

              <p className="mt-2 text-sm">
                Total:{" "}
                <strong>
                  {formatPrice(orderConfirmation.total)}
                </strong>
              </p>

              <p className="mt-2 text-sm text-slate-600">
                Delivery to {orderConfirmation.customer.address},{" "}
                {orderConfirmation.customer.city}{" "}
                {orderConfirmation.customer.pincode}
              </p>

              <p className="mt-3 text-xs text-emerald-800">
                Demo order only. No payment collected.
              </p>
            </div>
          )}

          {cartEntries.length === 0 ? (
            <div className="mt-7 rounded-3xl border border-dashed border-emerald-200 bg-[#f7faf7] px-5 py-14 text-center">
              <span className="text-4xl">🛍️</span>

              <h3 className="mt-5 text-xl font-bold">
                Your cart is empty
              </h3>

              <p className="mt-2 text-sm text-slate-600">
                Add your favorite products to get started.
              </p>

              <a
                href="#shop"
                className="mt-6 inline-block rounded-full bg-emerald-800 px-5 py-3 font-bold text-white"
              >
                Explore Products
              </a>
            </div>
          ) : (
            <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_320px]">

              <div className="space-y-4">
                {cartEntries.map(({ product, quantity, subtotal }) => (
                  <article
                    key={product.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-100 bg-white p-5 shadow-sm"
                  >
                    <div>
                      <p className="font-bold">
                        {product.name}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        {formatPrice(product.price)} each
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => updateQuantity(product.id, -1)}
                        className="h-9 w-9 rounded-full bg-emerald-100 font-bold text-emerald-900"
                        aria-label={`Decrease ${product.name} quantity`}
                      >
                        −
                      </button>

                      <span className="font-bold">
                        {quantity}
                      </span>

                      <button
                        type="button"
                        onClick={() => updateQuantity(product.id, 1)}
                        className="h-9 w-9 rounded-full bg-emerald-100 font-bold text-emerald-900"
                        aria-label={`Increase ${product.name} quantity`}
                      >
                        +
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="font-extrabold">
                        {formatPrice(subtotal)}
                      </p>

                      <button
                        type="button"
                        onClick={() => removeFromCart(product.id)}
                        className="mt-2 text-sm font-semibold text-rose-600"
                      >
                        Remove
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              <aside className="h-fit rounded-3xl bg-emerald-950 p-6 text-white">
                <h3 className="text-lg font-bold">
                  Order Summary
                </h3>

                <div className="mt-5 flex justify-between border-b border-white/20 pb-4">
                  <span>Items ({cartCount})</span>
                  <span>{formatPrice(cartTotal)}</span>
                </div>

                <div className="mt-5 flex justify-between">
                  <span className="font-semibold">Total</span>
                  <span className="text-2xl font-extrabold">
                    {formatPrice(cartTotal)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCheckoutError("");
                    setCheckoutOpen(true);
                  }}
                  className="mt-6 w-full rounded-xl bg-lime-300 px-5 py-3.5 font-bold text-emerald-950 hover:bg-lime-200"
                >
                  Checkout
                </button>
              </aside>
            </div>
          )}

          {/* CHECKOUT */}
          {checkoutOpen && cartEntries.length > 0 && (
            <section
              id="checkout"
              ref={checkoutSectionRef}
              className="mt-10 scroll-mt-24 rounded-3xl border border-emerald-100 bg-[#f7faf7] p-5 sm:p-8"
            >
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-2xl font-extrabold">
                  Delivery Details
                </h3>

                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold"
                >
                  Back to Cart
                </button>
              </div>

              <div className="mt-7 grid gap-8 lg:grid-cols-2">
                <form
                  id="shopease-checkout-form"
                  onSubmit={placeOrder}
                  className="rounded-2xl bg-white p-5 shadow-sm"
                >
                  <div className="grid gap-5 sm:grid-cols-2">

                    <label className="text-sm font-semibold">
                      Full Name
                      <input
                        name="fullName"
                        type="text"
                        required
                        minLength={2}
                        autoComplete="name"
                        className={checkoutFieldClass}
                        placeholder="Your full name"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Email Address
                      <input
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        className={checkoutFieldClass}
                        placeholder="you@example.com"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Phone Number
                      <input
                        name="phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        className={checkoutFieldClass}
                        placeholder="+91 98765 43210"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      City
                      <input
                        name="city"
                        type="text"
                        required
                        autoComplete="address-level2"
                        className={checkoutFieldClass}
                        placeholder="Your city"
                      />
                    </label>

                    <label className="text-sm font-semibold sm:col-span-2">
                      Delivery Address
                      <textarea
                        name="address"
                        required
                        minLength={5}
                        autoComplete="street-address"
                        rows={3}
                        className={`${checkoutFieldClass} resize-y`}
                        placeholder="House, street, area"
                      />
                    </label>

                    <label className="text-sm font-semibold">
                      Pincode
                      <input
                        name="pincode"
                        type="text"
                        required
                        pattern="[0-9]{6}"
                        maxLength={6}
                        inputMode="numeric"
                        autoComplete="postal-code"
                        className={checkoutFieldClass}
                        placeholder="6-digit pincode"
                      />
                    </label>
                  </div>

                  {checkoutError && (
                    <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
                      {checkoutError}
                    </p>
                  )}

                  <p className="mt-5 text-xs text-slate-500">
                    Demo checkout only. No payment will be collected.
                  </p>
                </form>

                <aside className="h-fit rounded-2xl bg-emerald-950 p-6 text-white">
                  <h4 className="text-lg font-bold">
                    Order Summary
                  </h4>

                  {cartEntries.map(({ product, quantity, subtotal }) => (
                    <div
                      key={product.id}
                      className="mt-4 flex justify-between gap-3 border-b border-white/15 pb-3 text-sm"
                    >
                      <span>
                        {product.name} × {quantity}
                      </span>

                      <span>
                        {formatPrice(subtotal)}
                      </span>
                    </div>
                  ))}

                  <div className="mt-5 flex justify-between text-lg font-bold">
                    <span>Final Total</span>
                    <span>{formatPrice(cartTotal)}</span>
                  </div>

                  <button
                    type="submit"
                    form="shopease-checkout-form"
                    disabled={isPlacingOrder}
                    className="mt-6 w-full rounded-xl bg-lime-300 px-5 py-3.5 font-bold text-emerald-950 hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60"
                  >
                    {isPlacingOrder ? "Placing Order..." : "Place Order"}
                  </button>
                </aside>
              </div>
            </section>
          )}
        </div>
      </section>

      {/* MY ORDERS */}
      <section
        id="orders"
        className="scroll-mt-24 border-t border-emerald-100 bg-[#f7faf7] py-12"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          <p className="text-sm font-bold uppercase tracking-widest text-emerald-700">
            Your purchases
          </p>

          <h2 className="mt-2 text-3xl font-extrabold">
            My Orders
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            Demo guest orders are associated with this browser. No sign-in is
            enabled.
          </p>

          {orderActionError && (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            >
              {orderActionError}
            </p>
          )}

          {!historyLoaded ? (
            <p className="mt-6 text-slate-500">
              Loading your orders...
            </p>
          ) : historyError && orderHistory.length === 0 ? (
            <p
              role="alert"
              className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            >
              {historyError}
            </p>
          ) : orderHistory.length === 0 ? (
            <div className="mt-7 rounded-3xl border border-dashed border-emerald-200 bg-white p-12 text-center">
              <span className="text-4xl">📦</span>

              <h3 className="mt-4 text-xl font-bold">
                No orders yet!
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                Your placed orders will appear here.
              </p>

              <a
                href="#shop"
                className="mt-6 inline-block rounded-full bg-emerald-800 px-5 py-3 font-bold text-white"
              >
                Start Shopping
              </a>
            </div>
          ) : (
            <div className="mt-7 space-y-5">
              {orderHistory.map((order) => {
                const currentStageIndex =
                  order.status === "Cancelled"
                    ? -1
                    : ORDER_PROGRESS_STAGES.indexOf(order.status);

                return (
                  <article
                    key={order.orderId}
                    className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-7"
                  >
                  <div className="flex flex-wrap items-start justify-between gap-4">

                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Order ID
                      </p>

                      <p className="mt-1 break-all font-bold text-emerald-800">
                        {order.orderId}
                      </p>
                    </div>

                    {order.status === "Cancelled" ? (
                      <span className="rounded-full bg-rose-100 px-4 py-2 text-sm font-bold text-rose-800">
                        Cancelled
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-bold text-emerald-800">
                        ✓ {order.status}
                      </span>
                    )}
                  </div>

                  <div className="mt-5 grid gap-3 border-b border-slate-100 pb-5 text-sm sm:grid-cols-2">

                    <p>
                      <span className="text-slate-500">
                        Customer:
                      </span>{" "}
                      <strong>{order.customer.fullName}</strong>
                    </p>

                    <p>
                      <span className="text-slate-500">
                        Order Date:
                      </span>{" "}
                      <strong>{order.orderDate}</strong>
                    </p>

                  </div>

                  {order.status === "Cancelled" ? (
                    <div className="mt-6 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-800">
                      This order has been cancelled.
                    </div>
                  ) : (
                    <div
                      className="mt-6 rounded-2xl bg-emerald-50/60 p-4 sm:p-5"
                      aria-label="Order delivery progress"
                    >
                      <div className="relative">
                        <div
                          aria-hidden="true"
                          className="absolute left-[10%] right-[10%] top-[15px] h-[3px] bg-slate-200"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute left-[10%] top-[15px] h-[3px] bg-emerald-600 transition-all"
                          style={{
                            width: `${(currentStageIndex / (ORDER_PROGRESS_STAGES.length - 1)) * 80}%`,
                          }}
                        />
                        <ol className="relative grid grid-cols-5">
                          {ORDER_PROGRESS_STAGES.map((stage, index) => {
                            const isReached = index <= currentStageIndex;
                            const isCurrent = index === currentStageIndex;

                            return (
                              <li
                                key={stage}
                                className="flex min-w-0 flex-col items-center text-center"
                              >
                                <span
                                  aria-current={isCurrent ? "step" : undefined}
                                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
                                    isReached
                                      ? "bg-emerald-700 text-white"
                                      : "bg-slate-200 text-slate-600"
                                  } ${
                                    isCurrent
                                      ? "ring-4 ring-emerald-100"
                                      : ""
                                  }`}
                                >
                                  {index < currentStageIndex ? "✓" : index + 1}
                                </span>
                                <span
                                  className={`mt-2 px-0.5 text-[10px] leading-tight sm:text-xs ${
                                    isReached
                                      ? "font-semibold text-emerald-800"
                                      : "text-slate-500"
                                  }`}
                                >
                                  {stage}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      </div>

                    </div>
                  )}

                  <h4 className="mt-5 font-bold">
                    Ordered Products
                  </h4>

                  <div className="mt-3 space-y-3">
                    {order.items.map((item) => (
                      <div
                        key={item.productId}
                        className="flex flex-wrap justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold">
                            {item.name}
                          </p>

                          <p className="mt-1 text-slate-500">
                            Quantity: {item.quantity}
                          </p>
                        </div>

                        <p className="font-bold">
                          {formatPrice(item.subtotal)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">

                    <div>
                      <p className="text-xs text-slate-500">
                        Delivery Address
                      </p>

                      <p className="mt-1 text-sm font-medium">
                        {order.customer.address},{" "}
                        {order.customer.city} -{" "}
                        {order.customer.pincode}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-sm text-slate-500">
                        Total Amount
                      </p>

                      <p className="text-2xl font-extrabold text-emerald-800">
                        {formatPrice(order.total)}
                      </p>
                    </div>

                    {order.status !== "Cancelled" &&
                      order.status !== "Delivered" && (
                      <button
                        type="button"
                        onClick={() => cancelOrder(order.orderId)}
                        disabled={cancellingOrderId === order.orderId}
                        className="rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                      >
                        {cancellingOrderId === order.orderId
                          ? "Cancelling..."
                          : "Cancel Order"}
                      </button>
                    )}
                  </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* WHY SHOPEASE */}
      <section
        id="why-shopease"
        className="border-t border-emerald-100 bg-white"
      >
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:grid-cols-3 sm:px-6 lg:px-8">

          <div>
            <p className="font-bold">Picked with care</p>
            <p className="mt-2 text-sm text-slate-600">
              Useful finds chosen to make everyday moments better.
            </p>
          </div>

          <div>
            <p className="font-bold">Shopping made simple</p>
            <p className="mt-2 text-sm text-slate-600">
              Find what you need quickly with search and category filters.
            </p>
          </div>

          <div>
            <p className="font-bold">A little more joy</p>
            <p className="mt-2 text-sm text-slate-600">
              Discover small upgrades at prices that feel just right.
            </p>
          </div>

        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-emerald-950 px-4 py-6 text-center text-sm text-emerald-100">
        © {new Date().getFullYear()} ShopEase. Made for everyday living.
      </footer>
    </main>
  );
}