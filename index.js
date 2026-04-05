'use strict';

require('dotenv').config();

const https    = require('https');
const { Telegraf } = require('telegraf');
const { parseExpenseMessage, parseAmount, CATEGORIES } = require('./src/parser');
const sheets = require('./src/sheets');

// ===== KONFIGURASI =====
const CONFIG = {
  BOT_TOKEN: process.env.BOT_TOKEN,
  ALLOWED_USERS: {
    "1217374954": "Hans",
    // Tambah pasangan setelah dapat ID-nya via /myid:
    // "ID_PASANGAN": "NamaPasangan",
  }
};

const CATEGORY_EMOJI = {
  "Makanan": "🍜", "Transportasi": "🚗", "Hiburan": "🎬", "Belanja": "🛍️",
  "Saham": "📈", "Crypto": "🪙", "Tagihan": "🧾", "Edukasi": "📚",
  "Kesehatan": "💊", "Lainnya": "📦"
};

// ===== BOT SETUP =====
// Agent dengan timeout 30 detik — mencegah koneksi hang selamanya
const agent = new https.Agent({ timeout: 30000, keepAlive: true });
const bot   = new Telegraf(CONFIG.BOT_TOKEN, { telegram: { agent } });

// ─── Helper: reply dengan retry otomatis saat ECONNRESET ────
// Menggantikan ctx.reply dan ctx.replyWithMarkdown di seluruh handler
async function safeReply(ctx, text, parseMode = null) {
  const options = parseMode ? { parse_mode: parseMode } : {};
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await ctx.reply(text, options);
    } catch (err) {
      const isNetworkErr = ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNREFUSED'].includes(err.code)
                        || err.type === 'system';
      if (attempt === 3 || !isNetworkErr) throw err;
      console.warn(`⚠️ Reply gagal (attempt ${attempt}), retry dalam ${attempt}s...`);
      await new Promise(r => setTimeout(r, attempt * 1000));
    }
  }
}

// ─── /myid — Cek Telegram user ID (untuk registrasi user baru) ─
// Bisa diakses siapa saja, sebelum middleware auth
bot.command('myid', async ctx => {
  const id   = ctx.from.id.toString();
  const name = ctx.from.first_name || 'kamu';
  await safeReply(
    ctx,
    `👤 Halo ${name}!\nTelegram User ID kamu adalah:\n\n\`${id}\`\n\nBerikan ID ini ke Hans untuk didaftarkan ke CaryBot.`,
    'Markdown'
  );
});

// ─── Middleware: cek user yang diizinkan ────────────────────
bot.use(async (ctx, next) => {
  if (!ctx.from) return;
  const userId = ctx.from.id.toString();
  if (!CONFIG.ALLOWED_USERS[userId]) {
    await safeReply(ctx, '⛔ Maaf, kamu tidak terdaftar dalam sistem ini.\nKirim /myid dan berikan hasilnya ke pemilik bot.');
    return;
  }
  ctx.userName = CONFIG.ALLOWED_USERS[userId];
  return next();
});

// ─── /start & /help ────────────────────────────────────────
bot.start(ctx => sendHelp(ctx));
bot.help(ctx => sendHelp(ctx));

async function sendHelp(ctx) {
  const name = ctx.userName;
  await safeReply(ctx,
    `👋 Halo, *${name}!*\n\n` +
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
    `  /history — 5 transaksi terakhir\n` +
    `  /history 10 — 10 transaksi terakhir\n` +
    `  /budget — Status budget semua kategori\n` +
    `  /setbudget Makanan 2000000 — Atur budget\n` +
    `  /delete 5 — Hapus entri nomor 5\n` +
    `  /help — Tampilkan bantuan ini\n\n` +
    `💡 _Pemasukan terdeteksi dari kata: gaji, bonus, thr, refund, dll._`,
    'Markdown'
  );
}

