// ============================================================
//  HYOKO COUPLE FINANCIAL TRACKER — Google Apps Script
//  Telegram Bot + Google Sheets Integration
//  Features: Multi-user, Commands, Budget Alerts, Bahasa Indonesia
// ============================================================

// ===== CONFIGURATION — EDIT THIS SECTION =====
const CONFIG = {
  BOT_TOKEN: "8794288819:AAFmBLK_CGUkXOSxEX5kLD7RpPukCFO1dic",
  SHEET_NAME: "expenses_log",
  BUDGET_SHEET: "budget_config",
  ALLOWED_USERS: {
    "1217374954": "Hans",
  },
  CURRENCY: "Rp",
  DEFAULT_BUDGET: 5000000
};

// ===== KATEGORI =====
const CATEGORIES = {
  "makan": "Makanan", "minum": "Makanan", "food": "Makanan", "nasi": "Makanan",
  "gado": "Makanan", "soto": "Makanan", "bakso": "Makanan", "mie": "Makanan",
  "ayam": "Makanan", "ikan": "Makanan", "sayur": "Makanan", "buah": "Makanan",
  "snack": "Makanan", "kopi": "Makanan", "teh": "Makanan", "jus": "Makanan",
  "minuman": "Makanan", "resto": "Makanan", "warung": "Makanan", "cafe": "Makanan",
  "pizza": "Makanan", "burger": "Makanan", "sushi": "Makanan", "boba": "Makanan",

  "transport": "Transportasi", "transportasi": "Transportasi", "ojek": "Transportasi",
  "gojek": "Transportasi", "grab": "Transportasi", "taxi": "Transportasi",
  "bus": "Transportasi", "kereta": "Transportasi", "train": "Transportasi",
  "parkir": "Transportasi", "bensin": "Transportasi", "bbm": "Transportasi",
  "tol": "Transportasi", "ongkir": "Transportasi", "maxim": "Transportasi",
  "indriver": "Transportasi", "damri": "Transportasi",

  "hiburan": "Hiburan", "entertainment": "Hiburan", "film": "Hiburan",
  "movie": "Hiburan", "bioskop": "Hiburan", "cinema": "Hiburan",
  "netflix": "Hiburan", "spotify": "Hiburan", "youtube": "Hiburan",
  "steam": "Hiburan", "playstation": "Hiburan", "xbox": "Hiburan",
  "konser": "Hiburan", "tiket": "Hiburan", "karaoke": "Hiburan",
  "bowling": "Hiburan", "nonton": "Hiburan",

  "belanja": "Belanja", "shopping": "Belanja", "baju": "Belanja",
  "beli": "Belanja", "mall": "Belanja", "pasar": "Belanja", "toko": "Belanja",
  "sepatu": "Belanja", "tas": "Belanja", "aksesoris": "Belanja",
  "shopee": "Belanja", "tokopedia": "Belanja", "lazada": "Belanja",

  "saham": "Saham", "stock": "Saham", "investasi": "Saham",
  "dividen": "Saham", "sekuritas": "Saham", "bjp": "Saham",
  "emitent": "Saham", "pasar modal": "Saham", "idx": "Saham",

  "crypto": "Crypto", "bitcoin": "Crypto", "btc": "Crypto",
  "ethereum": "Crypto", "eth": "Crypto", "binance": "Crypto",
  "bnb": "Crypto", "ripple": "Crypto", "xrp": "Crypto",
  "dogecoin": "Crypto", "doge": "Crypto", "solana": "Crypto",
  "sol": "Crypto", "token": "Crypto", "nft": "Crypto",
  "defi": "Crypto", "blockchain": "Crypto", "wallet": "Crypto",

  "tagihan": "Tagihan", "listrik": "Tagihan", "air": "Tagihan",
  "internet": "Tagihan", "wifi": "Tagihan", "pulsa": "Tagihan",
  "kuota": "Tagihan", "indihome": "Tagihan", "firstmedia": "Tagihan",
  "rent": "Tagihan", "kos": "Tagihan", "sewa": "Tagihan",

  "skill": "Edukasi", "course": "Edukasi", "kuliah": "Edukasi",
  "belajar": "Edukasi", "buku": "Edukasi", "seminar": "Edukasi",
  "workshop": "Edukasi", "pelatihan": "Edukasi", "sertifikasi": "Edukasi",
  "udemy": "Edukasi", "coursera": "Edukasi", "les": "Edukasi",

  "kesehatan": "Kesehatan", "obat": "Kesehatan", "dokter": "Kesehatan",
  "rumah sakit": "Kesehatan", "apotek": "Kesehatan", "vitamin": "Kesehatan",
  "gym": "Kesehatan", "fitness": "Kesehatan", "medis": "Kesehatan"
};

