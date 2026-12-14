const guides = {
  user: [
    {
      topic: /\b(payment|pay|bank|jazzcash|easypaisa|cod|cash|proof|paisa|screenshot)\b/i,
      path: "/checkout",
      label: "Open Checkout",
      answer: "At Checkout, choose Cash on Delivery or one of the payment methods shown. For a transfer, use the seller details shown on Checkout and submit the requested payment proof there.",
      urdu: "Checkout par Cash on Delivery ya koi available payment method select karein. Transfer ke liye Checkout par diye gaye seller details use karein aur payment proof wahin submit karein.",
    },
    {
      topic: /\b(order|orders|track|tracking|status|ship\w*|receiv\w*|deliver\w*)\b/i,
      path: "/my-orders",
      label: "Open My Orders",
      answer: "Open My Orders and find your order. You can see the current status for each seller’s part of the order. When an item marked Delivered reaches you, select Mark Received.",
      urdu: "My Orders kholein aur apna order dhoondein. Har seller ke item ka current status wahan dikhai deta hai. Item mil jaye aur status Delivered ho, to Mark Received select karein.",
    },
    {
      topic: /\b(cart|check\s*out|buy|purchase|kharid\w*|khareed\w*)\b/i,
      path: "/cart",
      label: "Open Cart",
      answer: "Open a product in Shop and select Add to Cart. Go to Cart to check the items and quantities, then continue to Checkout to enter delivery details and choose your payment method.",
      urdu: "Shop mein product khol kar Add to Cart karein. Cart mein items aur quantity check karein, phir Checkout par delivery details aur payment method select karein.",
    },
    {
      topic: /\b(wishlist|favou?rit\w*|save)\b/i,
      path: "/favorites",
      label: "Open Favorites",
      answer: "Select the heart or Add to Wishlist on a product page. You can find saved products again in Favorites.",
      urdu: "Product page par heart icon ya Add to Wishlist select karein. Saved products Favorites mein mil jayenge.",
    },
  ],
  seller: [
    {
      topic: /\b(stock|inventory|quantity|out of stock|restock)\b/i,
      path: "/seller/products",
      label: "Open Products",
      answer: "Open Products to check the stock count and availability of your listings. Enter the starting stock quantity when you create a listing.",
      urdu: "Apni listings ki quantity aur availability check karne ke liye Products kholein. Nayi listing banate waqt starting stock quantity enter karein.",
    },
    {
      topic: /\b(order|orders|track|tracking|status|ship\w*|deliver\w*)\b/i,
      path: "/seller/orders",
      label: "Open Seller Orders",
      answer: "Open Orders in your seller dashboard and expand the order. Use the status menu for your portion of the order to mark it Confirmed, Shipped, Out for Delivery, or Delivered as appropriate.",
      urdu: "Seller dashboard mein Orders kholein aur order expand karein. Apne items ka status zaroorat ke mutabiq Confirmed, Shipped, Out for Delivery ya Delivered select karein.",
    },
    {
      topic: /\b(payment|bank|jazzcash|easypaisa|plan|premium|subscription|settings)\b/i,
      path: "/seller/settings",
      label: "Open Seller Settings",
      answer: "Open Settings to review your seller profile, payment details, and plan. For payment proof submitted with an order, open that order from Orders.",
      urdu: "Seller profile, payment details aur plan ke liye Settings kholein. Order ka payment proof dekhne ke liye Orders mein woh order kholein.",
    },
    {
      topic: /\b(product|products|listing|listings|catalog|publish|upload)\b/i,
      path: "/seller/products/new",
      label: "Open Add Product",
      answer: "Open Products and select Add Product. Enter the name, category, price and stock, then add a clear description and product images before submitting the listing.",
      urdu: "Products mein Add Product select karein. Name, category, price aur stock enter karein, phir description aur product images add karke listing submit karein.",
    },
  ],
};

