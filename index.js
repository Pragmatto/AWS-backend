const express = require("express");
const cors = require("cors");
const { PrismaClient } = require("@prisma/client");

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Tolerate malformed JSON from webhook providers that send raw control chars
// (e.g. unescaped newlines in email bodies). body-parser exposes the raw body
// as err.body on entity.parse.failed errors.
function sanitizeJsonControlChars(input) {
  let output = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const code = input.charCodeAt(i);

    if (inString) {
      if (escaped) {
        output += char;
        escaped = false;
        continue;
      }

      if (char === "\\") {
        output += char;
        escaped = true;
        continue;
      }

      if (char === '"') {
        output += char;
        inString = false;
        continue;
      }

      if (code < 0x20) {
        switch (char) {
          case "\n":
            output += "\\n";
            break;
          case "\r":
            output += "\\r";
            break;
          case "\t":
            output += "\\t";
            break;
          case "\b":
            output += "\\b";
            break;
          case "\f":
            output += "\\f";
            break;
          default:
            output += `\\u${code.toString(16).padStart(4, "0")}`;
        }
        continue;
      }

      output += char;
      continue;
    }

    if (char === '"') {
      inString = true;
    }
    output += char;
  }

  return output;
}

app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed" && typeof err.body === "string") {
    try {
      const sanitized = sanitizeJsonControlChars(err.body);
      req.body = JSON.parse(sanitized);
      console.warn(
        `[json-parse-recovery] Recovered malformed JSON for ${req.method} ${req.originalUrl}`,
      );
      return next();
    } catch (recoveryError) {
      console.error(
        "[json-parse-recovery] Failed to recover malformed JSON:",
        recoveryError.message,
      );
    }
  }

  return next(err);
});

// 📌 Existing: Latest LeetCode data save chesukovadaniki variable
let latestLeetCodeData = null;

// ✅ Kotha: Solved count recipe nunchi vachina data save chesukovadaniki variable
let latestSolvedCountData = null;
const emailNotifications = [];

// ✅ Kotha: Workato Solved Count Webhook URL (updated to /event)
const SOLVED_COUNT_WEBHOOK_URL =
  process.env.WORKATO_SOLVED_COUNT_WEBHOOK_URL ||
  "https://webhooks.trial.workato.com/webhooks/rest/5fcc27e3-914d-42dd-b822-4d6d0217e4db/get-solved-count";

app.get("/", (req, res) => {
  console.log("[GET /] Health check hit -> Express server is running");
  res.send("Express server is running");
});

app.post("/api/email-notification", (req, res) => {
  console.log("\n==========================================");
  console.log(
    "[POST /api/email-notification] --- Email Received from Workato ---",
  );
  console.log("Full Body:", JSON.stringify(req.body, null, 2));

  const notificationEntry = {
    ...req.body,
    receivedAtServer: new Date().toISOString(),
  };

  // Existing data ki kotha data add chesthundi (kothadi mundu undalante unshift, chivaralo kavali ante push)
  emailNotifications.unshift(notificationEntry);

  console.log(
    `[POST /api/email-notification] Added to emailNotifications. Total count: ${emailNotifications.length}`,
  );
  console.log("==========================================\n");

  res.status(200).json({
    success: true,
    message: "Email notification stored successfully!",
    totalCount: emailNotifications.length,
    data: notificationEntry,
  });
});

app.get("/api/email-notifications", (req, res) => {
  console.log(
    `[GET /api/email-notifications] Requested by frontend. Returning ${emailNotifications.length} items`,
  );

  res.status(200).json({
    success: true,
    count: emailNotifications.length,
    data: emailNotifications,
  });
});

// 1. Workato nundi data vachi ikkada padtundi (Existing + Solved count data kooda collect chesthundi)
app.post("/", (req, res) => {
  console.log("\n==========================================");
  console.log("[POST /] --- Data Received from Workato ---");
  console.log("Full Body:", JSON.stringify(req.body, null, 2));

  // Existing behavior alage untundi
  latestLeetCodeData = req.body;
  console.log("[POST /] Saved to latestLeetCodeData");

  // Solved count payload (`username` + `leetcodeData`) aithe separate ga kooda store chesthundi
  if (
    req.body &&
    (req.body.leetcodeData !== undefined || req.body.username !== undefined)
  ) {
    latestSolvedCountData = req.body;
    console.log("[POST /] Saved to latestSolvedCountData:", {
      username: req.body.username,
      hasLeetcodeData: req.body.leetcodeData !== undefined,
    });
  }
  console.log("==========================================\n");

  res.status(200).json({
    message: "Data received successfully!",
    data: req.body,
  });
});