const INCOME_KEYWORDS = [
  "gaji", "salary", "income", "pemasukan", "bonus",
  "thr", "hadiah", "gift", "refund", "balik modal",
  "transfer masuk", "terima", "dapat uang", "dividen"
];

// ============================================================
//  ENTRY POINT — Telegram Webhook
// ============================================================
function doPost(e) {
  // Selalu kembalikan 200 OK ke Telegram SESEGERA mungkin
  // agar Telegram tidak menganggap webhook gagal dan retry
  const output = ContentService.createTextOutput("OK");

  try {
    if (!e || !e.postData || !e.postData.contents) return output;

    const update = JSON.parse(e.postData.contents);
    const updateId = update.update_id;

    // Lock hanya untuk operasi cepat: baca + tulis update_id
    // Timeout dinaikkan ke 6000ms agar tidak silent-skip saat traffic bersamaan
    const lock = LockService.getScriptLock();
    let bolehProses = false;

    if (lock.tryLock(6000)) {
      try {
        const props = PropertiesService.getScriptProperties();
        const lastId = parseInt(props.getProperty("last_update_id") || "0");

        if (updateId > lastId) {
          props.setProperty("last_update_id", updateId.toString());
          bolehProses = true;
        } else {
          Logger.log("⏭️ Duplicate skip: " + updateId);
        }
      } finally {
        // Lock dilepas SEBELUM proses berat (handleMessage + Sheets)
        lock.releaseLock();
      }
    } else {
      // Lock tidak bisa diperoleh = ada request lain sedang jalan
      // Simpan ke antrian darurat agar tidak hilang
      Logger.log("⚠️ Lock timeout, update_id: " + updateId);
      saveToEmergencyQueue(update);
    }

    if (bolehProses && update.message) {
      handleMessage(update.message);
    }

  } catch (error) {
    Logger.log("doPost error: " + error.toString());
  }

  return output;
}

// Antrian darurat jika lock gagal (jarang terjadi, tapi aman)
function saveToEmergencyQueue(update) {
  try {
    const props = PropertiesService.getScriptProperties();
    const existing = JSON.parse(props.getProperty("emergency_queue") || "[]");
    existing.push(update);
    // Simpan max 10 item agar tidak kehabisan storage
    const trimmed = existing.slice(-10);
    props.setProperty("emergency_queue", JSON.stringify(trimmed));
  } catch (e) {
    Logger.log("Emergency queue error: " + e);
  }
}

// Jalankan manual jika ada antrian darurat yang tertunda
function processEmergencyQueue() {
  const props = PropertiesService.getScriptProperties();
  const queue = JSON.parse(props.getProperty("emergency_queue") || "[]");

  if (queue.length === 0) {
    Logger.log("✅ Antrian darurat kosong");
    return;
  }

  Logger.log("🔄 Memproses " + queue.length + " item dari antrian darurat...");

  const lastId = parseInt(props.getProperty("last_update_id") || "0");
  let newLastId = lastId;

  for (const update of queue) {
    if (update.update_id > lastId && update.message) {
      try {
        handleMessage(update.message);
        if (update.update_id > newLastId) newLastId = update.update_id;
      } catch (e) {
        Logger.log("Error processing queued update: " + e);
      }
    }
  }

  // Bersihkan antrian
  props.setProperty("emergency_queue", "[]");
  props.setProperty("last_update_id", newLastId.toString());
  Logger.log("✅ Antrian darurat selesai diproses");
}

function resetUpdateId() {
  PropertiesService.getScriptProperties().deleteProperty("last_update_id");
  Logger.log("✅ update_id di-reset");
}

