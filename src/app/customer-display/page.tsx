"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

interface DisplayItem {
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

interface DisplayCart {
  shopName: string;
  upiId: string;
  items: DisplayItem[];
  subtotal: number;
  discount: number;
  total: number;
  orderType: "counter" | "takeaway" | "dine-in";
  tokenNumber: number | null;
}

const formatMoney = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);

export default function CustomerDisplayPage() {
  const [cart, setCart] = useState<DisplayCart | null>(null);

  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("kokan-pos-customer-display");
    channel.onmessage = (event: MessageEvent<DisplayCart>) => setCart(event.data);
    return () => channel.close();
  }, []);

  const upiUrl = cart?.upiId
    ? `upi://pay?pa=${encodeURIComponent(cart.upiId)}&pn=${encodeURIComponent(cart.shopName)}&am=${cart.total.toFixed(2)}&cu=INR`
    : null;

  return (
    <main className="customer-display-screen">
      <header className="customer-display-header">
        <div><span>KOKAN POS</span><strong>{cart?.shopName ?? "Customer display"}</strong></div>
        {cart?.tokenNumber ? <div className="customer-display-token"><span>{cart.orderType === "dine-in" ? "Table / dine-in" : "Takeaway"}</span><strong>#{String(cart.tokenNumber).padStart(2, "0")}</strong></div> : null}
      </header>
      <section className="customer-display-grid">
        <div className="customer-display-items">
          {cart?.items.length ? cart.items.map((item, index) => (
            <article key={`${item.name}-${index}`}><span><strong>{item.name}</strong><small>{item.quantity} × {formatMoney(item.unitPrice)}</small></span><strong>{formatMoney(item.lineTotal)}</strong></article>
          )) : <div className="customer-display-empty"><strong>Welcome</strong><span>Items will appear here as the cashier adds them.</span></div>}
        </div>
        <aside className="customer-display-total">
          {upiUrl && cart && cart.total > 0 && <div className="customer-display-qr"><QRCodeSVG value={upiUrl} size={150} level="M" includeMargin /><span>Scan to pay</span></div>}
          <div><span>Subtotal</span><strong>{formatMoney(cart?.subtotal ?? 0)}</strong></div>
          {(cart?.discount ?? 0) > 0 && <div><span>Discount</span><strong>-{formatMoney(cart?.discount ?? 0)}</strong></div>}
          <div className="customer-display-grand"><span>Total</span><strong>{formatMoney(cart?.total ?? 0)}</strong></div>
        </aside>
      </section>
    </main>
  );
}
