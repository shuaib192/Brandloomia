import { notFound } from "next/navigation";
import { orders } from "@/lib/mock";
import { OrderDetail } from "./order-detail";

export function generateStaticParams() {
  return orders.map((o) => ({ id: o.id }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = orders.find((o) => o.id === id || encodeURIComponent(o.id) === id);
  if (!order) notFound();
  return <OrderDetail order={order} />;
}