// 2. Existing: Frontend nundi button click chesinappudu ee data ni pampistundi
app.get("/api/get-leetcode", (req, res) => {
  console.log("[GET /api/get-leetcode] Requested by frontend");
  if (latestLeetCodeData) {
    console.log(
      "[GET /api/get-leetcode] Sending latestLeetCodeData:",
      JSON.stringify(latestLeetCodeData, null, 2),
    );
    res.status(200).json({ success: true, data: latestLeetCodeData });
  } else {
    console.log("[GET /api/get-leetcode] No data received yet from Workato!");
    res
      .status(404)
      .json({ success: false, message: "No data received yet from Workato!" });
  }
});

// ✅ Kotha 3. Frontend nundi "Fetch Solved Count" click chesinappudu Workato ni trigger chesthundi
app.post("/api/trigger-solved-count", async (req, res) => {
  try {
    const username = req.body?.username || "Charan_sala";
    console.log(
      `\n[POST /api/trigger-solved-count] Triggering Workato for solved count of: ${username}`,
    );
    console.log(
      `[POST /api/trigger-solved-count] Target URL: ${SOLVED_COUNT_WEBHOOK_URL}`,
    );

    const workatoResponse = await fetch(SOLVED_COUNT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });

    const responseText = await workatoResponse.text();
    console.log(
      `[POST /api/trigger-solved-count] Workato HTTP Status: ${workatoResponse.status}`,
    );
    console.log(
      `[POST /api/trigger-solved-count] Workato Raw Response: ${responseText}`,
    );

    let parsedData;
    try {
      parsedData = JSON.parse(responseText);
    } catch (e) {
      parsedData = { message: responseText };
    }

    console.log(
      "[POST /api/trigger-solved-count] Parsed Response:",
      JSON.stringify(parsedData, null, 2),
    );

    res.status(200).json({
      success: true,
      message: "Solved count trigger sent to Workato successfully!",
      data: parsedData,
    });
  } catch (error) {
    console.error(
      "[POST /api/trigger-solved-count] Error triggering solved count recipe:",
      error,
    );
    res.status(500).json({ success: false, error: error.message });
  }
});

// ✅ Kotha 4. Frontend nundi collect chesina solved count data ni return chesthundi
app.get("/api/get-solved-count", (req, res) => {
  console.log("[GET /api/get-solved-count] Requested by frontend");
  if (latestSolvedCountData) {
    console.log(
      "[GET /api/get-solved-count] Sending latestSolvedCountData:",
      JSON.stringify(latestSolvedCountData, null, 2),
    );
    res.status(200).json({ success: true, data: latestSolvedCountData });
  } else {
    console.log(
      "[GET /api/get-solved-count] No solved count data received yet from Workato!",
    );
    res.status(404).json({
      success: false,
      message: "No solved count data received yet from Workato!",
    });
  }
});

// Existing endpoint (100% unchanged flow + detailed console logs)
app.post("/api/trigger-leetcode", async (req, res) => {
  try {
    const workatoWebhookUrl =
      "https://webhooks.trial.workato.com/webhooks/rest/5fcc27e3-914d-42dd-b822-4d6d0217e4db/trigger";

    console.log(
      "\n[POST /api/trigger-leetcode] Triggering Workato / LeetCode fetch...",
    );

    const workatoResponse = await fetch(workatoWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "fetch_leetcode" }),
    });

    const responseText = await workatoResponse.text();
    console.log(
      `[POST /api/trigger-leetcode] Workato HTTP Status: ${workatoResponse.status}`,
    );
    console.log(
      `[POST /api/trigger-leetcode] Workato Raw Response: ${responseText}`,
    );

    let parsedData;
    try {
      parsedData = JSON.parse(responseText);
    } catch (e) {
      parsedData = { message: responseText };
    }

    console.log(
      "[POST /api/trigger-leetcode] Parsed Response:",
      JSON.stringify(parsedData, null, 2),
    );

    res.status(200).json({
      success: true,
      message: "Trigger sent to Workato successfully!",
      data: parsedData,
    });
  } catch (error) {
    console.error(
      "[POST /api/trigger-leetcode] Error triggering recipe:",
      error,
    );
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create a new post and store it in the database
app.post("/api/posts", async (req, res) => {
  try {
    const title = req.body?.title ?? req.body?.heading ?? req.body?.subject;
    const description = req.body?.description;

    if (!title || !description) {
      return res.status(400).json({
        success: false,
        message: "Subject/title and description are required",
      });
    }

    const post = await prisma.post.create({
      data: {
        title: String(title).trim(),
        description: String(description).trim(),
      },
    });

    console.log("[POST /api/posts] Post created:", post);

    res.status(201).json({
      success: true,
      message: "Post saved successfully",
      data: post,
    });
  } catch (error) {
    console.error("[POST /api/posts] Error creating post:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save post",
      error: error.message,
    });
  }
});

// ✅ New: Simple health/message endpoint for the "Say Hello" button.
// Added separately so none of the existing endpoints are changed.
app.get("/api/say-hello", (req, res) => {
  console.log("[GET /api/say-hello] Requested by frontend");
  res.status(200).json({
    success: true,
    message: "Hii I am Charan-Backend I am Running IN aws EC2 instance",
  });
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