// ============================================================
//  MESSAGE HANDLER
// ============================================================
function handleMessage(message) {
  const chatId   = message.chat.id.toString();
  const userId   = message.from.id.toString();
  const text     = (message.text || "").trim();
  const userName = CONFIG.ALLOWED_USERS[userId] || message.from.first_name || "Pengguna";

  if (!text) return;

  if (!CONFIG.ALLOWED_USERS[userId]) {
    sendMessage(chatId,
      "⛔ Maaf, kamu tidak terdaftar dalam sistem ini.\n" +
      "Hubungi pemilik bot untuk mendaftarkan akun kamu."
    );
    return;
  }

  try {
    if (text.startsWith("/")) {
      handleCommand(chatId, userId, userName, text);
    } else {
      handleExpense(chatId, userId, userName, text);
    }
  } catch (err) {
    Logger.log("handleMessage error: " + err.toString());
    // Coba kirim ulang dengan retry sederhana jika gagal pertama kali
    try {
      Utilities.sleep(1500);
      if (text.startsWith("/")) {
        handleCommand(chatId, userId, userName, text);
      } else {
        handleExpense(chatId, userId, userName, text);
      }
    } catch (retryErr) {
      Logger.log("Retry juga gagal: " + retryErr.toString());
      sendMessage(chatId, "⚠️ Terjadi gangguan sementara, coba kirim ulang pesan kamu.");
    }
  }
}

// ============================================================
//  COMMAND HANDLER
// ============================================================
function handleCommand(chatId, userId, userName, text) {
  const parts   = text.split(" ");
  const command = parts[0].toLowerCase().split("@")[0];

  switch (command) {
    case "/start":
    case "/help":
      sendHelp(chatId, userName);
      break;

    case "/summary":
      sendSummary(chatId, userName);
      break;

    case "/report":
      sendCategoryReport(chatId, userName);
      break;

    case "/balance":
      sendBalance(chatId, userName);
      break;

    case "/history":
      const n = parseInt(parts[1]) || 5;
      sendHistory(chatId, userName, Math.min(n, 20));
      break;

    case "/setbudget":
      if (parts.length < 3) {
        sendMessage(chatId,
          "❌ Format salah.\nGunakan: /setbudget <Kategori> <Jumlah>\n" +
          "Contoh: /setbudget Makanan 2000000"
        );
      } else {
        const category = parts[1];
        const budget   = parseAmount(parts[2]);
        setBudget(chatId, category, budget);
      }
      break;

    case "/budget":
      sendBudgetStatus(chatId, userName);
      break;

    case "/delete":
      if (parts.length < 2) {
        sendMessage(chatId, "❌ Format salah.\nGunakan: /delete <nomor_baris>\nCek nomor baris di /history");
      } else {
        deleteEntry(chatId, parseInt(parts[1]));
      }
      break;

    default:
      sendMessage(chatId,
        "❓ Perintah tidak dikenal.\nKetik /help untuk melihat daftar perintah."
      );
  }
}

// ============================================================
//  EXPENSE HANDLER — Parse & Record
// ============================================================
function handleExpense(chatId, userId, userName, text) {
  const data = parseExpenseMessage(text);

  if (!data || data.amount === 0) {
    sendMessage(chatId,
      "⚠️ Gagal membaca transaksi.\n\n" +
      "Format yang benar:\n" +
      "• Makan siang 25000\n" +
      "• Gojek 15ribu\n" +
      "• Beli baju 250.000\n" +
      "• Top up Binance 1juta\n" +
      "• Gaji 5 juta ← (pemasukan)"
    );
    return;
  }

  const rowNumber = recordExpense(userId, userName, data, text);

  const emoji = data.type === "Pemasukan" ? "💚" : "🔴";
  const typeLabel = data.type === "Pemasukan" ? "Pemasukan" : "Pengeluaran";

  let reply =
    `✅ *Tercatat!*\n` +
    `━━━━━━━━━━━━━━━\n` +
    `👤 ${userName}\n` +
    `📝 ${capitalizeFirst(data.description)}\n` +
    `${emoji} ${typeLabel}: *${formatRupiah(data.amount)}*\n` +
    `🏷️ Kategori: ${data.category}\n` +
    `🗓️ ${formatDate(new Date())}\n` +
    `📌 Baris #${rowNumber}`;

  sendMessage(chatId, reply, "Markdown");

  if (data.type === "Pengeluaran") {
    checkBudgetAlert(chatId, data.category);
  }
}

