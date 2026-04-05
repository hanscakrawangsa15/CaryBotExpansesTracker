'use strict';

// ===== KATEGORI =====
const CATEGORIES = {
  // Makanan
  "makan": "Makanan", "minum": "Makanan", "food": "Makanan", "nasi": "Makanan",
  "gado": "Makanan", "soto": "Makanan", "bakso": "Makanan", "mie": "Makanan",
  "ayam": "Makanan", "ikan": "Makanan", "sayur": "Makanan", "buah": "Makanan",
  "snack": "Makanan", "kopi": "Makanan", "teh": "Makanan", "jus": "Makanan",
  "minuman": "Makanan", "resto": "Makanan", "warung": "Makanan", "cafe": "Makanan",
  "pizza": "Makanan", "burger": "Makanan", "sushi": "Makanan", "boba": "Makanan",

  // Transportasi
  "transport": "Transportasi", "transportasi": "Transportasi", "ojek": "Transportasi",
  "gojek": "Transportasi", "grab": "Transportasi", "taxi": "Transportasi",
  "bus": "Transportasi", "kereta": "Transportasi", "train": "Transportasi",
  "parkir": "Transportasi", "bensin": "Transportasi", "bbm": "Transportasi",
  "tol": "Transportasi", "ongkir": "Transportasi", "maxim": "Transportasi",
  "indriver": "Transportasi", "damri": "Transportasi",

  // Hiburan
  "hiburan": "Hiburan", "entertainment": "Hiburan", "film": "Hiburan",
  "movie": "Hiburan", "bioskop": "Hiburan", "cinema": "Hiburan",
  "netflix": "Hiburan", "spotify": "Hiburan", "youtube": "Hiburan",
  "steam": "Hiburan", "playstation": "Hiburan", "xbox": "Hiburan",
  "konser": "Hiburan", "tiket": "Hiburan", "karaoke": "Hiburan",
  "bowling": "Hiburan", "nonton": "Hiburan",

  // Belanja
  "belanja": "Belanja", "shopping": "Belanja", "baju": "Belanja",
  "beli": "Belanja", "mall": "Belanja", "pasar": "Belanja", "toko": "Belanja",
  "sepatu": "Belanja", "tas": "Belanja", "aksesoris": "Belanja",
  "shopee": "Belanja", "tokopedia": "Belanja", "lazada": "Belanja",

  // Saham
  "saham": "Saham", "stock": "Saham", "investasi": "Saham",
  "dividen": "Saham", "sekuritas": "Saham", "bjp": "Saham",
  "emitent": "Saham", "pasar modal": "Saham", "idx": "Saham",

  // Crypto
  "crypto": "Crypto", "bitcoin": "Crypto", "btc": "Crypto",
  "ethereum": "Crypto", "eth": "Crypto", "binance": "Crypto",
  "bnb": "Crypto", "ripple": "Crypto", "xrp": "Crypto",
  "dogecoin": "Crypto", "doge": "Crypto", "solana": "Crypto",
  "sol": "Crypto", "token": "Crypto", "nft": "Crypto",
  "defi": "Crypto", "blockchain": "Crypto", "wallet": "Crypto",

  // Tagihan
  "tagihan": "Tagihan", "listrik": "Tagihan", "air": "Tagihan",
  "internet": "Tagihan", "wifi": "Tagihan", "pulsa": "Tagihan",
  "kuota": "Tagihan", "indihome": "Tagihan", "firstmedia": "Tagihan",
  "rent": "Tagihan", "kos": "Tagihan", "sewa": "Tagihan",

  // Edukasi
  "skill": "Edukasi", "course": "Edukasi", "kuliah": "Edukasi",
  "belajar": "Edukasi", "buku": "Edukasi", "seminar": "Edukasi",
  "workshop": "Edukasi", "pelatihan": "Edukasi", "sertifikasi": "Edukasi",
  "udemy": "Edukasi", "coursera": "Edukasi", "les": "Edukasi",

  // Kesehatan
  "kesehatan": "Kesehatan", "obat": "Kesehatan", "dokter": "Kesehatan",
  "rumah sakit": "Kesehatan", "apotek": "Kesehatan", "vitamin": "Kesehatan",
  "gym": "Kesehatan", "fitness": "Kesehatan", "medis": "Kesehatan"
};

const INCOME_KEYWORDS = [
  "gaji", "salary", "income", "pemasukan", "bonus",
  "thr", "hadiah", "gift", "refund", "balik modal",
  "transfer masuk", "terima", "dapat uang", "dividen"
];

/**
 * Parse pesan teks menjadi data transaksi.
 * Mengembalikan { amount, description, category, type } atau null jika gagal.
 */
function parseExpenseMessage(message) {
  if (!message) return null;

  const lowerMsg = message.toLowerCase().trim();

  // Ekstrak nominal — mendukung: 25000, 25.000, 25,000, 25ribu, 2juta, 500k
  const amountRegex = /(\d+(?:[.,]\d+)?)\s*(ribu|rb|juta|jt|k|m\b)?/i;
  const amountMatch = lowerMsg.match(amountRegex);
  let amount = 0;

  if (amountMatch) {
    let rawNum = amountMatch[1];
    let num;

    // 25.000 → 25000 (titik = pemisah ribuan jika ada 3 digit setelahnya)
    if (/\d{1,3}(\.\d{3})+$/.test(rawNum)) {
      num = parseFloat(rawNum.replace(/\./g, ''));
    } else {
      // Titik atau koma = desimal (2,5 → 2.5)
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

  // Bersihkan deskripsi — hapus nominal dan kata mata uang
  let description = message.trim();
  if (amountMatch) {
    const escaped = amountMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    description = description.replace(new RegExp(escaped, 'i'), '').trim();
  }
  description = description.replace(/\b(rp\.?|rupiah|idr)\b/gi, '').trim();
  description = description.replace(/\s+/g, ' ').trim() || message.trim();

  // Deteksi kategori
  let category = "Lainnya";
  for (const [keyword, cat] of Object.entries(CATEGORIES)) {
    if (lowerMsg.includes(keyword)) {
      category = cat;
      break;
    }
  }

  // Deteksi tipe (pemasukan vs pengeluaran)
  let type = "Pengeluaran";
  for (const kw of INCOME_KEYWORDS) {
    if (lowerMsg.includes(kw)) {
      type = "Pemasukan";
      break;
    }
  }

  return { amount, description, category, type };
}

/**
 * Parse nominal dari string (untuk /setbudget)
 */
function parseAmount(str) {
  const s = str.toString().toLowerCase().replace(/\./g, '').replace(/,/g, '.');
  const match = s.match(/(\d+(?:\.\d+)?)\s*(ribu|rb|juta|jt|k|m)?/);
  if (!match) return 0;
  let num = parseFloat(match[1]);
  const mul = match[2] || '';
  if (['ribu', 'rb', 'k'].includes(mul)) num *= 1000;
  if (['juta', 'jt', 'm'].includes(mul)) num *= 1000000;
  return Math.round(num);
}

module.exports = { parseExpenseMessage, parseAmount, CATEGORIES };
