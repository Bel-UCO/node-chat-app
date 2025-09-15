const io = require("socket.io-client");
const readline = require("readline");
const crypto = require("crypto");

const socket = io("http://localhost:3000");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: "> ",
});

let username = "";
let targetUsername = "";
let impersonatingUsername = "";
const users = new Map();
let hasInitialized = false; // pastikan init hanya diproses sekali

// ---------------- RSA & Helper ----------------
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

function encryptMessage(message, targetPubKey) {
  return crypto.publicEncrypt(targetPubKey, Buffer.from(message)).toString("base64");
}

function decryptMessage(ciphertext) {
  try {
    return crypto.privateDecrypt(privateKey, Buffer.from(ciphertext, "base64")).toString();
  } catch {
    return null;
  }
}

function signMessage(message) {
  return crypto.sign("sha256", Buffer.from(message), privateKey).toString("base64");
}

function verifySignature(message, signature, senderPubKey) {
  try {
    return crypto.verify("sha256", Buffer.from(message), senderPubKey, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

function makeHash(user, message) {
  return crypto.createHash("sha256").update(user + ":" + message).digest("hex");
}

// ---------------- CONNECT ----------------
socket.on("connect", () => {
  console.log("Connected to the server");

  rl.question("Enter your username: ", (input) => {
    username = input;
    console.log(`Welcome, ${username} to the chat`);

    socket.emit("registerPublicKey", {
      username,
      publicKey: publicKey.export({ type: "pkcs1", format: "pem" }),
    });

    rl.prompt();
  });
});

// ---------------- RECEIVE ----------------
socket.on("init", (keys) => {
  if (hasInitialized) return;
  keys.forEach(([user, key]) => users.set(user, key));
  hasInitialized = true;

  console.log(`\nThere are currently ${users.size} users in the chat`);
  users.forEach((_, u) => {
    if (u !== username) console.log(`${u} joined the chat`);
  });
  rl.prompt();
});

socket.on("newUser", (data) => {
  const { username: newUser, publicKey: pubKey } = data;
  users.set(newUser, pubKey);
  console.log(`${newUser} joined the chat`);
  rl.prompt();
});

socket.on("message", (data) => {
  const { username: sender, message, hash, signature } = data;
  const calculated = makeHash(sender, message);

  if (calculated !== hash) {
    console.log(`   WARNING: Message from ${sender} may have been changed!`);
    console.log(`   Received: "${message}"`);
  } else {
    let text = message;
    const decrypted = decryptMessage(message);
    if (decrypted) text = decrypted;

    if (sender !== username && users.has(sender)) {
      const senderPubKey = users.get(sender);
      const validSignature = verifySignature(message, signature, senderPubKey);
      if (!validSignature) {
        console.log(`   WARNING: This user (${sender}) is fake!`);
      }
    }

    if (sender !== username) console.log(`${sender}: ${text}`);
  }

  rl.prompt();
});

// ---------------- MESSAGE SENDING ----------------
rl.on("line", (message) => {
  if (!username || !message.trim()) return;

  const secretMatch = message.match(/^!secret (\w+)$/);
  const impersonateMatch = message.match(/^!impersonate (\w+)$/);

  if (secretMatch) {
    targetUsername = secretMatch[1];
    console.log(`Now secretly chatting with ${targetUsername}`);
  } else if (impersonateMatch) {
    impersonatingUsername = impersonateMatch[1];
    console.log(`Now impersonating as ${impersonatingUsername}`);
  } else if (message.match(/^!exit$/)) {
    if (targetUsername) {
      console.log(`No more secretly chatting with ${targetUsername}`);
      targetUsername = "";
    } else if (impersonatingUsername) {
      console.log(`Back to your original username: ${username}`);
      impersonatingUsername = "";
    }
  } else {
    let msgToSend = message;
    const sender = impersonatingUsername || username;

    if (targetUsername && users.has(targetUsername)) {
      const targetPubKey = users.get(targetUsername);
      msgToSend = encryptMessage(message, targetPubKey);
    }

    const hash = makeHash(sender, msgToSend);
    const signature = signMessage(msgToSend);

    socket.emit("message", {
      username: sender,
      message: msgToSend,
      hash,
      signature,
    });
  }

  rl.prompt();
});

// ---------------- DISCONNECT ----------------
socket.on("disconnect", () => {
  console.log("Server disconnected, Exiting...");
  rl.close();
  process.exit(0);
});

rl.on("SIGINT", () => {
  console.log("\nExiting...");
  socket.disconnect();
  rl.close();
  process.exit(0);
});
