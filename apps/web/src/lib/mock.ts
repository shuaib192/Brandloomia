export type OrderStatus = "paid" | "pending" | "refunded" | "failed";

export interface Order {
  id: string;
  customer: string;
  email: string;
  amount: number;
  items: number;
  status: OrderStatus;
  date: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  sold: number;
  status: "active" | "draft" | "archived";
  color: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  orders: number;
  spent: number;
  last: string;
}

export interface Site {
  id: string;
  name: string;
  domain: string;
  status: "live" | "draft";
  visits: number;
  conversion: string;
  color: string;
}

export const ngn = (n: number) => `₦${n.toLocaleString("en-NG")}`;

export const dashboardStats = [
  { label: "Revenue (30d)", value: "₦4.82M", delta: "+18.2%", up: true },
  { label: "Orders", value: "1,284", delta: "+9.4%", up: true },
  { label: "Customers", value: "3,910", delta: "+12.1%", up: true },
  { label: "Conversion rate", value: "3.8%", delta: "-0.4%", up: false },
];

export const revenueSeries = [32, 38, 35, 46, 52, 49, 61, 58, 67, 72, 69, 84];
export const revenueLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const traffic = [
  { label: "Direct", value: 38, color: "#d95a30" },
  { label: "Instagram", value: 27, color: "#e9993f" },
  { label: "Search", value: 21, color: "#8faa68" },
  { label: "Referral", value: 14, color: "#e9b45a" },
];

export const recentOrders: Order[] = [
  { id: "#ORD-1042", customer: "Chiamaka Nwosu", email: "chiamaka@mail.com", amount: 42500, items: 3, status: "paid", date: "2 min ago" },
  { id: "#ORD-1041", customer: "Tunde Bello", email: "tunde@mail.com", amount: 18500, items: 1, status: "paid", date: "18 min ago" },
  { id: "#ORD-1040", customer: "Grace Adeyemi", email: "grace@mail.com", amount: 96000, items: 5, status: "pending", date: "42 min ago" },
  { id: "#ORD-1039", customer: "Emeka Obi", email: "emeka@mail.com", amount: 7200, items: 2, status: "paid", date: "1 hr ago" },
  { id: "#ORD-1038", customer: "Fatima Sani", email: "fatima@mail.com", amount: 23400, items: 2, status: "refunded", date: "2 hr ago" },
  { id: "#ORD-1037", customer: "David Okoro", email: "david@mail.com", amount: 51200, items: 4, status: "paid", date: "3 hr ago" },
  { id: "#ORD-1036", customer: "Blessing Eze", email: "blessing@mail.com", amount: 9900, items: 1, status: "failed", date: "4 hr ago" },
  { id: "#ORD-1035", customer: "Yusuf Ibrahim", email: "yusuf@mail.com", amount: 34800, items: 3, status: "paid", date: "5 hr ago" },
];