const romanUrdu = /\b(kaise|kese|kesay|kaisay|kahan|kidhar|kaisa|hai|hain|mein|mera|meri|mere|karna|karo|karun|karain|karein|chahiye|batao|mujhe|apna|apni)\b/i;
const MAX_MESSAGES = 9;
const MAX_MESSAGE_LENGTH = 1000;
const MAX_REQUESTS_PER_MINUTE = 10;
const requestsByAccount = new Map();
let requestWindowEnd = 0;

const hasRequestBudget = (account) => {
  const now = Date.now();
  if (now >= requestWindowEnd) {
    requestsByAccount.clear();
    requestWindowEnd = now + 60_000;
  }

  const count = requestsByAccount.get(account) || 0;
  if (count >= MAX_REQUESTS_PER_MINUTE) return false;
  requestsByAccount.set(account, count + 1);
  return true;
};

const getAiReply = async (apiKey, role, messages) => {
  const reference = guides[role].map(({ answer }) => answer).join("\n");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      model: process.env.OPENAI_HELP_DESK_MODEL?.trim() || "gpt-4o-mini",
      store: false,
      max_output_tokens: 400,
      instructions: [
        `You are the EliteMart help desk for a signed-in ${role === "seller" ? "shopkeeper" : "buyer"}.`,
        "Help with this website using the verified steps below and give brief, practical answers in the user's language, including Roman Urdu.",
        "Use plain text. Use page names instead of URLs. If something is unclear, ask one clarifying question.",
        "You have no tools or account records. Never claim to verify a payment, read a specific order, change inventory, or perform any action on the user's behalf. For account-specific questions, guide them to the relevant page.",
        "Never ask for passwords, OTPs, payment credentials, or private customer information. Only answer EliteMart support questions and do not invent website features or policies.",
        reference,
      ].join("\n"),
      input: messages,
    }),
  });

  if (!response.ok) throw new Error(`Provider responded with ${response.status}`);

  const result = await response.json();
  const text = (result.output || [])
    .filter((item) => item.type === "message" && item.role === "assistant")
    .flatMap((item) => item.content || [])
    .filter((item) => item.type === "output_text")
    .map((item) => item.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("Provider returned no reply");
  return text;
};

const replyToHelpDesk = async (req, res) => {
  const { messages } = req.body || {};
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > MAX_MESSAGES ||
    messages.length % 2 === 0 ||
    !messages.every((message, index) =>
      message?.role === (index % 2 === 0 ? "user" : "assistant") &&
      typeof message.content === "string" &&
      message.content.trim().length > 0 &&
      message.content.length <= MAX_MESSAGE_LENGTH
    )
  ) {
    return res.status(400).json({ message: "Please send a message of up to 1,000 characters." });
  }

  const role = req.userRole;
  const question = messages.at(-1).content;
  const guide = guides[role].find(({ topic }) => topic.test(question));
  const link = guide ? { path: guide.path, label: guide.label } : null;
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (apiKey && hasRequestBudget(`${role}:${req.user._id}`)) {
    try {
      const reply = await getAiReply(
        apiKey,
        role,
        messages.map(({ role: messageRole, content }) => ({ role: messageRole, content: content.trim() }))
      );
      return res.json({ reply, link, mode: "ai" });
    } catch (error) {
      console.warn("[Help desk] AI reply unavailable:", error.message);
    }
  }

  const inUrdu = romanUrdu.test(question);
  const topics = role === "seller"
    ? "adding products, checking stock, seller orders, or seller settings"
    : "tracking orders, checkout, payment, or saving products";
  const urduTopics = role === "seller"
    ? "product add karne, stock check karne, orders ya seller settings"
    : "order tracking, checkout, payment ya products save karne";
  const reply = guide
    ? (inUrdu ? guide.urdu : guide.answer)
    : inUrdu
      ? `Main ${urduTopics} mein madad kar sakta hoon. Aap ko kis step par help chahiye?`
      : `I can help with ${topics}. Which step do you need help with?`;

  return res.json({ reply, link, mode: "guide" });
};

module.exports = { replyToHelpDesk };
