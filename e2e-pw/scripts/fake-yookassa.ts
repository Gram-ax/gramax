#!/usr/bin/env bun
/**
 * A stand-in for the YooKassa API that GES Cloud talks to in e2e runs, kept in memory for one run.
 *
 *   bun scripts/fake-yookassa.ts
 *
 *   GES_E2E_YOOKASSA_PORT  port to listen on (default 8090); GES gets http://127.0.0.1:<port>/v3 as YOOKASSA_API_URL
 *   GES_E2E_YOOKASSA_WEBHOOK_URL  where the payment notifications go (GES's /enterprise-cloud/webhooks/yookassa)
 *
 * A payment with a saved method succeeds at once, as an autopayment does. Any other one waits on a confirmation page
 * with "Pay" and "Decline": the choice settles the payment and notifies GES, which reads the payment back from the API.
 */

type Amount = { value: string; currency: string };

type FakeCard = { last4: string; expiry_year: string; expiry_month: string; card_type: string };

type FakePaymentMethod = { id: string; type: "bank_card"; saved: boolean; title: string; card: FakeCard };

type FakePayment = {
	id: string;
	status: "pending" | "succeeded" | "canceled";
	paid: boolean;
	amount: Amount;
	description?: string;
	metadata?: Record<string, string>;
	confirmation?: { type: "redirect"; confirmation_url: string };
	payment_method?: FakePaymentMethod;
	cancellation_details?: { party: string; reason: string };
	created_at: string;
};

type CreatePaymentBody = {
	amount: Amount;
	description?: string;
	metadata?: Record<string, string>;
	payment_method_id?: string;
	save_payment_method?: boolean;
};

const PORT = Number(process.env.GES_E2E_YOOKASSA_PORT ?? 8090);
const WEBHOOK_URL = process.env.GES_E2E_YOOKASSA_WEBHOOK_URL;
const ORIGIN = `http://127.0.0.1:${PORT}`;

const CARD: FakeCard = { last4: "4444", expiry_year: "2030", expiry_month: "12", card_type: "MasterCard" };

const payments = new Map<string, FakePayment>();
const paymentsByIdempotenceKey = new Map<string, FakePayment>();
const savesPaymentMethod = new Set<string>();

const newPaymentMethod = (saved: boolean, id: string = crypto.randomUUID()): FakePaymentMethod => ({
	id,
	type: "bank_card",
	saved,
	title: `Bank card *${CARD.last4}`,
	card: CARD,
});

const createPayment = (body: CreatePaymentBody): FakePayment => {
	const id = crypto.randomUUID();
	const base = {
		id,
		amount: body.amount,
		description: body.description,
		metadata: body.metadata,
		created_at: new Date().toISOString(),
	};
	if (body.payment_method_id)
		return {
			...base,
			status: "succeeded",
			paid: true,
			payment_method: newPaymentMethod(true, body.payment_method_id),
		};

	if (body.save_payment_method) savesPaymentMethod.add(id);
	return {
		...base,
		status: "pending",
		paid: false,
		confirmation: { type: "redirect", confirmation_url: `${ORIGIN}/confirm/${id}` },
	};
};

// GES answers 503 while it has not stored the payment it has just created; the provider keeps retrying, so does this.
const notifyGes = async (payment: FakePayment) => {
	if (!WEBHOOK_URL) throw new Error("GES_E2E_YOOKASSA_WEBHOOK_URL is not set");
	const event = payment.status === "succeeded" ? "payment.succeeded" : "payment.canceled";
	for (let attempt = 0; attempt < 10; attempt++) {
		const response = await fetch(WEBHOOK_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ type: "notification", event, object: payment }),
		});
		if (response.ok) return;
		if (response.status !== 503) throw new Error(`GES rejected the ${event} notification: HTTP ${response.status}`);
		await Bun.sleep(500);
	}
	throw new Error(`GES kept answering 503 to the ${event} notification`);
};

const settle = async (payment: FakePayment, outcome: "pay" | "decline") => {
	if (outcome === "pay")
		Object.assign(payment, {
			status: "succeeded",
			paid: true,
			payment_method: newPaymentMethod(savesPaymentMethod.has(payment.id)),
		});
	else
		Object.assign(payment, {
			status: "canceled",
			cancellation_details: { party: "payment_network", reason: "card_expired" },
		});
	await notifyGes(payment);
};

const html = (title: string, body: string) =>
	new Response(
		`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`,
		{
			headers: { "Content-Type": "text/html; charset=utf-8" },
		},
	);

const confirmationPage = (payment: FakePayment) =>
	html(
		"YooKassa payment",
		`<h1>YooKassa payment</h1>
		<p>${payment.amount.value} ${payment.amount.currency}</p>
		<form method="post" action="/confirm/${payment.id}/pay"><button type="submit">Pay</button></form>
		<form method="post" action="/confirm/${payment.id}/decline"><button type="submit">Decline</button></form>`,
	);

const notFound = () => Response.json({ type: "error", code: "not_found" }, { status: 404 });

Bun.serve({
	port: PORT,
	hostname: "127.0.0.1",
	async fetch(request) {
		const { pathname } = new URL(request.url);
		const [, root, id, action] = pathname.split("/");

		if (request.method === "POST" && pathname === "/v3/payments") {
			const key = request.headers.get("Idempotence-Key");
			const existing = key ? paymentsByIdempotenceKey.get(key) : undefined;
			if (existing) return Response.json(existing);
			const payment = createPayment((await request.json()) as CreatePaymentBody);
			payments.set(payment.id, payment);
			if (key) paymentsByIdempotenceKey.set(key, payment);
			return Response.json(payment);
		}

		if (request.method === "GET" && root === "v3" && id === "payments" && action) {
			const payment = payments.get(action);
			return payment ? Response.json(payment) : notFound();
		}

		if (root === "confirm" && id) {
			const payment = payments.get(id);
			if (!payment) return notFound();
			if (request.method === "GET" && !action) return confirmationPage(payment);
			if (request.method === "POST" && (action === "pay" || action === "decline")) {
				if (payment.status === "pending") await settle(payment, action);
				return html(
					"YooKassa payment",
					`<h1>${payment.status === "succeeded" ? "Payment succeeded" : "Payment declined"}</h1>`,
				);
			}
		}

		if (pathname === "/health") return new Response("ok");
		return notFound();
	},
});

console.error(`fake YooKassa on ${ORIGIN}`);