// ============================================================
//  PARSE EXPENSE MESSAGE
// ============================================================
function parseExpenseMessage(message) {
  if (!message) return null;

  const lowerMsg = message.toLowerCase().trim();

  const amountRegex = /(\d+(?:[.,]\d+)?)\s*(ribu|rb|juta|jt|k|m\b)?/i;
  const amountMatch = lowerMsg.match(amountRegex);
  let amount = 0;

  if (amountMatch) {
    let rawNum = amountMatch[1];
    let num;

    if (/\d{1,3}(\.\d{3})+$/.test(rawNum)) {
      num = parseFloat(rawNum.replace(/\./g, ''));
    } else {
      num = parseFloat(rawNum.replace(',', '.'));
    }

    const multiplier = (amountMatch[2] || '').toLowerCase();
    switch (multiplier) {
      case 'ribu': case 'rb': case 'k': num *= 1000; break;
      case 'juta': case 'jt': num *= 1000000; break;
      case 'm': num *= 1000000; break;
    }
    amount = Math.round(num);
  }

  if (amount === 0) return null;

  let description = message.trim();
  if (amountMatch) {
    description = description.replace(new RegExp(amountMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
  }
  description = description.replace(/\b(rp\.?|rupiah|idr)\b/gi, '').trim();
  description = description.replace(/\s+/g, ' ').trim() || message.trim();

  let category = "Lainnya";
  for (const [keyword, cat] of Object.entries(CATEGORIES)) {
    if (lowerMsg.includes(keyword)) {
      category = cat;
      break;
    }
  }

  let type = "Pengeluaran";
  for (const kw of INCOME_KEYWORDS) {
    if (lowerMsg.includes(kw)) {
      type = "Pemasukan";
      break;
    }
  }

  return { amount, description, category, type };
}

// ============================================================
//  RECORD TO GOOGLE SHEETS
// ============================================================
function getOrCreateSheet(sheetName) {
  const ss  = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    try {
      sheet = ss.insertSheet(sheetName);
    } catch (e) {
      // Eksekusi lain sudah membuat sheet ini secara bersamaan
      sheet = ss.getSheetByName(sheetName);
    }
  }
  return sheet;
}

function recordExpense(userId, userName, data, originalText) {
  // Lock khusus untuk write ke sheet — mencegah race condition
  // saat dua pesan masuk hampir bersamaan
  const writeLock = LockService.getDocumentLock();
  writeLock.waitLock(10000); // Tunggu hingga 10 detik

  try {
    const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);

    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "No", "Tanggal", "Waktu", "User ID", "Nama", "Deskripsi",
        "Asli", "Kategori", "Tipe", "Jumlah", "Bulan-Tahun"
      ]);
      sheet.getRange(1, 1, 1, 11).setFontWeight("bold").setBackground("#1a73e8").setFontColor("white");
      sheet.setFrozenRows(1);
    }

    const now    = new Date();
    const rowNum = sheet.getLastRow(); // Aman karena dalam lock

    sheet.appendRow([
      rowNum,
      Utilities.formatDate(now, Session.getScriptTimeZone(), "dd/MM/yyyy"),
      Utilities.formatDate(now, Session.getScriptTimeZone(), "HH:mm:ss"),
      userId,
      userName,
      data.description,
      originalText,
      data.category,
      data.type,
      data.amount,
      Utilities.formatDate(now, Session.getScriptTimeZone(), "MM-yyyy")
    ]);

    sheet.getRange(sheet.getLastRow(), 10).setNumberFormat('#,##0');

    return rowNum;
  } finally {
    writeLock.releaseLock();
  }
}

