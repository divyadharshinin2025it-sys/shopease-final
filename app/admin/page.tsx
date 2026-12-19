"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ORDER_STATUSES } from "../order-types";
import type { OrderConfirmation, OrderStatus } from "../order-types";
import {
  loadAdminOrders,
  loadCustomerOrders,
  setAdminOrderStatus,
} from "../order-client";

const formatPrice = (amount: number) =>
  `₹${amount.toLocaleString("en-IN")}`;

const formatStatus = (status: OrderStatus) =>
  status === "Cancelled"
    ? "bg-rose-100 text-rose-800"
    : "bg-emerald-100 text-emerald-800";

export default function AdminPage() {
  const [orders, setOrders] = useState<OrderConfirmation[]>([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadOrders = async () => {
      let errorMessage = "";

      try {
        await loadCustomerOrders();
      } catch (error) {
        console.error("Unable to import legacy browser orders.", error);
        errorMessage =
          error instanceof Error ? error.message : "Unable to import saved orders.";
      }

      try {
        const loadedOrders = await loadAdminOrders();
        if (active) {
          setOrders(loadedOrders);
        }
      } catch (error) {
        console.error("Unable to load order history in the admin dashboard.", error);
        const loadError =
          error instanceof Error ? error.message : "Unable to load customer orders.";
        errorMessage = errorMessage
          ? `${errorMessage} ${loadError}`
          : loadError;
      } finally {
        if (active) {
          setOrdersError(errorMessage);
          setOrdersLoaded(true);
        }
      }
    };

    void loadOrders();

    return () => {
      active = false;
    };
  }, []);

  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    setUpdatingOrderId(orderId);
    setOrdersError("");

    try {
      const updatedOrder = await setAdminOrderStatus(orderId, status);
      setOrders((current) =>
        current.map((order) =>
          order.orderId === updatedOrder.orderId ? updatedOrder : order
        )
      );
    } catch (error) {
      console.error("Unable to update order status.", error);
      setOrdersError(
        error instanceof Error
          ? error.message
          : "Unable to update order status."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const pendingOrders = orders.filter(
    (order) => order.status === "Order Placed" || order.status === "Processing"
  ).length;
  const shippedOrders = orders.filter(
    (order) => order.status === "Shipped" || order.status === "Out for Delivery"
  ).length;
  const deliveredOrders = orders.filter(
    (order) => order.status === "Delivered"
  ).length;

  const summaryCards = [
    { label: "Total Orders", value: orders.length, detail: "All order statuses" },
    {
      label: "Pending Orders",
      value: pendingOrders,
      detail: "Order placed or processing",
    },
    {
      label: "Shipped Orders",
      value: shippedOrders,
      detail: "Shipped or out for delivery",
    },
    {
      label: "Delivered Orders",
      value: deliveredOrders,
      detail: "Successfully delivered",
    },
  ];

  return (
    <main className="min-h-screen bg-[#f7faf7] text-slate-900">
      <header className="bg-emerald-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-4 py-6 sm:px-6 lg:px-8">
          <div>
            <Link href="/" className="text-sm font-semibold text-emerald-200">
              ShopEase
            </Link>
            <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              Admin Dashboard
            </h1>
            <p className="mt-1 text-sm text-emerald-100">
              Review orders stored in PostgreSQL and update delivery status.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-full bg-white px-5 py-3 text-sm font-bold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            ← Back to Shop
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {ordersError && (
          <p
            role="alert"
            className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            {ordersError}
          </p>
        )}

        <section aria-labelledby="order-overview-heading">
          <div className="mb-5">
            <h2 id="order-overview-heading" className="text-xl font-bold">
              Order Overview
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Counts update automatically when you change an order status.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {summaryCards.map((card) => (
              <article
                key={card.label}
                className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm"
              >
                <p className="text-sm font-semibold text-slate-600">
                  {card.label}
                </p>
                <p className="mt-3 text-3xl font-extrabold text-emerald-800">
                  {ordersLoaded ? card.value : "—"}
                </p>
                <p className="mt-1 text-xs text-slate-500">{card.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="all-orders-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="all-orders-heading" className="text-xl font-bold">
                All Customer Orders
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Status updates are saved to the PostgreSQL database.
              </p>
            </div>
            {ordersLoaded && (
              <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-semibold text-emerald-900">
                {orders.length} {orders.length === 1 ? "order" : "orders"}
              </span>
            )}
          </div>

          {!ordersLoaded ? (
            <p className="rounded-2xl border border-emerald-100 bg-white p-6 text-slate-600">
              Loading orders...
            </p>
          ) : orders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-emerald-200 bg-white p-10 text-center">
              <p className="text-4xl" aria-hidden="true">📦</p>
              <h3 className="mt-4 text-lg font-bold">No orders yet</h3>
              <p className="mt-2 text-sm text-slate-600">
                Customer orders will appear here after checkout.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <article
                  key={order.orderId}
                  className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Order ID
                      </p>
                      <p className="mt-1 break-all font-bold text-emerald-900">
                        {order.orderId}
                      </p>
                      <p className="mt-2 text-sm font-semibold">
                        {order.customer.fullName}
                      </p>
                      <p className="text-sm text-slate-500">
                        {order.customer.email}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`rounded-full px-3 py-1.5 text-sm font-bold ${formatStatus(order.status)}`}
                      >
                        {order.status}
                      </span>
                      <label className="sr-only" htmlFor={`admin-status-${order.orderId}`}>
                        Update status for order {order.orderId}
                      </label>
                      <select
                        id={`admin-status-${order.orderId}`}
                        value={order.status}
                        disabled={updatingOrderId === order.orderId}
                        onChange={(event) => {
                          const nextStatus = ORDER_STATUSES.find(
                            (status) => status === event.target.value
                          );

                          if (nextStatus) {
                            updateOrderStatus(order.orderId, nextStatus);
                          }
                        }}
                        className="min-h-11 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-950 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
                      >
                        {ORDER_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-5 md:grid-cols-[1fr_auto] md:items-end">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">
                        Products
                      </h3>
                      <ul className="mt-2 space-y-2">
                        {order.items.map((item) => (
                          <li
                            key={item.productId}
                            className="flex flex-wrap justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm"
                          >
                            <span className="font-medium">
                              {item.name} <span className="text-slate-500">× {item.quantity}</span>
                            </span>
                            <span className="font-semibold">
                              {formatPrice(item.subtotal)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-4 md:justify-end">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Order Date
                        </p>
                        <p className="mt-1 text-sm font-medium">
                          {order.orderDate}
                        </p>
                      </div>
                      <div className="md:text-right">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Total Amount
                        </p>
                        <p className="mt-1 text-xl font-extrabold text-emerald-800">
                          {formatPrice(order.total)}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <p className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Demo dashboard: this page and its order-management API are
          unauthenticated. Anyone with access to the site can view or update
          database orders; this is not suitable for production.
        </p>
      </div>
    </main>
  );
}
