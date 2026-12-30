import React from "react";
import { getTenantBySlug } from "@/lib/tenant/resolve";
import { tenantDb } from "@/lib/db/scoped";
import { formatMoney } from "@/lib/money";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SweetForm } from "@/components/ui/sweet-form";
import {
  collectCodPaymentAction,
  markOrderShippedAction,
  cancelOrderAction,
} from "./actions";
import { ShoppingBag, CheckCircle2, Truck, XCircle } from "lucide-react";

export default async function TenantAdminOrdersPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;
  const tenant = await getTenantBySlug(tenantSlug);
  if (!tenant) return null;

  const db = await tenantDb(tenant._id);
  const orders = await db.orders.find({}, { sort: { createdAt: -1 }, limit: 100 }).toArray();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Orders</h1>
        <p className="text-sm text-slate-500 mt-1">
          Monitor and manage customer orders, Payment on Delivery collections, fulfillment, and cancellations.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          {orders.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-slate-800">No orders found</h3>
              <p className="text-sm mt-1">Orders placed on your storefront will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase font-semibold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Order Number</th>
                    <th className="px-6 py-3">Customer</th>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-6 py-3">Payment</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Items</th>
                    <th className="px-6 py-3 text-right">Total</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => {
                    const orderIdStr = order._id.toHexString();
                    const isCod = order.payment.provider === "cod";
                    const isPaymentCollected = order.payment.status === "succeeded";
                    const isUncollectedCod =
                      isCod &&
                      order.payment.status === "pending" &&
                      (order.status === "processing" || order.status === "shipped");
                    const canMarkShipped =
                      order.status === "paid" || order.status === "processing";

                    const statusVariant =
                      order.status === "paid" || order.status === "processing"
                        ? "success"
                        : order.status === "shipped" || order.status === "delivered"
                        ? "info"
                        : order.status === "cancelled" || order.status === "refunded"
                        ? "danger"
                        : "warning";

                    return (
                      <tr key={orderIdStr} className="hover:bg-slate-50/60">
                        <td className="px-6 py-4 font-bold text-slate-900">
                          #{order.orderNumber}
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-slate-900">{order.shippingAddress.name}</p>
                          <p className="text-xs text-slate-500">{order.email}</p>
                          {order.shippingAddress.phone && (
                            <p className="text-xs text-slate-400">{order.shippingAddress.phone}</p>
                          )}
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(order.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {isCod ? (
                            <div className="space-y-1">
                              <span className="block text-xs font-semibold text-slate-900">
                                Pay on Delivery
                              </span>
                              <Badge variant={isPaymentCollected ? "success" : "warning"}>
                                {isPaymentCollected ? "Collected" : order.payment.status === "cancelled" ? "Cancelled" : "Unpaid"}
                              </Badge>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="block text-xs font-semibold text-slate-900 capitalize">
                                Online ({order.payment.provider})
                              </span>
                              <Badge
                                variant={
                                  isPaymentCollected
                                    ? "success"
                                    : order.payment.status === "failed" || order.payment.status === "cancelled"
                                    ? "danger"
                                    : "warning"
                                }
                              >
                                {order.payment.status.replace("_", " ")}
                              </Badge>
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <Badge variant={statusVariant}>{order.status.replace("_", " ")}</Badge>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-700 whitespace-nowrap">
                          {order.items.reduce((s, i) => s + i.quantity, 0)} items
                        </td>
                        <td className="px-6 py-4 text-right font-black text-slate-900 whitespace-nowrap">
                          {formatMoney(order.total, order.currency)}
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {canMarkShipped && (
                              <SweetForm
                                action={markOrderShippedAction}
                                successTitle="Order Shipped!"
                                errorTitle="Action Failed"
                              >
                                <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                <input type="hidden" name="orderId" value={orderIdStr} />
                                <Button type="submit" size="sm" variant="outline" className="text-xs">
                                  <Truck className="w-3.5 h-3.5 mr-1" /> Mark Shipped
                                </Button>
                              </SweetForm>
                            )}

                            {isUncollectedCod && (
                              <>
                                <SweetForm
                                  action={collectCodPaymentAction}
                                  confirmTitle="Confirm Payment Received?"
                                  confirmText={`Mark Order #${order.orderNumber} (${formatMoney(order.total, order.currency)}) as paid and delivered?`}
                                  confirmButtonText="Mark Paid & Delivered"
                                  confirmDanger={false}
                                  successTitle="Payment Collected!"
                                  errorTitle="Action Failed"
                                >
                                  <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                  <input type="hidden" name="orderId" value={orderIdStr} />
                                  <Button
                                    type="submit"
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Mark Paid &amp; Delivered
                                  </Button>
                                </SweetForm>

                                <SweetForm
                                  action={cancelOrderAction}
                                  confirmTitle="Cancel Order?"
                                  confirmText={`Cancel Order #${order.orderNumber} and restock its items back to inventory?`}
                                  confirmButtonText="Yes, Cancel Order"
                                  confirmDanger
                                  successTitle="Order Cancelled"
                                  errorTitle="Action Failed"
                                >
                                  <input type="hidden" name="tenantSlug" value={tenantSlug} />
                                  <input type="hidden" name="orderId" value={orderIdStr} />
                                  <Button
                                    type="submit"
                                    size="sm"
                                    variant="outline"
                                    className="border-rose-300 text-rose-700 hover:bg-rose-50 text-xs"
                                  >
                                    <XCircle className="w-3.5 h-3.5 mr-1" /> Cancel
                                  </Button>
                                </SweetForm>
                              </>
                            )}

                            {!canMarkShipped && !isUncollectedCod && (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