// ============================================================
//  COMMANDS — SUMMARY, REPORT, BALANCE, HISTORY
// ============================================================
function sendSummary(chatId, userName) {
  const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() <= 1) {
    sendMessage(chatId, "📭 Belum ada data transaksi bulan ini.");
    return;
  }

  const now       = new Date();
  const monthYear = Utilities.formatDate(now, Session.getScriptTimeZone(), "MM-yyyy");
  const data      = sheet.getDataRange().getValues();

  let totalExpense = 0, totalIncome = 0;
  let myExpense = 0, myIncome = 0;
  let partnerExpense = 0, partnerIncome = 0;
  const partnerName = Object.values(CONFIG.ALLOWED_USERS).find(n => n !== userName) || "Pasangan";

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row[10] !== monthYear) continue;

    const amount = Number(row[9]);
    const type   = row[8];
    const user   = row[4];

    if (type === "Pengeluaran") {
      totalExpense += amount;
      if (user === userName) myExpense += amount;
      else partnerExpense += amount;
    } else {
      totalIncome += amount;
      if (user === userName) myIncome += amount;
      else partnerIncome += amount;
    }
  }

  const net      = totalIncome - totalExpense;
  const netEmoji = net >= 0 ? "🟢" : "🔴";

  const reply =
    `📊 *Ringkasan Bulan Ini*\n` +
    `🗓️ ${getMonthName(now.getMonth())} ${now.getFullYear()}\n` +
    `━━━━━━━━━━━━━━━\n` +
    `💚 Total Pemasukan: *${formatRupiah(totalIncome)}*\n` +
    `🔴 Total Pengeluaran: *${formatRupiah(totalExpense)}*\n` +
    `${netEmoji} Saldo Bersih: *${formatRupiah(net)}*\n` +
    `━━━━━━━━━━━━━━━\n` +
    `👤 *${userName}*\n` +
    `  💚 Pemasukan: ${formatRupiah(myIncome)}\n` +
    `  🔴 Pengeluaran: ${formatRupiah(myExpense)}\n` +
    `👤 *${partnerName}*\n` +
    `  💚 Pemasukan: ${formatRupiah(partnerIncome)}\n` +
    `  🔴 Pengeluaran: ${formatRupiah(partnerExpense)}`;

  sendMessage(chatId, reply, "Markdown");
}

function sendCategoryReport(chatId, userName) {
  const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() <= 1) {
    sendMessage(chatId, "📭 Belum ada data transaksi.");
    return;
  }

  const now       = new Date();
  const monthYear = Utilities.formatDate(now, Session.getScriptTimeZone(), "MM-yyyy");
  const data      = sheet.getDataRange().getValues();
  const catTotals = {};

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row[10] !== monthYear || row[8] !== "Pengeluaran") continue;
    const cat    = row[7] || "Lainnya";
    catTotals[cat] = (catTotals[cat] || 0) + Number(row[9]);
  }

  if (Object.keys(catTotals).length === 0) {
    sendMessage(chatId, "📭 Belum ada pengeluaran bulan ini.");
    return;
  }

  const sorted = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
  const total  = sorted.reduce((sum, [, v]) => sum + v, 0);

  const CATEGORY_EMOJI = {
    "Makanan": "🍜", "Transportasi": "🚗", "Hiburan": "🎬", "Belanja": "🛍️",
    "Saham": "📈", "Crypto": "🪙", "Tagihan": "🧾", "Edukasi": "📚",
    "Kesehatan": "💊", "Lainnya": "📦"
  };

  let reply = `📈 *Laporan per Kategori*\n🗓️ ${getMonthName(now.getMonth())} ${now.getFullYear()}\n━━━━━━━━━━━━━━━\n`;

  for (const [cat, amount] of sorted) {
    const pct   = ((amount / total) * 100).toFixed(1);
    const emoji = CATEGORY_EMOJI[cat] || "📦";
    const bar   = buildBar(amount, total, 8);
    reply += `${emoji} *${cat}*\n   ${bar} ${pct}% — ${formatRupiah(amount)}\n`;
  }

  reply += `━━━━━━━━━━━━━━━\n💰 Total: *${formatRupiah(total)}*`;
  sendMessage(chatId, reply, "Markdown");
}

