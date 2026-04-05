'use strict';

const { google } = require('googleapis');

const SHEET_NAME   = process.env.SHEET_NAME   || 'expenses_log';
const BUDGET_SHEET = process.env.BUDGET_SHEET || 'budget_config';
const SPREADSHEET_ID = process.env.SPREADSHEET_ID;

// Kolom: A=No, B=Tanggal, C=Waktu, D=UserID, E=Nama,
//        F=Deskripsi, G=Asli, H=Kategori, I=Tipe, J=Jumlah, K=Bulan-Tahun

let sheetsClient = null;

/**
 * Inisialisasi Google Sheets API dengan Service Account.
 * Dipanggil sekali saat bot start.
 */
async function initSheets() {
  const raw = process.env.GOOGLE_CREDENTIALS;
  if (!raw) throw new Error('GOOGLE_CREDENTIALS environment variable tidak ditemukan');

  // Support dua format: JSON langsung ATAU base64-encoded JSON
  let credentials;
  try {
    credentials = JSON.parse(raw);
  } catch {
    // Coba decode base64 dulu
    try {
      credentials = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    } catch {
      throw new Error('GOOGLE_CREDENTIALS tidak valid (bukan JSON maupun base64)');
    }
  }

  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });

  sheetsClient = google.sheets({ version: 'v4', auth });
  console.log('✅ Google Sheets terhubung');
}

function getClient() {
  if (!sheetsClient) throw new Error('Sheets belum diinisialisasi, panggil initSheets() dulu');
  return sheetsClient;
}

// ─── Helpers ─────────────────────────────────────────────────

function formatDate(date) {
  // en-GB → dd/MM/yyyy dengan zero-padding, konsisten di semua OS
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    timeZone: process.env.TZ || 'Asia/Jakarta'
  }).format(date);
}

function formatTime(date) {
  // en-GB → HH:mm:ss dengan colon, bukan dot seperti id-ID
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
    timeZone: process.env.TZ || 'Asia/Jakarta'
  }).format(date);
}

function formatMonthYear(date) {
  const tz = process.env.TZ || 'Asia/Jakarta';
  const month = date.toLocaleString('en-US', { month: '2-digit', timeZone: tz });
  const year  = date.toLocaleString('en-US', { year: 'numeric',  timeZone: tz });
  return `${month}-${year}`;
}

function formatRupiah(amount) {
  if (isNaN(amount)) return 'Rp 0';
  return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
}

function capitalizeFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getMonthName(date) {
  const months = [
    'Januari','Februari','Maret','April','Mei','Juni',
    'Juli','Agustus','September','Oktober','November','Desember'
  ];
  const idx = parseInt(date.toLocaleString('en-US', {
    month: 'numeric', timeZone: process.env.TZ || 'Asia/Jakarta'
  })) - 1;
  return months[idx];
}

function buildBar(value, max, length = 8) {
  if (max === 0) return '░'.repeat(length);
  const filled = Math.round(Math.min(value / max, 1) * length);
  return '█'.repeat(filled) + '░'.repeat(length - filled);
}

// ─── Sheet Data Helpers ──────────────────────────────────────

/**
 * Ambil semua baris dari sheet tertentu.
 * Mengembalikan array of array (termasuk header di index 0).
 */
