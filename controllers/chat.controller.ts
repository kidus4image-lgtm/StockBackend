import { Response } from "express";
import prisma from "../config/database";
import { GEMINI_API_KEY } from "../config/env";
import { AuthenticatedRequest } from "../middleware/request";

export async function chat(req: AuthenticatedRequest, res: Response) {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(500).json({
        error:
          "Gemini API key not configured. Set GEMINI_API_KEY in your .env file.",
      });
    }

    const { message, history } = req.body;
    if (!message) return res.status(400).json({ error: "Message is required" });

    // Fetch invoices (last 30)
    const invoices = await prisma.invoice.findMany({
      include: { customer: true, payments: true, salesRep: true },
      orderBy: { id: "desc" },
      take: 30,
    });

    // Fetch customer summaries
    const customerSummary = await prisma.customer.findMany({
      select: {
        id: true,
        customerName: true,
        balance: true,
        totalPurchase: true,
        totalPayed: true,
        waitDays: true,
      },
      orderBy: { totalPurchase: "desc" },
      take: 20,
    });

    // Fetch products with their batches (stock levels)
    const products = await prisma.product.findMany({
      where: { isDeleted: false },
      include: {
        batches: {
          select: {
            quantity: true,
            reservedQuantity: true,
            purchasePrice: true,
          },
        },
      },
      take: 30,
    });

    // Fetch orders (last 20)
    const orders = await prisma.order.findMany({
      include: { customer: true },
      orderBy: { id: "desc" },
      take: 20,
    });

    // Fetch payments (last 30)
    const payments = await prisma.payment.findMany({
      include: { invoice: { include: { customer: true } } },
      orderBy: { id: "desc" },
      take: 30,
    });

    // Fetch corporate banks
    const banks = await prisma.bank.findMany({
      take: 20,
    });

    // Fetch employee salesperson performance
    const salespersonPerformance = await prisma.employee.findMany({
      select: {
        id: true,
        firstName: true,
        lastName: true,
        idNumber: true,
        invoices: {
          select: {
            amount: true,
          },
        },
      },
    });

    // Format sales reps data
    const salesRepSummary = salespersonPerformance
      .map((e) => {
        const totalInvoiced = e.invoices.reduce(
          (sum, inv) => sum + inv.amount,
          0,
        );
        return `- ${e.firstName} ${e.lastName} (ID: ${e.idNumber}): Total Sales $${totalInvoiced.toLocaleString()}, Invoices count: ${e.invoices.length}`;
      })
      .join("\n");

    // Format products stock data
    const productSummary = products
      .map((p) => {
        const totalStock = p.batches.reduce((sum, b) => sum + b.quantity, 0);
        const totalReserved = p.batches.reduce(
          (sum, b) => sum + b.reservedQuantity,
          0,
        );
        const avgCost =
          p.batches.length > 0
            ? p.batches.reduce((sum, b) => sum + b.purchasePrice, 0) /
              p.batches.length
            : p.price * 0.7; // default cost approximation if no batches
        const stockValue = totalStock * avgCost;
        return `- Product: ${p.name}, SKU: ${p.sku}, Price: $${p.price}, Available Stock: ${totalStock - totalReserved}, Total Stock: ${totalStock}, Reserved: ${totalReserved}, Avg Unit Cost: $${avgCost.toFixed(2)}, Est. Stock Value: $${stockValue.toLocaleString()}`;
      })
      .join("\n");

    // Format payments data
    const paymentSummary = payments
      .map((p) => {
        const customerName = p.invoice?.customer?.customerName || "N/A";
        return `- Payment of $${p.amount.toLocaleString()} via ${p.paymentMethod} (Bank: ${p.bank || "N/A"}, Status: ${p.status}, Customer: ${customerName}, Received: ${p.receivedDate?.toISOString().split("T")[0] || "N/A"})`;
      })
      .join("\n");

    // Format corporate banks data
    const bankSummary = banks
      .map((b) => {
        return `- Bank Name: ${b.bankName}, Branch: ${b.branchName || "N/A"}, Account #: ${b.accountNumber}`;
      })
      .join("\n");

    const context = `
You are RetailFlow AI, an intelligent assistant for a premium retail inventory, sales, and payment management system named "RetailFlow".
Answer the user's questions using the provided retail data.

Current application data:
1. Invoices (last 30):
${invoices.map((i) => `- Invoice #${i.invoiceNumber || i.id}: Customer: ${i.customer.customerName}, Amount: $${i.amount}, Remaining: $${i.remainingPayment}, Due: ${i.paymentDate?.toISOString().split("T")[0] || "N/A"}, Status: ${i.status}`).join("\n")}