function sendBalance(chatId, userName) {
  const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() <= 1) {
    sendMessage(chatId, "📭 Belum ada data transaksi.");
    return;
  }

  const data     = sheet.getDataRange().getValues();
  const balances = {};

  for (const name of Object.values(CONFIG.ALLOWED_USERS)) {
    balances[name] = { income: 0, expense: 0 };
  }

  for (let i = 1; i < data.length; i++) {
    const user   = data[i][4];
    const type   = data[i][8];
    const amount = Number(data[i][9]);

    if (!balances[user]) balances[user] = { income: 0, expense: 0 };
    if (type === "Pemasukan") balances[user].income += amount;
    else balances[user].expense += amount;
  }

  let reply = `⚖️ *Saldo Keseluruhan*\n━━━━━━━━━━━━━━━\n`;

  for (const [user, b] of Object.entries(balances)) {
    const net      = b.income - b.expense;
    const netEmoji = net >= 0 ? "🟢" : "🔴";
    reply +=
      `👤 *${user}*\n` +
      `  💚 Masuk: ${formatRupiah(b.income)}\n` +
      `  🔴 Keluar: ${formatRupiah(b.expense)}\n` +
      `  ${netEmoji} Saldo: ${formatRupiah(net)}\n\n`;
  }

  sendMessage(chatId, reply.trim(), "Markdown");
}

function sendHistory(chatId, userName, n) {
  const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() <= 1) {
    sendMessage(chatId, "📭 Belum ada data transaksi.");
    return;
  }

  const data   = sheet.getDataRange().getValues();
  const rows   = data.slice(1);
  const recent = rows.slice(-n).reverse();

  let reply = `📋 *${n} Transaksi Terakhir*\n━━━━━━━━━━━━━━━\n`;

  for (const row of recent) {
    const [no, tgl, , , user, desc, , cat, type, amount] = row;
    const emoji = type === "Pemasukan" ? "💚" : "🔴";
    reply +=
      `${emoji} *#${no}* [${tgl}] ${user}\n` +
      `   ${capitalizeFirst(desc)} — ${formatRupiah(Number(amount))}\n` +
      `   🏷️ ${cat}\n\n`;
  }

  reply += `_Hapus entri: /delete <nomor>_`;
  sendMessage(chatId, reply.trim(), "Markdown");
}

// ============================================================
//  BUDGET MANAGEMENT
// ============================================================
function getBudgetSheet() {
  const sheet = getOrCreateSheet(CONFIG.BUDGET_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Kategori", "Budget (Rp)"]);
    sheet.getRange(1, 1, 1, 2).setFontWeight("bold").setBackground("#34a853").setFontColor("white");
  }
  return sheet;
}

function getBudgetForCategory(category) {
  const sheet = getBudgetSheet();
  const data  = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === category) return Number(data[i][1]);
  }
  return CONFIG.DEFAULT_BUDGET;
}

function setBudget(chatId, category, amount) {
  const sheet = getBudgetSheet();
  const data  = sheet.getDataRange().getValues();
  let found   = false;

  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === category) {
      sheet.getRange(i + 1, 2).setValue(amount);
      found = true;
      break;
    }
  }
  if (!found) sheet.appendRow([category, amount]);

  sendMessage(chatId,
    `✅ Budget untuk *${category}* berhasil diatur!\n` +
    `💰 Limit: *${formatRupiah(amount)}* / bulan`,
    "Markdown"
  );
}

function checkBudgetAlert(chatId, category) {
  const budget = getBudgetForCategory(category);
  if (!budget) return;

  const spent = getMonthlySpentForCategory(category);
  const pct   = (spent / budget) * 100;

  if (pct >= 100) {
    sendMessage(chatId,
      `🚨 *PERINGATAN BUDGET!*\n` +
      `Kategori *${category}* sudah melebihi budget!\n` +
      `💸 Terpakai: ${formatRupiah(spent)} (${pct.toFixed(0)}%)\n` +
      `🎯 Budget: ${formatRupiah(budget)}`,
      "Markdown"
    );
  } else if (pct >= 80) {
    sendMessage(chatId,
      `⚠️ *Hampir Habis!*\n` +
      `Budget *${category}* sudah ${pct.toFixed(0)}% terpakai.\n` +
      `💸 Terpakai: ${formatRupiah(spent)}\n` +
      `🎯 Budget: ${formatRupiah(budget)}\n` +
      `💰 Sisa: ${formatRupiah(budget - spent)}`,
      "Markdown"
    );
  }
}

function getMonthlySpentForCategory(category) {
  const sheet     = getOrCreateSheet(CONFIG.SHEET_NAME);
  const now       = new Date();
  const monthYear = Utilities.formatDate(now, Session.getScriptTimeZone(), "MM-yyyy");
  const data      = sheet.getDataRange().getValues();
  let total       = 0;

  for (let i = 1; i < data.length; i++) {
    if (data[i][10] === monthYear && data[i][7] === category && data[i][8] === "Pengeluaran") {
      total += Number(data[i][9]);
    }
  }
  return total;
}