export const topProducts = [
  { name: "Sourdough Loaf", units: 214, revenue: 535000, color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { name: "Cinnamon Roll", units: 168, revenue: 302400, color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { name: "Butter Croissant", units: 151, revenue: 271800, color: "linear-gradient(135deg,#e9b45a,#b45309)" },
  { name: "Chocolate Tart", units: 97, revenue: 242500, color: "linear-gradient(135deg,#a9c07a,#4d5f3a)" },
];

export const activity = [
  { text: "New order from Chiamaka Nwosu", time: "2 min", tint: "bg-lime/15 text-lime" },
  { text: "Payout of ₦1.2M sent to GTBank", time: "26 min", tint: "bg-brand-2/15 text-brand-2" },
  { text: "Product “Cinnamon Roll” is low on stock", time: "1 hr", tint: "bg-amber/15 text-amber" },
  { text: "New 5★ review on Maison template", time: "2 hr", tint: "bg-brand-3/15 text-brand-3" },
  { text: "Ada Obi updated site theme", time: "4 hr", tint: "bg-white/10 text-muted" },
];

export const orders: Order[] = [
  ...recentOrders,
  { id: "#ORD-1034", customer: "Ngozi Kalu", email: "ngozi@mail.com", amount: 15000, items: 1, status: "paid", date: "6 hr ago" },
  { id: "#ORD-1033", customer: "Samuel Ade", email: "samuel@mail.com", amount: 67000, items: 4, status: "paid", date: "8 hr ago" },
  { id: "#ORD-1032", customer: "Halima Bello", email: "halima@mail.com", amount: 4300, items: 1, status: "pending", date: "9 hr ago" },
  { id: "#ORD-1031", customer: "Peter Uche", email: "peter@mail.com", amount: 28600, items: 2, status: "paid", date: "11 hr ago" },
];

export const products: Product[] = [
  { id: "p1", name: "Sourdough Loaf", category: "Bread", price: 2500, stock: 42, sold: 214, status: "active", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { id: "p2", name: "Cinnamon Roll", category: "Pastry", price: 1800, stock: 8, sold: 168, status: "active", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { id: "p3", name: "Butter Croissant", category: "Pastry", price: 1800, stock: 65, sold: 151, status: "active", color: "linear-gradient(135deg,#e9b45a,#b45309)" },
  { id: "p4", name: "Chocolate Tart", category: "Cake", price: 2500, stock: 23, sold: 97, status: "active", color: "linear-gradient(135deg,#a9c07a,#4d5f3a)" },
  { id: "p5", name: "Red Velvet Slice", category: "Cake", price: 3200, stock: 0, sold: 76, status: "draft", color: "linear-gradient(135deg,#b6472a,#7a2e18)" },
  { id: "p6", name: "Banana Bread", category: "Bread", price: 2000, stock: 31, sold: 64, status: "active", color: "linear-gradient(135deg,#e9993f,#b45309)" },
  { id: "p7", name: "Macaron Box (6)", category: "Pastry", price: 5500, stock: 14, sold: 58, status: "active", color: "linear-gradient(135deg,#e9b45a,#7c2d12)" },
  { id: "p8", name: "Ginger Cookie Pack", category: "Cookie", price: 1500, stock: 0, sold: 47, status: "archived", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
];

export const customers: Customer[] = [
  { id: "c1", name: "Chiamaka Nwosu", email: "chiamaka@mail.com", orders: 14, spent: 428500, last: "2 min ago" },
  { id: "c2", name: "Tunde Bello", email: "tunde@mail.com", orders: 9, spent: 213400, last: "18 min ago" },
  { id: "c3", name: "Grace Adeyemi", email: "grace@mail.com", orders: 22, spent: 1_180_000, last: "42 min ago" },
  { id: "c4", name: "Emeka Obi", email: "emeka@mail.com", orders: 3, spent: 28_900, last: "1 hr ago" },
  { id: "c5", name: "Fatima Sani", email: "fatima@mail.com", orders: 7, spent: 156_300, last: "2 hr ago" },
  { id: "c6", name: "David Okoro", email: "david@mail.com", orders: 11, spent: 392_800, last: "3 hr ago" },
  { id: "c7", name: "Blessing Eze", email: "blessing@mail.com", orders: 2, spent: 14_700, last: "4 hr ago" },
  { id: "c8", name: "Yusuf Ibrahim", email: "yusuf@mail.com", orders: 6, spent: 178_200, last: "5 hr ago" },
];

export const sites: Site[] = [
  { id: "s1", name: "Ada's Bakery", domain: "ada-bakery.brandloomia.com", status: "live", visits: 12840, conversion: "4.2%", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { id: "s2", name: "Palm & Co. Shortlets", domain: "palmco.brandloomia.com", status: "live", visits: 6210, conversion: "3.1%", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
  { id: "s3", name: "Northwind Studio", domain: "northwind.brandloomia.com", status: "draft", visits: 0, conversion: "—", color: "linear-gradient(135deg,#2b2b3d,#0a0705)" },
];
