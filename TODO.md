# Tyre Shop Management — Improvements Checklist

- [x] Back up project outside repository and work on branch `improvements`
- [x] Ignore and untrack `node_modules/`, `.env`, and `server/data/*.json` (keep local files)
- [x] Create missing JSON data files automatically at startup, before listening
- [x] Require `.env`-based authentication on all `/api/*` routes except `/api/login`
- [x] Return HTTP 500 and show errors when saving fails (atomic temp-file writes)
- [x] Escape user data rendered in HTML (tables and PDF receipts)
- [x] Remove unused Heroicons script and bundle Tailwind CSS locally (`npm run build:css`)
- [x] Await PDF download before alert/WhatsApp; remove fake address and GSTIN
- [x] Fix dashboard `₹` symbol, recent sales order, stale expense total, page heading, WhatsApp icon, and phone normalization
- [x] Verify all fixes in a temporary copy (including PDF download and XSS payload tests)

**Status:** All planned fixes completed and verified locally on branch `improvements`.