function sendBudgetStatus(chatId, userName) {
  const categories = [...new Set(Object.values(CATEGORIES))];
  const now        = new Date();
  let reply        = `🎯 *Status Budget Bulan Ini*\n🗓️ ${getMonthName(now.getMonth())} ${now.getFullYear()}\n━━━━━━━━━━━━━━━\n`;

  for (const cat of categories) {
    const budget = getBudgetForCategory(cat);
    const spent  = getMonthlySpentForCategory(cat);
    if (spent === 0 && budget === CONFIG.DEFAULT_BUDGET) continue;

    const pct    = Math.min((spent / budget) * 100, 100);
    const bar    = buildBar(spent, budget, 8);
    const status = pct >= 100 ? "🚨" : pct >= 80 ? "⚠️" : "✅";

    reply +=
      `${status} *${cat}*\n` +
      `   ${bar} ${pct.toFixed(0)}%\n` +
      `   ${formatRupiah(spent)} / ${formatRupiah(budget)}\n\n`;
  }

  sendMessage(chatId, reply.trim(), "Markdown");
}

// ============================================================
//  DELETE ENTRY
// ============================================================
function deleteEntry(chatId, rowNumber) {
  const sheet = getOrCreateSheet(CONFIG.SHEET_NAME);
  const data  = sheet.getDataRange().getValues();

  for (let i = 1; i < data.length; i++) {
    if (Number(data[i][0]) === rowNumber) {
      sheet.deleteRow(i + 1);
      sendMessage(chatId, `🗑️ Entri *#${rowNumber}* berhasil dihapus.`, "Markdown");
      return;
    }
  }
  sendMessage(chatId, `❌ Entri *#${rowNumber}* tidak ditemukan.`, "Markdown");
}

// ============================================================
//  HELP MESSAGE
// ============================================================
function sendHelp(chatId, userName) {
  const reply =
    `👋 Halo, *${userName}!*\n\n` +
    `💰 *Cara Mencatat Transaksi:*\n` +
    `Cukup kirim teks biasa, contoh:\n` +
    `  • \`Makan siang 25000\`\n` +
    `  • \`Gojek 15ribu\`\n` +
    `  • \`Top up Binance 1juta\`\n` +
    `  • \`Gaji 5 juta\`\n\n` +
    `📋 *Perintah Tersedia:*\n` +
    `  /summary — Ringkasan bulan ini\n` +
    `  /report — Laporan per kategori\n` +
    `  /balance — Saldo pemasukan vs pengeluaran\n` +
    `  /history [n] — Lihat n transaksi terakhir\n` +
    `  /budget — Status budget semua kategori\n` +
    `  /setbudget <Kategori> <Jumlah> — Atur budget\n` +
    `  /delete <nomor> — Hapus entri\n` +
    `  /help — Tampilkan bantuan ini\n\n` +
    `💡 _Pemasukan otomatis terdeteksi dari kata: gaji, bonus, thr, refund, dll._`;

  sendMessage(chatId, reply, "Markdown");
}

