const express = require("express");
const { ethers } = require("ethers");
require("dotenv").config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 8080;
const RPC_URL =
  process.env.RPC_URL ||
  "https://polygon-amoy.g.alchemy.com/v2/oXHTn2clAmIiuGehfRIK-";

const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
const DEFAULT_TO = process.env.TO || "";
const CROSSMINT_API_KEY = process.env.CROSSMINT_API_KEY || "";

function maskKey(key) {
  if (!key) return "";
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

function logConfig() {
  console.log("[config] PORT:", PORT);
  console.log("[config] RPC_URL set:", Boolean(RPC_URL));
  console.log("[config] PRIVATE_KEY set:", Boolean(PRIVATE_KEY));
  console.log("[config] PRIVATE_KEY masked:", maskKey(PRIVATE_KEY));
  console.log("[config] TO set:", Boolean(DEFAULT_TO));
  console.log("[config] CROSSMINT_API_KEY set:", Boolean(CROSSMINT_API_KEY));
}

function buildDummyPayload() {
  return {
    mediaHash:
      "0x8f2a2e6b8e6d9b4b8a2d9f0c0a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7",
    perceptualHash: "pHash:8c3e7f12aa55b9c1",
    timeLocationCommitment:
      "2026-02-13T10:00:00Z|37.7749,-122.4194|nonce:12345",
    aiAuthenticityScore: 0.91,
  };
}

function requireEnv(res) {
  console.log("[/test-tx] env check:", {
    hasPrivateKey: Boolean(PRIVATE_KEY),
    hasRpcUrl: Boolean(RPC_URL),
  });
  if (!PRIVATE_KEY) {
    res.status(400).json({
      error: "Missing PRIVATE_KEY env var with a funded Amoy wallet.",
    });
    return false;
  }
  return true;
}

app.get("/", (req, res) => {
  console.log("[/]");
  res.json({
    ok: true,
    message: "Amoy test tx server running",
  });
});

app.post("/test-tx", async (req, res) => {
  console.log("[/test-tx] request body:", req.body);
  if (!requireEnv(res)) return;

  const payload = {
    ...buildDummyPayload(),
    ...(req.body || {}),
  };

  try {
    console.log("[/test-tx] building provider...");
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    console.log("[/test-tx] building wallet...");
    const wallet = new ethers.Wallet(PRIVATE_KEY, provider);

    const to = DEFAULT_TO || wallet.address;
    const data = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify(payload)));

    console.log("[/test-tx] sending tx...", {
      to,
      dataBytes: data.length / 2 - 1,
    });
    const tx = await wallet.sendTransaction({
      to,
      value: 0,
      data,
    });

    console.log("[/test-tx] tx sent:", tx.hash);
    res.json({
      ok: true,
      network: "polygon-amoy",
      txHash: tx.hash,
      payload,
    });
  } catch (err) {
    console.error("[/test-tx] error:", err);
    res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

app.get("/latest-block", async (req, res) => {
  try {
    console.log("[/latest-block] fetching latest block...");
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const latestBlock = await provider.getBlockNumber();
    const blockData = await provider.getBlock(latestBlock);

    res.json({
      ok: true,
      latestBlock,
      blockData,
    });
  } catch (err) {
    console.error("[/latest-block] error:", err);
    res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

app.get("/tx/:hash", async (req, res) => {
  try {
    console.log("[/tx/:hash] hash:", req.params.hash);
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const tx = await provider.getTransaction(req.params.hash);
    if (!tx) {
      return res
        .status(404)
        .json({ ok: false, error: "Transaction not found" });
    }

    let decodedPayload = null;
    try {
      const utf8 = ethers.toUtf8String(tx.data);
      decodedPayload = JSON.parse(utf8);
    } catch {
      decodedPayload = null;
    }

    res.json({
      ok: true,
      tx,
      decodedPayload,
    });
  } catch (err) {
    console.error("[/tx/:hash] error:", err);
    res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

let crossmintClient = null;

async function getCrossmintWallets() {
  if (crossmintClient) return crossmintClient;
  if (!CROSSMINT_API_KEY) {
    throw new Error("Missing CROSSMINT_API_KEY env var.");
  }
  const sdk = await import("@crossmint/wallets-sdk");
  const crossmint = sdk.createCrossmint({
    apiKey: CROSSMINT_API_KEY,
  });
  crossmintClient = sdk.CrossmintWallets.from(crossmint);
  return crossmintClient;
}

app.post("/crossmint/wallet", async (req, res) => {
  console.log("[/crossmint/wallet] request body:", req.body);
  try {
    const {
      chain,
      signerType,
      signerEmail,
      signerAddress,
      alias,
      mode,
    } = req.body || {};

    if (!chain) {
      return res
        .status(400)
        .json({ ok: false, error: "chain is required" });
    }
    if (!signerType) {
      return res
        .status(400)
        .json({ ok: false, error: "signerType is required" });
    }

    const signer =
      signerType === "email"
        ? { type: "email", email: signerEmail }
        : signerType === "external-wallet"
        ? { type: "external-wallet", address: signerAddress }
        : { type: signerType };

    if (signerType === "email" && !signerEmail) {
      return res
        .status(400)
        .json({ ok: false, error: "signerEmail is required for email signer" });
    }
    if (signerType === "external-wallet" && !signerAddress) {
      return res.status(400).json({
        ok: false,
        error: "signerAddress is required for external-wallet signer",
      });
    }

    const crossmintWallets = await getCrossmintWallets();
    const createFn =
      mode === "getOrCreate"
        ? crossmintWallets.getOrCreateWallet.bind(crossmintWallets)
        : crossmintWallets.createWallet.bind(crossmintWallets);

    const wallet = await createFn({
      chain,
      signer,
      alias,
    });

    res.json({ ok: true, wallet });
  } catch (err) {
    console.error("[/crossmint/wallet] error:", err);
    res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

app.get("/crossmint/wallet/:walletId/balances", async (req, res) => {
  try {
    const { walletId } = req.params;
    const tokens = req.query.tokens
      ? String(req.query.tokens)
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const crossmintWallets = await getCrossmintWallets();
    const wallet = await crossmintWallets.getWallet(walletId);
    const balances = await wallet.balances(tokens);

    res.json({ ok: true, balances });
  } catch (err) {
    console.error("[/crossmint/wallet/:walletId/balances] error:", err);
    res.status(500).json({
      ok: false,
      error: err.message || String(err),
    });
  }
});

app.listen(PORT, () => {
  logConfig();
  console.log(`Server listening on http://localhost:${PORT}`);
});