async function getSheetData(sheetName) {
  const client = getClient();
  const res = await client.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${sheetName}!A:K`
  });
  return res.data.values || [];
}

/**
 * Cek apakah header row sudah ada, jika belum buat otomatis.
 */
async function ensureHeaderRow() {
  const client = getClient();
  const data = await getSheetData(SHEET_NAME);

  if (data.length === 0) {
    await client.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${SHEET_NAME}!A1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [['No', 'Tanggal', 'Waktu', 'User ID', 'Nama',
                  'Deskripsi', 'Asli', 'Kategori', 'Tipe', 'Jumlah', 'Bulan-Tahun']]
      }
    });
  }
}

// ─── Main Operations ─────────────────────────────────────────

/**
 * Catat transaksi baru ke spreadsheet.
 * Mengembalikan nomor baris (No).
 */
async function recordExpense(userId, userName, data, originalText) {
  await ensureHeaderRow();

  const client = getClient();
  const now    = new Date();

  // Tulis dulu dengan No=0 sebagai placeholder
  const appendRes = await client.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [[
        0,  // placeholder, diupdate setelah tahu row aktual
        formatDate(now),
        formatTime(now),
        userId,
        userName,
        data.description,
        originalText,
        data.category,
        data.type,
        data.amount,
        formatMonthYear(now)
      ]]
    }
  });

  // Ambil nomor baris aktual dari response API → tidak bergantung pada allData.length
  // updatedRange contoh: "expenses_log!A8:K8" → baris 8 → No = 8 - 1 (header)
  const updatedRange = appendRes.data.updates.updatedRange;
  const match        = updatedRange.match(/!A(\d+)/);
  const actualNo     = match ? parseInt(match[1]) - 1 : 0;

  // Update kolom No dengan nilai yang benar
  await client.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A${parseInt(match[1])}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[actualNo]] }
  });

  return actualNo;
}

/**
 * Ambil ringkasan bulan ini (total income, expense per user).
 */
async function getMonthlySummary(userName, allowedUsers) {
  const allData = await getSheetData(SHEET_NAME);
  if (allData.length <= 1) return null;

  const now       = new Date();
  const monthYear = formatMonthYear(now);
  const rows      = allData.slice(1); // skip header

  let totalExpense = 0, totalIncome = 0;
  let myExpense = 0, myIncome = 0;
  let partnerExpense = 0, partnerIncome = 0;

  const partnerName = Object.values(allowedUsers).find(n => n !== userName) || 'Pasangan';

  for (const row of rows) {
    if (row[10] !== monthYear) continue;
    const amount = Number(row[9]);
    const type   = row[8];
    const user   = row[4];

    if (type === 'Pengeluaran') {
      totalExpense += amount;
      if (user === userName) myExpense += amount;
      else partnerExpense += amount;
    } else {
      totalIncome += amount;
      if (user === userName) myIncome += amount;
      else partnerIncome += amount;
    }
  }

  return { totalExpense, totalIncome, myExpense, myIncome,
           partnerExpense, partnerIncome, partnerName, now };
}

/**
 * Ambil laporan pengeluaran per kategori bulan ini.
 */
async function getCategoryReport() {
  const allData = await getSheetData(SHEET_NAME);
  if (allData.length <= 1) return null;

  const now       = new Date();
  const monthYear = formatMonthYear(now);
  const rows      = allData.slice(1);
  const catTotals = {};

  for (const row of rows) {
    if (row[10] !== monthYear || row[8] !== 'Pengeluaran') continue;
    const cat = row[7] || 'Lainnya';
    catTotals[cat] = (catTotals[cat] || 0) + Number(row[9]);
  }

  if (Object.keys(catTotals).length === 0) return null;

  const sorted = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
  const total  = sorted.reduce((sum, [, v]) => sum + v, 0);

  return { sorted, total, now };
}

/**
 * Ambil saldo keseluruhan per user.
 */
async function getAllTimeBalance(allowedUsers) {
  const allData = await getSheetData(SHEET_NAME);
  if (allData.length <= 1) return null;

  const rows     = allData.slice(1);
  const balances = {};

  for (const name of Object.values(allowedUsers)) {
    balances[name] = { income: 0, expense: 0 };
  }

  for (const row of rows) {
    const user   = row[4];
    const type   = row[8];
    const amount = Number(row[9]);
    if (!balances[user]) balances[user] = { income: 0, expense: 0 };
    if (type === 'Pemasukan') balances[user].income += amount;
    else balances[user].expense += amount;
  }

  return balances;
}

/**
 * Ambil n transaksi terakhir.
 */
async function getRecentHistory(n) {
  const allData = await getSheetData(SHEET_NAME);
  if (allData.length <= 1) return [];

  const rows   = allData.slice(1);
  return rows.slice(-n).reverse();
}

/**
 * Hapus entri berdasarkan nomor baris (kolom No).
 * Mengembalikan true jika berhasil, false jika tidak ditemukan.
 */
async function deleteEntry(rowNumber) {
  const client  = getClient();
  const allData = await getSheetData(SHEET_NAME);

  for (let i = 1; i < allData.length; i++) {
    if (Number(allData[i][0]) === rowNumber) {
      // Sheets API menggunakan index berbasis 1, +1 untuk header offset
      await client.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
          requests: [{
            deleteDimension: {
              range: {
                sheetId: await getSheetId(SHEET_NAME),
                dimension: 'ROWS',
                startIndex: i,    // 0-based
                endIndex: i + 1
              }
            }
          }]
        }
      });
      return true;
    }
  }
  return false;
}

/**
 * Ambil sheetId (integer) berdasarkan nama sheet.
 * Diperlukan untuk operasi batchUpdate (delete row).
 */
async function getSheetId(sheetName) {
  const client = getClient();
  const res    = await client.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
  const sheet  = res.data.sheets.find(s => s.properties.title === sheetName);
  if (!sheet) throw new Error(`Sheet '${sheetName}' tidak ditemukan`);
  return sheet.properties.sheetId;
}

// ─── Budget Operations ───────────────────────────────────────

const DEFAULT_BUDGET = parseInt(process.env.DEFAULT_BUDGET) || 5000000;

async function ensureBudgetHeader() {
  const data = await getSheetData(BUDGET_SHEET);
  if (data.length === 0) {
    const client = getClient();
    await client.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${BUDGET_SHEET}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [['Kategori', 'Budget (Rp)']] }
    });
  }
}

async function getBudgetForCategory(category) {
  await ensureBudgetHeader();
  const data = await getSheetData(BUDGET_SHEET);
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === category) return Number(data[i][1]);
  }
  return DEFAULT_BUDGET;
}

async function setBudget(category, amount) {
  const client = getClient();
  await ensureBudgetHeader();
  const data = await getSheetData(BUDGET_SHEET);

  // Cari apakah kategori sudah ada
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === category) {
      // Update existing row
      await client.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `${BUDGET_SHEET}!B${i + 1}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[amount]] }
      });
      return;
    }
  }

  // Append new row
  await client.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${BUDGET_SHEET}!A1`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [[category, amount]] }
  });
}

async function getMonthlySpentForCategory(category) {
  const allData = await getSheetData(SHEET_NAME);
  if (allData.length <= 1) return 0;

  const now       = new Date();
  const monthYear = formatMonthYear(now);
  let total       = 0;

  for (const row of allData.slice(1)) {
    if (row[10] === monthYear && row[7] === category && row[8] === 'Pengeluaran') {
      total += Number(row[9]);
    }
  }
  return total;
}

async function getBudgetStatus(CATEGORIES) {
  const categories = [...new Set(Object.values(CATEGORIES))];
  const now        = new Date();
  const results    = [];

  for (const cat of categories) {
    const budget = await getBudgetForCategory(cat);
    const spent  = await getMonthlySpentForCategory(cat);
    if (spent === 0 && budget === DEFAULT_BUDGET) continue;
    results.push({ cat, budget, spent });
  }

  return { results, now };
}

module.exports = {
  initSheets,
  recordExpense,
  getMonthlySummary,
  getCategoryReport,
  getAllTimeBalance,
  getRecentHistory,
  deleteEntry,
  getBudgetForCategory,
  setBudget,
  getMonthlySpentForCategory,
  getBudgetStatus,
  formatRupiah,
  capitalizeFirst,
  getMonthName,
  buildBar,
  formatDate,
  formatMonthYear,
  DEFAULT_BUDGET
};