2. Customers (top 20 by purchase):
${customerSummary.map((c) => `- Customer Name: ${c.customerName}, Balance: $${c.balance}, Total Purchase: $${c.totalPurchase}, Total Paid: $${c.totalPayed}, Wait Days: ${c.waitDays || 0}`).join("\n")}

3. Products & Stock Levels:
${productSummary}

4. Orders (last 20):
${orders.map((o) => `- Order #${o.orderNumber || o.id}: Customer: ${o.customer.customerName}, Amount: $${o.totalAmount}, Status: ${o.status}, Sales Type: ${o.salesType}`).join("\n")}

5. Sales Person (Employee) Performance:
${salesRepSummary}

6. Payments (last 30):
${paymentSummary}

7. Corporate Banks:
${bankSummary}
    `;

    const systemInstruction = `
You are RetailFlow AI, a premium retail management assistant.
You must analyze the user's question relative to the provided retail data.
You must reply in a specific JSON format matching the schema below.
Response Schema:
{
  "rawContent": "A detailed, markdown-formatted text response using **bold** and *italic* for emphasis.",
  "response": {
    "blocks": [
      {
        "type": "text",
        "content": "A detailed, markdown-formatted text response."
      },
      {
        "type": "table",
        "title": "A descriptive title for the table",
        "headers": ["Column 1", "Column 2", ...],
        "rows": [
          ["Value 1", "Value 2", ...],
          ...
        ]
      },
      {
        "type": "chart",
        "title": "A descriptive title for the chart",
        "chartType": "bar", // can be 'bar', 'line', or 'pie'
        "data": [
          { "name": "Category A", "value": 100 },
          { "name": "Category B", "value": 150 }
        ],
        "dataKeys": {
          "x": "name",
          "y": "value"
        }
      }
    ]
  }
}

Guidelines:
- Return ONLY the JSON object. Do not include markdown code block syntax (like \`\`\`json) in your response; output raw JSON only.
- If the user's question involves listings or comparisons, generate a "table" block in addition to the "text" block.
- If the user's question involves trend data, distributions, or financial amounts, generate a "chart" block in addition to the "text" block.
- If the question is simple, just return a "text" block inside the "blocks" array.
- Make sure to populate both "rawContent" at the root and "content" in the text block.
- The charts and tables should strictly use the retail data provided in the prompt.
- Keep the response accurate, clean, and data-driven.
    `;

    // Map conversation history
    const contents: any[] = [];
    if (history && Array.isArray(history)) {
      for (const turn of history) {
        contents.push({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: turn.content }],
        });
      }
    }
    // Finally add the current user message with context
    contents.push({
      role: "user",
      parts: [{ text: `${context}\n\nUser Question: ${message}` }],
    });

    // Call Gemini API (Free tier: 1,500 req/day, 1M tokens/min)
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents,
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      return res.status(500).json({ error: `Gemini API error: ${errorText}` });
    }

    const result = await response.json();
    const candidateText = result.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      return res
        .status(500)
        .json({ error: "No content received from Gemini API" });
    }

    // Parse the JSON output from Gemini
    let jsonResponse;
    try {
      jsonResponse = JSON.parse(candidateText.trim());
    } catch (parseErr) {
      jsonResponse = {
        rawContent: candidateText,
        response: {
          blocks: [
            {
              type: "text",
              content: candidateText,
            },
          ],
        },
      };
    }

    // Return format matches frontend expectation
    res.json({
      reply: jsonResponse.rawContent,
      rawContent: jsonResponse.rawContent,
      response: jsonResponse.response,
    });
  } catch (err: any) {
    console.error("AI Chat Error:", err);
    res
      .status(500)
      .json({ error: "AI chat failed: " + (err.message || "Unknown error") });
  }
}