// ─── /summary ──────────────────────────────────────────────
bot.command('summary', async ctx => {
  try {
    const result = await sheets.getMonthlySummary(ctx.userName, CONFIG.ALLOWED_USERS);
    if (!result) {
      return safeReply(ctx, '📭 Belum ada data transaksi bulan ini.');
    }

    const { totalExpense, totalIncome, myExpense, myIncome,
            partnerExpense, partnerIncome, partnerName, now } = result;
    const net      = totalIncome - totalExpense;
    const netEmoji = net >= 0 ? '🟢' : '🔴';

    await safeReply(ctx,
      `📊 *Ringkasan Bulan Ini*\n` +
      `🗓️ ${sheets.getMonthName(now)} ${now.getFullYear()}\n` +
      `━━━━━━━━━━━━━━━\n` +
      `💚 Total Pemasukan: *${sheets.formatRupiah(totalIncome)}*\n` +
      `🔴 Total Pengeluaran: *${sheets.formatRupiah(totalExpense)}*\n` +
      `${netEmoji} Saldo Bersih: *${sheets.formatRupiah(net)}*\n` +
      `━━━━━━━━━━━━━━━\n` +
      `👤 *${ctx.userName}*\n` +
      `  💚 Pemasukan: ${sheets.formatRupiah(myIncome)}\n` +
      `  🔴 Pengeluaran: ${sheets.formatRupiah(myExpense)}\n` +
      `👤 *${partnerName}*\n` +
      `  💚 Pemasukan: ${sheets.formatRupiah(partnerIncome)}\n` +
      `  🔴 Pengeluaran: ${sheets.formatRupiah(partnerExpense)}`,
      'Markdown'
    );
  } catch (err) {
    console.error('summary error:', err);
    await safeReply(ctx, '⚠️ Gagal memuat ringkasan.');
  }
});

// ─── /report ───────────────────────────────────────────────
bot.command('report', async ctx => {
  try {
    const result = await sheets.getCategoryReport();
    if (!result) {
      return safeReply(ctx, '📭 Belum ada pengeluaran bulan ini.');
    }

    const { sorted, total, now } = result;
    let text = `📈 *Laporan per Kategori*\n🗓️ ${sheets.getMonthName(now)} ${now.getFullYear()}\n━━━━━━━━━━━━━━━\n`;

    for (const [cat, amount] of sorted) {
      const pct   = ((amount / total) * 100).toFixed(1);
      const emoji = CATEGORY_EMOJI[cat] || '📦';
      const bar   = sheets.buildBar(amount, total, 8);
      text += `${emoji} *${cat}*\n   ${bar} ${pct}% — ${sheets.formatRupiah(amount)}\n`;
    }
    text += `━━━━━━━━━━━━━━━\n💰 Total: *${sheets.formatRupiah(total)}*`;

    await safeReply(ctx, text, 'Markdown');
  } catch (err) {
    console.error('report error:', err);
    await safeReply(ctx, '⚠️ Gagal memuat laporan.');
  }
});

// ─── /balance ──────────────────────────────────────────────
bot.command('balance', async ctx => {
  try {
    const balances = await sheets.getAllTimeBalance(CONFIG.ALLOWED_USERS);
    if (!balances) {
      return safeReply(ctx, '📭 Belum ada data transaksi.');
    }

    let text = `⚖️ *Saldo Keseluruhan*\n━━━━━━━━━━━━━━━\n`;
    for (const [user, b] of Object.entries(balances)) {
      const net      = b.income - b.expense;
      const netEmoji = net >= 0 ? '🟢' : '🔴';
      text +=
        `👤 *${user}*\n` +
        `  💚 Masuk: ${sheets.formatRupiah(b.income)}\n` +
        `  🔴 Keluar: ${sheets.formatRupiah(b.expense)}\n` +
        `  ${netEmoji} Saldo: ${sheets.formatRupiah(net)}\n\n`;
    }

    await safeReply(ctx, text.trim(), 'Markdown');
  } catch (err) {
    console.error('balance error:', err);
    await safeReply(ctx, '⚠️ Gagal memuat saldo.');
  }
});

// ─── /history [n] ──────────────────────────────────────────
bot.command('history', async ctx => {
  try {
    const parts = ctx.message.text.split(' ');
    const n     = Math.min(parseInt(parts[1]) || 5, 20);
    const rows  = await sheets.getRecentHistory(n);

    if (rows.length === 0) {
      return safeReply(ctx, '📭 Belum ada data transaksi.');
    }

    let text = `📋 *${n} Transaksi Terakhir*\n━━━━━━━━━━━━━━━\n`;
    for (const row of rows) {
      const [no, tgl, , , user, desc, , cat, type, amount] = row;
      const emoji = type === 'Pemasukan' ? '💚' : '🔴';
      text +=
        `${emoji} *#${no}* [${tgl}] ${user}\n` +
        `   ${sheets.capitalizeFirst(desc)} — ${sheets.formatRupiah(Number(amount))}\n` +
        `   🏷️ ${cat}\n\n`;
    }
    text += `_Hapus entri: /delete <nomor>_`;

    await safeReply(ctx, text.trim(), 'Markdown');
  } catch (err) {
    console.error('history error:', err);
    await safeReply(ctx, '⚠️ Gagal memuat riwayat.');
  }
});