// ============================================================
//  UTILITY FUNCTIONS
// ============================================================
function sendMessage(chatId, text, parseMode) {
  const url     = `https://api.telegram.org/bot${CONFIG.BOT_TOKEN}/sendMessage`;
  const payload = { chat_id: chatId.toString(), text: text };
  if (parseMode) payload.parse_mode = parseMode;

  try {
    UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (err) {
    Logger.log("sendMessage error: " + err.toString());
  }
}

function formatRupiah(amount) {
  if (isNaN(amount)) return "Rp 0";
  return "Rp " + Math.round(amount).toLocaleString("id-ID");
}

function parseAmount(str) {
  const s     = str.toString().toLowerCase().replace(/\./g, '').replace(/,/g, '.');
  const match = s.match(/(\d+(?:\.\d+)?)\s*(ribu|rb|juta|jt|k|m)?/);
  if (!match) return 0;
  let num     = parseFloat(match[1]);
  const mul   = match[2] || '';
  if (['ribu','rb','k'].includes(mul)) num *= 1000;
  if (['juta','jt','m'].includes(mul)) num *= 1000000;
  return Math.round(num);
}

function capitalizeFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatDate(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
}

function getMonthName(monthIndex) {
  const months = [
    "Januari","Februari","Maret","April","Mei","Juni",
    "Juli","Agustus","September","Oktober","November","Desember"
  ];
  return months[monthIndex];
}

function buildBar(value, max, length) {
  if (max === 0) return "░".repeat(length);
  const filled = Math.round(Math.min(value / max, 1) * length);
  return "█".repeat(filled) + "░".repeat(length - filled);
}

// ============================================================
//  SETUP FUNCTIONS (Jalankan manual satu kali)
// ============================================================

/**
 * LANGKAH 1: Jalankan ini PERTAMA setelah deploy Web App baru
 * Fungsi ini membersihkan semua pending updates lama di Telegram
 * sekaligus mendaftarkan webhook baru.
 */
function setupWebhook() {
  const WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbzgGLgmU7js0r-rHEUHjjqIH8Op-1w1ZLK8354Zq4swPT2cJC4ajNpvQ90b9ZJeKr1I/exec";

  // Step 1: Hapus webhook lama + semua pending updates
  const deleteUrl = `https://api.telegram.org/bot${CONFIG.BOT_TOKEN}/deleteWebhook`;
  UrlFetchApp.fetch(deleteUrl, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ drop_pending_updates: true })
  });
  Logger.log("✅ Webhook lama dihapus + pending updates dibersihkan");

  // Tunggu sebentar
  Utilities.sleep(1000);

  // Step 2: Pasang webhook baru
  const setUrl   = `https://api.telegram.org/bot${CONFIG.BOT_TOKEN}/setWebhook`;
  const response = UrlFetchApp.fetch(setUrl, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      url: WEBHOOK_URL,
      drop_pending_updates: true,
      allowed_updates: ["message"],
      max_connections: 40  // Naikkan dari default 40, bisa sampai 100
    })
  });

  const result = JSON.parse(response.getContentText());

  if (result.ok) {
    Logger.log("✅ Webhook aktif: " + WEBHOOK_URL);
    // Step 3: Reset update_id tracker
    PropertiesService.getScriptProperties().deleteProperty("last_update_id");
    Logger.log("✅ update_id tracker di-reset");
  } else {
    Logger.log("❌ Gagal pasang webhook: " + result.description);
  }
}

/** Cek status webhook yang aktif */
function checkWebhook() {
  const url      = `https://api.telegram.org/bot${CONFIG.BOT_TOKEN}/getWebhookInfo`;
  const response = UrlFetchApp.fetch(url);
  const info     = JSON.parse(response.getContentText());

  Logger.log("=== WEBHOOK INFO ===");
  Logger.log("URL: " + info.result.url);
  Logger.log("Pending updates: " + info.result.pending_update_count);
  Logger.log("Last error: " + (info.result.last_error_message || "Tidak ada"));
  Logger.log("Last error date: " + (info.result.last_error_date ? new Date(info.result.last_error_date * 1000) : "N/A"));
}

/** Cek status trigger */
function cekTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  if (triggers.length === 0) {
    Logger.log("❌ Tidak ada trigger aktif");
    return;
  }
  triggers.forEach(t => {
    Logger.log(`✅ Trigger: ${t.getHandlerFunction()} — ${t.getTriggerSource()}`);
  });
}

/** Test parser tanpa kirim ke Telegram */
function testParse() {
  const testMessages = [
    "Makan Nasi Goreng 25.000",
    "Beli Baju H&M 250.000",
    "Top up Binance 1 juta",
    "Gaji 5 juta",
    "Transport Ojek 15ribu",
    "Beli buku investasi 75000",
    "Listrik PLN 350000",
    "Netflix 54000",
    "Refund Shopee 120ribu"
  ];

  testMessages.forEach(msg => {
    const result = parseExpenseMessage(msg);
    Logger.log(`"${msg}" → amount=${result?.amount}, cat=${result?.category}, type=${result?.type}`);
  });
}

/** Cek koneksi spreadsheet */
function cekKoneksi() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Logger.log("Terhubung ke: " + ss.getName());
  Logger.log("Sheet: " + ss.getSheets().map(s => s.getName()).join(", "));
}