// ─── /budget ───────────────────────────────────────────────
bot.command('budget', async ctx => {
  try {
    const { results, now } = await sheets.getBudgetStatus(CATEGORIES);
    const month = sheets.getMonthName(now);

    if (results.length === 0) {
      return safeReply(ctx, `📭 Belum ada budget yang diatur untuk ${month}.`);
    }

    let text = `🎯 *Status Budget Bulan Ini*\n🗓️ ${month} ${now.getFullYear()}\n━━━━━━━━━━━━━━━\n`;
    for (const { cat, budget, spent } of results) {
      const pct    = Math.min((spent / budget) * 100, 100);
      const bar    = sheets.buildBar(spent, budget, 8);
      const status = pct >= 100 ? '🚨' : pct >= 80 ? '⚠️' : '✅';
      text +=
        `${status} *${cat}*\n` +
        `   ${bar} ${pct.toFixed(0)}%\n` +
        `   ${sheets.formatRupiah(spent)} / ${sheets.formatRupiah(budget)}\n\n`;
    }

    await safeReply(ctx, text.trim(), 'Markdown');
  } catch (err) {
    console.error('budget error:', err);
    await safeReply(ctx, '⚠️ Gagal memuat status budget.');
  }
});

// ─── /setbudget <Kategori> <Jumlah> ────────────────────────
bot.command('setbudget', async ctx => {
  try {
    const parts = ctx.message.text.split(' ');
    if (parts.length < 3) {
      return safeReply(ctx,
        '❌ Format salah.\nGunakan: /setbudget <Kategori> <Jumlah>\n' +
        'Contoh: /setbudget Makanan 2000000'
      );
    }

    const category = parts[1];
    const amount   = parseAmount(parts[2]);

    if (amount === 0) {
      return safeReply(ctx, '❌ Jumlah tidak valid. Contoh: /setbudget Makanan 2000000');
    }

    await sheets.setBudget(category, amount);
    await safeReply(ctx,
      `✅ Budget untuk *${category}* berhasil diatur!\n` +
      `💰 Limit: *${sheets.formatRupiah(amount)}* / bulan`,
      'Markdown'
    );
  } catch (err) {
    console.error('setbudget error:', err);
    await safeReply(ctx, '⚠️ Gagal mengatur budget.');
  }
});

// ─── /delete <nomor> ───────────────────────────────────────
bot.command('delete', async ctx => {
  try {
    const parts     = ctx.message.text.split(' ');
    const rowNumber = parseInt(parts[1]);

    if (!rowNumber || isNaN(rowNumber)) {
      return safeReply(ctx, '❌ Format salah.\nGunakan: /delete <nomor_baris>\nCek nomor baris di /history');
    }

    const deleted = await sheets.deleteEntry(rowNumber);
    await safeReply(ctx,
      deleted
        ? `🗑️ Entri *#${rowNumber}* berhasil dihapus.`
        : `❌ Entri *#${rowNumber}* tidak ditemukan.`,
      'Markdown'
    );
  } catch (err) {
    console.error('delete error:', err);
    await safeReply(ctx, '⚠️ Gagal menghapus entri.');
  }
});

// ─── Pesan biasa → catat transaksi ─────────────────────────
bot.on('text', async ctx => {
  const text = ctx.message.text.trim();
  if (text.startsWith('/')) return;

  try {
    const data = parseExpenseMessage(text);

    if (!data || data.amount === 0) {
      return safeReply(ctx,
        '⚠️ Gagal membaca transaksi.\n\n' +
        'Format yang benar:\n' +
        '• Makan siang 25000\n' +
        '• Gojek 15ribu\n' +
        '• Beli baju 250.000\n' +
        '• Top up Binance 1juta\n' +
        '• Gaji 5 juta ← (pemasukan)'
      );
    }

    const userId    = ctx.from.id.toString();
    const userName  = ctx.userName;
    const rowNumber = await sheets.recordExpense(userId, userName, data, text);

    const emoji     = data.type === 'Pemasukan' ? '💚' : '🔴';
    const typeLabel = data.type === 'Pemasukan' ? 'Pemasukan' : 'Pengeluaran';
    const now       = new Date();
    const dateStr   = now.toLocaleString('id-ID', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
      timeZone: process.env.TZ || 'Asia/Jakarta'
    });

    await safeReply(ctx,
      `✅ *Tercatat!*\n` +
      `━━━━━━━━━━━━━━━\n` +
      `👤 ${userName}\n` +
      `📝 ${sheets.capitalizeFirst(data.description)}\n` +
      `${emoji} ${typeLabel}: *${sheets.formatRupiah(data.amount)}*\n` +
      `🏷️ Kategori: ${data.category}\n` +
      `🗓️ ${dateStr}\n` +
      `📌 Baris #${rowNumber}`,
      'Markdown'
    );

    if (data.type === 'Pengeluaran') {
      await checkBudgetAlert(ctx, data.category);
    }

  } catch (err) {
    console.error('expense handler error:', err);
    await safeReply(ctx, '⚠️ Terjadi kesalahan saat mencatat. Coba kirim ulang.');
  }
});

// ─── Budget Alert ───────────────────────────────────────────
async function checkBudgetAlert(ctx, category) {
  try {
    const budget = await sheets.getBudgetForCategory(category);
    if (!budget) return;

    const spent = await sheets.getMonthlySpentForCategory(category);
    const pct   = (spent / budget) * 100;

    if (pct >= 100) {
      await safeReply(ctx,
        `🚨 *PERINGATAN BUDGET!*\n` +
        `Kategori *${category}* sudah melebihi budget!\n` +
        `💸 Terpakai: ${sheets.formatRupiah(spent)} (${pct.toFixed(0)}%)\n` +
        `🎯 Budget: ${sheets.formatRupiah(budget)}`,
        'Markdown'
      );
    } else if (pct >= 80) {
      await safeReply(ctx,
        `⚠️ *Hampir Habis!*\n` +
        `Budget *${category}* sudah ${pct.toFixed(0)}% terpakai.\n` +
        `💸 Terpakai: ${sheets.formatRupiah(spent)}\n` +
        `🎯 Budget: ${sheets.formatRupiah(budget)}\n` +
        `💰 Sisa: ${sheets.formatRupiah(budget - spent)}`,
        'Markdown'
      );
    }
  } catch (err) {
    // Budget alert gagal → tidak crash, transaksi sudah tercatat
    console.error('budget alert error:', err);
  }
}

// ─── Error handler global ───────────────────────────────────
bot.catch((err, ctx) => {
  console.error('Bot error:', err);
  safeReply(ctx, '⚠️ Terjadi kesalahan. Coba lagi dalam beberapa detik.').catch(() => {});
});

// ─── Start ──────────────────────────────────────────────────
async function main() {
  console.log('🔄 Menghubungkan ke Google Sheets...');
  await sheets.initSheets();

  // Test koneksi ke Telegram dulu (getMe) dengan timeout per-attempt
  // Pisah dari bot.launch() agar tidak hang selamanya
  for (let attempt = 1; attempt <= 5; attempt++) {
    console.log(`🤖 Menghubungkan ke Telegram (attempt ${attempt}/5)...`);
    try {
      await Promise.race([
        bot.telegram.getMe(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('TIMEOUT')), 15000)
        )
      ]);
      break; // Koneksi berhasil, keluar dari loop retry
    } catch (err) {
      const reason = err.message === 'TIMEOUT' ? 'timeout 15s' : err.message;
      if (attempt === 5) {
        console.error('❌ Tidak bisa terhubung ke Telegram:', reason);
        process.exit(1);
      }
      const waitSec = attempt * 3;
      console.warn(`⚠️ Gagal (${reason}), retry dalam ${waitSec} detik...`);
      await new Promise(r => setTimeout(r, waitSec * 1000));
    }
  }

  // Jalankan polling loop — TIDAK di-await karena loop ini berjalan selamanya
  bot.launch().catch(err => {
    console.error('❌ Bot polling berhenti:', err.message);
    process.exit(1);
  });

  console.log('✅ CaryBot aktif dan siap menerima pesan!');

  // HTTP health check server — dibutuhkan Koyeb Web Service agar tidak dianggap crash
  const PORT = process.env.PORT || 8000;
  require('http').createServer((_req, res) => {
    res.writeHead(200);
    res.end('CaryBot OK');
  }).listen(PORT, () => {
    console.log(`🌐 Health check server berjalan di port ${PORT}`);
  });
}

process.once('SIGINT',  () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));

main();
